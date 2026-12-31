/** Reads what people type for the made-up phone screens. */
import { plainDigits } from './digits'
import { splitLetters } from './textCount'

/** The first letter or emoji, whole. */
export const initial = (text: string): string => (splitLetters(text.trim())[0] ?? '').toUpperCase()

export type Usage = { name: string; minutes: number }

const HOURS = /(\d+(?:[.,]\d+)?)\s*(?:h(?:ours?|rs?)?|घंटे|घंटा|घं)(?![\p{L}\p{M}])/iu
const MINUTES = /(\d+)\s*(?:m(?:in(?:ute)?s?)?|मिनट|मि)(?![\p{L}\p{M}])/iu
const CLOCK = /(\d+):(\d{2})\s*$/

/** "Photos 1h 20m", "Maps: 45" or "Chrome 1:05", one app on each line. The most used comes first. */
export function readUsage(text: string): Usage[] {
  const rows: Usage[] = []
  for (const raw of text.split('\n')) {
    const line = plainDigits(raw).trim()
    if (!line) continue
    let minutes = 0
    let from = line.length
    const hours = HOURS.exec(line)
    const mins = MINUTES.exec(line)
    const clock = CLOCK.exec(line)
    const bare = /(\d+)\s*$/.exec(line)
    if (hours || mins) {
      minutes = (hours ? Number(hours[1].replace(',', '.')) * 60 : 0) + (mins ? Number(mins[1]) : 0)
      from = Math.min(hours?.index ?? from, mins?.index ?? from)
    } else if (clock) {
      minutes = Number(clock[1]) * 60 + Number(clock[2])
      from = clock.index
    } else if (bare) {
      minutes = Number(bare[1])
      from = bare.index
    }
    const name = line.slice(0, from).replace(/[\s:=\-–—,]+$/, '')
    rows.push({ name: name || line, minutes: Math.min(1440, Math.round(minutes)) })
  }
  return rows.sort((a, b) => b.minutes - a.minutes)
}

/** 80 becomes "1h 20m". */
export function minutesText(minutes: number, hour: string, minute: string): string {
  const [h, m] = [Math.floor(minutes / 60), minutes % 60]
  return [h ? `${h}${hour}` : '', m || !h ? `${m}${minute}` : ''].filter(Boolean).join(' ')
}
