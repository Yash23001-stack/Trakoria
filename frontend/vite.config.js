import { readFileSync } from 'node:fs'
import process from 'node:process'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The release number lives in package.json only.
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'))

export default defineConfig({
  plugins: [react()],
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
