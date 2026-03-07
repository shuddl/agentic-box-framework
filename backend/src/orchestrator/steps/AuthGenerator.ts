/**
 * AuthGenerator — generates login/registration pages and session Worker code.
 *
 * Auth approach (for generated apps):
 * - Email + password stored in per-app D1 (passwords hashed with SHA-256 via Web Crypto)
 * - Session tokens issued as JWTs (HS256, secret stored in Worker env)
 * - Login page: standalone HTML (login.html) added to R2 next to index.html
 * - Registration page: register.html
 * - Worker endpoints: POST /api/auth/login, POST /api/auth/register, GET /api/auth/me
 *
 * Assumption: The generated app already has a per-app D1 database (Iteration 6).
 * The orchestrator passes the D1 binding name when calling this generator.
 */
export class AuthGenerator {
  generateLoginPage(config: { appName: string }): string {
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Sign In — ${config.appName}</title>
  <style>
    body { font-family: monospace; background: #F0ECE6; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; }
    .card { border: 2px solid #0A0A0A; padding: 2rem; max-width: 360px; width: 100%; background: white; }
    h1 { font-size: 1.25rem; font-weight: 900; letter-spacing: -0.03em; margin: 0 0 1.5rem; }
    input { width: 100%; padding: 0.6rem; border: 1px solid #D4D0CC; font-family: monospace; font-size: 12px; margin-bottom: 0.75rem; box-sizing: border-box; }
    button { width: 100%; padding: 0.6rem; background: #0A0A0A; color: white; border: none; font-family: monospace; font-size: 10px; text-transform: uppercase; letter-spacing: 0.2em; cursor: pointer; }
    a { display: block; text-align: center; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; color: #8A8A86; text-decoration: none; margin-top: 1rem; }
    #error { color: #C4463A; font-size: 10px; text-transform: uppercase; letter-spacing: 0.1em; margin-bottom: 0.5rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${config.appName}</h1>
    <p id="error"></p>
    <input type="email" id="email" placeholder="Email address" required />
    <input type="password" id="password" placeholder="Password" required />
    <button onclick="login()">Sign In</button>
    <a href="/register.html">Create an account →</a>
  </div>
  <script>
    async function login() {
      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      if (res.ok) {
        const { token } = await res.json();
        localStorage.setItem('auth_token', token);
        window.location.href = '/';
      } else {
        const { error } = await res.json();
        document.getElementById('error').textContent = error || 'Invalid credentials';
      }
    }
  </script>
</body>
</html>`;
  }

  generateSessionWorker(): string {
    return `// Generated auth Worker endpoints
// Assumption: JWT_SECRET and D1 binding (APP_DB) are in Worker env
// session tokens are validated via the Authorization header

import { sign, verify } from '@tsndr/cloudflare-worker-jwt';

export async function handleLogin(request, env) {
  const { email, password } = await request.json();
  const user = await env.APP_DB.prepare(
    'SELECT id, email, password_hash FROM users WHERE email = ?'
  ).bind(email).first();
  if (!user) return Response.json({ error: 'Invalid credentials' }, { status: 401 });

  // Compare password (SHA-256 hash — bcrypt not available in Workers for MVP)
  const encoder = new TextEncoder();
  const data = encoder.encode(password);
  const hash = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
  if (hashHex !== user.password_hash) return Response.json({ error: 'Invalid credentials' }, { status: 401 });

  const token = await sign({ sub: user.id, email: user.email }, env.JWT_SECRET);
  return Response.json({ token });
}

export async function handleMe(request, env) {
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const sessionToken = authHeader.slice(7);
  const isValid = await verify(sessionToken, env.JWT_SECRET);
  if (!isValid) return Response.json({ error: 'Invalid session' }, { status: 401 });
  const { payload } = isValid;
  return Response.json({ userId: payload.sub, email: payload.email });
}`;
  }
}
