import { describe, expect, it } from 'vitest';
import { canonicalJson, sha256Hex } from './hash';

describe('canonicalJson', () => {
  it('hashes key-order-independent JSON', () => {
    expect(canonicalJson({ b: 1, a: 2 })).toBe(canonicalJson({ a: 2, b: 1 }));
  });

  it('sorts nested object keys recursively and keeps array order', () => {
    expect(canonicalJson({ z: { b: 1, a: { d: 2, c: 3 } }, a: [{ b: 1, a: 2 }] })).toBe(
      '{"a":[{"a":2,"b":1}],"z":{"a":{"c":3,"d":2},"b":1}}'
    );
  });
});

describe('sha256Hex', () => {
  it('returns a stable SHA-256 hex digest', async () => {
    await expect(sha256Hex('{"a":2,"b":1}')).resolves.toBe(
      'd3626ac30a87e6f7a6428233b3c68299976865fa5508e4267c5415c76af7a772'
    );
  });
});
