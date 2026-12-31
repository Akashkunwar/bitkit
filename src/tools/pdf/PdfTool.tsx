import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PDFDocumentProxy } from 'pdfjs-dist'
import { ChevronLeft, ChevronRight, Copy, Redo2, Trash2, Undo2 } from 'lucide-react'
import { ToolLayout } from '../../components/ToolLayout'
import { Dialog } from '../../components/Dialog'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { PdfPassword } from '../../components/PdfPassword'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { announce } from '../../lib/announce'
import { downloadNamed } from '../../lib/download'
import { useI18n } from '../../lib/i18n'
import { isLoadFailure } from '../../lib/loadFailure'
import {
  annotationId,
  brokenLink,
  hasRedaction,
  pagesUntouched,
  readableCopies,
  turnAnnotation,
  type Annotation,
  type PageState,
  type Quarter,
  type RedactAnnotation,
} from '../../lib/pdfEdit'
import { changedPage, changePages, redoChange, startHistory, undoChange, type History } from '../../lib/pdfHistory'
import { destroyPdfJs, isPdfPasswordError, openPdf, warmPdfEngines } from '../../lib/pdfJs'
import type { NewPages } from '../../lib/pdfInsert'
import { loadPdf } from '../../lib/pdfLoad'
import { moveMark } from '../../lib/pdfMarks'
import { isPageDrawError, pageProblemMessage } from '../../lib/pdfPageCheck'
import { readPicture } from '../../lib/pdfPicture'
import { TextEditError, withEdit, type TextEdit } from '../../lib/pdfTextEdit'
import { hasUnsavedWork, useUnsavedWork } from '../../lib/unsaved'
import { useTouch } from '../../lib/useMedia'
import { useHandoff } from '../../lib/useHandoff'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useQueryMode } from '../../lib/useQueryMode'
import { useWarmEngine } from '../../lib/useWarmEngine'
import { AddPages } from './AddPages'
import { PageList } from './PageList'
import { RedactSearch } from './RedactSearch'
import { SignPanel } from './SignPanel'
import { Stage, type StageHandle } from './Stage'
import { LookFields, MarkFields, ToolDock, ToolPicker } from './ToolPanel'
import { stampSize, TOOL_MODES, type Look, type Say, type Stamp, type ToolMode } from './types'
import { useEditedPages } from './useEditedPages'
import { WordsPanel } from './WordsPanel'
import './pdf.css'

/** Tells "Send to" that a PDF will come out. The real file is made when a target is pressed. */
const SENDS_PDF = [new File([], 'edited.pdf', { type: 'application/pdf' })]

const FIRST_LOOK: Look = {
  colour: '#c03434',
  width: 2,
  fill: null,
  textColour: '#10201f',
  textSize: 14,
  highlight: '#ffe066',
}

let pageSeq = 0
const pageId = () => `p${Date.now().toString(36)}${(pageSeq += 1)}`

/** Fields that have an undo and arrow keys of their own. */
function isTyping(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement)
    return !['range', 'color', 'checkbox', 'radio', 'button'].includes(target.type)
  return target instanceof HTMLElement && target.isContentEditable
}

function textEditMessage(error: TextEditError, L: Say): string {
  return error.problem === 'locked'
    ? L(
        'The words on this page are locked by the file, so they cannot be changed. Cover them with Whiteout and add new text instead.',
        'इस पेज के शब्द फ़ाइल ने लॉक किए हैं, इसलिए उन्हें बदला नहीं जा सकता। उन्हें सफ़ेद बॉक्स से ढकें और नया टेक्स्ट लिखें।',
      )
    : L(
        'This page is built in a way BitKit cannot change safely, so the words were left as they were. Cover them with Whiteout and add new text instead.',
        'यह पेज ऐसे बना है कि BitKit इसे सुरक्षित ढंग से नहीं बदल सकता, इसलिए शब्द वैसे ही छोड़ दिए गए। उन्हें सफ़ेद बॉक्स से ढकें और नया टेक्स्ट लिखें।',
      )
}

export default function PdfTool() {
  const { language } = useI18n()
  const L = useCallback((en: string, hi: string) => (language === 'hi' ? hi : en), [language])
  const touch = useTouch()
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null)
  const sourceBytes = useRef<Uint8Array | null>(null)
  /** How many pages the file came with. Added ones follow after them in `doc`. */
  const [ownPages, setOwnPages] = useState(0)
  const [fileNumber, setFileNumber] = useState(0)
  const [adding, setAdding] = useState(false)
  const [fileName, setFileName] = useState('document.pdf')
  const [history, setHistory] = useState<History>(() => startHistory([]))
  const pages = history.now
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [mode, setMode] = useQueryMode<ToolMode>(TOOL_MODES, 'select')
  // The address changes a moment after the press, and a quick hand would still draw with the old tool.
  const [tool, setToolNow] = useState(mode)
  const askedMode = useRef<ToolMode | null>(null)
  useEffect(() => {
    if (askedMode.current && askedMode.current !== mode) return
    askedMode.current = null
    setToolNow(mode)
  }, [mode])
  const setToolMode = (next: ToolMode) => {
    if (next === tool) return
    askedMode.current = next
    setToolNow(next)
    setMode(next)
  }
  const [look, setLook] = useState<Look>(FIRST_LOOK)
  const [stamp, setStamp] = useState<Stamp | null>(null)
  const [selectedMark, setSelectedMark] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [encrypted, setEncrypted] = useState(false)
  const [closing, setClosing] = useState(false)
  const [password, setPassword] = useState('')
  const [needsPassword, setNeedsPassword] = useState(false)
  const [unlockError, setUnlockError] = useState<string | null>(null)
  const [unlocking, setUnlocking] = useState(false)
  const pendingFile = useRef<File | null>(null)
  const stage = useRef<StageHandle>(null)
  const latestPages = useRef(pages)
  latestPages.current = pages

  const selected = pages.find((page) => page.id === selectedId) ?? null
  const selectedIndex = selected ? pages.indexOf(selected) : -1
  const mark = (tool === 'select' && selected?.annotations.find((ann) => ann.id === selectedMark)) || null
  const redacting = pages.some(hasRedaction)
  const copies = readableCopies(pages)

  const loadFile = useCallback(
    async (files: File[], unlock?: string) => {
      const file = files.find((f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'))
      if (!file) {
        setError(
          L('That is not a PDF file. Choose one that ends in .pdf.', 'यह PDF फ़ाइल नहीं है। .pdf वाली फ़ाइल चुनें।'),
        )
        return
      }
      setError(null)
      setBusy(true)
      pendingFile.current = file
      try {
        const buf = new Uint8Array(await file.arrayBuffer())
        const { encrypted: locked } = await loadPdf(buf.slice())
        const loaded = await openPdf(buf, unlock)
        // With its password the file can be decrypted here, so what gets saved is readable.
        const opened =
          locked && unlock
            ? await import('../../lib/pdfUnlock').then((lock) => lock.unlockPdf(buf, unlock)).catch(() => null)
            : null
        sourceBytes.current = opened ?? buf
        setEncrypted(locked && !opened)
        setSaved(null)
        const next: PageState[] = Array.from({ length: loaded.numPages }, (_, i) => ({
          id: pageId(),
          sourceIndex: i,
          rotation: 0,
          annotations: [],
        }))
        setDoc(loaded)
        setOwnPages(loaded.numPages)
        setFileNumber((n) => n + 1)
        setHistory(startHistory(next))
        setSelectedId(next[0]?.id ?? null)
        setSelectedMark(null)
        setFileName(file.name)
        setNeedsPassword(false)
        setPassword('')
        setUnlockError(null)
      } catch (err) {
        if (isPdfPasswordError(err)) {
          setNeedsPassword(true)
          setEncrypted(true)
          // The box already asks for the password, so only a wrong one is an error.
          setError(
            err.kind === 'incorrect'
              ? L('That password is not right. Try again.', 'यह पासवर्ड सही नहीं है। फिर कोशिश करें।')
              : null,
          )
          return
        }
        console.warn('Could not open the PDF', err)
        setNeedsPassword(false)
        setError(
          isLoadFailure(err)
            ? L(
                'A part of the PDF editor could not be loaded. Check your connection and try again.',
                'PDF एडिटर का एक हिस्सा लोड नहीं हो सका। अपना इंटरनेट देखें और फिर कोशिश करें।',
              )
            : L(
                `“${file.name}” could not be read as a PDF. It may be damaged, cut short, or another kind of file.`,
                `“${file.name}” को PDF की तरह नहीं पढ़ा जा सका। फ़ाइल ख़राब या अधूरी हो सकती है, या किसी और तरह की।`,
              ),
        )
      } finally {
        setBusy(false)
      }
    },
    [L],
  )

  /** Takes the owner's limits off the file that is open. The marks stay where they are. */
  const unlockOpenFile = async () => {
    const source = sourceBytes.current
    if (!source || !password) return
    setUnlocking(true)
    setUnlockError(null)
    try {
      const { unlockPdf } = await import('../../lib/pdfUnlock')
      const opened = await unlockPdf(source, password)
      if (!opened) throw new Error('That password is wrong.')
      if (sourceBytes.current !== source) return
      sourceBytes.current = opened
      setEncrypted(false)
      setPassword('')
      setError(null)
    } catch (err) {
      setUnlockError(
        isLoadFailure(err)
          ? L(
              'A part of the PDF editor could not be loaded. Check your connection and try again.',
              'PDF एडिटर का एक हिस्सा लोड नहीं हो सका। अपना इंटरनेट देखें और फिर कोशिश करें।',
            )
          : L(
              'That is not the owner password of this file. Try again.',
              'यह इस फ़ाइल के मालिक का पासवर्ड नहीं है। फिर कोशिश करें।',
            ),
      )
    } finally {
      setUnlocking(false)
    }
  }

  useEffect(() => setSaved(null), [pages])
  /** The message about a link goes away once the link is right. */
  const linkError = useRef<string | null>(null)
  useEffect(() => {
    if (!linkError.current || brokenLink(pages)) return
    const old = linkError.current
    linkError.current = null
    setError((now) => (now === old ? null : now))
  }, [pages])
  useUnsavedWork(doc && !pagesUntouched(pages, ownPages) ? pages : null)
  useWarmEngine(warmPdfEngines)
  useHandoff((payload) => {
    if (payload.files?.length) void loadFile(payload.files)
  })
  useEffect(() => () => void destroyPdfJs(doc), [doc])

  // --- changes ---
  const change = useCallback((make: (pages: PageState[]) => PageState[], tag?: string) => {
    setHistory((before) => changePages(before, make(before.now), tag))
  }, [])
  const patchPage = (id: string, make: (page: PageState) => Partial<PageState>, tag?: string) =>
    change((list) => list.map((page) => (page.id === id ? { ...page, ...make(page) } : page)), tag)

  const addMarks = (marks: Annotation[], then?: 'select', choose = marks.at(-1)?.id, as?: string) => {
    if (!selected) return
    if (marks.length) {
      // Putting a comment down and writing it is one step to undo.
      const tag = marks[0].kind === 'note' ? `words-${marks[0].id}` : as
      patchPage(selected.id, (page) => ({ annotations: [...page.annotations, ...marks] }), tag)
    }
    if (then && choose) {
      setToolMode('select')
      setSelectedMark(choose)
    }
  }
  const changeMark = (ann: Annotation, tag?: string) => {
    if (!selected) return
    patchPage(
      selected.id,
      (page) => ({ annotations: page.annotations.map((old) => (old.id === ann.id ? ann : old)) }),
      tag,
    )
  }
  const fitText = (id: string, before: string, after: string, tag: string) =>
    change((list) => {
      const stale = (ann: Annotation) => ann.id === id && ann.kind === 'text' && ann.text === before
      if (!list.some((page) => page.annotations.some(stale))) return list
      return list.map((page) => ({
        ...page,
        annotations: page.annotations.map((ann) => (stale(ann) ? ({ ...ann, text: after } as Annotation) : ann)),
      }))
    }, tag)
  const removeMark = useCallback(
    (id: string) => {
      change((list) =>
        list.map((page) =>
          page.annotations.some((ann) => ann.id === id)
            ? { ...page, annotations: page.annotations.filter((ann) => ann.id !== id) }
            : page,
        ),
      )
      setSelectedMark(null)
    },
    [change],
  )

  // Text with every letter deleted cannot be seen or picked again, and an empty comment says nothing. They go once
  // they are let go of, with the same tag as the typing, so one undo brings the words back.
  const markId = mark?.id ?? null
  const markBefore = useRef(markId)
  useEffect(() => {
    const id = markBefore.current
    markBefore.current = markId
    if (!id || id === markId) return
    const blank = (ann: Annotation) => ann.id === id && (ann.kind === 'text' || ann.kind === 'note') && !ann.text.trim()
    change(
      (list) =>
        list.some((page) => page.annotations.some(blank))
          ? list.map((page) => ({ ...page, annotations: page.annotations.filter((ann) => !blank(ann)) }))
          : list,
      `words-${id}`,
    )
  }, [markId, change])

  const step = useCallback(
    (move: (history: History) => History) => {
      const after = move(history)
      if (after.now === history.now) return
      setHistory(after)
      setSelectedId(changedPage(history.now, after.now, selectedId))
    },
    [history, selectedId],
  )
  const undo = useCallback(() => step(undoChange), [step])
  const redo = useCallback(() => step(redoChange), [step])

  useEffect(() => {
    if (!doc || closing) return
    const onKey = (event: KeyboardEvent) => {
      if (isTyping(event.target) || document.querySelector('[role="dialog"]')) return
      const key = event.key.toLowerCase()
      if ((event.ctrlKey || event.metaKey) && !event.altKey && (key === 'z' || (key === 'y' && event.ctrlKey))) {
        event.preventDefault()
        if (key === 'y' || event.shiftKey) redo()
        else undo()
      } else if (markId && (event.key === 'Delete' || event.key === 'Backspace')) {
        event.preventDefault()
        removeMark(markId)
      } else if (markId && event.key === 'Escape') setSelectedMark(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [doc, closing, markId, undo, redo, removeMark])

  const setTool = (next: ToolMode) => {
    setToolMode(next)
    setSelectedMark(null)
  }
  const showPage = (id: string) => {
    if (id === selectedId) return
    setSelectedId(id)
    setSelectedMark(null)
  }

  // --- pages ---
  const placePage = (id: string, index: number) =>
    change((list) => {
      const from = list.findIndex((page) => page.id === id)
      const dest = Math.max(0, Math.min(index > from ? index - 1 : index, list.length - 1))
      if (from < 0 || dest === from) return list
      const next = [...list]
      const [page] = next.splice(from, 1)
      next.splice(dest, 0, page)
      return next
    })
  const removePage = (id: string) => {
    const index = pages.findIndex((page) => page.id === id)
    if (index < 0 || pages.length <= 1) return
    const next = pages.filter((page) => page.id !== id)
    change(() => next)
    if (selectedId === id) showPage(next[Math.max(0, index - 1)].id)
  }
  const duplicatePage = (id: string) =>
    change((list) =>
      list.flatMap((page) =>
        page.id === id
          ? [
              page,
              {
                ...page,
                id: pageId(),
                annotations: page.annotations.map((ann) => ({ ...ann, id: annotationId() })),
              },
            ]
          : [page],
      ),
    )
  const rotatePage = async (id: string) => {
    const page = pages.find((item) => item.id === id)
    if (!page || !doc) return
    const source = await doc.getPage(page.sourceIndex + 1)
    patchPage(id, (now) => {
      const { height } = source.getViewport({ scale: 1, rotation: (source.rotate + now.rotation) % 360 })
      return {
        rotation: ((now.rotation + 90) % 360) as Quarter,
        annotations: now.annotations.map((ann) => turnAnnotation(ann, height)),
      }
    })
  }

  /** The size of the page being worked on, as it is shown. */
  const shownSize = async () => {
    const page = await doc!.getPage(selected!.sourceIndex + 1)
    const { width, height } = page.getViewport({ scale: 1, rotation: (page.rotate + selected!.rotation) % 360 })
    return { w: width, h: height }
  }
  /** Puts new pages into the file and shows the first of them. Throws when that does not work. */
  const insertPages = async (items: NewPages[], index: number) => {
    const source = sourceBytes.current
    if (!source || busy) return
    setBusy(true)
    try {
      const { appendPages } = await import('../../lib/pdfInsert')
      const made = await appendPages(source, items)
      const opened = await openPdf(made.bytes)
      if (sourceBytes.current !== source) return void destroyPdfJs(opened)
      sourceBytes.current = made.bytes
      const first = opened.numPages - made.added
      const fresh = Array.from({ length: made.added }, (_, i): PageState => {
        return { id: pageId(), sourceIndex: first + i, rotation: 0, annotations: [] }
      })
      setDoc(opened)
      change((list) => [...list.slice(0, index), ...fresh, ...list.slice(index)])
      showPage(fresh[0].id)
      announce(
        made.added === 1
          ? L(`Added as page ${index + 1}`, `पेज ${index + 1} के रूप में जोड़ा गया`)
          : L(
              `Added as pages ${index + 1} to ${index + made.added}`,
              `पेज ${index + 1} से ${index + made.added} के रूप में जोड़े गए`,
            ),
      )
    } finally {
      setBusy(false)
    }
  }

  // --- words that came with the file ---
  const edited = useEditedPages(
    doc,
    fileNumber,
    () => sourceBytes.current,
    pages,
    (failed, problem) => {
      // Back to the last words that worked, so one page that cannot be changed does not block the file.
      setHistory((before) => ({
        ...before,
        now: before.now.map((page) => {
          if (!page.edits || !failed.has(page.edits)) return page
          const good = before.past.flat().findLast((old) => old.id === page.id && !(old.edits && failed.has(old.edits)))
          return { ...page, edits: good?.edits }
        }),
      }))
      console.warn('Could not change the words on a page', problem)
      setError(
        encrypted
          ? L(
              'The owner of this PDF has limited changes to it, so its words cannot be changed yet. Type the owner password above first.',
              'इस PDF के मालिक ने इसमें बदलाव पर रोक लगाई है, इसलिए इसके शब्द अभी नहीं बदले जा सकते। पहले ऊपर मालिक का पासवर्ड लिखें।',
            )
          : problem instanceof TextEditError
            ? textEditMessage(problem, L)
            : L('These words could not be changed.', 'ये शब्द नहीं बदले जा सके।'),
      )
    },
  )

  // --- pictures and signatures ---
  const placeInMiddle = (
    picture: { dataUrl: string; width: number; height: number },
    kind: 'signature' | 'initials' | 'image',
  ) => {
    const middle = stage.current?.middle()
    if (!middle) return
    const { w, h } = stampSize(kind, picture, middle.page)
    const spot = { x: Math.max(0, middle.at.x - w / 2), y: Math.max(0, middle.at.y - h / 2) }
    addMarks([{ id: annotationId(), kind: 'image', ...spot, w, h, dataUrl: picture.dataUrl }], 'select')
  }
  const placeStamp = () => {
    if (!stamp) return
    if (stamp.kind !== 'date') return placeInMiddle(stamp.picture, stamp.kind)
    const middle = stage.current?.middle()
    if (!middle) return
    addMarks(
      [
        {
          id: annotationId(),
          kind: 'text',
          x: Math.max(0, middle.at.x - look.textSize * 3),
          y: middle.at.y,
          text: stamp.text,
          size: look.textSize,
          color: look.textColour,
        },
      ],
      'select',
    )
  }
  const placePicture = async (files: File[]) => {
    const file = files.find((item) => item.type.startsWith('image/'))
    setError(null)
    try {
      if (!file) throw new Error('not a picture')
      placeInMiddle(await readPicture(file), 'image')
    } catch {
      setError(
        L(
          'This picture could not be opened. Try a JPG or PNG file.',
          'यह तस्वीर नहीं खुल सकी। JPG या PNG फ़ाइल आज़माएँ।',
        ),
      )
    }
  }
  usePasteFiles((files) => void placePicture(files), doc !== null && tool !== 'sign' && !adding && !closing)

  // --- saving ---
  const buildEdited = async (): Promise<{ file: File; redacted: boolean } | null> => {
    const source = sourceBytes.current
    if (!source || !doc || !pages.length || busy) return null
    setError(null)
    setSaved(null)
    if (encrypted) {
      setError(
        L(
          'The owner of this PDF has limited changes to it, so an edited copy cannot be saved yet. Type the owner password above to remove the limits.',
          'इस PDF के मालिक ने इसमें बदलाव पर रोक लगाई है, इसलिए बदली हुई कॉपी अभी सेव नहीं हो सकती। रोक हटाने के लिए ऊपर मालिक का पासवर्ड लिखें।',
        ),
      )
      return null
    }
    const broken = brokenLink(latestPages.current)
    if (broken) {
      const number = latestPages.current.indexOf(broken.page) + 1
      setSelectedId(broken.page.id)
      setToolMode('select')
      setSelectedMark(broken.link.id)
      linkError.current = broken.gone
        ? L(
            `A link on page ${number} opens a page that was deleted. Choose another page for it, or delete the link.`,
            `पेज ${number} का एक लिंक हटाए गए पेज पर जाता है। उसके लिए दूसरा पेज चुनें, या लिंक हटा दें।`,
          )
        : L(
            `A link on page ${number} has no working address yet. Type one, or delete the link.`,
            `पेज ${number} के एक लिंक में अभी सही पता नहीं है। पता लिखें, या लिंक हटा दें।`,
          )
      setError(linkError.current)
      return null
    }
    setBusy(true)
    let used = latestPages.current
    try {
      const { exportEditedPdf } = await import('../../lib/pdfRedact')
      let bytes = await exportEditedPdf(source, used, doc)
      // A black box drawn while the file was being made has to be in it too.
      while (sourceBytes.current === source && latestPages.current !== used) {
        used = latestPages.current
        bytes = await exportEditedPdf(source, used, doc)
      }
      if (sourceBytes.current !== source) return null
      const redacted = used.some(hasRedaction)
      const name = fileName.replace(/\.pdf$/i, '') + (redacted ? '-redacted.pdf' : '-edited.pdf')
      return { file: new File([bytes.slice().buffer as ArrayBuffer], name, { type: 'application/pdf' }), redacted }
    } catch (err) {
      if (sourceBytes.current !== source) return null
      if (isPageDrawError(err)) {
        const shown = used.flatMap((page, i) =>
          hasRedaction(page) && err.pages.includes(page.sourceIndex + 1) ? [i + 1] : [],
        )
        setError(pageProblemMessage(err.problem, shown, language))
      } else if (err instanceof TextEditError) setError(textEditMessage(err, L))
      else {
        console.warn('Could not save the PDF', err)
        const reason = err instanceof Error ? err.message : ''
        // The reasons given by the library and the drawing code are in English only.
        setError(
          reason && (language !== 'hi' || /[\u0900-\u097f]/.test(reason))
            ? reason
            : L(
                'The PDF could not be saved. Undo the last change and try again.',
                'PDF सेव नहीं हो सका। पिछला बदलाव वापस लें और फिर कोशिश करें।',
              ),
        )
      }
      return null
    } finally {
      setBusy(false)
    }
  }

  const download = async () => {
    const made = await buildEdited()
    if (!made || !(await downloadNamed(made.file, made.file.name))) return
    setSaved(
      made.redacted
        ? L(
            'Saved. Pages with black boxes are now pictures, so the words under the boxes are gone for good. Other pages keep their text.',
            'सेव हो गया। काले बॉक्स वाले पेज अब तस्वीर हैं, इसलिए बॉक्स के नीचे के शब्द हमेशा के लिए हट गए हैं। बाकी पेजों का टेक्स्ट वैसा ही है।',
          )
        : L('Saved.', 'सेव हो गया।'),
    )
  }

  /** What "Send to" and pipelines pass on: the edited file, never the untouched original behind it. */
  const filesToSend = async (): Promise<File[] | null> => {
    const source = sourceBytes.current
    if (!source) return []
    if (doc?.numPages === ownPages && pagesUntouched(pages, ownPages)) {
      return [new File([source.slice().buffer as ArrayBuffer], fileName, { type: 'application/pdf' })]
    }
    const made = await buildEdited()
    return made ? [made.file] : null
  }
  const sender = useRef(filesToSend)
  sender.current = filesToSend
  // One function for as long as the tool is open, so redrawing it does not replace a file already passed on.
  const prepareToSend = useCallback(() => sender.current(), [])

  const closeFile = () => {
    setClosing(false)
    setAdding(false)
    setDoc(null)
    setHistory(startHistory([]))
    setSelectedId(null)
    setSelectedMark(null)
    setStamp(null)
    setSaved(null)
    setError(null)
    setEncrypted(false)
    setNeedsPassword(false)
    setPassword('')
    setUnlockError(null)
    pendingFile.current = null
    sourceBytes.current = null
  }

  const original = useMemo(
    () => (doc && selected ? { doc, index: selected.sourceIndex } : null),
    [doc, selected?.sourceIndex], // eslint-disable-line react-hooks/exhaustive-deps
  )
  const title = L('PDF editor', 'PDF एडिटर')
  const lede = L(
    'Change the words in a PDF, write on it, sign it, black out parts, and put its pages in order.',
    'PDF के शब्द बदलें, उस पर लिखें, हस्ताक्षर करें, हिस्से काले करें, और पेजों का क्रम ठीक करें।',
  )

  if (!doc) {
    return (
      <ToolLayout title={title} lede={lede}>
        <section className="panel">
          <DropZone
            accept="application/pdf,.pdf"
            label={L('Drop a PDF or click to choose.', 'PDF यहाँ छोड़ें या चुनने के लिए दबाएँ।')}
            hint={L('A long file may take a moment to open.', 'लंबी फ़ाइल खुलने में थोड़ा समय लग सकता है।')}
            onFiles={(files) => void loadFile(files)}
          />
          <StatusText busy={busy && L('Opening…', 'खुल रहा है…')} />
          {needsPassword ? (
            <>
              <p className="banner warn">
                {L(
                  'This PDF is locked. Type its password to open it here. BitKit cannot find out a password you do not have.',
                  'यह PDF लॉक है। इसे यहाँ खोलने के लिए इसका पासवर्ड लिखें। जो पासवर्ड आपके पास नहीं है, उसे BitKit पता नहीं कर सकता।',
                )}
              </p>
              <PdfPassword
                value={password}
                onChange={setPassword}
                busy={busy}
                error={error}
                onUnlock={() => pendingFile.current && void loadFile([pendingFile.current], password)}
              />
            </>
          ) : (
            <ErrorText>{error}</ErrorText>
          )}
          <SendTo from="pdf" />
        </section>
      </ToolLayout>
    )
  }

  const source = selected && edited.sourceOf(selected)
  const tight =
    selected && [...(edited.spansOf(selected)?.values() ?? [])].some((span) => span.tight)
      ? L(
          'A changed line is longer than the room it had, so it may touch what comes after it.',
          'बदली हुई लाइन अपनी जगह से लंबी है, इसलिए वह आगे की चीज़ों को छू सकती है।',
        )
      : null

  return (
    <ToolLayout
      title={title}
      lede={lede}
      actions={
        <>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void download()}>
            {busy
              ? L('Working…', 'काम चल रहा है…')
              : redacting
                ? L('Download redacted PDF', 'काले बॉक्स वाला PDF डाउनलोड करें')
                : L('Download edited PDF', 'बदला हुआ PDF डाउनलोड करें')}
          </button>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => (hasUnsavedWork() ? setClosing(true) : closeFile())}
          >
            {L('Close file', 'फ़ाइल बंद करें')}
          </button>
        </>
      }
    >
      {closing ? (
        <Dialog title={L('Close this file?', 'यह फ़ाइल बंद करें?')} onClose={() => setClosing(false)}>
          <p>
            {L(
              'Your changes have not been downloaded yet. They will be gone if you close the file.',
              'आपके बदलाव अभी डाउनलोड नहीं हुए हैं। फ़ाइल बंद करने पर वे चले जाएँगे।',
            )}
          </p>
          <div className="dialog-actions">
            <button type="button" className="btn btn-primary" data-autofocus onClick={() => setClosing(false)}>
              {L('Keep editing', 'बदलाव जारी रखें')}
            </button>
            <button type="button" className="btn" onClick={closeFile}>
              {L('Close without saving', 'बिना सेव किए बंद करें')}
            </button>
          </div>
        </Dialog>
      ) : null}
      {adding && selected ? (
        <AddPages
          at={selectedIndex}
          count={pages.length}
          locked={encrypted}
          sizeOfPage={shownSize}
          onAdd={insertPages}
          onClose={() => setAdding(false)}
        />
      ) : null}
      {encrypted ? (
        <form
          className="banner warn pdf-unlock"
          onSubmit={(event) => {
            event.preventDefault()
            void unlockOpenFile()
          }}
        >
          <p>
            {L(
              'The owner of this PDF has limited changes to it. You can mark it here, but it can only be saved once you type the owner password.',
              'इस PDF के मालिक ने इसमें बदलाव पर रोक लगाई है। आप यहाँ निशान लगा सकते हैं, लेकिन सेव करने के लिए मालिक का पासवर्ड चाहिए।',
            )}
          </p>
          <label className="field">
            <span>{L('Owner password', 'मालिक का पासवर्ड')}</span>
            <input
              className="text-input"
              type="password"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </label>
          <button type="submit" className="btn" disabled={!password || unlocking}>
            {unlocking ? L('Removing…', 'हटाई जा रही है…') : L('Remove the limits', 'रोक हटाएँ')}
          </button>
          <ErrorText>{unlockError}</ErrorText>
        </form>
      ) : null}
      <ErrorText>{error}</ErrorText>
      {copies.length ? (
        <p className="banner warn" role="alert">
          {L(
            `Page ${copies.join(', ')} repeats a page you marked, but has no black boxes. Its words can still be read there. Mark it too, or delete it.`,
            `पेज ${copies.join(', ')} उसी पेज की कॉपी है जिस पर आपने निशान लगाया, लेकिन इस पर काले बॉक्स नहीं हैं। शब्द वहाँ अब भी पढ़े जा सकते हैं। इस पर भी बॉक्स बनाएँ, या इसे हटा दें।`,
          )}
        </p>
      ) : null}
      <div className="pdf-workspace-wrap">
        <p className="pdf-file-name">
          <bdi>{fileName}</bdi>
          <span className="muted">
            {L(`${pages.length} page${pages.length === 1 ? '' : 's'}`, `${pages.length} पेज`)}
          </span>
        </p>
        <StatusText>{saved}</StatusText>
        <div className="pdf-workspace">
          <PageList
            key={fileNumber}
            pages={pages}
            selectedId={selectedId}
            sourceOf={edited.sourceOf}
            onSelect={showPage}
            onPlace={placePage}
            onRemove={removePage}
            onRotate={(id) => void rotatePage(id)}
            onDuplicate={duplicatePage}
            onAdd={busy ? undefined : () => setAdding(true)}
          />

          {selected && source && original ? (
            <Stage
              ref={stage}
              page={selected}
              pages={pages}
              original={original}
              source={source}
              spans={edited.spansOf(selected)}
              tool={tool}
              look={look}
              stamp={stamp}
              selected={selectedMark}
              onSelect={setSelectedMark}
              onAdd={addMarks}
              onChange={changeMark}
              onRemove={removeMark}
              onFit={fitText}
              onWords={(unit, text) => {
                setError(null)
                patchPage(selected.id, (page) => {
                  const edits = withEdit(page.edits, unit, text)
                  return { edits: edits.length ? edits : undefined }
                })
              }}
              onFixedWords={() =>
                setError(
                  L(
                    'The file keeps this text in a way that cannot be changed here, such as inside a drawing or a form field. Cover it with Whiteout and add new text instead.',
                    'यह टेक्स्ट फ़ाइल में इस तरह रखा है कि यहाँ नहीं बदला जा सकता, जैसे किसी चित्र या फ़ॉर्म के अंदर। इसे सफ़ेद बॉक्स से ढकें और नया टेक्स्ट लिखें।',
                  ),
                )
              }
              bar={
                <>
                  <div className="pdf-bar-group" role="group" aria-label={L('Undo and redo', 'वापस और फिर से')}>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={!history.past.length}
                      title={L('Undo (Ctrl or Cmd + Z)', 'वापस लें (Ctrl या Cmd + Z)')}
                      aria-label={L('Undo', 'वापस लें')}
                      onClick={undo}
                    >
                      <Undo2 size={18} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={!history.future.length}
                      title={L('Redo (Shift + Ctrl or Cmd + Z)', 'फिर से करें (Shift + Ctrl या Cmd + Z)')}
                      aria-label={L('Redo', 'फिर से करें')}
                      onClick={redo}
                    >
                      <Redo2 size={18} aria-hidden="true" />
                    </button>
                  </div>
                  <div className="pdf-bar-group" role="group" aria-label={L('Go to page', 'पेज पर जाएँ')}>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={selectedIndex <= 0}
                      aria-label={L('Previous page', 'पिछला पेज')}
                      onClick={() => showPage(pages[selectedIndex - 1].id)}
                    >
                      <ChevronLeft size={18} aria-hidden="true" />
                    </button>
                    <span className="pdf-page-number" aria-live="polite">
                      <span className="visually-hidden">{L('Page', 'पेज')} </span>
                      {selectedIndex + 1} / {pages.length}
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={selectedIndex >= pages.length - 1}
                      aria-label={L('Next page', 'अगला पेज')}
                      onClick={() => showPage(pages[selectedIndex + 1].id)}
                    >
                      <ChevronRight size={18} aria-hidden="true" />
                    </button>
                  </div>
                </>
              }
              note={edited.pending ? L('Updating the page…', 'पेज बदला जा रहा है…') : tight}
            />
          ) : null}

          <ToolDock tool={tool} picker={<ToolPicker tool={tool} onTool={setTool} />}>
            {tool === 'select' ? (
              mark ? (
                <>
                  <MarkFields ann={mark} pages={pages} onChange={changeMark} />
                  <div className="row">
                    <button
                      type="button"
                      className="btn"
                      onClick={() => addMarks([{ ...moveMark(mark, 12, 12), id: annotationId() }], 'select')}
                    >
                      <Copy size={16} aria-hidden="true" /> {L('Duplicate', 'कॉपी बनाएँ')}
                    </button>
                    <button type="button" className="btn" onClick={() => removeMark(mark.id)}>
                      <Trash2 size={16} aria-hidden="true" /> {L('Delete', 'हटाएँ')}
                    </button>
                  </div>
                </>
              ) : (
                <p className="hint">
                  {L(
                    'Press a mark to choose it. Then drag it to move it, or drag a corner to change its size. Press text twice to write it again.',
                    'किसी निशान को चुनने के लिए उस पर दबाएँ। फिर उसे खींचकर खिसकाएँ, या कोना खींचकर आकार बदलें। टेक्स्ट को दोबारा लिखने के लिए दो बार दबाएँ।',
                  )}
                </p>
              )
            ) : null}
            <LookFields tool={tool} look={look} onLook={(part) => setLook((now) => ({ ...now, ...part }))} />
            {tool === 'edit' ? (
              <WordsPanel
                doc={doc}
                pages={pages}
                onReplace={(edits: Map<string, TextEdit[]>) => {
                  setError(null)
                  change((list) =>
                    list.map((page) => (edits.has(page.id) ? { ...page, edits: edits.get(page.id) } : page)),
                  )
                }}
              />
            ) : null}
            {tool === 'text' ? (
              <p className="hint">
                {L(
                  'Press the page where the text should go, in any language. Press text you added to change it.',
                  'पेज पर जहाँ टेक्स्ट चाहिए वहाँ दबाएँ और किसी भी भाषा में लिखें। जोड़े हुए टेक्स्ट को बदलने के लिए उस पर दबाएँ।',
                )}{' '}
                {touch
                  ? L('Enter starts a new line, Done finishes.', 'Enter से नई लाइन शुरू होती है, “हो गया” से काम पूरा।')
                  : L('Shift and Enter starts a new line.', 'नई लाइन के लिए Shift और Enter दबाएँ।')}
              </p>
            ) : null}
            {tool === 'sign' ? <SignPanel stamp={stamp} onStamp={setStamp} onPlace={placeStamp} /> : null}
            {tool === 'image' ? (
              <DropZone
                compact
                accept="image/*"
                label={L('Choose a picture, or paste one', 'तस्वीर चुनें या पेस्ट करें')}
                hint={L(
                  'It lands in the middle of the page. Then move it.',
                  'यह पेज के बीच में आएगी। फिर उसे खिसकाएँ।',
                )}
                onFiles={(files) => void placePicture(files)}
              />
            ) : null}
            {tool === 'underline' || tool === 'strike' ? (
              <p className="hint">
                {L(
                  'Drag across the words. The line follows them by itself.',
                  'शब्दों पर खींचें। लाइन अपने आप उनके साथ चलती है।',
                )}
              </p>
            ) : null}
            {tool === 'line' || tool === 'arrow' || tool === 'box' || tool === 'oval' ? (
              <p className="hint">
                {L('Drag on the page to draw it.', 'बनाने के लिए पेज पर खींचें।')}{' '}
                {touch
                  ? null
                  : tool === 'line' || tool === 'arrow'
                    ? L('Hold Shift for a straight line.', 'सीधी लाइन के लिए Shift दबाए रखें।')
                    : L('Hold Shift for equal sides.', 'बराबर किनारों के लिए Shift दबाए रखें।')}
              </p>
            ) : null}
            {tool === 'link' ? (
              <p className="hint">
                {L(
                  'Drag over the words or picture that should open something. Then type a web address, or choose a page.',
                  'जिन शब्दों या तस्वीर से कुछ खुलना चाहिए, उन पर खींचें। फिर वेब पता लिखें या पेज चुनें।',
                )}
              </p>
            ) : null}
            {tool === 'note' ? (
              <p className="hint">
                {L(
                  'Press the page where the comment belongs, then type it. Readers press its sign to read it.',
                  'पेज पर जहाँ टिप्पणी चाहिए वहाँ दबाएँ, फिर उसे लिखें। पढ़ने वाले उसका निशान दबाकर उसे पढ़ते हैं।',
                )}
              </p>
            ) : null}
            {tool === 'whiteout' ? (
              <p className="hint">
                {L(
                  'Drag over content to cover it with a white block. The words stay in the file and can still be copied. To remove them for good, use Redact.',
                  'किसी हिस्से को सफ़ेद बॉक्स से ढकने के लिए उस पर खींचें। शब्द फ़ाइल में रहते हैं और कॉपी किए जा सकते हैं। हमेशा के लिए हटाने को "काला बॉक्स" चुनें।',
                )}
              </p>
            ) : null}
            {tool === 'redact' ? (
              <>
                <p className="hint">
                  {L(
                    'Drag over what should go. Pages with a black box are saved as a picture, so the words under it are really gone. Other pages keep their text.',
                    'जो हटाना है, उस पर खींचें। काले बॉक्स वाले पेज तस्वीर बनकर सेव होते हैं, इसलिए नीचे के शब्द सच में हट जाते हैं। बाकी पेजों का टेक्स्ट बना रहता है।',
                  )}
                </p>
                <RedactSearch
                  pages={pages}
                  sourceOf={edited.sourceOf}
                  waiting={edited.pending}
                  onShow={showPage}
                  onMark={(boxes: Map<string, RedactAnnotation[]>) =>
                    change((list) =>
                      list.map((page) => {
                        const added = boxes.get(page.id)
                        return added ? { ...page, annotations: [...page.annotations, ...added] } : page
                      }),
                    )
                  }
                />
              </>
            ) : null}
            <button
              type="button"
              className="btn-ghost pdf-clear"
              disabled={!selected || (!selected.annotations.length && !selected.edits?.length)}
              onClick={() => {
                if (!selected) return
                patchPage(selected.id, () => ({ annotations: [], edits: undefined }))
                setSelectedMark(null)
              }}
            >
              {L('Clear all changes on this page', 'इस पेज के सारे बदलाव हटाएँ')}
            </button>
          </ToolDock>
        </div>
      </div>
      <SendTo from="pdf" files={SENDS_PDF} prepare={prepareToSend} />
    </ToolLayout>
  )
}
