import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Camera, Check, Copy, Radio, Share2, X } from 'lucide-react'
import { ErrorText } from '../../components/ErrorText'
import { CaptureError, openCapture } from '../../lib/capture'
import { canGoLive, goLive, liveHash, type Live, type Session } from '../../lib/games/liveLink'
import { useI18n } from '../../lib/i18n'
import { decodeQrFromCanvas, loadQrReader } from '../../lib/qrDecode'
import { canShare, shareOut } from '../../lib/share'
import { copyText } from '../../lib/useCopied'
import { QrImage } from './QrImage'
import { gameAddress, type BoardTable, type Side } from './boardTable'

type Stage = 'off' | 'making' | 'host' | 'guest' | 'open' | 'ended' | 'failed'

/** What goes over the connection: the game as a link holds it, and which side the sender plays. */
type Message = { hash: string; seat: Side }

function readMessage(text: string): Message | null {
  try {
    const { hash, seat } = JSON.parse(text) as Partial<Message>
    return typeof hash === 'string' && (seat === 0 || seat === 1) ? { hash, seat } : null
  } catch {
    return null
  }
}

/** The game and how far it is, so that each position goes over once. */
const spot = (hash: string) => hash.replace(/^.*?=/, '')

/**
 * Two phones or computers on the same Wi-Fi, playing the game by link without
 * the links: once joined, each move goes straight across. If the connection
 * drops, the same game carries on by link.
 */
export function LivePanel({ table, onJoined }: { table: BoardTable; onJoined: (joined: boolean) => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const { link } = table
  const fieldId = useId()
  const [stage, setStage] = useState<Stage>('off')
  const [code, setCode] = useState('')
  const [answer, setAnswer] = useState('')
  const [wrong, setWrong] = useState(false)
  const [joining, setJoining] = useState(false)
  const [scan, setScan] = useState(false)
  const [copied, setCopied] = useState(false)
  const live = useRef<Live | null>(null)
  const swapped = useRef('')
  /** A game just received that the board does not show yet. Until it does, what is on the board is out of date. */
  const taking = useRef('')
  const latest = useRef(link)
  latest.current = link

  const leave = useCallback(() => {
    const now = live.current
    live.current = null
    now?.close()
  }, [])
  useEffect(() => {
    // Closing the page runs no cleanup, and the friend would go on seeing "Connected" for a while.
    const away = () => live.current?.close()
    window.addEventListener('pagehide', away)
    return () => {
      window.removeEventListener('pagehide', away)
      leave()
    }
  }, [leave])

  const begin = useCallback(
    (invite: Session | null) => {
      leave()
      setStage('making')
      setCode('')
      setAnswer('')
      setWrong(false)
      setJoining(false)
      setScan(false)
      taking.current = ''
      let opened = false
      const mine: Live = goLive(invite, {
        state: (state) => {
          if (live.current !== mine) return
          if (state === 'open') {
            opened = true
            // The one who joins waits for the other's game rather than sending its own.
            swapped.current = invite ? spot(latest.current.hash) : ''
            setScan(false)
            setStage('open')
          } else if (state === 'closed') {
            live.current = null
            setScan(false)
            setStage(opened ? 'ended' : 'failed')
          }
        },
        message: (text) => {
          const message = readMessage(text)
          if (!message || live.current !== mine) return
          const theirs = spot(message.hash)
          const result = latest.current.takeLive(message.hash, message.seat)
          // This side is further on: let the next effect send it across.
          swapped.current = result === 'behind' ? '' : theirs
          taking.current = result === 'taken' && spot(latest.current.hash) !== theirs ? theirs : ''
        },
      })
      live.current = mine
      mine.code.then(
        (made) => {
          if (live.current !== mine) return
          setCode(made)
          setStage((now) => (now === 'making' ? (invite ? 'guest' : 'host') : now))
        },
        () => {
          if (live.current !== mine) return
          leave()
          setStage('failed')
        },
      )
    },
    [leave],
  )

  useEffect(() => onJoined(stage === 'open'), [stage, onJoined])

  const { invite, dropInvite } = link
  useEffect(() => {
    if (!invite) return
    dropInvite()
    if (canGoLive()) begin(invite)
    else setStage('failed')
  }, [invite, dropInvite, begin])

  // Every new position goes across once, whoever moved.
  const { hash, current } = link
  useEffect(() => {
    if (stage !== 'open' || !current || !hash) return
    // Joining can finish while the first game is already coming in; sending ours then would swap the sides.
    if (taking.current && taking.current !== spot(hash)) return
    taking.current = ''
    if (swapped.current === spot(hash)) return
    if (live.current?.send(JSON.stringify({ hash, seat: current.seat } satisfies Message))) {
      swapped.current = spot(hash)
      latest.current.sent()
    }
  }, [stage, hash, current])

  const accept = useCallback(async (text: string) => {
    setWrong(false)
    const ok = await live.current?.accept(text).catch(() => false)
    setJoining(!!ok)
    setWrong(!ok)
    if (ok) setScan(false)
    return !!ok
  }, [])

  if (!canGoLive()) return null

  const url = code ? `${gameAddress()}#${liveHash(table.spec.id, code)}` : ''
  const copy = async () => {
    const ok = await copyText(url)
    setCopied(ok)
    if (ok) window.setTimeout(() => setCopied(false), 2000)
  }
  const stop = () => {
    leave()
    setStage('off')
    setScan(false)
  }

  if (stage === 'open') {
    return (
      <div className="board-live">
        <p className="board-panel-line" role="status">
          <Radio size={16} aria-hidden="true" />{' '}
          {L('Connected. Moves go straight to your friend.', 'जुड़ गए। चालें सीधे दोस्त तक जाती हैं।')}
        </p>
        <button type="button" className="btn btn-sm" onClick={stop}>
          {L('Disconnect', 'अलग हों')}
        </button>
      </div>
    )
  }

  if (stage === 'off' || stage === 'ended' || stage === 'failed') {
    return (
      <div className="board-live">
        {stage === 'ended' ? (
          <p className="board-panel-line" role="status">
            {L(
              'The connection ended. Your game is kept, so you can carry on by link or connect again.',
              'जुड़ाव टूट गया। खेल सुरक्षित है, लिंक से जारी रखें या फिर जुड़ें।',
            )}
          </p>
        ) : null}
        {stage === 'failed' ? (
          <ErrorText>
            {L(
              'Could not connect. Both devices need to be on the same Wi-Fi, and some shared networks block this. Links still work.',
              'जुड़ नहीं पाए। दोनों डिवाइस एक ही Wi-Fi पर होने चाहिए, और कुछ साझा नेटवर्क इसे रोकते हैं। लिंक फिर भी चलते हैं।',
            )}
          </ErrorText>
        ) : null}
        <button type="button" className="btn" onClick={() => begin(null)}>
          <Radio size={16} aria-hidden="true" /> {L('Play live on the same Wi-Fi', 'एक ही Wi-Fi पर लाइव खेलें')}
        </button>
      </div>
    )
  }

  return (
    <div className="board-live">
      {stage === 'making' ? (
        <p className="board-panel-line" role="status">
          {L('Getting ready…', 'तैयारी हो रही है…')}
        </p>
      ) : (
        <>
          <p className="board-panel-line">
            {stage === 'host' ? (
              <>
                <b>1.</b>{' '}
                {L(
                  'Your friend scans this with their camera, or opens the link.',
                  'दोस्त इसे अपने कैमरे से स्कैन करे या लिंक खोले।',
                )}
              </>
            ) : (
              L(
                'Almost there. Your friend scans this code from their game page, or pastes the link there.',
                'बस हो गया। दोस्त अपने खेल के पेज से यह कोड स्कैन करे या लिंक वहाँ चिपकाए।',
              )
            )}
          </p>
          <QrImage
            text={url}
            label={
              stage === 'host'
                ? L('QR code to join the live game', 'लाइव खेल से जुड़ने का QR कोड')
                : L('QR code to answer', 'जवाब का QR कोड')
            }
          />
          <div className="board-steps">
            {canShare({ text: url }) ? (
              <button type="button" className="btn btn-sm" onClick={() => void shareOut({ text: url })}>
                <Share2 size={14} aria-hidden="true" /> {L('Share link', 'लिंक साझा करें')}
              </button>
            ) : null}
            <button type="button" className="btn btn-sm" onClick={() => void copy()}>
              {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}{' '}
              {copied ? L('Copied', 'कॉपी हो गया') : L('Copy this link', 'यह लिंक कॉपी करें')}
            </button>
          </div>
        </>
      )}
      {stage === 'host' ? (
        joining ? (
          <p className="board-panel-line" role="status">
            {L('Connecting…', 'जुड़ रहे हैं…')}
          </p>
        ) : (
          <form
            className="field board-paste"
            onSubmit={(event) => {
              event.preventDefault()
              if (answer.trim()) void accept(answer)
            }}
          >
            <label htmlFor={fieldId}>
              <b>2.</b> {L('Then take the code their screen shows', 'फिर उनकी स्क्रीन का कोड लें')}
            </label>
            {scan ? (
              <CodeCamera onCode={accept} onClose={() => setScan(false)} />
            ) : (
              <button type="button" className="btn btn-primary" onClick={() => setScan(true)}>
                <Camera size={16} aria-hidden="true" /> {L('Scan their code', 'उनका कोड स्कैन करें')}
              </button>
            )}
            <div className="board-steps">
              <input
                id={fieldId}
                value={answer}
                autoComplete="off"
                spellCheck={false}
                placeholder={L('Or paste their link', 'या उनका लिंक चिपकाएँ')}
                onChange={(event) => {
                  setAnswer(event.target.value)
                  setWrong(false)
                }}
              />
              <button type="submit" className="btn" disabled={!answer.trim()}>
                {L('Connect', 'जोड़ें')}
              </button>
            </div>
            {wrong ? (
              <ErrorText>
                {L(
                  "That is not the answer code. Use the one on your friend's screen.",
                  'यह जवाब का कोड नहीं है। दोस्त की स्क्रीन वाला कोड लें।',
                )}
              </ErrorText>
            ) : null}
          </form>
        )
      ) : null}
      <button type="button" className="btn btn-sm" onClick={stop}>
        <X size={14} aria-hidden="true" /> {L('Cancel', 'रद्द करें')}
      </button>
    </div>
  )
}

const SCAN_EVERY_MS = 180

/** The camera, looking for a QR code. The picture is read here and never kept. */
function CodeCamera({ onCode, onClose }: { onCode: (text: string) => Promise<boolean>; onClose: () => void }) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const video = useRef<HTMLVideoElement>(null)
  const [problem, setProblem] = useState('')
  const [other, setOther] = useState(false)
  const found = useRef(onCode)
  found.current = onCode

  useEffect(() => {
    const run = new AbortController()
    let stop: (() => void) | undefined
    let timer = 0
    const canvas = document.createElement('canvas')
    const look = async () => {
      const screen = video.current
      if (run.signal.aborted) return
      if (screen?.videoWidth) {
        const scale = Math.min(1, 800 / Math.max(screen.videoWidth, screen.videoHeight))
        canvas.width = Math.round(screen.videoWidth * scale)
        canvas.height = Math.round(screen.videoHeight * scale)
        canvas.getContext('2d', { willReadFrequently: true })?.drawImage(screen, 0, 0, canvas.width, canvas.height)
        const text = await decodeQrFromCanvas(canvas)
        if (run.signal.aborted) return
        if (text) {
          if (await found.current(text)) return
          if (!run.signal.aborted) setOther(true)
        }
      }
      timer = window.setTimeout(() => void look().catch(() => setProblem('failed')), SCAN_EVERY_MS)
    }
    void openCapture(
      { picture: 'camera', microphone: false, camera: { facingMode: { ideal: 'environment' } } },
      run.signal,
    )
      .then(async (capture) => {
        stop = capture.stop
        const screen = video.current
        if (!screen) return capture.stop()
        screen.srcObject = new MediaStream(capture.tracks)
        await screen.play().catch(() => undefined)
        await loadQrReader()
        await look()
      })
      .catch((err: unknown) => {
        if (!run.signal.aborted) setProblem(err instanceof CaptureError ? err.problem : 'failed')
      })
    return () => {
      run.abort()
      window.clearTimeout(timer)
      stop?.()
    }
  }, [])

  return (
    <div className="board-camera">
      {problem ? (
        <ErrorText>
          {problem === 'refused'
            ? L(
                'The camera is blocked. Allow it in the browser, or paste the link instead.',
                'कैमरा बंद है। ब्राउज़र में अनुमति दें या लिंक चिपकाएँ।',
              )
            : problem === 'missing'
              ? L('No camera found. Paste the link instead.', 'कैमरा नहीं मिला। लिंक चिपकाएँ।')
              : L('The camera did not start. Paste the link instead.', 'कैमरा चालू नहीं हुआ। लिंक चिपकाएँ।')}
        </ErrorText>
      ) : (
        <video ref={video} muted playsInline aria-label={L('Camera', 'कैमरा')} />
      )}
      {other && !problem ? (
        <p className="board-panel-line" role="status">
          {L("That is another code. Point at your friend's screen.", 'यह कोई और कोड है। दोस्त की स्क्रीन दिखाएँ।')}
        </p>
      ) : null}
      <button type="button" className="btn btn-sm" onClick={onClose}>
        {L('Close camera', 'कैमरा बंद करें')}
      </button>
    </div>
  )
}
