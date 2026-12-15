import { fileURLToPath } from 'node:url'
import UnoCSS from 'unocss/vite'
import { defineConfig } from 'vite'

export default defineConfig({
  resolve: {
    alias: {
      drauu: fileURLToPath(new URL('../packages/core/src/index.ts', import.meta.url)),
    },
  },
  plugins: [
    UnoCSS(fileURLToPath(new URL('./uno.config.ts', import.meta.url))),
  ],
  server: {
    fs: {
      strict: true,
    },
  },
  optimizeDeps: {
    exclude: [
      'drauu',
    ],
  },
})
