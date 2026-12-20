import { defineConfig } from 'vite'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.dirname(fileURLToPath(import.meta.url))

/** Bundles the web server into one file that only needs Node.js to run. */
export default defineConfig({
  build: {
    ssr: path.resolve(rootDir, 'src/server/index.ts'),
    outDir: path.resolve(rootDir, 'out/server'),
    emptyOutDir: false,
    target: 'node24',
    minify: false,
    rollupOptions: {
      output: { entryFileNames: 'index.js', format: 'es' }
    }
  },
  ssr: { noExternal: true }
})
