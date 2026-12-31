import type { AudioStats } from '../../lib/audioDsp'
import { showClock } from '../../lib/captions'
import type { Sound } from '../../lib/editorEngine'
import { formatBytes } from '../../lib/format'
import { showChannels, showRate, type Translate } from './messages'

type Props = {
  file: { name: string; type: string; size: number }
  /** What the file held before it was opened in a smaller form. */
  own: { sampleRate: number; channels: number; codec: string } | null
  source: Sound
  result: Sound
  sourceStats: AudioStats | null
  resultStats: AudioStats | null
  L: Translate
}

const level = (value: number | undefined, unit: string) =>
  value === undefined ? '…' : Number.isFinite(value) ? `${value.toFixed(1).replace('-', '−')} ${unit}` : `−∞ ${unit}`

/** Numbers for those who want them, out of the way of everyone else. */
export function LevelsPanel({ file, own, source, result, sourceStats, resultStats, L }: Props) {
  const quality = (sound: Sound) => `${showRate(sound.sampleRate)}, ${showChannels(sound.channels, L)}`
  const rows: [string, string, string][] = [
    [
      L('Length', 'लंबाई'),
      showClock(source.frames / source.sampleRate, 1),
      showClock(result.frames / result.sampleRate, 1),
    ],
    [L('Highest peak', 'सबसे ऊँचा शिखर'), level(sourceStats?.peakDb, 'dBFS'), level(resultStats?.peakDb, 'dBFS')],
    [L('Average level (RMS)', 'औसत स्तर (RMS)'), level(sourceStats?.rmsDb, 'dBFS'), level(resultStats?.rmsDb, 'dBFS')],
    [L('Loudness', 'आवाज़ का स्तर'), level(sourceStats?.loudness, 'LUFS'), level(resultStats?.loudness, 'LUFS')],
    [L('Quality', 'गुणवत्ता'), quality(source), quality(result)],
  ]
  const smaller = own && (own.sampleRate !== source.sampleRate || own.channels !== source.channels)
  return (
    <details className="panel aud-details">
      <summary>{L('Levels and file details', 'स्तर और फ़ाइल की जानकारी')}</summary>
      <p className="aud-filefacts">
        <strong>{file.name}</strong>
        <span className="hint">
          {[
            formatBytes(file.size),
            own?.codec,
            smaller
              ? L(
                  `opened smaller than its own ${showRate(own.sampleRate)}, ${showChannels(own.channels, L)}`,
                  `अपनी ${showRate(own.sampleRate)}, ${showChannels(own.channels, L)} से छोटी करके खोली गई`,
                )
              : null,
          ]
            .filter(Boolean)
            .join(' · ')}
        </span>
      </p>
      <table className="data-table aud-numbers">
        <caption className="visually-hidden">
          {L('The opened file and the edited sound', 'खोली गई फ़ाइल और एडिट की गई आवाज़')}
        </caption>
        <thead>
          <tr>
            <td />
            <th scope="col">{L('Original', 'असली')}</th>
            <th scope="col">{L('Edited', 'एडिट की हुई')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, before, after]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              <td data-label={L('Original', 'असली')}>{before}</td>
              <td data-label={L('Edited', 'एडिट की हुई')}>{after}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">
        {L(
          'Loudness counts every channel the same, so treat it as a close guide for surround sound.',
          'आवाज़ के स्तर में हर चैनल बराबर गिना जाता है, इसलिए सराउंड साउंड में इसे मोटा अंदाज़ा मानें।',
        )}
      </p>
    </details>
  )
}
