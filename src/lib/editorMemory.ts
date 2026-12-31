/** How much memory editing a recording takes, worked out before anything is read. */

import type { AudioFacts } from './audioStream'

export type OpenAs = { sampleRate: number; channels: number }

/** The opened sound, the edited one, and the step being worked on. */
const COPIES = 3

export const editingBytes = (seconds: number, { sampleRate, channels }: OpenAs): number =>
  Math.round(seconds * sampleRate * channels * 4 * COPIES)

export type Room = {
  /** Beyond this it is worth asking first. */
  comfortable: number
  /** Beyond this it will most likely fail. */
  most: number
}

const GB = 1024 ** 3

/** What this device can spare. Browsers only tell a rough size, and some tell nothing. */
export function roomFor(deviceMemory: number | undefined, phone: boolean): Room {
  const total = deviceMemory ?? (phone ? 3 : 8)
  return { comfortable: (total * GB) / 8, most: (total * GB) / 2 }
}

export type OpenChoice = OpenAs & { id: 'own' | 'mono' | 'small'; bytes: number }

/** Ways to open a file, from its own quality to the smallest that still sounds good for speech. */
export function openChoices(facts: Pick<AudioFacts, 'sampleRate' | 'channels'>, seconds: number): OpenChoice[] {
  const { sampleRate, channels } = facts
  const list: Omit<OpenChoice, 'bytes'>[] = [{ id: 'own', sampleRate, channels }]
  if (channels > 1) list.push({ id: 'mono', sampleRate, channels: 1 })
  if (sampleRate > 32000) list.push({ id: 'small', sampleRate: sampleRate / 2, channels: 1 })
  return list.map((choice) => ({ ...choice, bytes: editingBytes(seconds, choice) }))
}

/** The best of the choices that fits comfortably, or the smallest one. */
export const bestChoice = (choices: OpenChoice[], room: Room): OpenChoice =>
  choices.find((choice) => choice.bytes <= room.comfortable) ?? choices[choices.length - 1]
