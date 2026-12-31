import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CopyImageButton } from '../../components/CopyImageButton'
import { DownloadButton } from '../../components/DownloadButton'
import { DropZone } from '../../components/DropZone'
import { ErrorText } from '../../components/ErrorText'
import { JobProgress } from '../../components/JobProgress'
import { SendTo } from '../../components/SendTo'
import { StatusText } from '../../components/StatusText'
import { triggerDownload } from '../../lib/download'
import { readMetadata, stripMetadata, type Keep, type MetadataResult } from '../../lib/exif'
import { applyFilenamePattern, mimeToExt } from '../../lib/format'
import { isHeicLike } from '../../lib/image/formatHint'
import { useI18n } from '../../lib/i18n'
import { chosenNotes } from '../../lib/photoNotes'
import { usePasteFiles } from '../../lib/usePasteFiles'
import { useRemoval } from '../../lib/useRemoval'
import { zipStore } from '../../lib/zip'
import { CredentialsPart, LocationStatus, NotesPart, PhotoPreview, TagList } from './LocationStatus'
import { stripFailureText, stripSuccessText, type Say } from './stripText'
import './photoTags.css'

type Photo = { id: string; file: File; meta?: MetadataResult; broken?: boolean; failed?: string }

const cleanName = (file: File, clean: Blob) =>
  applyFilenamePattern('{original}-stripped', { original: file.name, ext: mimeToExt(clean.type || file.type) })

const KEEPABLE: { key: keyof Keep; label: [string, string] }[] = [
  { key: 'credit', label: ['Who made it, and the copyright', 'बनाने वाले का नाम और कॉपीराइट'] },
  { key: 'words', label: ['Title, caption and keywords', 'शीर्षक, कैप्शन और कीवर्ड'] },
  { key: 'ai', label: ['The note that AI was used', 'AI के इस्तेमाल वाला नोट'] },
  { key: 'credentials', label: ['Content Credentials (the signed history)', 'Content Credentials (साइन किया इतिहास)'] },
]

const canKeep = (meta: MetadataResult, key: keyof Keep) =>
  key === 'credentials' ? !!meta.credentials : Object.keys(chosenNotes(meta.notes, { [key]: true })).length > 0

/** What a row says about its photo at a glance. */
function Verdict({ photo, L }: { photo: Photo; L: Say }) {
  const { meta, broken } = photo
  if (broken) return <span className="tag-verdict status-bad">{L('Could not be read', 'पढ़ी नहीं जा सकी')}</span>
  if (!meta) return <span className="tag-verdict">{L('Reading…', 'पढ़ी जा रही है…')}</span>
  return (
    <span className={`tag-verdict ${meta.gpsState === 'none' ? 'status-ok' : 'status-bad'}`}>
      {meta.gpsState === 'found'
        ? L('Has a location', 'लोकेशन है')
        : meta.gpsState === 'unknown'
          ? L('May have a location', 'लोकेशन हो सकती है')
          : L('No location', 'लोकेशन नहीं')}
      {meta.ai ? L(' · AI', ' · AI') : ''}
    </span>
  )
}

type Props = {
  tool: 'exif' | 'strip'
  /** Photos that came from another tool. */
  sent: File[]
  /** Draws the button for a whole folder, given what makes one clean copy. */
  folder?: (clean: (file: File) => Promise<{ name: string; blob: Blob }>) => ReactNode
}

/** The body of Image metadata and of Strip metadata: many photos, what is in them, and clean copies. */
export function PhotoTags({ tool, sent, folder }: Props) {
  const { language } = useI18n()
  const L: Say = (en, hi) => (language === 'hi' ? hi : en)
  const takeOut = useRemoval()
  const [photos, setPhotos] = useState<Photo[]>([])
  const [openId, setOpenId] = useState<string | null>(null)
  const [keep, setKeep] = useState<Keep>({})
  const [job, setJob] = useState<{ done: number; total: number; name: string } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [note, setNote] = useState<string | null>(null)
  const [clean, setClean] = useState<File[]>([])
  const stopped = useRef(false)

  const forget = () => {
    setClean([])
    setNote(null)
    setError(null)
  }

  const add = async (files: File[]) => {
    const pictures = files.filter(
      (file) => file.type.startsWith('image/') || isHeicLike(file) || /\.jxl$/i.test(file.name),
    )
    if (!pictures.length) return
    const fresh: Photo[] = pictures.map((file) => ({ id: crypto.randomUUID(), file }))
    setPhotos((list) => [...list, ...fresh])
    setOpenId(fresh[0].id)
    forget()
    // One after another: a hundred photos opened at once would not fit in a phone's memory.
    for (const { id, file } of fresh) {
      const found = await readMetadata(file).then(
        (meta) => ({ meta }),
        () => ({ broken: true }),
      )
      setPhotos((list) => list.map((photo) => (photo.id === id ? { ...photo, ...found } : photo)))
    }
  }

  const latest = useRef(add)
  latest.current = add
  useEffect(() => {
    if (sent.length) void latest.current(sent)
  }, [sent])
  usePasteFiles((files) => void add(files))

  const open = photos.find((photo) => photo.id === openId) ?? photos[0]
  const read = photos.filter((photo) => photo.meta)
  const placed = read.filter((photo) => photo.meta!.gpsState === 'found').length
  const unsure =
    read.filter((photo) => photo.meta!.gpsState === 'unknown').length + photos.filter((p) => p.broken).length
  const reading = photos.length - read.length - photos.filter((photo) => photo.broken).length
  const choices = KEEPABLE.filter(({ key }) => read.some((photo) => canKeep(photo.meta!, key)))
  const files = useMemo(() => photos.map((photo) => photo.file), [photos])

  const run = async () => {
    stopped.current = false
    forget()
    setPhotos((list) => list.map((photo) => ({ ...photo, failed: undefined })))
    const made: File[] = []
    let last = ''
    let failures = 0
    try {
      for (const [i, { id, file }] of photos.entries()) {
        if (stopped.current) break
        setJob({ done: i, total: photos.length, name: file.name })
        try {
          const result = await stripMetadata(file, keep)
          made.push(new File([result.blob], cleanName(file, result.blob), { type: result.blob.type }))
          last = stripSuccessText(result, L)
        } catch (err) {
          failures += 1
          last = stripFailureText(err, L)
          const failed = last
          setPhotos((list) => list.map((photo) => (photo.id === id ? { ...photo, failed } : photo)))
        }
      }
      if (stopped.current) {
        setNote(L('Stopped. Nothing was saved.', 'रोक दिया गया। कुछ सेव नहीं हुआ।'))
        return
      }
      if (photos.length === 1) {
        if (failures) setError(last)
        else setNote(last)
      } else {
        if (failures) {
          setError(
            L(
              `${failures} of ${photos.length} could not be cleaned and ${failures === 1 ? 'is' : 'are'} not in the ZIP. The list says why.`,
              `${photos.length} में से ${failures} साफ़ नहीं हो सकीं और ZIP में नहीं हैं। वजह सूची में है।`,
            ),
          )
        }
        if (made.length) {
          setNote(
            L(
              `${made.length} clean ${made.length === 1 ? 'copy' : 'copies'} in one ZIP.`,
              `एक ZIP में ${made.length} साफ़ कॉपी।`,
            ),
          )
        }
      }
      setClean(made)
      if (!made.length) return
      if (photos.length === 1) triggerDownload(made[0], made[0].name)
      else {
        setJob({ done: photos.length, total: photos.length, name: '' })
        const entries = await Promise.all(
          made.map(async (file) => ({ name: file.name, data: new Uint8Array(await file.arrayBuffer()) })),
        )
        const zip = new Blob([zipStore(entries).slice().buffer as ArrayBuffer], { type: 'application/zip' })
        triggerDownload(zip, 'photos-without-tags.zip')
      }
    } catch {
      setError(
        L(
          'There was not enough memory for all of them. Try fewer photos at once.',
          'सबके लिए मेमोरी कम पड़ गई। एक बार में कम फ़ोटो लें।',
        ),
      )
    } finally {
      setJob(null)
    }
  }

  const remove = (photo: Photo) => {
    takeOut(
      photos,
      setPhotos,
      photos.filter((other) => other.id !== photo.id),
      { name: photo.file.name },
    )
    forget()
  }

  const many = photos.length > 1

  return (
    <>
      <DropZone
        multiple
        accept="image/*,.jxl"
        onFiles={(next) => void add(next)}
        compact={photos.length > 0}
        label={
          photos.length
            ? L('Add more photos', 'और फ़ोटो जोड़ें')
            : tool === 'strip'
              ? L('Drop photos to clean', 'साफ़ करने के लिए फ़ोटो डालें')
              : L('Drop photos to see their tags', 'टैग देखने के लिए फ़ोटो डालें')
        }
        hint={
          photos.length
            ? undefined
            : L(
                'One or many. Reads JPEG, PNG, WebP, HEIC, AVIF, JPEG XL and TIFF.',
                'एक या कई। JPEG, PNG, WebP, HEIC, AVIF, JPEG XL और TIFF पढ़ता है।',
              )
        }
      />

      {many ? (
        <section className="panel tag-list-panel">
          <div className="toolbar">
            <p className={placed || unsure ? 'status-bad' : reading ? '' : 'status-ok'} role="status">
              {reading
                ? L(
                    `Reading ${photos.length - reading + 1} of ${photos.length}…`,
                    `${photos.length} में से ${photos.length - reading + 1} पढ़ी जा रही है…`,
                  )
                : placed
                  ? L(
                      `${placed} of ${photos.length} hold a location.`,
                      `${photos.length} में से ${placed} में लोकेशन है।`,
                    )
                  : unsure
                    ? ''
                    : L('No location in any of them.', 'किसी में लोकेशन नहीं है।')}
              {!reading && unsure
                ? L(` ${unsure} could not be checked fully.`, ` ${unsure} की पूरी जाँच नहीं हो सकी।`)
                : ''}
            </p>
            <button
              type="button"
              className="btn btn-sm btn-danger"
              disabled={!!job}
              onClick={() => {
                takeOut(photos, setPhotos, [])
                forget()
              }}
            >
              {L('Clear', 'सब हटाएँ')}
            </button>
          </div>
          <ul className="tag-files">
            {photos.map((photo) => (
              <li key={photo.id}>
                <button
                  type="button"
                  className="tag-file"
                  aria-pressed={photo.id === open?.id}
                  onClick={() => setOpenId(photo.id)}
                >
                  <span className="tag-file-name">{photo.file.name}</span>
                  <Verdict photo={photo} L={L} />
                </button>
                <button
                  type="button"
                  className="icon-btn"
                  disabled={!!job}
                  aria-label={L(`Remove ${photo.file.name}`, `${photo.file.name} हटाएँ`)}
                  onClick={() => remove(photo)}
                >
                  <X size={16} aria-hidden="true" />
                </button>
                {photo.failed ? <ErrorText>{photo.failed}</ErrorText> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className="split">
        <section className="panel">
          {open ? (
            <PhotoPreview file={open.file} L={L} />
          ) : (
            <p className="muted">{L('No photo yet.', 'अभी कोई फ़ोटो नहीं।')}</p>
          )}
          {open?.meta ? (
            <div className="tag-facts">
              <LocationStatus meta={open.meta} L={L} />
              <NotesPart meta={open.meta} L={L} />
              <CredentialsPart meta={open.meta} L={L} />
              <TagList key={open.id} meta={open.meta} open={tool === 'exif'} L={L} />
            </div>
          ) : open?.broken ? (
            <ErrorText>{L('Could not read that picture.', 'यह तस्वीर नहीं पढ़ी जा सकी।')}</ErrorText>
          ) : null}
        </section>

        <aside className="panel tag-actions">
          {open ? (
            <>
              {choices.length ? (
                <fieldset className="tag-keep">
                  <legend>{L('Keep in the clean copy', 'साफ़ कॉपी में रखें')}</legend>
                  {choices.map(({ key, label }) => (
                    <label key={key} className="row">
                      <input
                        type="checkbox"
                        checked={!!keep[key]}
                        disabled={!!job}
                        onChange={(event) => {
                          setKeep({ ...keep, [key]: event.target.checked })
                          forget()
                        }}
                      />
                      {L(...label)}
                    </label>
                  ))}
                  <p className="hint">
                    {L('The location and all other tags go either way.', 'लोकेशन और बाकी सभी टैग हर हाल में हटते हैं।')}
                  </p>
                </fieldset>
              ) : null}
              <DownloadButton
                label={
                  many
                    ? L(`Download ${photos.length} clean copies (ZIP)`, `${photos.length} साफ़ कॉपी डाउनलोड करें (ZIP)`)
                    : L('Download a clean copy', 'साफ़ कॉपी डाउनलोड करें')
                }
                disabled={!!job || reading > 0}
                onClick={() => void run()}
              />
              {many ? null : (
                <CopyImageButton disabled={!!job} image={async () => (await stripMetadata(open.file, keep)).blob} />
              )}
              {job ? (
                <JobProgress
                  label={L(
                    `Cleaning ${Math.min(job.done + 1, job.total)} of ${job.total}`,
                    `${job.total} में से ${Math.min(job.done + 1, job.total)} साफ़ हो रही है`,
                  )}
                  value={job.done / job.total}
                  onStop={() => {
                    stopped.current = true
                  }}
                />
              ) : null}
              {error ? <ErrorText>{error}</ErrorText> : null}
              <StatusText>{note}</StatusText>
              {open.meta && !many ? (
                <p className="hint">
                  {open.meta.stripKind === 'reencode'
                    ? L(
                        'A clean copy of this file has to be a new PNG.',
                        'इस फ़ाइल की साफ़ कॉपी नई PNG के रूप में ही बन सकती है।',
                      )
                    : L(
                        'The clean copy keeps the picture and its format exactly as they are.',
                        'साफ़ कॉपी में तस्वीर और उसका फ़ॉर्मैट बिल्कुल वैसे ही रहते हैं।',
                      )}
                </p>
              ) : null}
            </>
          ) : (
            <p className="hint">
              {L(
                'Phone photos often hold the place, the time and the phone model.',
                'फ़ोन की फ़ोटो में अक्सर जगह, समय और फ़ोन का मॉडल होता है।',
              )}
            </p>
          )}
          {folder?.(async (file) => {
            const { blob } = await stripMetadata(file, keep)
            return { name: cleanName(file, blob), blob }
          })}
          <SendTo from={tool} share={clean.length > 0} files={clean.length ? clean : files} />
        </aside>
      </div>
    </>
  )
}
