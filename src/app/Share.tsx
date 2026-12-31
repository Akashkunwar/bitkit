import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { MOVED_IDS } from '../catalog/moved'
import { ErrorText } from '../components/ErrorText'
import { ToolLayout } from '../components/ToolLayout'
import { payloadFor } from '../lib/fileRoutes'
import { setHandoff } from '../lib/handoff'
import { stageHomeInput } from '../lib/homeStage'
import { useI18n } from '../lib/i18n'
import { confirmParcel, readParcel, takeShared, type Shared } from '../lib/shareInbox'
import { useHandoff } from '../lib/useHandoff'
import { getTool } from '../registry'
import { SmartDrop } from './SmartDrop'
import { useSessionTray } from './useSessionTray'

type Phase = 'looking' | 'waiting' | 'ready' | 'nothing' | 'no-parcel' | 'at-host' | 'no-room'

/** A large PDF takes the extension a while to pass on. */
const PATIENCE = 45_000

function firstPhase(params: URLSearchParams): Phase {
  if (params.get('from') === 'extension') return 'waiting'
  const arrived = params.get('arrived')
  return arrived === 'no' ? 'at-host' : arrived === 'full' ? 'no-room' : 'looking'
}

/** Where things sent to BitKit from another app or the browser extension land. */
export default function SharePage() {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const navigate = useNavigate()
  const { add, items } = useSessionTray()
  const [params] = useSearchParams()
  const [phase, setPhase] = useState<Phase>(() => firstPhase(params))
  const opened = useRef(phase)
  const lastParcel = useRef('')

  const receive = useCallback(
    async ({ files, text, to }: Shared) => {
      const tool = to ? getTool(MOVED_IDS[to] ?? to) : undefined
      if (tool) {
        setHandoff({ ...(await payloadFor(tool, files, text || undefined)), from: 'share' })
        navigate(tool.path, { replace: true })
        return
      }
      add(stageHomeInput(files, text))
      setPhase('ready')
      // Without this a reload would wait for the same parcel again.
      if (window.location.search) navigate('/share', { replace: true })
    },
    [add, navigate],
  )

  useHandoff((payload) => {
    opened.current = 'ready'
    void receive({ files: payload.files ?? [], text: payload.text ?? '' })
  })

  useEffect(() => {
    if (opened.current !== 'looking') return
    let current = true
    void takeShared().then((shared) => {
      if (!current) return
      if (shared.files.length || shared.text.trim()) void receive(shared)
      else setPhase((now) => (now === 'looking' ? 'nothing' : now))
    })
    return () => {
      current = false
    }
  }, [receive])

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== window || event.origin !== window.location.origin) return
      const parcel = readParcel(event.data)
      if (!parcel) return
      confirmParcel(parcel.id)
      if (parcel.id === lastParcel.current) return
      lastParcel.current = parcel.id
      if (parcel.failed) setPhase('no-parcel')
      else void receive(parcel.shared)
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [receive])

  useEffect(() => {
    if (phase !== 'waiting') return
    const timer = window.setTimeout(() => setPhase('no-parcel'), PATIENCE)
    return () => window.clearTimeout(timer)
  }, [phase])

  const problem =
    phase === 'no-parcel'
      ? L(
          'Nothing arrived from the extension. Go back to the page and send it again, or save the file and choose it here.',
          'एक्सटेंशन से कुछ नहीं आया। उस पेज पर जाकर दोबारा भेजें, या फ़ाइल सेव करके यहाँ चुनें।',
        )
      : phase === 'no-room'
        ? L(
            'There was not enough free space to pass that file on. Free some space, or choose the file here.',
            'उस फ़ाइल को यहाँ लाने के लिए जगह कम थी। कुछ जगह खाली करें, या फ़ाइल यहाँ चुनें।',
          )
        : phase === 'at-host'
          ? L(
              'BitKit’s offline copy was missing, so your browser sent that share to the web host instead of opening it here. The host has no BitKit code that reads or keeps it. The offline copy is being saved again now. Choose the file here, and wait a minute before you share another.',
              'BitKit की ऑफ़लाइन कॉपी मौजूद नहीं थी, इसलिए ब्राउज़र ने वह चीज़ यहाँ खोलने के बजाय वेब होस्ट को भेज दी। होस्ट पर BitKit का ऐसा कोई कोड नहीं है जो उसे पढ़े या रखे। ऑफ़लाइन कॉपी अब फिर से सेव हो रही है। फ़ाइल यहाँ चुनें, और अगली चीज़ शेयर करने से पहले एक मिनट रुकें।',
            )
          : null

  const nothing = phase === 'nothing' && !items.length
  const status =
    phase === 'looking'
      ? L('Looking for what you shared…', 'आपकी शेयर की हुई चीज़ देखी जा रही है…')
      : phase === 'waiting'
        ? L('Waiting for the extension to pass it on…', 'एक्सटेंशन से आने का इंतज़ार है…')
        : nothing
          ? L(
              'Share a file or a link to BitKit from another app, or choose a file here.',
              'किसी और ऐप से फ़ाइल या लिंक BitKit को शेयर करें, या यहाँ फ़ाइल चुनें।',
            )
          : ''

  return (
    <ToolLayout
      title={L('Open with BitKit', 'BitKit में खोलें')}
      lede={L(
        'Pick what you want to do with it. It stays on this device.',
        'चुनें कि इसका क्या करना है। यह इसी डिवाइस पर रहता है।',
      )}
    >
      <p className="hint" role="status">
        {status}
      </p>
      {nothing ? (
        <p className="hint">
          {L(
            'On Android, BitKit is in the share menu once it is installed.',
            'Android पर इंस्टॉल करने के बाद BitKit शेयर मेन्यू में दिखता है।',
          )}{' '}
          <Link to="/settings#install">{L('How to install it', 'इंस्टॉल कैसे करें')}</Link>
        </p>
      ) : null}
      <ErrorText>{problem}</ErrorText>
      <SmartDrop />
    </ToolLayout>
  )
}
