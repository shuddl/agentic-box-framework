import { describe, it, expect } from 'vitest';
import { AuthGenerator } from './AuthGenerator';

describe('AuthGenerator', () => {
  it('generates a login page with email and password fields', () => {
    const gen = new AuthGenerator();
    const html = gen.generateLoginPage({ appName: 'Tenant Portal' });
    expect(html).toContain('email');
    expect(html).toContain('password');
    expect(html).toContain('Tenant Portal');
  });

  it('generates session validation Worker endpoint', () => {
    const gen = new AuthGenerator();
    const code = gen.generateSessionWorker();
    expect(code).toContain('Authorization');
    expect(code).toContain('session');
  });
});
