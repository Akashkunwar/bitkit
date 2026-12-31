import {
  lazy,
  Suspense,
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'
import { Camera, FolderOpen, FolderPlus, UploadCloud } from 'lucide-react'
import { announce } from '../lib/announce'
import { imageFormatHint } from '../lib/image/formatHint'
import { useI18n } from '../lib/i18n'
import { splitLanguage } from '../lib/localePath'
import { canPickFolder, droppedFiles, fromFolderInput, hasFolder } from '../lib/droppedFolder'
import { withType } from '../lib/fileType'
import { picturesFromClipboard } from '../lib/clipboard'
import { acceptsFile, registerDropTarget } from '../lib/pageDrop'
import { sampleKindFor, type SampleKind } from '../lib/sampleKinds'
import { useTouchWords } from '../lib/touchWords'
import { useTouch } from '../lib/useMedia'
import { ErrorText } from './ErrorText'

const CameraDialog = lazy(() => import('./CameraDialog'))

type Props = {
  accept?: string
  multiple?: boolean
  label?: string
  hint?: string
  onFiles: (files: File[]) => void
  /** A single-row variant for adding more files once some are loaded. */
  compact?: boolean
  /** Button text; defaults to "Choose file" / "Choose files". */
  buttonLabel?: string
  /** More buttons beside "Choose file". */
  actions?: ReactNode
  children?: ReactNode
  /**
   * What "Try with a sample" loads. Picked from `accept` when left out; false
   * removes the button, for boxes where an example makes no sense.
   */
  sample?: SampleKind | false
  /**
   * "Take photo" is offered on phones wherever a picture is accepted. True
   * offers a laptop's camera as well; false never offers it.
   */
  camera?: boolean
  /** Whole folders too, dropped or chosen. `pathOf` from droppedFolder.ts tells where each file was. */
  folders?: boolean
}

/** The address a file was last added at. A visitor who has a file of their own needs no example. */
let filledAt: string | null = null

/**
 * Drag-and-drop target with a file picker fallback.
 *
 * The whole zone is a drop target; the button is the keyboard and touch path.
 * A drag leaving a child element fires dragleave on the zone too, so the
 * active state is tracked with a depth counter rather than a boolean.
 */
export function DropZone({
  accept = 'image/*',
  multiple,
  label,
  hint,
  onFiles,
  compact,
  buttonLabel,
  actions,
  children,
  sample,
  camera,
  folders,
}: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { pathname } = useLocation()
  const touch = useTouch()
  const words = useTouchWords()
  const titleId = useId()
  const zoneRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const depth = useRef(0)
  const [active, setActive] = useState(false)
  const [formatNote, setFormatNote] = useState<string | null>(null)
  const [filled, setFilled] = useState(() => filledAt === pathname)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [webcam, setWebcam] = useState(false)
  const [making, setMaking] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)

  const take = (list: FileList | File[] | null) => {
    const files = list ? [...list].map(withType) : []
    if (!files.length) return
    // A tool that asks for GIFs reads every frame of them.
    const gifs = accept.includes('gif')
    const notes = files
      .filter((file) => !gifs || file.type !== 'image/gif')
      .map((file) => imageFormatHint(file, language))
    setFormatNote(notes.find(Boolean) ?? null)
    setProblem(null)
    filledAt = pathname
    setFilled(true)
    announce(
      files.length === 1
        ? L(`Added ${files[0].name}`, `${files[0].name} जोड़ी गई`)
        : L(`Added ${files.length} files`, `${files.length} फ़ाइलें जोड़ी गईं`),
    )
    onFiles(files)
  }

  const takeFolder = async (reading: File[] | Promise<File[]>) => {
    setProblem(null)
    try {
      const files = await reading
      if (files.length) take(files)
      else setProblem(L('That folder has no files in it.', 'इस फ़ोल्डर में कोई फ़ाइल नहीं है।'))
    } catch {
      setProblem(
        L(
          'The browser could not read that folder. Choose its files instead.',
          'ब्राउज़र यह फ़ोल्डर नहीं पढ़ सका। इसकी फ़ाइलें चुनें।',
        ),
      )
    }
  }
  const takeFolders = (transfer: DataTransfer) => {
    if (!folders || !hasFolder(transfer)) return false
    void takeFolder(droppedFiles(transfer))
    return true
  }

  // A drop that misses the box still lands here, by way of src/app/PageDrop.tsx.
  const latest = useRef(take)
  latest.current = take
  const latestFolders = useRef(takeFolders)
  latestFolders.current = takeFolders
  useEffect(
    () =>
      registerDropTarget({
        element: () => zoneRef.current,
        accept,
        take: (files) => latest.current(files),
        takeFolders: (transfer) => latestFolders.current(transfer),
      }),
    [accept],
  )

  // Leaving the tool empties it, so the example is worth offering again.
  useEffect(
    () => () => {
      if (splitLanguage(window.location.pathname).path !== pathname && filledAt === pathname) filledAt = null
    },
    [pathname],
  )

  const pictures = /image\/(\*|jpeg|png)/.test(accept)
  useEffect(() => {
    if (!camera || touch) return undefined
    let live = true
    void navigator.mediaDevices
      ?.enumerateDevices()
      .then((devices) => live && setWebcam(devices.some((device) => device.kind === 'videoinput')))
      .catch(() => undefined)
    return () => {
      live = false
    }
  }, [camera, touch])
  const offersCamera = pictures && camera !== false && (touch || webcam)

  // A small box is usually there to add more, next to something already open.
  const kind = sample === undefined ? (compact ? null : sampleKindFor(accept)) : sample || null
  const trySample = async () => {
    if (!kind || making) return
    setMaking(true)
    setProblem(null)
    try {
      const { makeSample } = await import('../lib/samples')
      take(await makeSample(kind, !!multiple))
    } catch {
      setProblem(
        L(
          'This browser could not make the sample. Choose a file instead.',
          'यह ब्राउज़र नमूना नहीं बना सका। अपनी फ़ाइल चुनें।',
        ),
      )
    } finally {
      setMaking(false)
    }
  }

  const pasteCopied = async () => {
    setProblem(null)
    try {
      const files = await picturesFromClipboard()
      if (files.length) take(files)
      else setProblem(L('No picture is copied yet. Copy one first.', 'अभी कोई तस्वीर कॉपी नहीं है। पहले एक कॉपी करें।'))
    } catch {
      setProblem(
        L(
          'The browser did not let this page read what you copied. Choose the photo instead.',
          'ब्राउज़र ने कॉपी की हुई चीज़ पढ़ने नहीं दी। फ़ोटो चुन लें।',
        ),
      )
    }
  }

  const onDrop = (event: DragEvent) => {
    depth.current = 0
    setActive(false)
    if (takeFolders(event.dataTransfer)) {
      event.preventDefault()
      return
    }
    const files = [...event.dataTransfer.files]
    // PageDrop knows what to do with a file this box cannot read, and tells the visitor.
    if (files.some((file) => !acceptsFile(accept, file))) return
    event.preventDefault()
    take(files)
  }

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    take(event.target.files)
    event.target.value = ''
  }

  const touchTitle =
    accept.startsWith('image/') && !accept.includes('pdf')
      ? multiple
        ? L('Choose photos', 'फ़ोटो चुनें')
        : L('Choose a photo', 'फ़ोटो चुनें')
      : multiple
        ? L('Choose files from this phone or tablet', 'इस फ़ोन या टैबलेट से फ़ाइलें चुनें')
        : L('Choose a file from this phone or tablet', 'इस फ़ोन या टैबलेट से फ़ाइल चुनें')
  const title = label
    ? words(label)
    : touch
      ? touchTitle
      : multiple
        ? L('Drop files here, or paste.', 'फ़ाइलें यहाँ छोड़ें या पेस्ट करें।')
        : L('Drop a file here, or paste.', 'फ़ाइल यहाँ छोड़ें या पेस्ट करें।')

  return (
    <div
      ref={zoneRef}
      className={compact ? 'dropzone dropzone-compact' : 'dropzone'}
      data-active={active}
      onDragEnter={(event) => {
        event.preventDefault()
        depth.current += 1
        setActive(true)
      }}
      onDragOver={(event) => {
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
      }}
      onDragLeave={() => {
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setActive(false)
      }}
      onDrop={onDrop}
    >
      <span className="dropzone-icon" aria-hidden="true">
        <UploadCloud size={compact ? 18 : 22} />
      </span>
      <div className="dropzone-words">
        <p className="dropzone-title" id={titleId}>
          {title}
        </p>
        {hint && words(hint) ? <p className="hint">{words(hint)}</p> : null}
        {formatNote ? (
          <p className="banner" role="status">
            {formatNote}
          </p>
        ) : null}
        <ErrorText>{problem}</ErrorText>
      </div>
      <div className="dropzone-actions">
        <button
          type="button"
          className="btn btn-primary"
          aria-describedby={titleId}
          onClick={() => inputRef.current?.click()}
        >
          <FolderOpen size={16} aria-hidden="true" />
          {buttonLabel ?? (multiple ? L('Choose files', 'फ़ाइलें चुनें') : L('Choose file', 'फ़ाइल चुनें'))}
        </button>
        {offersCamera ? (
          <button
            type="button"
            className="btn"
            onClick={() => (touch ? cameraRef.current?.click() : setCameraOpen(true))}
          >
            <Camera size={16} aria-hidden="true" />
            {L('Take photo', 'फ़ोटो लें')}
          </button>
        ) : null}
        {folders && canPickFolder() ? (
          <button type="button" className="btn" onClick={() => folderRef.current?.click()}>
            <FolderPlus size={16} aria-hidden="true" />
            {L('Choose a folder', 'फ़ोल्डर चुनें')}
          </button>
        ) : null}
        {actions}
        {touch && pictures && !compact && navigator.clipboard && 'read' in navigator.clipboard ? (
          <button type="button" className="btn-ghost dropzone-sample" onClick={() => void pasteCopied()}>
            {L('Paste', 'पेस्ट करें')}
          </button>
        ) : null}
        {kind && !filled ? (
          <button
            type="button"
            className="btn-ghost dropzone-sample"
            disabled={making}
            onClick={() => void trySample()}
          >
            {making ? L('Making a sample…', 'नमूना बन रहा है…') : L('Try with a sample', 'नमूने से आज़माएँ')}
          </button>
        ) : null}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        multiple={multiple}
        hidden
        aria-label={label ?? L('Choose a file', 'फ़ाइल चुनें')}
        onChange={onChange}
      />
      {folders ? (
        <input
          ref={(input) => {
            folderRef.current = input
            input?.setAttribute('webkitdirectory', '')
          }}
          type="file"
          multiple
          hidden
          aria-label={L('Choose a folder', 'फ़ोल्डर चुनें')}
          onChange={(event) => {
            const files = fromFolderInput(event.target.files!)
            event.target.value = ''
            void takeFolder(files)
          }}
        />
      ) : null}
      {offersCamera && touch ? (
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          aria-label={L('Take photo', 'फ़ोटो लें')}
          onChange={onChange}
        />
      ) : null}
      {cameraOpen ? (
        <Suspense fallback={null}>
          <CameraDialog
            onClose={() => setCameraOpen(false)}
            onPhoto={(file) => {
              setCameraOpen(false)
              take([file])
            }}
          />
        </Suspense>
      ) : null}
      {children}
    </div>
  )
}
