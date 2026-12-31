import { useRef, useState } from 'react'
import { downloadNamed } from '../lib/download'
import { toInput } from '../lib/dates'
import { useI18n } from '../lib/i18n'
import type { SavedCounts } from '../lib/savedListFile'
import { readText } from '../lib/textEncoding'
import { useUndo } from '../lib/undo'
import type { Saved } from '../lib/useSaved'
import { ErrorText } from './ErrorText'
import { StatusText } from './StatusText'

type Props<T extends { id: string }> = {
  /** The key it is saved under. It is also written in the file, so that a file from another tool is refused. */
  prefKey: string
  /** For the name of the file: `habits` gives bitkit-habits-2026-12-31.json. */
  name: string
  saved: Saved<T[]>
  read: (stored: unknown) => T[]
}

/** Saves what a tool keeps to a file, and joins such a file with what is here. A full BitKit backup works too. */
export function KeepFile<T extends { id: string }>({ prefKey, name, saved, read }: Props<T>) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { push } = useUndo()
  const input = useRef<HTMLInputElement>(null)
  const [problem, setProblem] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const words = (counts: SavedCounts): string => {
    const { same = 0, kept = 0 } = counts
    const parts = [
      counts.added ? L(`${counts.added} added`, `${counts.added} जोड़े`) : '',
      counts.updated ? L(`${counts.updated} updated`, `${counts.updated} बदले`) : '',
      same ? L(`${same} already here`, `${same} पहले से थे`) : '',
      kept ? L(`${kept} left as here`, `${kept} यहाँ जैसे ही रहे`) : '',
    ].filter(Boolean)
    const more = kept
      ? L(
          ' What is here was changed later than the file. To use the one in the file, delete it here and open the file again.',
          ' यहाँ वाला फ़ाइल के बाद बदला गया है। फ़ाइल वाला चाहिए तो यहाँ से हटाकर फ़ाइल फिर खोलें।',
        )
      : ''
    return `${parts.join(', ')}${L('.', '।')}${more}`
  }

  const fileTools = () =>
    import('../lib/savedListFile').catch((err: unknown) => {
      setProblem(
        err instanceof Error ? err.message : L('That did not work. Try again.', 'यह नहीं हो सका। फिर कोशिश करें।'),
      )
      return null
    })

  const save = async () => {
    setProblem(null)
    const files = await fileTools()
    if (!files) return
    const blob = new Blob([files.listFile(prefKey, saved.value)], { type: 'application/json' })
    await downloadNamed(blob, `bitkit-${name}-${toInput(new Date())}.json`)
  }

  const open = async (file: File) => {
    setProblem(null)
    setDone(null)
    const [text, files] = await Promise.all([
      readText(file).then(
        (found) => found.text,
        () => '',
      ),
      fileTools(),
    ])
    if (!files) return
    const { mergeLists, undoMerge, readListFile } = files
    const theirs = read(readListFile(prefKey, text))
    if (!theirs.length) {
      setProblem(
        L(
          `${file.name} is not a backup from this tool, or there is nothing in it.`,
          `${file.name} इस टूल का बैकअप नहीं है, या उसमें कुछ नहीं है।`,
        ),
      )
      return
    }
    const before = saved.value
    const { list, counts } = mergeLists(prefKey, before, theirs, read)
    saved.change((mine) => mergeLists(prefKey, mine, theirs, read).list)
    setDone(words(counts))
    if (!counts.added && !counts.updated) return
    push({
      label: L('Opened a backup', 'बैकअप खोला गया'),
      undo: () => {
        setDone(null)
        saved.change((now) => undoMerge(now, before, list))
      },
    })
  }

  return (
    <div className="stack no-print">
      <div className="row">
        <button type="button" className="btn" disabled={!saved.value.length} onClick={() => void save()}>
          {L('Save a backup file', 'बैकअप फ़ाइल सेव करें')}
        </button>
        <button type="button" className="btn" onClick={() => input.current?.click()}>
          {L('Open a backup file', 'बैकअप फ़ाइल खोलें')}
        </button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          hidden
          aria-label={L('Open a backup file', 'बैकअप फ़ाइल खोलें')}
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void open(file)
          }}
        />
      </div>
      <ErrorText>{problem}</ErrorText>
      <StatusText>{done}</StatusText>
    </div>
  )
}
