/**
 * Mock for the cloudflare:workers module.
 *
 * Provides a stub DurableObject base class so that TaskOrchestrator and
 * CollaborationDO can be imported in vitest without the Cloudflare runtime.
 */

export class DurableObject {
  ctx: unknown;
  env: unknown;

  constructor(ctx?: unknown, env?: unknown) {
    this.ctx = ctx;
    this.env = env;
  }
}

export class WorkerEntrypoint {
  ctx: unknown;
  env: unknown;

  constructor(ctx?: unknown, env?: unknown) {
    this.ctx = ctx;
    this.env = env;
  }
}

export class RpcTarget {}
