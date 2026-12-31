import { beforeEach, describe, expect, it } from 'vitest'
import { db, getPref, setPref } from '../lib/db'
import { focusDays, LOG_KEY, readLog, readTasks, saveFocus, TASKS_KEY } from '../lib/focusLog'
import { MINUTE } from '../lib/timers'

const entry = (change = {}) => ({ id: 'e1', day: '2026-06-10', ms: 25 * MINUTE, round: true, task: 't1', ...change })
const task = { id: 't1', text: 'Chapter 4', estimate: 3, rounds: 1, done: false }

describe('the focus log', () => {
  beforeEach(() => db.prefs.clear())

  it('writes a round down once, also when two tabs report it', async () => {
    await setPref(TASKS_KEY, [task])
    await Promise.all([saveFocus(entry()), saveFocus(entry())])
    expect(readLog(await getPref(LOG_KEY, null))).toEqual([entry()])
    expect(readTasks(await getPref(TASKS_KEY, null))).toEqual([{ ...task, rounds: 2 }])
  })

  it('counts no round for a stretch that ended early', async () => {
    await setPref(TASKS_KEY, [task])
    await saveFocus(entry({ id: 'e2', ms: 3 * MINUTE, round: false }))
    expect(readTasks(await getPref(TASKS_KEY, null))[0].rounds).toBe(1)
    expect(readLog(await getPref(LOG_KEY, null))).toHaveLength(1)
  })

  it('adds up each day, with the empty ones in between and across a month', () => {
    const log = [
      entry({ day: '2026-05-31' }),
      entry({ id: 'b', day: '2026-06-02' }),
      entry({ id: 'c', day: '2026-06-02', ms: MINUTE, round: false }),
    ]
    expect(focusDays(log, '2026-06-02', 3)).toEqual([
      { day: '2026-05-31', ms: 25 * MINUTE, rounds: 1 },
      { day: '2026-06-01', ms: 0, rounds: 0 },
      { day: '2026-06-02', ms: 26 * MINUTE, rounds: 1 },
    ])
  })

  it('leaves out what it cannot read', () => {
    expect(readTasks([null, 3, { id: 'x' }, { id: 'y', text: ' ' }, { ...task, estimate: -4 }])).toEqual([
      { ...task, estimate: 1 },
    ])
    expect(readLog('no')).toEqual([])
    expect(readLog([entry({ day: 'soon' }), entry({ ms: -1 }), entry()])).toEqual([entry()])
  })
})
