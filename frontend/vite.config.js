import { readFileSync } from 'node:fs'
import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileName, renderPage, robotsTxt, sitemapXml } from './src/seo/html'
import { PUBLIC_PAGES } from './src/seo/pages'

// The release number lives in package.json only.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

// One HTML file per public page, because link previews and some crawlers do not run JavaScript.
// Every other address still gets index.html from the host's fallback.
function publicPages() {
  let building = false
  return {
    name: 'trakoria-public-pages',
    configResolved(config) { building = config.command === 'build' },
    transformIndexHtml: (html) => (building ? html : renderPage(html, PUBLIC_PAGES[0])),
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const template = String(bundle['index.html'].source)
        for (const page of PUBLIC_PAGES) {
          const source = renderPage(template, page)
          if (page.path === '/') bundle['index.html'].source = source
          else this.emitFile({ type: 'asset', fileName: fileName(page), source })
        }
        this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt() })
        this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml() })
      },
    },
  }
}

export default defineConfig({
  plugins: [react(), publicPages()],
  define: {
    'import.meta.env.VITE_APP_VERSION': JSON.stringify(`v${version}`),
    // Cloudflare Pages provides the commit; support requests name it. Empty on other computers.
    'import.meta.env.VITE_APP_BUILD': JSON.stringify((process.env.CF_PAGES_COMMIT_SHA ?? '').slice(0, 7)),
  },
  server: {
    port: 5175,
    strictPort: true
  },
  test: {
    env: {
      VITE_API_BASE_URL: 'https://your-render-service.onrender.com',
      VITE_SUPABASE_URL: 'https://synthetic.invalid',
      VITE_SUPABASE_PUBLISHABLE_KEY: 'synthetic-public-key',
      VITE_SUPABASE_REDIRECT_URL: 'http://localhost:5175/auth/callback',
      VITE_SUPABASE_RECOVERY_REDIRECT_URL: 'http://localhost:5175/auth/recovery',
    },
    environment: 'jsdom',
    setupFiles: './src/test/setup.ts',
    globals: true
  }
})
