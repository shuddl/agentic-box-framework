const DEFAULT_API_BASE = '/api/proxy';
const ALLOW_DIRECT_API = process.env.NEXT_PUBLIC_ALLOW_DIRECT_API === 'true';

function normalizeBase(base: string): string {
  if (!base) return DEFAULT_API_BASE;
  if (base === '/') return DEFAULT_API_BASE;
  return base.replace(/\/+$/, '');
}

function isLocalOrigin(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1';
}

export function resolveApiBase(rawBase = process.env.NEXT_PUBLIC_API_URL): string {
  const trimmed = (rawBase || '').trim();
  if (!trimmed) return DEFAULT_API_BASE;
  if (trimmed.startsWith('/')) return normalizeBase(trimmed);

  try {
    const parsed = new URL(trimmed);
    if (!ALLOW_DIRECT_API && !isLocalOrigin(parsed)) {
      return DEFAULT_API_BASE;
    }
    return normalizeBase(trimmed);
  } catch {
    return DEFAULT_API_BASE;
  }
}

export const API_BASE = resolveApiBase();
