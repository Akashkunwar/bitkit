import { useCallback, useEffect, useRef, useState } from 'react'
import { getPref, updatePref, watchPref } from './db'

type Edit<T> = (current: T) => T

export type Saved<T> = {
  value: T
  /** False until the saved value has been read, so a page does not say "nothing here" too early. */
  ready: boolean
  /** Applies a change at once and saves it. The change may run again on what another tab has saved since. */
  change: (edit: Edit<T>) => void
  /** True while a change could not be saved. It stays on the screen, and the next change tries again. */
  failed: boolean
  retry: () => void
  /** True once this visitor has saved something here on this visit. */
  wrote: boolean
}

/**
 * A list, or anything else, that is saved on this device as it changes.
 *
 * `read` turns whatever is stored into something the tool can use; it also gets
 * `null` when nothing is stored. Every change is applied to the newest stored
 * value, so two open tabs do not undo each other's work.
 */
export function useSaved<T>(key: string, read: (stored: unknown) => T): Saved<T> {
  const reader = useRef(read)
  const [value, setValue] = useState<T>(() => read(null))
  const [ready, setReady] = useState(false)
  const [failed, setFailed] = useState(false)
  const [wrote, setWrote] = useState(false)
  /** Changes that are on the screen and not stored yet, oldest first. */
  const waiting = useRef<Edit<T>[]>([])
  const saving = useRef(false)

  useEffect(() => {
    let live = true
    const broken = () => {
      if (!live) return
      setReady(true)
      setFailed(true)
    }
    const stop = watchPref<unknown>(
      key,
      null,
      (stored) => {
        setReady(true)
        // Half way through saving, a change is both stored and waiting. `save` reads the value afterwards.
        if (saving.current) return
        setValue(waiting.current.reduce((now, edit) => edit(now), reader.current(stored)))
      },
      broken,
    )
    // Watching says nothing at all when the storage cannot be opened. Reading does.
    getPref<unknown>(key, null).catch(broken)
    return () => {
      live = false
      stop()
    }
  }, [key])

  const save = useCallback(async () => {
    if (saving.current) return
    saving.current = true
    try {
      // Tried again without a change: then this tells whether the storage works by now.
      if (!waiting.current.length) await getPref<unknown>(key, null)
      while (waiting.current.length) {
        const batch = [...waiting.current]
        await updatePref<unknown>(key, null, (stored) => batch.reduce((now, edit) => edit(now), reader.current(stored)))
        waiting.current = waiting.current.slice(batch.length)
        setWrote(true)
        const stored = await getPref<unknown>(key, null)
        if (!waiting.current.length) setValue(reader.current(stored))
      }
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      saving.current = false
    }
  }, [key])

  const change = useCallback(
    (edit: Edit<T>) => {
      setValue(edit)
      waiting.current = [...waiting.current, edit]
      void save()
    },
    [save],
  )

  const retry = useCallback(() => void save(), [save])
  return { value, ready, change, failed, retry, wrote }
}
