/**
 * Canonical JSON + SHA-256 for the accepted alignment blueprint.
 *
 * Assumptions:
 * - Object keys are sorted recursively. Array order is preserved.
 * - Approval hashes the accepted blueprint object, not a pretty-printed copy.
 */

function sortValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => sortValue(item));
  }
  if (value && typeof value === 'object') {
    const source = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(source).sort()) {
      if (source[key] !== undefined) {
        sorted[key] = sortValue(source[key]);
      }
    }
    return sorted;
  }
  return value;
}

export function canonicalJson(value: unknown): string {
  return JSON.stringify(sortValue(value));
}

export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function hashBlueprint(blueprint: unknown): Promise<string> {
  return sha256Hex(canonicalJson(blueprint));
}
