const DEFAULT_BACKEND_URL = 'https://fantasize-giant-stunned.ngrok-free.dev';

/**
 * Same-origin streaming proxy for ngrok-hosted media (videos, posters, logos, photos).
 * Injects `ngrok-skip-browser-warning: true` server-side so browsers never receive
 * ngrok's HTML warning interstitial, while preserving HTTP Range (206) streaming.
 */
export default async (request) => {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  const incomingUrl = new URL(request.url);
  const restPath = incomingUrl.pathname.replace(/^\/ngrok-media/, '');
  if (!restPath.startsWith('/api/')) {
    return new Response('Not Found', { status: 404 });
  }

  const backendBase = (
    (typeof Netlify !== 'undefined' && Netlify.env?.get('VITE_API_BASE_URL')) ||
    DEFAULT_BACKEND_URL
  ).replace(/\/$/, '');
  const targetUrl = `${backendBase}${restPath}${incomingUrl.search}`;

  const upstreamHeaders = new Headers();
  upstreamHeaders.set('ngrok-skip-browser-warning', 'true');
  for (const name of ['range', 'if-none-match', 'if-modified-since', 'accept']) {
    const value = request.headers.get(name);
    if (value) upstreamHeaders.set(name, value);
  }

  const upstreamResp = await fetch(targetUrl, {
    method: request.method,
    headers: upstreamHeaders,
  });

  const respHeaders = new Headers();
  for (const name of [
    'content-type',
    'content-length',
    'content-range',
    'accept-ranges',
    'cache-control',
    'etag',
    'last-modified',
    'x-content-type-options',
  ]) {
    const value = upstreamResp.headers.get(name);
    if (value) respHeaders.set(name, value);
  }

  return new Response(upstreamResp.body, {
    status: upstreamResp.status,
    statusText: upstreamResp.statusText,
    headers: respHeaders,
  });
};

export const config = {
  path: '/ngrok-media/*',
};
