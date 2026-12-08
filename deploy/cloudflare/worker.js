// MESA at mesa.sahelyon.com.
// The built site and the seed dish photos are served from Cloudflare's edge, so pages
// render instantly even while the free Render backend is waking up. /api and anything
// not shipped as an asset (photos uploaded in the admin) is passed through to Render.

const isHtml = (res) => (res.headers.get('content-type') ?? '').includes('text/html')

async function proxy(request, env) {
  const url = new URL(request.url)
  const target = new URL(url.pathname + url.search, env.BACKEND_ORIGIN)
  const headers = new Headers(request.headers)
  headers.delete('host')
  headers.set('x-forwarded-host', url.host)
  headers.set('x-forwarded-proto', 'https')
  return fetch(target, {
    method: request.method,
    headers,
    body: ['GET', 'HEAD'].includes(request.method) ? undefined : request.body,
    redirect: 'manual',
  })
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith('/media/') && (request.method === 'GET' || request.method === 'HEAD')) {
      const asset = await env.ASSETS.fetch(request)
      // A missing asset falls back to the app shell (HTML); fetch the real file from Render instead.
      if (asset.ok && !isHtml(asset)) return asset
    }
    return proxy(request, env)
  },

  // Free Render services sleep after 15 idle minutes. A light ping keeps the demo awake;
  // /api/health does not touch the database, so Neon can still sleep.
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(fetch(new URL('/api/health', env.BACKEND_ORIGIN)))
  },
}
