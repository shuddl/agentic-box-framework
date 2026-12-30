import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

function appPath(...parts: string[]) {
  return path.join(process.cwd(), 'src', 'app', ...parts);
}

describe('auth routes', () => {
  it('does not keep Clerk sign-in or sign-up pages', () => {
    expect(fs.existsSync(appPath('sign-in', '[[...sign-in]]', 'page.tsx'))).toBe(false);
    expect(fs.existsSync(appPath('sign-up', '[[...sign-up]]', 'page.tsx'))).toBe(false);
  });
});
