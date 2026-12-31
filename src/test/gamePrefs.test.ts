import { describe, expect, it } from 'vitest'
import { DEFAULT_PREFS, readGamePrefs } from '../tools/games/engine/gamePrefs'
import { hudPlace, stageShape } from '../lib/games/frame'

describe('game settings', () => {
  it('starts from the usual choices when nothing or nonsense is stored', () => {
    for (const raw of [null, '', '{', '[]', '7', '"x"', 'null']) expect(readGamePrefs(raw)).toEqual(DEFAULT_PREFS)
  })

  it('keeps what was chosen', () => {
    const chosen = { volume: 35, vibrate: false, padSwap: true, padSize: 'large', colours: 'safe' }
    expect(readGamePrefs(JSON.stringify(chosen))).toEqual(chosen)
  })

  it('replaces only the values that are wrong', () => {
    expect(
      readGamePrefs(JSON.stringify({ volume: 900, vibrate: 'yes', padSwap: 1, padSize: 'huge', colours: 'safe' })),
    ).toEqual({ ...DEFAULT_PREFS, volume: 100, colours: 'safe' })
    expect(readGamePrefs('{"volume":-4}').volume).toBe(0)
    expect(readGamePrefs('{"volume":null}').volume).toBe(100)
  })
})

describe('where the score goes on a phone held sideways', () => {
  const phone = { width: 790, height: 374, max: 1000, padSide: 0 }

  it('goes beside a tall stage, which then has the full height', () => {
    expect(hudPlace({ ...phone, ratio: 0.6 })).toBe('side')
    expect(hudPlace({ ...phone, ratio: 1 })).toBe('side')
  })

  it('goes on a line above a stage that needs the width', () => {
    expect(hudPlace({ ...phone, ratio: 16 / 9 })).toBe('line')
  })

  it('goes beside a wide stage when the touch buttons take the edges anyway', () => {
    expect(hudPlace({ ...phone, ratio: 5 / 3, padSide: 172 })).toBe('side')
  })

  it('tells tall stages from wide ones', () => {
    expect(stageShape(240, 320)).toBe('tall')
    expect(stageShape(480, 480)).toBe('even')
    expect(stageShape(640, 360)).toBe('wide')
    expect(stageShape()).toBeUndefined()
  })
})
