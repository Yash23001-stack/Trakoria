// Trakoria service worker (T-014). Its only job is a clear screen when a page
// cannot be loaded. It uses no browser cache, so it cannot store financial data,
// and pages always come from the network, so a release is never hidden by an old copy.
// The offline page lives in this file because the host redirects separate .html files.

const OFFLINE_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#0B0D10" />
    <title>Trakoria | Offline</title>
    <style>
      :root { color-scheme: dark; }
      body { margin: 0; min-height: 100vh; min-height: 100dvh; box-sizing: border-box; padding: 24px; display: flex; align-items: center; justify-content: center; background: #0B0D10; color: #ECEAE4; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
      main { max-width: 340px; }
      h1 { margin: 24px 0 12px; font-size: 22px; }
      p { margin: 0 0 12px; color: #A3A8B0; font-size: 14px; line-height: 1.6; }
      a { display: inline-block; margin-top: 12px; padding: 14px 20px; border-radius: 6px; background: #4ADE80; color: #06130A; font-size: 14px; font-weight: 700; text-decoration: none; }
      a:focus-visible { outline: 2px solid #4ADE80; outline-offset: 3px; }
      /* This page cannot read the choice made in Settings, so it follows the device. */
      @media (prefers-color-scheme: light) {
        :root { color-scheme: light; }
        body { background: #F1EEE6; color: #1C1F24; }
        p { color: #4F555E; }
        a { background: #14693A; color: #FFFFFF; }
        a:focus-visible { outline-color: #14693A; }
      }
    </style>
  </head>
  <body>
    <main>
      <svg width="64" height="64" viewBox="0 0 108 108" aria-hidden="true"><rect x="1" y="1" width="106" height="106" rx="24" fill="#111317" stroke="#252930" stroke-width="2"/><path fill="#ECEAE4" d="M28 30h44v11H55.5v37h-11V41H28z"/><path fill="#4ADE80" d="M64 64h14v14H64z"/></svg>
      <h1>You're offline</h1>
      <p>Trakoria needs an internet connection. Check your connection, then try again.</p>
      <p>Your figures are not kept on this device. They stay in your account.</p>
      <a href="">Try again</a>
    </main>
  </body>
</html>`;

function offlineResponse() {
  return new Response(OFFLINE_PAGE, {
    status: 503,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
    },
  });
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  // API, sign-in and file requests are left to the browser untouched.
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(offlineResponse));
});
