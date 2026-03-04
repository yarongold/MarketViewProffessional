const CACHE_PREFIX = 'marketview_cache_v3_';
const ONE_WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const PersistentCache = {
  get: <T>(key: string): T | null => {
    try {
      const raw = localStorage.getItem(CACHE_PREFIX + key);
      if (!raw) return null;
      const { data, timestamp } = JSON.parse(raw);
      if (Date.now() - timestamp > ONE_WEEK_MS) {
        localStorage.removeItem(CACHE_PREFIX + key);
        return null;
      }
      return data as T;
    } catch {
      return null;
    }
  },

  set: <T>(key: string, data: T): void => {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify({ data, timestamp: Date.now() }));
    } catch {
      console.warn('Cache write error (likely storage full)');
    }
  },

  clear: (keyPrefix?: string): void => {
    const prefix = CACHE_PREFIX + (keyPrefix ?? '');
    Object.keys(localStorage)
      .filter(k => k.startsWith(prefix))
      .forEach(k => localStorage.removeItem(k));
  },
};
