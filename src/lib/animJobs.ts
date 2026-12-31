/** Makes an animation in a worker, so the page stays quick. Stopping ends the worker at once. */
import type { AnimReply, AnimRequest } from '../workers/animWorker'
import type { AnimJob, AnimMade } from './animEncode'

/** Some browsers open WebP pictures but cannot make them. */
export function canMakeWebp(): boolean {
  if (typeof OffscreenCanvas === 'undefined') return false
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1
  return canvas.toDataURL('image/webp').startsWith('data:image/webp')
}

/**
 * `draw` paints frame `index` and gives its pixels, which are handed over to the
 * worker. It is asked for one frame at a time, so a long animation needs little memory.
 */
export function makeAnimation(
  job: AnimJob,
  draw: (index: number) => Promise<Uint8ClampedArray>,
  signal?: AbortSignal,
  onProgress?: (done: number) => void,
): Promise<AnimMade> {
  return new Promise((resolve, reject) => {
    const stopped = () => new DOMException('Stopped', 'AbortError')
    if (signal?.aborted) return reject(stopped())
    const worker = new Worker(new URL('../workers/animWorker.ts', import.meta.url), { type: 'module' })
    let over = false
    const end = () => {
      over = true
      worker.terminate()
      signal?.removeEventListener('abort', stop)
    }
    const stop = () => {
      end()
      reject(stopped())
    }
    const fail = (error: unknown) => {
      if (over) return
      end()
      reject(error)
    }
    signal?.addEventListener('abort', stop)
    const say = (request: AnimRequest, move: Transferable[] = []) => worker.postMessage(request, move)
    worker.onmessage = async (event: MessageEvent<AnimReply>) => {
      const reply = event.data
      if (over) return
      if (reply.kind === 'progress') return onProgress?.(reply.done)
      if (reply.kind === 'want') {
        try {
          const rgba = (await draw(reply.index)).buffer as ArrayBuffer
          if (!over) say({ kind: 'frame', rgba }, [rgba])
        } catch (error) {
          fail(error)
        }
        return
      }
      if (reply.kind === 'failed') return fail(new Error(reply.message))
      end()
      resolve(reply.made)
    }
    // Running out of memory ends the worker without a message of its own.
    worker.onerror = (event) => {
      event.preventDefault()
      fail(new Error(''))
    }
    say({ kind: 'start', job })
  })
}
