import { Segmented } from '../../components/Segmented'
import { AUDIO_FORMATS, BITRATES, FORMAT_ORDER, type ExportSettings, type WavDepth } from '../../lib/audioExport'
import { useI18n } from '../../lib/i18n'
import './audio.css'

type Props = {
  value: ExportSettings
  onChange: (next: ExportSettings) => void
}

/** File format, then the one choice that format has. Used wherever sound is saved. */
export function ExportPicker({ value, onChange }: Props) {
  const { language } = useI18n()
  const L = (en: string, hi: string) => (language === 'hi' ? hi : en)
  const about = {
    mp3: L('Plays on everything.', 'हर जगह चलता है।'),
    m4a: L('Sounds a little better than MP3 at the same size.', 'उतने ही आकार में MP3 से थोड़ा बेहतर।'),
    ogg: L(
      'The smallest for speech. Older car stereos may not play it.',
      'बोली के लिए सबसे छोटी फ़ाइल। पुराने कार स्टीरियो में शायद न चले।',
    ),
    flac: L('Keeps every detail, at about half the size of WAV.', 'पूरी गुणवत्ता, WAV के लगभग आधे आकार में।'),
    wav: L(
      'Keeps every detail. Large, and best for more editing.',
      'पूरी गुणवत्ता। फ़ाइल बड़ी, आगे एडिट करने के लिए अच्छी।',
    ),
  }[value.format]

  return (
    <>
      <Segmented
        label={L('Save as', 'फ़ॉर्मेट')}
        value={value.format}
        onChange={(format) =>
          onChange({ ...value, format, depth: format === 'flac' && value.depth === 32 ? 24 : value.depth })
        }
        options={FORMAT_ORDER.map((format) => ({
          value: format,
          label: format.toUpperCase(),
          title: AUDIO_FORMATS[format].label,
        }))}
      />
      <p className="hint export-about">{about}</p>
      {AUDIO_FORMATS[value.format].lossy ? (
        <label className="field">
          <span>{L('Quality', 'गुणवत्ता')}</span>
          <select value={value.kbps} onChange={(e) => onChange({ ...value, kbps: Number(e.target.value) })}>
            {BITRATES.map((kbps) => (
              <option key={kbps} value={kbps}>
                {kbps} kbps
                {kbps === 320 ? L(' (best)', ' (सबसे अच्छी)') : ''}
                {kbps === 192 ? L(' (good for music)', ' (संगीत के लिए अच्छी)') : ''}
                {kbps === 96 ? L(' (good for speech)', ' (बोली के लिए अच्छी)') : ''}
                {kbps === 64 ? L(' (smallest)', ' (सबसे छोटी)') : ''}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label className="field">
          <span>{L('Detail', 'बारीकी')}</span>
          <select
            value={value.depth}
            onChange={(e) => onChange({ ...value, depth: Number(e.target.value) as WavDepth })}
          >
            <option value={16}>{L('16-bit (CD quality)', '16-बिट (CD जैसी)')}</option>
            <option value={24}>{L('24-bit (studio)', '24-बिट (स्टूडियो)')}</option>
            {value.format === 'wav' ? <option value={32}>{L('32-bit float', '32-बिट फ़्लोट')}</option> : null}
          </select>
        </label>
      )}
    </>
  )
}
