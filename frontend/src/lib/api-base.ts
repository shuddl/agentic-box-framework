const PRODUCTION_API = 'https://api.box.spencers.app';

function normalizeBase(base: string): string {
  if (!base) return PRODUCTION_API;
  if (base === '/') return PRODUCTION_API;
  return base.replace(/\/+$/, '');
}

function isLocalOrigin(url: URL): boolean {
  return url.hostname === 'localhost' || url.hostname === '127.0.0.1' || url.hostname === '::1';
}

export function resolveApiBase(rawBase = process.env.NEXT_PUBLIC_API_URL): string {
  const trimmed = (rawBase || '').trim();
  if (!trimmed) return PRODUCTION_API;
  if (trimmed.startsWith('/')) return normalizeBase(trimmed);

  try {
    const parsed = new URL(trimmed);
    if (isLocalOrigin(parsed)) {
      return normalizeBase(trimmed);
    }
    return normalizeBase(trimmed);
  } catch {
    return PRODUCTION_API;
  }
}

export const API_BASE = resolveApiBase();
