// The few Node APIs the scripts use, declared here so that type checking
// them needs no @types/node dependency. Node runs the scripts directly.

declare module 'node:url' {
  export function fileURLToPath(url: URL): string
}

declare module 'node:fs' {
  export function readFileSync(path: string, encoding: 'utf-8'): string
  export function readFileSync(path: string): Uint8Array
  export function readdirSync(path: string): string[]
}

declare module 'node:zlib' {
  export function gzipSync(data: Uint8Array, options?: { level?: number }): Uint8Array
}

declare module 'node:util' {
  export function isDeepStrictEqual(a: unknown, b: unknown): boolean
}

declare module 'node:path' {
  export function join(...paths: string[]): string
  export function resolve(...paths: string[]): string
}

declare const process: {
  argv: string[]
  env: Record<string, string | undefined>
  exit(code?: number): never
}
