import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { PdfPassword } from '../../components/PdfPassword'
import { useI18n } from '../../lib/i18n'
import { isLoadFailure } from '../../lib/loadFailure'
import { isPdfPasswordError } from '../../lib/pdfJs'
import { readBook, READ_ALOUD_ACCEPT, ReadFileError, type Book } from '../../lib/readAloudFile'

type Props = {
  onBook: (book: Book) => void
  /** A file sent here from another tool. */
  arrived: File | null
  compact: boolean
}

type Trouble = ReadFileError['code'] | { message: string }

/** The file box, and everything that can go wrong with a file. */
export function OpenFile({ onBook, arrived, compact }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const [progress, setProgress] = useState<number | null>(null)
  const [trouble, setTrouble] = useState<Trouble | null>(null)
  const [locked, setLocked] = useState<File | null>(null)
  const [password, setPassword] = useState('')
  const [wrong, setWrong] = useState(false)
  /** Only the file opened last may answer. */
  const turn = useRef(0)

  const open = async (file: File, key?: string) => {
    turn.current += 1
    const mine = turn.current
    const current = () => turn.current === mine
    setTrouble(null)
    setWrong(false)
    if (!key) setLocked(null)
    setProgress(0)
    try {
      const book = await readBook(file, key, (fraction) => current() && setProgress(fraction))
      if (!current()) return
      setLocked(null)
      setPassword('')
      onBook(book)
    } catch (error) {
      if (!current()) return
      if (isPdfPasswordError(error)) {
        setLocked(file)
        setWrong(error.kind === 'incorrect')
      } else if (error instanceof ReadFileError) setTrouble(error.code)
      else setTrouble({ message: error instanceof Error ? error.message : String(error) })
    } finally {
      if (current()) setProgress(null)
    }
  }

  const latest = useRef(open)
  latest.current = open
  useEffect(() => {
    if (arrived) void latest.current(arrived)
  }, [arrived])
  useEffect(
    () => () => {
      turn.current += 1
    },
    [],
  )

  const words: Record<ReadFileError['code'], string> = {
    scan: L(
      'The pages of this PDF are pictures, so there is no text to read. OCR can turn them into text first.',
      'इस PDF के पेज तस्वीरें हैं, इसलिए पढ़ने को टेक्स्ट नहीं है। पहले OCR से इन्हें टेक्स्ट में बदलें।',
    ),
    empty: L('There is no text in this file.', 'इस फ़ाइल में कोई टेक्स्ट नहीं है।'),
    locked: L(
      'This book has copy protection, so it opens only in the app it was bought from.',
      'इस किताब पर कॉपी से बचाव लगा है, इसलिए यह सिर्फ़ उसी ऐप में खुलती है जहाँ से खरीदी गई।',
    ),
    unreadable: L(
      'This file could not be read. It may be damaged, or not be the kind its name says.',
      'यह फ़ाइल पढ़ी नहीं जा सकी। हो सकता है यह ख़राब हो, या वह नहीं हो जो नाम से लगती है।',
    ),
    kind: L(
      'This kind of file cannot be read aloud. PDF, Word (.docx), EPUB, PowerPoint and text files work.',
      'इस तरह की फ़ाइल पढ़कर नहीं सुनाई जा सकती। PDF, Word (.docx), EPUB, PowerPoint और टेक्स्ट फ़ाइलें चलती हैं।',
    ),
  }

  return (
    <>
      <DropZone
        accept={READ_ALOUD_ACCEPT}
        compact={compact}
        label={
          compact
            ? L('Open another file.', 'दूसरी फ़ाइल खोलें।')
            : L('Drop a PDF, Word file or EPUB book.', 'PDF, Word फ़ाइल या EPUB किताब यहाँ छोड़ें।')
        }
        hint={L('Or write or paste text below.', 'या नीचे टेक्स्ट लिखें या चिपकाएँ।')}
        onFiles={([file]) => file && void open(file)}
      />
      {progress === null ? null : (
        <JobProgress label={L('Reading the file', 'फ़ाइल पढ़ी जा रही है')} value={progress || undefined} />
      )}
      {locked ? (
        <>
          <p>
            {L(
              `${locked.name} is locked. Type its password to open it.`,
              `${locked.name} पर पासवर्ड लगा है। खोलने के लिए पासवर्ड लिखें।`,
            )}
          </p>
          <PdfPassword
            value={password}
            onChange={setPassword}
            busy={progress !== null}
            onUnlock={() => void open(locked, password)}
            error={wrong ? L('That password is wrong.', 'यह पासवर्ड गलत है।') : null}
          />
        </>
      ) : null}
      <ErrorText report={typeof trouble === 'object' && trouble !== null && isLoadFailure(new Error(trouble.message))}>
        {trouble === null ? null : typeof trouble === 'string' ? words[trouble] : trouble.message}
      </ErrorText>
      {trouble === 'scan' ? (
        <p>
          <Link to="/ocr">{L('Open OCR', 'OCR खोलें')}</Link>
        </p>
      ) : null}
    </>
  )
}
