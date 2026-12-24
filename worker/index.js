// Cloudflare Worker entry: pages, images and downloads are served from static assets
// (with _headers and _redirects); only /api/quotes-verify runs code.
import { onRequest as quotesVerify } from '../functions/api/quotes-verify.js';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/quotes-verify') return quotesVerify({ request, env });
    return env.ASSETS.fetch(request);
  },
};
