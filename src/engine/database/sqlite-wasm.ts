import initSqlJs, { type SqlJsStatic } from 'sql.js'

let sqlJsPromise: Promise<SqlJsStatic> | null = null

function resolveBrowserWasmUrl(file: string): string {
  const rawBase = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
    ? import.meta.env.BASE_URL
    : './'
  const normalizedBase = rawBase.endsWith('/') ? rawBase : `${rawBase}/`
  const safeFile = file.replace(/^\/+/, '')
  return `${normalizedBase}wasm/${safeFile}`
}

export async function loadSqlJs(options?: {
  wasmBinary?: ArrayBuffer | Uint8Array
  locateFile?: (file: string) => string
}): Promise<SqlJsStatic> {
  if (options?.wasmBinary || options?.locateFile) {
    return initSqlJs({
      ...(options.wasmBinary ? { wasmBinary: options.wasmBinary instanceof Uint8Array ? options.wasmBinary.buffer.slice(options.wasmBinary.byteOffset, options.wasmBinary.byteOffset + options.wasmBinary.byteLength) as ArrayBuffer : options.wasmBinary } : {}),
      ...(options.locateFile ? { locateFile: options.locateFile } : {}),
    })
  }
  if (!sqlJsPromise) {
    const isBrowser = typeof window !== 'undefined' && typeof document !== 'undefined'
    sqlJsPromise = initSqlJs(
      isBrowser ? { locateFile: resolveBrowserWasmUrl } : undefined,
    ).catch(error => {
      sqlJsPromise = null
      throw error
    })
  }
  return sqlJsPromise
}

export function resetSqlJsCacheForTests(): void {
  sqlJsPromise = null
}
