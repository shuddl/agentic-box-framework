import type { NextRequest } from 'next/server';

export const runtime = 'edge';

const DEFAULT_ENGINE_URL = 'https://agentbox-engine.spencer-1d4.workers.dev';

function resolveEngineUrl(): string {
  const configured = process.env.NEXT_PUBLIC_ENGINE_URL || process.env.AGENTBOX_ENGINE_URL || DEFAULT_ENGINE_URL;
  return configured.replace(/\/+$/, '');
}

function copyHeaders(request: NextRequest): Headers {
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    const lower = key.toLowerCase();
    if (
      lower === 'host' ||
      lower === 'content-length' ||
      lower === 'cf-connecting-ip' ||
      lower === 'cf-ipcountry' ||
      lower === 'cf-ray'
    ) {
      return;
    }
    headers.set(key, value);
  });
  return headers;
}

async function proxy(request: NextRequest, context: { params: { path?: string[] } }) {
  const segments = context.params.path || [];
  const pathname = segments.map((segment) => encodeURIComponent(segment)).join('/');
  const search = request.nextUrl.search || '';
  const upstreamUrl = `${resolveEngineUrl()}/${pathname}${search}`;
  const method = request.method.toUpperCase();
  const hasBody = method !== 'GET' && method !== 'HEAD';
  const body = hasBody ? await request.arrayBuffer() : undefined;

  const upstream = await fetch(upstreamUrl, {
    method,
    headers: copyHeaders(request),
    body,
    redirect: 'manual',
  });

  const responseHeaders = new Headers(upstream.headers);
  responseHeaders.delete('access-control-allow-origin');
  responseHeaders.delete('access-control-allow-methods');
  responseHeaders.delete('access-control-allow-headers');
  responseHeaders.delete('access-control-allow-credentials');
  responseHeaders.delete('access-control-max-age');
  responseHeaders.delete('vary');
  responseHeaders.set('x-agentbox-proxy', 'nextjs');

  return new Response(upstream.body, {
    status: upstream.status,
    headers: responseHeaders,
  });
}

export async function GET(request: NextRequest, context: { params: { path?: string[] } }) {
  return proxy(request, context);
}

export async function POST(request: NextRequest, context: { params: { path?: string[] } }) {
  return proxy(request, context);
}

export async function PUT(request: NextRequest, context: { params: { path?: string[] } }) {
  return proxy(request, context);
}

export async function PATCH(request: NextRequest, context: { params: { path?: string[] } }) {
  return proxy(request, context);
}

export async function DELETE(request: NextRequest, context: { params: { path?: string[] } }) {
  return proxy(request, context);
}

export async function OPTIONS(request: NextRequest, context: { params: { path?: string[] } }) {
  return proxy(request, context);
}
