import { useCallback, useEffect, useRef, useState } from 'react'
import { lockOf, unlockPdf, type PdfLock } from './pdfUnlock'

export type OpenedPdf = {
  /** The file as it can be used here. For one that was locked, a copy without the password. */
  file: File
  bytes: Uint8Array
  /** True when a password was taken off, so that the result has none. */
  unlocked: boolean
  /** The password that opened it, for tools that must read the file as it was. Never store it. */
  password?: string
}

type Waiting = {
  id: number
  file: File
  bytes: Uint8Array
  lock: Exclude<PdfLock, 'open'>
  settle: (opened: OpenedPdf | null) => void
}

export type PdfGate = {
  /**
   * Reads the files and waits until every locked one is unlocked or left out.
   * Null when newer files took their place, or the tool was left: then do nothing.
   */
  open: (files: File[], options?: { add?: boolean }) => Promise<OpenedPdf[] | null>
  waiting: { file: File; lock: Exclude<PdfLock, 'open'> }[]
  busy: boolean
  wrong: boolean
  error: string | null
  unlock: (password: string) => Promise<boolean>
  leaveOut: () => void
}

let numbers = 0

/**
 * Lets locked PDFs into a tool. Put `<PdfGate gate={gate} />` under the file
 * box, which asks for the password there.
 *
 *   const gate = usePdfGate()
 *   const take = async (files: File[]) => {
 *     const opened = await gate.open(files)
 *     if (!opened?.length) return
 *
 * New files replace those still waiting. With `add`, as in a list, they join them.
 */
export function usePdfGate(): PdfGate {
  const [waiting, setWaiting] = useState<Waiting[]>([])
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const live = useRef<Waiting[]>([])
  const round = useRef(0)

  const show = useCallback((next: Waiting[]) => {
    live.current = next
    setWaiting(next)
    setWrong(false)
    setError(null)
  }, [])

  useEffect(
    () => () => {
      round.current += 1
      for (const item of live.current) item.settle(null)
      live.current = []
    },
    [],
  )

  const open = useCallback<PdfGate['open']>(
    async (files, { add = false } = {}) => {
      if (!add) {
        round.current += 1
        for (const item of live.current) item.settle(null)
        show([])
      }
      const mine = round.current
      const looked = await Promise.all(
        files.map(async (file) => {
          const bytes = new Uint8Array(await file.arrayBuffer())
          // A file that cannot be read at all goes on as it is: the tool knows best what to say about it.
          return { file, bytes, lock: await lockOf(bytes).catch(() => 'open' as const) }
        }),
      )
      if (mine !== round.current) return null
      // Asked for all at once, so that nobody types a password while another file pushes in front.
      const asked: Waiting[] = []
      const answers = looked.map(({ file, bytes, lock }): OpenedPdf | Promise<OpenedPdf | null> => {
        if (lock === 'open') return { file, bytes, unlocked: false }
        return new Promise((settle) => {
          asked.push({ id: (numbers += 1), file, bytes, lock, settle })
        })
      })
      if (asked.length) show([...live.current, ...asked])
      const opened = await Promise.all(answers)
      return mine === round.current ? opened.filter((item) => item !== null) : null
    },
    [show],
  )

  const unlock = useCallback<PdfGate['unlock']>(
    async (password) => {
      const [first] = live.current
      if (!first) return false
      setBusy(true)
      setWrong(false)
      setError(null)
      try {
        const done: number[] = []
        // Files that arrive together often share one password.
        for (const item of live.current) {
          const bytes = await unlockPdf(item.bytes, password).catch((err: unknown) => {
            if (item === first) throw err
            return null
          })
          if (!bytes) continue
          const file = new File([bytes.slice().buffer as ArrayBuffer], item.file.name, { type: 'application/pdf' })
          item.settle({ file, bytes, unlocked: true, password })
          done.push(item.id)
        }
        const opened = done.includes(first.id)
        if (done.length) show(live.current.filter((item) => !done.includes(item.id)))
        if (!opened) setWrong(true)
        return opened
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        return false
      } finally {
        setBusy(false)
      }
    },
    [show],
  )

  const leaveOut = useCallback(() => {
    const [first, ...rest] = live.current
    first?.settle(null)
    show(rest)
  }, [show])

  return { open, waiting, busy, wrong, error, unlock, leaveOut }
}
