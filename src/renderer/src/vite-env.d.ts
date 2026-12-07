/// <reference types="vite/client" />

import type { KageShelfApi } from '../../shared/types'

declare global {
  /** Application version injected from package.json at build time. */
  const __APP_VERSION__: string

  interface Window {
    kageShelf: KageShelfApi
  }
}

export {}
