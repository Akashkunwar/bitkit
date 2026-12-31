import { useEffect, useRef, useState } from 'react'
import { File as FileIcon, X } from 'lucide-react'
import { Dialog } from '../../components/Dialog'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { StatusText } from '../../components/StatusText'
import { plainDigits } from '../../lib/digits'
import { useI18n } from '../../lib/i18n'
import type { NewPages } from '../../lib/pdfInsert'
import { loadPdf } from '../../lib/pdfLoad'
import { parsePageRange } from '../../lib/pdfPages'
import { readPicture, type Picture } from '../../lib/pdfPicture'
import { usePasteFiles } from '../../lib/usePasteFiles'
import type { Say } from './types'

type Chosen = { id: number; name: string } & (
  | { kind: 'picture'; picture: Picture }
  | { kind: 'pdf'; bytes: Uint8Array; count: number; range: string }
  | { kind: 'locked'; bytes: Uint8Array; password: string; wrong: boolean }
)

/** The pages asked for, counted from 0. Null when the text is not a list of pages of this file. */
function pagesWanted(range: string, count: number): number[] | null {
  if (!range.trim()) return Array.from({ length: count }, (_, i) => i)
  try {
    const wanted = parsePageRange(
      plainDigits(range)
        .replace(/[–—]/g, '-')
        .replace(/[;،\s]+/g, ','),
      count,
    )
    return wanted.length ? wanted : null
  } catch {
    return null
  }
}

/** How many pages one chosen file adds. Null while that is not clear. */
function adds(item: Chosen): number | null {
  if (item.kind === 'picture') return 1
  return item.kind === 'pdf' ? (pagesWanted(item.range, item.count)?.length ?? null) : null
}

let seq = 0

type Props = {
  /** The page being worked on, counted from 0, and how many there are. */
  at: number
  count: number
  /** The owner's limits are still on the open file, so nothing can be put into it. */
  locked: boolean
  sizeOfPage: () => Promise<{ w: number; h: number }>
  onAdd: (items: NewPages[], index: number) => Promise<void>
  onClose: () => void
}

/** Puts blank pages, pictures and pages of other PDFs into the open file. */
export function AddPages({ at, count, locked, sizeOfPage, onAdd, onClose }: Props) {
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  const [where, setWhere] = useState<'after' | 'before' | 'start' | 'end'>('after')
  const [chosen, setChosen] = useState<Chosen[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const open = useRef(true)
  /** Once the pages are on their way in, closing the window would not stop them. */
  const adding = useRef(false)
  useEffect(() => {
    open.current = true
    return () => {
      open.current = false
    }
  }, [])
  const index = { after: at + 1, before: at, start: 0, end: count }[where]

  const readPdf = async (name: string, bytes: Uint8Array): Promise<Chosen> => {
    const { doc, encrypted } = await loadPdf(bytes)
    const id = (seq += 1)
    if (encrypted) return { id, name, kind: 'locked', bytes, password: '', wrong: false }
    const pages = doc.getPageCount()
    if (!pages) throw new Error('No pages')
    return { id, name, kind: 'pdf', bytes, count: pages, range: '' }
  }

  const take = async (files: File[]) => {
    setError(null)
    setBusy(L('Opening…', 'खुल रहा है…'))
    const bad: string[] = []
    for (const file of files) {
      try {
        const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
        const item: Chosen = isPdf
          ? await readPdf(file.name, new Uint8Array(await file.arrayBuffer()))
          : { id: (seq += 1), name: file.name, kind: 'picture', picture: await readPicture(file) }
        if (!open.current) return
        setChosen((list) => [...list, item])
      } catch (err) {
        console.warn('Could not read a file to add', err)
        bad.push(file.name)
      }
    }
    if (!open.current) return
    setBusy(null)
    if (bad.length) {
      const names = bad.join(', ')
      setError(
        L(
          `This could not be opened: ${names}. It may be damaged, or another kind of file.`,
          `यह नहीं खुल सका: ${names}। फ़ाइल ख़राब हो सकती है, या किसी और तरह की।`,
        ),
      )
    }
  }

  usePasteFiles((files) => void take(files), !locked && !busy)

  const patch = (id: number, part: object) =>
    setChosen((list) => list.map((item) => (item.id === id ? ({ ...item, ...part } as Chosen) : item)))

  const unlock = async (item: Extract<Chosen, { kind: 'locked' }>) => {
    setBusy(L('Opening…', 'खुल रहा है…'))
    try {
      const { removePdfPassword } = await import('../../lib/pdfLock')
      const next = await readPdf(item.name, await removePdfPassword(item.bytes, item.password))
      if (open.current) patch(item.id, { ...next, id: item.id })
    } catch {
      patch(item.id, { wrong: true })
    } finally {
      if (open.current) setBusy(null)
    }
  }

  const add = async (make: (page: { w: number; h: number }) => NewPages[]) => {
    setError(null)
    setBusy(L('Adding…', 'जोड़ा जा रहा है…'))
    adding.current = true
    try {
      await onAdd(make(await sizeOfPage()), index)
      if (open.current) onClose()
    } catch (err) {
      console.warn('Could not add pages', err)
      if (!open.current) return
      setBusy(null)
      setError(
        L(
          'These pages could not be added. One of the files may be damaged. Your PDF is as it was.',
          'ये पेज नहीं जोड़े जा सके। हो सकता है कोई फ़ाइल ख़राब हो। आपका PDF वैसा ही है।',
        ),
      )
    } finally {
      adding.current = false
    }
  }
  const addChosen = () =>
    add((page) =>
      chosen.flatMap((item): NewPages[] => {
        if (item.kind === 'picture') return [{ kind: 'picture', page, picture: item.picture }]
        if (item.kind === 'locked') return []
        return [{ kind: 'pdf', bytes: item.bytes, pages: pagesWanted(item.range, item.count)! }]
      }),
    )

  const sizes = chosen.map(adds)
  const total = sizes.reduce<number>((sum, size) => sum + (size ?? 0), 0)
  const ready = chosen.length > 0 && sizes.every((size) => size !== null)

  return (
    <Dialog title={L('Add pages', 'पेज जोड़ें')} className="pdf-add" onClose={() => adding.current || onClose()}>
      {locked ? (
        <p className="banner warn">
          {L(
            'The owner of this PDF has limited changes to it. Close this window and type the owner password first.',
            'इस PDF के मालिक ने इसमें बदलाव पर रोक लगाई है। यह विंडो बंद करें और पहले मालिक का पासवर्ड लिखें।',
          )}
        </p>
      ) : (
        <>
          <label className="field">
            <span>{L('Where', 'कहाँ')}</span>
            <select
              className="text-input"
              value={where}
              onChange={(event) => setWhere(event.target.value as typeof where)}
            >
              <option value="after">{L(`After page ${at + 1}`, `पेज ${at + 1} के बाद`)}</option>
              <option value="before">{L(`Before page ${at + 1}`, `पेज ${at + 1} से पहले`)}</option>
              <option value="start">{L('At the start', 'सबसे पहले')}</option>
              <option value="end">{L('At the end', 'सबसे आख़िर में')}</option>
            </select>
          </label>
          <DropZone
            compact
            multiple
            accept="application/pdf,.pdf,image/*"
            label={L('Another PDF, or pictures', 'दूसरा PDF या तस्वीरें')}
            hint={L('Every picture gets a page of its own.', 'हर तस्वीर का अपना पेज बनता है।')}
            onFiles={(files) => void take(files)}
          />
          {chosen.length ? (
            <ul className="pdf-add-list">
              {chosen.map((item) => (
                <li key={item.id}>
                  <div className="pdf-add-name">
                    {item.kind === 'picture' ? (
                      <img src={item.picture.dataUrl} alt="" />
                    ) : (
                      <FileIcon size={22} aria-hidden="true" />
                    )}
                    <span>
                      <bdi>{item.name}</bdi>
                      {item.kind === 'pdf' ? (
                        <small>{L(`${item.count} page${item.count === 1 ? '' : 's'}`, `${item.count} पेज`)}</small>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      className="icon-btn btn-ghost"
                      aria-label={L(`Leave out ${item.name}`, `${item.name} हटाएँ`)}
                      disabled={!!busy}
                      onClick={() => setChosen((list) => list.filter((other) => other.id !== item.id))}
                    >
                      <X size={17} aria-hidden="true" />
                    </button>
                  </div>
                  {item.kind === 'pdf' && item.count > 1 ? (
                    <label className="field">
                      <span>{L('Which pages', 'कौन से पेज')}</span>
                      <input
                        className="text-input"
                        value={item.range}
                        autoComplete="off"
                        placeholder={L('All, or such as 1-3, 5', 'सब, या जैसे 1-3, 5')}
                        aria-invalid={adds(item) === null || undefined}
                        onChange={(event) => patch(item.id, { range: event.target.value })}
                      />
                      {adds(item) === null ? (
                        <ErrorText as="span">
                          {L(
                            `Write pages from 1 to ${item.count}, such as 1-3, 5.`,
                            `1 से ${item.count} तक के पेज लिखें, जैसे 1-3, 5।`,
                          )}
                        </ErrorText>
                      ) : null}
                    </label>
                  ) : null}
                  {item.kind === 'locked' ? (
                    <form
                      className="pdf-add-lock"
                      onSubmit={(event) => {
                        event.preventDefault()
                        if (item.password) void unlock(item)
                      }}
                    >
                      <label className="field">
                        <span>
                          {L('Locked or limited by its owner. Password', 'लॉक है या मालिक ने रोक लगाई है। पासवर्ड')}
                        </span>
                        <input
                          className="text-input"
                          type="password"
                          autoComplete="off"
                          value={item.password}
                          onChange={(event) => patch(item.id, { password: event.target.value, wrong: false })}
                        />
                      </label>
                      <button type="submit" className="btn" disabled={!item.password || !!busy}>
                        {L('Unlock', 'खोलें')}
                      </button>
                      {item.wrong ? (
                        <ErrorText as="span">
                          {L('That password is not right. Try again.', 'यह पासवर्ड सही नहीं है। फिर कोशिश करें।')}
                        </ErrorText>
                      ) : null}
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          <ErrorText>{error}</ErrorText>
          <StatusText busy={busy} />
          <div className="dialog-actions">
            {chosen.length ? (
              <button
                type="button"
                className="btn btn-primary"
                disabled={!ready || !!busy}
                onClick={() => void addChosen()}
              >
                {!ready
                  ? L('Add pages', 'पेज जोड़ें')
                  : total === 1
                    ? L('Add 1 page', '1 पेज जोड़ें')
                    : L(`Add ${total} pages`, `${total} पेज जोड़ें`)}
              </button>
            ) : (
              <button
                type="button"
                className="btn"
                disabled={!!busy}
                onClick={() => void add((page) => [{ kind: 'blank', page }])}
              >
                {L('Add a blank page', 'ख़ाली पेज जोड़ें')}
              </button>
            )}
          </div>
        </>
      )}
    </Dialog>
  )
}
