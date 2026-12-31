// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { encodeAnimation, type AnimJob } from '../lib/animEncode'
import { compositeGif, parseGif } from '../lib/gifDecode'

const JOB: AnimJob = {
  kind: 'gif',
  width: 4,
  height: 4,
  delays: [],
  plays: 0,
  colors: 256,
  dither: false,
  transparent: true,
  lossy: 0,
  quality: 0.8,
}
const filled = (on: boolean) => new Uint8ClampedArray(4 * 4 * 4).fill(on ? 255 : 0)

/** What is on screen over time, as [visible, hundredths of a second]. */
async function played(frames: boolean[], delays: number[]) {
  const made = await encodeAnimation(
    { ...JOB, delays },
    async (at) => filled(frames[at]),
    () => Promise.reject(new Error('no')),
  )
  const gif = parseGif(made.bytes)
  return Array.from(compositeGif(gif), (rgba, at) => [rgba[3] === 255, gif.frames[at].delayCs])
}

describe('a GIF with an empty, see-through frame', () => {
  it('blinks: the empty frame is shown for its own time', async () => {
    expect(await played([true, false, true, false], [300, 200, 400, 700])).toEqual([
      [true, 30],
      [false, 20],
      [true, 40],
      [false, 70],
    ])
  })

  it('can begin empty, and joins empty frames that follow each other', async () => {
    expect(await played([false, false, true, false, false], [100, 100, 100, 100, 100])).toEqual([
      [false, 20],
      [true, 10],
      [false, 20],
    ])
  })
})
