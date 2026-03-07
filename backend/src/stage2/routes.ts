import type { AppEnv } from '../env';

interface RequestContext {
  userId: string;
}

// Stage 2 routes are not yet implemented — return null to fall through to 404
export async function handleStage2Route(
  _request: Request,
  _env: AppEnv,
  _requestContext: RequestContext
): Promise<Response | null> {
  return null;
}
