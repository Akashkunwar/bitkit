import { deviceChoices, type DeviceTrouble, type TestedDevice } from '../../lib/deviceTest'
import type { DeviceTest } from './useDevice'

export type Words = (en: string, hi: string) => string

/** English, Hindi, and the Hindi form used before की, के and का. */
const NAMES: Record<TestedDevice, [string, string, string]> = {
  camera: ['camera', 'कैमरा', 'कैमरे'],
  microphone: ['microphone', 'माइक्रोफ़ोन', 'माइक्रोफ़ोन'],
}

function troubleText(device: TestedDevice, trouble: DeviceTrouble, L: Words): string {
  const [en, hi, hiOf] = NAMES[device]
  switch (trouble) {
    case 'refused':
      return L(
        `The ${en} was not allowed. Press Start again and choose Allow.`,
        `${hiOf} की अनुमति नहीं मिली। फिर से शुरू करें और Allow चुनें।`,
      )
    case 'blocked':
      return L(
        `This site is blocked from using the ${en}. Open the site settings from the icon beside the address, allow the ${en}, then press Start again.`,
        `इस साइट के लिए ${hi} बंद है। पते के पास वाले निशान से साइट की सेटिंग खोलें, ${hiOf} की अनुमति दें, फिर शुरू करें।`,
      )
    case 'system':
      return L(
        `Your computer or phone is stopping this browser from using the ${en}. Allow it in the privacy settings of the system, then open the browser again.`,
        `आपका कंप्यूटर या फ़ोन इस ब्राउज़र को ${hi} इस्तेमाल करने नहीं दे रहा। सिस्टम की प्राइवेसी सेटिंग में अनुमति दें, फिर ब्राउज़र दोबारा खोलें।`,
      )
    case 'missing':
      return L(
        `No ${en} was found. Plug one in, or check that it is switched on, then press Start again.`,
        `कोई ${hi} नहीं मिला। उसे लगाएँ या देखें कि वह चालू है, फिर शुरू करें।`,
      )
    case 'gone':
      return L(
        `That ${en} is not connected any more. Press Start to use the usual one.`,
        `वह ${hi} अब जुड़ा नहीं है। सामान्य वाला इस्तेमाल करने के लिए शुरू करें दबाएँ।`,
      )
    case 'busy':
      return L(
        `The ${en} is there but did not start. Another app or tab may be using it. Close video calls and recorders, then try again.`,
        `${hi} मौजूद है पर शुरू नहीं हुआ। शायद कोई और ऐप या टैब उसे इस्तेमाल कर रहा है। वीडियो कॉल और रिकॉर्डर बंद करके फिर कोशिश करें।`,
      )
    case 'ended':
      return L(
        `The ${en} stopped. It may have been unplugged, switched off, or had its permission removed.`,
        `${hi} बंद हो गया। शायद उसे निकाल दिया गया, बंद किया गया, या अनुमति हटा दी गई।`,
      )
    case 'insecure':
      return L(
        `This browser only shares the ${en} with pages on a secure https address, and this one is not.`,
        `यह ब्राउज़र ${hi} सिर्फ़ सुरक्षित https पते वाले पेज को देता है, और यह पेज वैसा नहीं है।`,
      )
    default:
      return L(
        `The ${en} did not start, and the browser gave no reason. Unplug it or restart the browser, then try again.`,
        `${hi} शुरू नहीं हुआ और ब्राउज़र ने वजह नहीं बताई। उसे निकालकर लगाएँ या ब्राउज़र दोबारा खोलें, फिर कोशिश करें।`,
      )
  }
}

/** Start and stop, the list of devices, and the reason when one will not start. */
export function DeviceControls({ device, test, L }: { device: TestedDevice; test: DeviceTest; L: Words }) {
  const { status, trouble, found, picked, start, stop } = test
  const camera = device === 'camera'
  const choices = deviceChoices(found, device, camera ? L('Camera', 'कैमरा') : L('Microphone', 'माइक्रोफ़ोन'))
  const running = status !== 'off'
  const known = choices.some((choice) => choice.id === picked)

  return (
    <>
      <div className="sensors-controls">
        <button
          type="button"
          className={running ? 'btn' : 'btn btn-primary'}
          onClick={() => (running ? stop() : void start(known ? picked : ''))}
        >
          {status === 'starting'
            ? L('Cancel', 'रद्द करें')
            : running
              ? camera
                ? L('Stop camera', 'कैमरा बंद करें')
                : L('Stop microphone', 'माइक्रोफ़ोन बंद करें')
              : camera
                ? L('Start camera', 'कैमरा शुरू करें')
                : L('Start microphone', 'माइक्रोफ़ोन शुरू करें')}
        </button>
        {choices.length > 1 ? (
          <label className="field sensors-pick">
            <span>{camera ? L('Camera', 'कैमरा') : L('Microphone', 'माइक्रोफ़ोन')}</span>
            <select
              className="text-input"
              value={known ? picked : ''}
              onChange={(event) => void start(event.target.value)}
            >
              {known ? null : <option value="">{L('The usual one', 'सामान्य वाला')}</option>}
              {choices.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      <p className="visually-hidden" role="status">
        {status === 'starting'
          ? L('Waiting for the browser’s permission.', 'ब्राउज़र की अनुमति का इंतज़ार है।')
          : status === 'live'
            ? camera
              ? L('The camera is on.', 'कैमरा चालू है।')
              : L('The microphone is on.', 'माइक्रोफ़ोन चालू है।')
            : ''}
      </p>
      {trouble ? (
        <p className="status-bad" role="alert">
          {troubleText(device, trouble, L)}
        </p>
      ) : null}
    </>
  )
}
