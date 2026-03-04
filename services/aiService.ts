// Vite replaces process.env.* at build time via `define` in vite.config.ts.
// This declaration satisfies TypeScript without requiring @types/node.
declare const process: { env: Record<string, string | undefined> };

/**
 * Cloud-agnostic AI provider abstraction.
 *
 * Supports any OpenAI-compatible endpoint. Configure via .env:
 *
 *   # Groq (cloud, free tier — default)
 *   AI_API_KEY=gsk_...        # from console.groq.com
 *   AI_MODEL=llama-3.1-8b-instant
 *
 *   # Ollama (local, no key needed)
 *   AI_BASE_URL=http://localhost:11434/v1
 *   AI_MODEL=llama3.2
 *
 *   # Any other OpenAI-compatible provider
 *   AI_BASE_URL=https://api.together.xyz/v1
 *   AI_API_KEY=your_key_here
 *   AI_MODEL=meta-llama/Llama-3-8b-chat-hf
 *
 * Legacy alias: GROQ_API_KEY is still accepted as a fallback for AI_API_KEY.
 */

export interface AIProvider {
  /** Generate a plain-text response. */
  chat(prompt: string, options?: ChatOptions): Promise<string>;
  /** Generate a response parsed as JSON. */
  chatJson<T>(prompt: string, options?: ChatOptions): Promise<T>;
}

export interface ChatOptions {
  temperature?: number;
  maxTokens?: number;
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 3): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < maxRetries; i++) {
    try {
      return await fn();
    } catch (e: any) {
      lastError = e;
      const status: number | null = e?.status ?? e?.response?.status ?? null;
      const msg = String(e?.message ?? '').toUpperCase();
      const isTerminal =
        status === 400 || status === 401 || status === 403 ||
        msg.includes('INVALID') || msg.includes('UNAUTHORIZED') || msg.includes('FORBIDDEN');
      if (isTerminal) throw e;
      if (i < maxRetries - 1) {
        await new Promise(r => setTimeout(r, Math.pow(2, i) * 2000));
      }
    }
  }
  throw lastError;
}

/** OpenAI-compatible provider (works with Groq, Ollama, Together AI, LM Studio, etc.) */
class OpenAICompatibleProvider implements AIProvider {
  constructor(
    private readonly baseUrl: string,
    private readonly apiKey: string,  // empty string = no auth (local providers)
    private readonly model: string,
  ) {}

  private async callAPI(prompt: string, options: ChatOptions, jsonMode: boolean): Promise<string> {
    return withRetry(async () => {
      const resp = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          // Skip Authorization header for local providers (Ollama, LM Studio)
          ...(this.apiKey ? { 'Authorization': `Bearer ${this.apiKey}` } : {}),
        },
        body: JSON.stringify({
          model: this.model,
          messages: [{ role: 'user', content: prompt }],
          temperature: options.temperature ?? 0.3,
          max_tokens: options.maxTokens ?? 4096,
          ...(jsonMode ? { response_format: { type: 'json_object' } } : {}),
        }),
      });

      if (!resp.ok) {
        const body = await resp.json().catch(() => ({}));
        const err: any = new Error(
          body?.error?.message ?? `AI API error ${resp.status}`,
        );
        err.status = resp.status;
        throw err;
      }

      const data = await resp.json();
      return data.choices?.[0]?.message?.content ?? '';
    });
  }

  async chat(prompt: string, options: ChatOptions = {}): Promise<string> {
    return this.callAPI(prompt, options, false);
  }

  async chatJson<T>(prompt: string, options: ChatOptions = {}): Promise<T> {
    const text = await this.callAPI(prompt, options, true);
    // Strip markdown fences — some models add them despite response_format: json_object
    const clean = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
    try {
      return JSON.parse(clean) as T;
    } catch (e) {
      console.error('[MarketView] Failed to parse AI JSON response:', text);
      throw new Error(`AI returned invalid JSON: ${(e as Error).message}`);
    }
  }
}

/**
 * Factory – reads env vars and returns the configured provider.
 * Supports any OpenAI-compatible API by overriding AI_BASE_URL.
 */
export function createAIProvider(): AIProvider {
  // AI_API_KEY is the canonical name; GROQ_API_KEY accepted as legacy alias.
  const apiKey = process.env.AI_API_KEY || process.env.GROQ_API_KEY || '';
  const baseUrl = process.env.AI_BASE_URL || 'https://api.groq.com/openai/v1';
  const model   = process.env.AI_MODEL   || 'llama-3.1-8b-instant';

  const isLocal =
    baseUrl.includes('localhost') ||
    baseUrl.includes('127.0.0.1') ||
    baseUrl.includes('0.0.0.0');

  // Cloud providers require a key; local providers (Ollama, LM Studio) do not.
  if (!apiKey && !isLocal) {
    throw new Error(
      'AI_API_KEY environment variable is not set. ' +
      'Add AI_API_KEY=<your-key> to your .env file and restart the dev server. ' +
      'Get a free Groq key at https://console.groq.com — or point AI_BASE_URL at a local Ollama instance.',
    );
  }

  // Route cloud providers through the Vite dev-server proxy (/api/ai → AI_BASE_URL)
  // to avoid CORS. Local providers (Ollama, LM Studio) are called directly since
  // same-origin localhost requests have no CORS restrictions.
  const effectiveBaseUrl = isLocal ? baseUrl : '/api/ai';
  return new OpenAICompatibleProvider(effectiveBaseUrl, apiKey, model);
}
