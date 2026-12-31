/// <reference types="vite/client" />

/** Whether the data folder the app was built from has audio/manifest.json (vite.config.ts). */
/** Such as 0.1.0+0e8bc8c: the package version and the commit it was built from. */
declare const __APP_VERSION__: string
declare const __HAS_CLIPS__: boolean
/** Where a build keeps the lesson data, under BASE_URL; empty in a development server. */
declare const __DATA_PATH__: string
/** False in a build that removes offline use (offline/sw.ts). */
declare const __OFFLINE__: boolean
