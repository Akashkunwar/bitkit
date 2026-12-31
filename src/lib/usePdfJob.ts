import { useCallback, useEffect, useRef, useState } from 'react'
import { downloadNamed } from './download'
import { uniqueName } from './folder'
import { useI18n } from './i18n'
import { isLoadFailure } from './loadFailure'
import { usePdfGate, type OpenedPdf, type PdfGate } from './usePdfGate'
import { zipStore } from './zip'

export type PdfItem<Info> = OpenedPdf & { id: string; info: Info }

/** One finished file. `note` is whatever the tool wants to tell about it. */
export type PdfMade<Note> = { name: string; before: number; after: number; note: Note }

export type PdfWork<Info, Note> = (
  item: PdfItem<Info>,
  tools: { signal: AbortSignal; progress: (done: number, total: number) => void },
) => Promise<{ bytes: Uint8Array; note: Note }>

export type PdfJob<Info, Note> = {
  gate: PdfGate
  items: PdfItem<Info>[]
  /** Reading the files that were just added. */
  reading: boolean
  /** The file being worked on now, and how far it is from 0 to 1 if that is known. */
  running: { name: string; at: number; of: number; part?: number } | null
  error: string | null
  /** Files that could not be read or worked on. Repair PDF may still save them. */
  broken: string[]
  made: PdfMade<Note>[]
  output: File | null
  take: (files: File[]) => Promise<void>
  remove: (id: string) => void
  run: (work: PdfWork<Info, Note>, suffix: string) => Promise<void>
  stop: () => void
  save: () => Promise<void>
  /** Forgets the result, for when a setting changed and it no longer fits. */
  reset: () => void
}

/** A problem in words a visitor can use. Any other error is shown as a file that seems damaged. */
export class PdfJobError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PdfJobError'
  }
}

const isPdf = (file: File) => file.type === 'application/pdf' || /\.pdf$/i.test(file.name)

/**
 * The frame of a tool that makes a new PDF out of each file it is given: it
 * lets locked files in, works through the list, survives a file that is broken
 * and offers one PDF, or a ZIP for several. PdfJob.tsx draws it.
 */
export function usePdfJob<Info, Note>(look: (pdf: OpenedPdf) => Promise<Info>): PdfJob<Info, Note> {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const gate = usePdfGate()
  const [items, setItems] = useState<PdfItem<Info>[]>([])
  const [reading, setReading] = useState(false)
  const [running, setRunning] = useState<PdfJob<Info, Note>['running']>(null)
  const [error, setError] = useState<string | null>(null)
  const [broken, setBroken] = useState<string[]>([])
  const [made, setMade] = useState<PdfMade<Note>[]>([])
  const [output, setOutput] = useState<File | null>(null)
  const turn = useRef<AbortController | null>(null)
  const arrival = useRef(0)

  useEffect(
    () => () => {
      arrival.current += 1
      turn.current?.abort()
    },
    [],
  )

  const reset = useCallback(() => {
    turn.current?.abort()
    turn.current = null
    setRunning(null)
    setError(null)
    setBroken([])
    setMade([])
    setOutput(null)
  }, [])

  const report = (troubles: { name: string; err: unknown }[]) => {
    for (const { name, err } of troubles) console.warn(`Could not work on ${name}`, err)
    const told = troubles.filter(({ err }) => err instanceof PdfJobError || isLoadFailure(err))
    setError(told.map(({ err }) => (err as Error).message).join(' ') || null)
    setBroken(troubles.filter((trouble) => !told.includes(trouble)).map(({ name }) => name))
  }

  const take = async (files: File[]) => {
    const mine = (arrival.current += 1)
    reset()
    setReading(false)
    const pdfs = files.filter(isPdf)
    if (!pdfs.length) {
      setError(L('That is not a PDF. Choose a PDF file.', 'यह PDF नहीं है। PDF फ़ाइल चुनें।'))
      return
    }
    setItems([])
    const opened = await gate.open(pdfs)
    if (!opened?.length || mine !== arrival.current) return
    setReading(true)
    const next: PdfItem<Info>[] = []
    const troubles: { name: string; err: unknown }[] = []
    for (const pdf of opened) {
      try {
        next.push({ ...pdf, id: crypto.randomUUID(), info: await look(pdf) })
      } catch (err) {
        troubles.push({ name: pdf.file.name, err })
      }
      if (mine !== arrival.current) return
    }
    setReading(false)
    setItems(next)
    report(troubles)
  }

  const run: PdfJob<Info, Note>['run'] = async (work, suffix) => {
    if (!items.length) return
    reset()
    const control = new AbortController()
    turn.current = control
    const { signal } = control
    const done: (PdfMade<Note> & { bytes: Uint8Array })[] = []
    const troubles: { name: string; err: unknown }[] = []
    const used = new Set<string>()
    for (const [index, item] of items.entries()) {
      const { name } = item.file
      const place = { name, at: index + 1, of: items.length }
      setRunning(place)
      // Lets the page draw the label before the work takes the thread.
      await new Promise((resolve) => setTimeout(resolve, 20))
      if (signal.aborted) return
      try {
        const { bytes, note } = await work(item, {
          signal,
          progress: (at, total) => {
            if (!signal.aborted) setRunning({ ...place, part: total ? at / total : undefined })
          },
        })
        if (signal.aborted) return
        const out = uniqueName(`${name.replace(/\.pdf$/i, '') || 'document'}-${suffix}.pdf`, used)
        done.push({ name: out, before: item.file.size, after: bytes.length, note, bytes })
      } catch (err) {
        if (signal.aborted) return
        troubles.push({ name, err })
      }
    }
    setRunning(null)
    report(troubles)
    if (!done.length) return
    const [first] = done
    const file =
      done.length === 1
        ? new File([first.bytes as BlobPart], first.name, { type: 'application/pdf' })
        : new File(
            [zipStore(done.map(({ name, bytes }) => ({ name, data: bytes }))) as BlobPart],
            `pdfs-${suffix}.zip`,
            {
              type: 'application/zip',
            },
          )
    setMade(done.map(({ bytes: _bytes, ...rest }) => rest))
    setOutput(file)
    await downloadNamed(file, file.name)
  }

  return {
    gate,
    items,
    reading,
    running,
    error,
    broken,
    made,
    output,
    take,
    remove: (id) => {
      reset()
      setItems((list) => list.filter((item) => item.id !== id))
    },
    run,
    stop: reset,
    save: async () => {
      if (output) await downloadNamed(output, output.name)
    },
    reset,
  }
}
