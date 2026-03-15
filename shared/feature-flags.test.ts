import { describe, it, expect } from 'vitest';
import {
  isFeatureEnabled,
  evaluateAllFlags,
  getAllFlagDefinitions,
  FEATURE_FLAG_DEFINITIONS,
  type FeatureFlag,
} from './feature-flags';

describe('isFeatureEnabled', () => {
  it('returns defaultEnabled when the flag is not in the env', () => {
    // ENABLE_CLERK_AUTH defaults to false
    expect(isFeatureEnabled({}, 'ENABLE_CLERK_AUTH')).toBe(false);

    // REQUIRE_CLOUDFLARE_ACCESS defaults to true
    expect(isFeatureEnabled({}, 'REQUIRE_CLOUDFLARE_ACCESS')).toBe(true);
  });

  it('returns true when flag value is "true"', () => {
    expect(isFeatureEnabled({ ENABLE_CLERK_AUTH: 'true' }, 'ENABLE_CLERK_AUTH')).toBe(true);
    expect(isFeatureEnabled({ DEV_BYPASS_AUTH: 'true' }, 'DEV_BYPASS_AUTH')).toBe(true);
  });

  it('returns false when flag value is "false"', () => {
    expect(isFeatureEnabled({ REQUIRE_CLOUDFLARE_ACCESS: 'false' }, 'REQUIRE_CLOUDFLARE_ACCESS')).toBe(false);
    expect(isFeatureEnabled({ INTEGRATIONS_ENABLED: 'false' }, 'INTEGRATIONS_ENABLED')).toBe(false);
  });

  it('handles case-insensitive values', () => {
    expect(isFeatureEnabled({ ENABLE_CLERK_AUTH: 'TRUE' }, 'ENABLE_CLERK_AUTH')).toBe(true);
    expect(isFeatureEnabled({ ENABLE_CLERK_AUTH: 'True' }, 'ENABLE_CLERK_AUTH')).toBe(true);
    expect(isFeatureEnabled({ REQUIRE_PAYMENT: 'FALSE' }, 'REQUIRE_PAYMENT')).toBe(false);
  });

  it('returns defaultEnabled for unrecognized string values', () => {
    // ENABLE_CLERK_AUTH defaults to false
    expect(isFeatureEnabled({ ENABLE_CLERK_AUTH: 'maybe' }, 'ENABLE_CLERK_AUTH')).toBe(false);

    // REQUIRE_PAYMENT defaults to true
    expect(isFeatureEnabled({ REQUIRE_PAYMENT: 'banana' }, 'REQUIRE_PAYMENT')).toBe(true);
  });

  it('treats empty string as unset (returns defaultEnabled)', () => {
    expect(isFeatureEnabled({ ENABLE_CLERK_AUTH: '' }, 'ENABLE_CLERK_AUTH')).toBe(false);
    expect(isFeatureEnabled({ REQUIRE_CLOUDFLARE_ACCESS: '' }, 'REQUIRE_CLOUDFLARE_ACCESS')).toBe(true);
  });

  it('handles whitespace in the value', () => {
    expect(isFeatureEnabled({ DEV_BYPASS_AUTH: '  true  ' }, 'DEV_BYPASS_AUTH')).toBe(true);
    expect(isFeatureEnabled({ DEV_BYPASS_AUTH: ' false ' }, 'DEV_BYPASS_AUTH')).toBe(false);
  });
});

describe('evaluateAllFlags', () => {
  it('returns a map of all flags with their evaluated state', () => {
    const result = evaluateAllFlags({});
    const flagNames = Object.keys(FEATURE_FLAG_DEFINITIONS) as FeatureFlag[];

    for (const flag of flagNames) {
      expect(typeof result[flag]).toBe('boolean');
    }
  });

  it('uses defaults when env is empty', () => {
    const result = evaluateAllFlags({});
    expect(result.ENABLE_CLERK_AUTH).toBe(false);
    expect(result.DEV_BYPASS_AUTH).toBe(false);
    expect(result.REQUIRE_CLOUDFLARE_ACCESS).toBe(true);
    expect(result.REQUIRE_PAYMENT).toBe(true);
    expect(result.INTEGRATIONS_ENABLED).toBe(true);
    expect(result.GROW_ENABLED).toBe(true);
    expect(result.ENABLE_INTERNAL_BILLING_BYPASS).toBe(false);
  });

  it('overrides defaults when env values are set', () => {
    const result = evaluateAllFlags({
      ENABLE_CLERK_AUTH: 'true',
      REQUIRE_PAYMENT: 'false',
    });
    expect(result.ENABLE_CLERK_AUTH).toBe(true);
    expect(result.REQUIRE_PAYMENT).toBe(false);
  });
});

describe('getAllFlagDefinitions', () => {
  it('returns an array of all flag definitions', () => {
    const defs = getAllFlagDefinitions();
    expect(Array.isArray(defs)).toBe(true);
    expect(defs.length).toBe(Object.keys(FEATURE_FLAG_DEFINITIONS).length);
  });

  it('each definition has required fields', () => {
    const defs = getAllFlagDefinitions();
    for (const def of defs) {
      expect(def.name).toBeDefined();
      expect(def.description).toBeDefined();
      expect(typeof def.defaultEnabled).toBe('boolean');
      expect(Array.isArray(def.gates)).toBe(true);
      expect(def.backendEnvVar).toBe(def.name);
    }
  });
});

describe('FEATURE_FLAG_DEFINITIONS', () => {
  it('has exactly the expected flags', () => {
    const expectedFlags: FeatureFlag[] = [
      'ENABLE_CLERK_AUTH',
      'DEV_BYPASS_AUTH',
      'REQUIRE_CLOUDFLARE_ACCESS',
      'REQUIRE_PAYMENT',
      'INTEGRATIONS_ENABLED',
      'GROW_ENABLED',
      'ENABLE_INTERNAL_BILLING_BYPASS',
    ];
    const actual = Object.keys(FEATURE_FLAG_DEFINITIONS).sort();
    expect(actual).toEqual(expectedFlags.sort());
  });
});
