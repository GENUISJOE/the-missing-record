import { manusGameTuning } from './scripts/manus-tuning/vite.mjs'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// GitHub Pages serves this repository under /the-missing-record/.
// All other environments keep the existing portable relative base.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['HOST', 'PORT', 'GITHUB_PAGES'])
  const port = Number(env.PORT ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
  return {
    base: env.GITHUB_PAGES === 'true' ? '/the-missing-record/' : './',
    plugins: [manusGameTuning()],
    server: {
      host: env.HOST ?? '0.0.0.0',
      port,
      strictPort: true,
      allowedHosts: [
        'localhost',
        '127.0.0.1',
        '.manus.computer',
        '.manuspre.computer',
        '.manus-asia.computer',
        '.manuscomputer.ai',
        '.manusvm.computer',
        '.run.app',
      ],
    },
    build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4600, sourcemap: false },
    test: { environment: 'node', include: ['tests/**/*.test.{ts,mjs}'] },
  }
})
