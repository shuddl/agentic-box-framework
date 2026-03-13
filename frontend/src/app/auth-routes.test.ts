import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

function appPath(...parts: string[]) {
  return path.join(process.cwd(), 'src', 'app', ...parts);
}

describe('Clerk auth routes', () => {
  it('keeps sign-in and sign-up as optional catch-all routes', () => {
    expect(fs.existsSync(appPath('sign-in', '[[...sign-in]]', 'page.tsx'))).toBe(true);
    expect(fs.existsSync(appPath('sign-up', '[[...sign-up]]', 'page.tsx'))).toBe(true);
    expect(fs.existsSync(appPath('sign-in', 'page.tsx'))).toBe(false);
    expect(fs.existsSync(appPath('sign-up', 'page.tsx'))).toBe(false);
  });
});
