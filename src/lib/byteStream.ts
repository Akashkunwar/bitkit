/**
 * Runs bytes through a compression or decompression stream and returns the
 * whole result.
 *
 * Writing and reading have to happen side by side. A browser stream holds the
 * writer back until somebody reads, so code that awaits `write()` or `close()`
 * before its first `read()` waits for ever. Node is more lenient with small
 * inputs, which is how that mistake can pass a unit test and still hang a page.
 */
export type ByteStream = { readable: ReadableStream<Uint8Array>; writable: WritableStream<BufferSource> }

/** Small enough to keep the page responsive, large enough not to add overhead. */
const CHUNK = 1 << 18

export async function pumpBytes(data: Uint8Array, stream: ByteStream): Promise<Uint8Array> {
  const writer = stream.writable.getWriter()
  const writing = (async () => {
    for (let at = 0; at < data.length; at += CHUNK) await writer.write(data.slice(at, at + CHUNK))
    await writer.close()
  })()
  // Bad input fails both ends. The read below reports it, so this copy is not "unhandled".
  writing.catch(() => undefined)

  const reader = stream.readable.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (!value) continue
    chunks.push(value)
    total += value.length
  }
  await writing

  const out = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    out.set(chunk, offset)
    offset += chunk.length
  }
  return out
}
