import { describe, expect, it } from 'vitest'
import { angleForIndex, wheelSlices } from '../lib/randomize'

/** Reads the wheel the way an eye does: which drawn slice is at the top after the turn? */
function underPointer(entries: string[], rotation: number): string | undefined {
  const top = -Math.PI / 2
  const turn = (rotation * Math.PI) / 180
  const full = Math.PI * 2
  const spot = (((top - turn) % full) + full) % full
  return wheelSlices(entries).find((slice) => spot >= slice.start && spot < slice.end)?.label
}

const names = (count: number) => Array.from({ length: count }, (_, i) => `name ${i}`)

describe('the wheel', () => {
  it('stops with the announced slice under the pointer', () => {
    for (const total of [2, 3, 4, 5, 6, 7, 8, 25, 100]) {
      const entries = names(total)
      for (let index = 0; index < total; index += 1) {
        expect(underPointer(entries, angleForIndex(index, total))).toBe(entries[index])
      }
    }
  })

  it('stays right spin after spin, always turning forward', () => {
    const entries = names(6)
    let angle = 0
    for (const index of [5, 4, 5, 2, 3, 4, 0, 0, 1, 5]) {
      const next = angleForIndex(index, entries.length, 5, angle)
      expect(next - angle).toBeGreaterThanOrEqual(5 * 360)
      expect(next - angle).toBeLessThan(6 * 360)
      expect(underPointer(entries, next)).toBe(entries[index])
      angle = next
    }
  })

  it('stays right when the list shrinks between spins', () => {
    let entries = names(7)
    let angle = 0
    while (entries.length > 1) {
      const index = Math.floor(entries.length / 2)
      angle = angleForIndex(index, entries.length, 5, angle)
      expect(underPointer(entries, angle)).toBe(entries[index])
      entries = entries.filter((_, i) => i !== index)
    }
  })
})
