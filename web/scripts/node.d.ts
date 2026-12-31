// The few Node APIs the scripts use, declared here so that type checking
// them needs no @types/node dependency. Node runs the scripts directly.

declare module 'node:url' {
  export function fileURLToPath(url: URL): string
}

declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function mkdirSync(path: string, options: { recursive: true }): void
  export function writeFileSync(path: string, content: string | Uint8Array): void
  export function readFileSync(path: string, encoding: 'utf-8'): string
  export function readFileSync(path: string): Uint8Array
  export function readdirSync(path: string): string[]
  export function readdirSync(path: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean }[]
  export function cpSync(from: string, to: string): void
  export function mkdtempSync(prefix: string): string
  export function rmSync(path: string, options: { recursive: true; force: true }): void
  export function statSync(path: string): { isDirectory(): boolean }
  export function renameSync(from: string, to: string): void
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
  cwd(): string
}

declare const Buffer: { from(text: string): never; from(bytes: ArrayBuffer): never; concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer>; byteLength(content: string | Uint8Array): number }

declare module 'node:child_process' {
  export function execFileSync(file: string, args: string[], options: { cwd: string; encoding: 'utf-8'; stdio?: ('ignore' | 'pipe')[]; env?: Record<string, string | undefined> }): string
}
declare module 'node:inspector' {
  export class Session {
    connect(): void
    post(method: string, params?: object, callback?: (error: Error | null, result: unknown) => void): void
  }
}

declare module 'node:sqlite' {
  type Value = string | number | null
  export class DatabaseSync {
    constructor(path: string)
    exec(sql: string): void
    prepare(sql: string): { all(...values: Value[]): Record<string, Value>[]; run(...values: Value[]): { changes: number | bigint } }
  }
}

declare module 'node:crypto' {
  interface Hash { update(content: string | Uint8Array): Hash; digest(encoding: 'hex' | 'base64'): string }
  export function createHash(algorithm: 'sha256'): Hash
}

declare module 'node:os' {
  export function tmpdir(): string
}

declare module 'node:http' {
  export class IncomingMessage { url?: string; method?: string; headers: Record<string, string | undefined>; on(event: 'data', listener: (part: Uint8Array) => void): void; on(event: 'end', listener: () => void): void }
  interface Response { writeHead(status: number, headers: Record<string, string>): Response; end(body: string | Uint8Array): void }
  export interface Server {
    listen(port: number, host: string, onReady: () => void): void
    address(): unknown
    close(onClosed: (error?: Error) => void): void
    closeAllConnections(): void
  }
  export function createServer(onRequest: (request: IncomingMessage, response: Response) => void): Server
}
