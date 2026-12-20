import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.dirname(fileURLToPath(import.meta.url))
const appVersion = (JSON.parse(readFileSync(path.resolve(rootDir, 'package.json'), 'utf8')) as { version: string }).version

/** The same interface as the desktop app, served by the web server. */
export default defineConfig({
  root: path.resolve(rootDir, 'src/renderer'),
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion)
  },
  resolve: {
    alias: {
      '@renderer': path.resolve(rootDir, 'src/renderer/src')
    }
  },
  build: {
    outDir: path.resolve(rootDir, 'out/server/web'),
    emptyOutDir: true,
    chunkSizeWarningLimit: 1000
  }
})
