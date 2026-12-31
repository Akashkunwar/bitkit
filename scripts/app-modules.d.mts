import type { AliasOptions } from 'vite'

export function withApp<T>(
  options: { root: string; cacheDir: string; alias: AliasOptions; siteUrl: unknown },
  run: (load: <M>(path: string) => Promise<M>) => T,
): Promise<Awaited<T>>
