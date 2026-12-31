/**
 * The bytes of a file bundled with `?inline`, which arrives as a data: address.
 * Loading it that way is a plain import(), so nothing here talks to the network.
 */
export function bytesOf(inlined: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(inlined.slice(inlined.indexOf(',') + 1)), (ch) => ch.charCodeAt(0))
}
