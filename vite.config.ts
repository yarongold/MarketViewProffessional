import path from 'path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig(({ mode }) => {
    const env = loadEnv(mode, '.', '');

    // Parse AI_BASE_URL so we can proxy cloud AI calls through the dev server.
    // Cloud providers (DeepSeek, Groq, Together AI, etc.) block browser-direct
    // requests due to CORS. The proxy forwards /api/ai/* → <AI_BASE_URL>/* on
    // the Node.js side, which has no CORS restrictions.
    const rawAiUrl = env.AI_BASE_URL || 'https://api.groq.com/openai/v1';
    let proxyTarget = rawAiUrl;
    let proxyPathPrefix = '';
    try {
      const u = new URL(rawAiUrl);
      proxyTarget = u.origin;                          // e.g. https://api.deepseek.com
      proxyPathPrefix = u.pathname.replace(/\/$/, ''); // e.g. /v1
    } catch { /* malformed URL — proxy won't be used */ }

    return {
      server: {
        port: 3000,
        host: '0.0.0.0',
        proxy: {
          '/api/ai': {
            target: proxyTarget,
            changeOrigin: true,
            rewrite: (p: string) => p.replace(/^\/api\/ai/, proxyPathPrefix),
          },
        },
      },
      plugins: [react()],
      define: {
        // AI_API_KEY is the canonical name; GROQ_API_KEY accepted as legacy alias
        'process.env.AI_API_KEY':   JSON.stringify(env.AI_API_KEY ?? env.GROQ_API_KEY ?? ''),
        'process.env.GROQ_API_KEY': JSON.stringify(env.GROQ_API_KEY ?? ''),
        'process.env.AI_BASE_URL':  JSON.stringify(env.AI_BASE_URL ?? ''),
        'process.env.AI_MODEL':     JSON.stringify(env.AI_MODEL ?? ''),
      },
      resolve: {
        alias: {
          '@': path.resolve(__dirname, '.'),
        }
      }
    };
});
