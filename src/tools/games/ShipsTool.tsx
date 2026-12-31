import { useState } from 'react'
import { RotateCw, Shuffle, Trash2, Crosshair } from 'lucide-react'
import { Segmented } from '../../components/Segmented'
import {
  afloat,
  canPlace,
  cpuShoot,
  FLEET,
  fleetGrid,
  freshShips,
  HIT,
  MISS,
  placementsOf,
  randomPlacements,
  SEA,
  shipCells,
  shootThem,
  SUNK,
  type Level,
  type Placement,
  type Ships,
} from '../../lib/games/ships'
import { isShipsKeep } from '../../lib/games/keep/boards'
import { shareBar } from '../../lib/games/share'
import {
  askFirst,
  buzz,
  GameShell,
  sfx,
  useGameWords,
  useKeys,
  useRecord,
  useSavedGame,
  useSetting,
  type Phase,
} from './engine'
import { StatusRow } from './BoardBar'
import { gridArrows, useCpuTurn } from './boardKit'

type First = 'you' | 'cpu'

const COLS = 'ABCDEFGHIJ'

function coord(index: number) {
  return `${COLS[index % SEA]}${Math.floor(index / SEA) + 1}`
}

/** Which end of its ship a square is, so hulls get rounded bows and sterns. */
function hullShape(grid: number[], index: number): string | undefined {
  const ship = grid[index]
  if (!ship) return undefined
  const row = Math.floor(index / SEA)
  const col = index % SEA
  const same = (r: number, c: number) => r >= 0 && c >= 0 && r < SEA && c < SEA && grid[r * SEA + c] === ship
  const left = same(row, col - 1)
  const right = same(row, col + 1)
  const up = same(row - 1, col)
  const down = same(row + 1, col)
  if (left || right) return !left ? 'w' : !right ? 'e' : 'h'
  if (up || down) return !up ? 'n' : !down ? 's' : 'v'
  return 'h'
}

function anchorFor(cell: number, len: number, horiz: boolean) {
  const row = Math.floor(cell / SEA)
  const col = cell % SEA
  return horiz ? row * SEA + Math.min(col, SEA - len) : Math.min(row, SEA - len) * SEA + col
}

function Fleet({ fleet, shots, label }: { fleet: number[]; shots: number[]; label: string }) {
  const alive = new Set(afloat(fleet, shots))
  return (
    <ul className="sh-fleet" aria-label={label}>
      {FLEET.map((ship, i) => (
        <li key={ship.name} data-sunk={!alive.has(i + 1) || undefined}>
          <span className="sh-pips" aria-hidden="true">
            {Array.from({ length: ship.len }, (_, k) => (
              <i key={k} />
            ))}
          </span>
          {ship.name}
          {!alive.has(i + 1) ? <span className="visually-hidden"> (sunk)</span> : null}
        </li>
      ))}
    </ul>
  )
}

export default function ShipsTool() {
  const [level, setLevel] = useSetting<Level>('ships', 'level', 'medium')
  const [first, setFirst] = useSetting<First>('ships', 'first', 'you')
  const [placements, setPlacements] = useState<Placement[]>(() => randomPlacements(Math.random))
  const [picked, setPicked] = useState(-1)
  const [horiz, setHoriz] = useState(true)
  const [hover, setHover] = useState(-1)
  const [game, setGame] = useState<Ships | null>(null)
  const [lastYou, setLastYou] = useState(-1)
  const [lastThem, setLastThem] = useState(-1)
  const [news, setNews] = useState('')
  const { record, add } = useRecord(`ships.${level}`)

  const placing = !game
  const grid = fleetGrid(placements)
  const allPlaced = placements.every((place) => place.at >= 0)
  const cpuTurn = !!game && !game.over && game.turn === 'them'
  const yourTurn = !!game && !game.over && game.turn === 'you'
  const words = useGameWords()
  const saved = useSavedGame({
    id: `ships.${level}`,
    state: !game || game.over ? null : { game, first },
    on: game,
    valid: isShipsKeep(FLEET),
    load: (kept) => {
      setFirst(kept.first)
      setGame(kept.game)
      // Your own waters are drawn from where the ships were put.
      setPlacements(placementsOf(kept.game.you))
      setLastYou(-1)
      setLastThem(-1)
      setPicked(-1)
      setNews(kept.game.turn === 'you' ? 'Your shot. Pick a square in enemy waters.' : '')
    },
    detail: (kept) =>
      words.join(
        words.level(`ships.${level}`),
        `${afloat(kept.game.you, kept.game.theirShots).length} ${words.L('of your ships afloat', 'आपके जहाज़ बचे')}`,
      ),
  })

  const preview = (() => {
    if (!placing || picked < 0 || hover < 0) return null
    const len = FLEET[picked].len
    const at = anchorFor(hover, len, horiz)
    return { cells: shipCells(len, at, horiz) ?? [], ok: canPlace(grid, picked, at, horiz), at }
  })()

  const nextUnplaced = (list: Placement[], after: number) => {
    for (let k = 1; k <= FLEET.length; k += 1) {
      const ship = (after + k) % FLEET.length
      if (list[ship].at < 0) return ship
    }
    return -1
  }

  const pickUp = (ship: number) => {
    const list = placements.slice()
    setHoriz(list[ship].horiz)
    list[ship] = { at: -1, horiz: list[ship].horiz }
    setPlacements(list)
    setPicked(ship)
    sfx('select')
  }

  const clickOwn = (cell: number) => {
    if (!placing) return
    if (picked < 0 && grid[cell]) return pickUp(grid[cell] - 1)
    if (picked < 0) return
    const at = anchorFor(cell, FLEET[picked].len, horiz)
    if (!canPlace(grid, picked, at, horiz)) {
      // Tapping another ship while holding one swaps to it.
      if (grid[cell]) {
        const list = placements.slice()
        const other = grid[cell] - 1
        list[other] = { at: -1, horiz: list[other].horiz }
        setPlacements(list)
        setPicked(other)
        sfx('select')
        return
      }
      sfx('error')
      return
    }
    const list = placements.slice()
    list[picked] = { at, horiz }
    setPlacements(list)
    setPicked(nextUnplaced(list, picked))
    sfx('place')
  }

  const rotate = () => {
    setHoriz((value) => !value)
    sfx('move')
  }

  const shuffle = () => {
    setPlacements(randomPlacements(Math.random))
    setPicked(-1)
    sfx('whoosh')
  }

  const clearAll = () => {
    setPlacements(FLEET.map(() => ({ at: -1, horiz: true })))
    setPicked(0)
    setHoriz(true)
    sfx('whoosh')
  }

  const begin = () => {
    if (!allPlaced) return
    const fresh = freshShips(Math.floor(Math.random() * 1e9), grid)
    setGame({ ...fresh, turn: first === 'cpu' ? 'them' : 'you' })
    setLastYou(-1)
    setLastThem(-1)
    setNews(first === 'cpu' ? 'The computer fires first.' : 'Your shot. Pick a square in enemy waters.')
    setPicked(-1)
    sfx('start')
  }

  const restart = () => {
    setGame(null)
    setPicked(-1)
    setNews('')
  }

  const finish = (won: boolean) => {
    add(won ? 'win' : 'loss')
    window.setTimeout(() => sfx(won ? 'win' : 'lose'), 350)
  }

  const shoot = (index: number) => {
    if (!game || !yourTurn || game.yourShots[index]) return
    const next = shootThem(game, index)
    const mark = next.yourShots[index]
    setLastYou(index)
    setGame(next)
    if (mark === SUNK) {
      sfx('boom')
      buzz(30)
      setNews(`You sank their ${FLEET[game.them[index] - 1].name}.`)
    } else if (mark === HIT) {
      sfx('hit')
      buzz(14)
      setNews(`Hit at ${coord(index)}.`)
    } else {
      sfx('drop', 1.3)
      setNews(`Miss at ${coord(index)}.`)
    }
    if (next.over === 1) finish(true)
  }

  useCpuTurn(
    cpuTurn && !saved.offer,
    game,
    () => {
      if (!game) return
      const next = cpuShoot(game, level)
      const target = next.theirShots.findIndex((shot, at) => shot && !game.theirShots[at])
      const mark = next.theirShots[target]
      setLastThem(target)
      setGame(next)
      if (mark === SUNK) {
        sfx('boom', 0.8)
        buzz(30)
        setNews(`They sank your ${FLEET[game.you[target] - 1].name}.`)
      } else if (mark === HIT) {
        sfx('hurt')
        setNews(`They hit your ${FLEET[game.you[target] - 1].name} at ${coord(target)}.`)
      } else {
        sfx('drop', 0.9)
        setNews(`They missed at ${coord(target)}. Your shot.`)
      }
      if (next.over === 2) finish(false)
    },
    750,
  )

  useKeys((key) => {
    if (!placing) return
    if (key === 'r' || key === 'R') {
      rotate()
      return true
    }
  })

  const shots = game ? game.yourShots.filter(Boolean).length : 0
  const hits = game ? game.yourShots.filter((shot) => shot >= HIT).length : 0
  const phase: Phase = !game || !game.over ? 'playing' : game.over === 1 ? 'won' : 'over'
  const title = game?.over === 1 ? 'You win!' : 'The computer wins'
  const status = placing
    ? picked >= 0
      ? `Place your ${FLEET[picked].name} (${FLEET[picked].len}) — R rotates`
      : allPlaced
        ? 'Fleet ready — start the battle, or tap a ship to move it'
        : 'Pick a ship to place'
    : game.over
      ? title
      : cpuTurn
        ? 'The computer is aiming…'
        : news || 'Your shot'

  const ownBoard = (
    <div className="sh-side">
      <h3 className="sh-title">Your fleet</h3>
      <div
        className="sh-grid"
        data-placing={placing || undefined}
        role="grid"
        aria-label="Your fleet"
        onMouseLeave={() => setHover(-1)}
        onKeyDown={(event) => gridArrows(event, SEA, SEA)}
      >
        {grid.map((ship, index) => {
          const shot = game ? game.theirShots[index] : 0
          const inPreview = preview?.cells.includes(index)
          const label = `${coord(index)}: ${ship ? FLEET[ship - 1].name : 'water'}${
            shot === MISS ? ', missed' : shot === HIT ? ', hit' : shot === SUNK ? ', sunk' : ''
          }`
          return (
            <button
              key={index}
              type="button"
              data-i={index}
              className="sh-cell"
              data-hull={hullShape(grid, index)}
              data-picked={placing && ship === picked + 1 ? true : undefined}
              data-preview={inPreview ? (preview?.ok ? 'ok' : 'bad') : undefined}
              data-shot={shot || undefined}
              data-last={index === lastThem || undefined}
              tabIndex={index === 0 ? 0 : -1}
              aria-label={label}
              onMouseEnter={() => setHover(index)}
              onFocus={() => setHover(index)}
              onClick={() => clickOwn(index)}
            >
              {shot ? <i className="sh-mark" /> : null}
            </button>
          )
        })}
      </div>
      {game ? <Fleet fleet={game.you} shots={game.theirShots} label="Your ships" /> : null}
    </div>
  )

  return (
    <GameShell
      id={`ships.${level}`}
      title="Sea Battle"
      lede="Place your fleet, then trade shots with the computer. Sink all five enemy ships before it finds yours."
      phase={phase}
      bestMode="none"
      saved={saved}
      share={() => ({
        mode: words.level(`ships.${level}`),
        lines: [
          game?.over === 1 ? words.L('I won', 'मैं जीता') : words.L('The computer won', 'कंप्यूटर जीता'),
          words.L(`${hits} hits from ${shots} shots`, `${shots} में से ${hits} निशाने लगे`),
        ],
        grid: [shareBar(hits, shots)],
      })}
      result="banner"
      overTitle={title}
      wonTitle={title}
      message={game?.over ? `${hits} hits from ${shots} shots.` : undefined}
      hud={[
        { label: 'Wins', value: record.win, tone: 'accent' },
        { label: 'Losses', value: record.loss },
        { label: 'Accuracy', value: shots ? `${Math.round((hits / shots) * 100)}%` : '—' },
      ]}
      onRestart={restart}
      maxWidth={900}
      help={
        placing
          ? [
              ['Click', 'place or pick up a ship'],
              ['R', 'rotate'],
            ]
          : [
              ['Click', 'fire'],
              ['Arrows', 'aim'],
              ['Enter', 'fire'],
            ]
      }
      toolbar={
        <>
          <Segmented
            label="Opponent"
            value={level}
            onChange={(value) =>
              askFirst(
                () => {
                  setLevel(value)
                  restart()
                },
                // Each opponent keeps an unfinished battle of its own.
                { lost: value === level },
              )
            }
            options={[
              { value: 'easy', label: 'Easy' },
              { value: 'medium', label: 'Medium' },
              { value: 'hard', label: 'Hard' },
            ]}
          />
          <Segmented
            label="First shot"
            value={first}
            onChange={(value) =>
              askFirst(() => {
                setFirst(value)
                restart()
              })
            }
            options={[
              { value: 'you', label: 'You' },
              { value: 'cpu', label: 'Computer' },
            ]}
          />
        </>
      }
    >
      <StatusRow
        color={game && !game.over ? (cpuTurn ? '#ff6b5b' : '#c9f150') : undefined}
        thinking={cpuTurn}
        extra={
          game ? (
            <span className="board-tally" aria-label={`${hits} hits from ${shots} shots`}>
              {hits}/{shots} hits
            </span>
          ) : null
        }
      >
        {status}
      </StatusRow>
      {placing ? (
        <div className="sh-place">
          {ownBoard}
          <div className="sh-dock">
            <h3 className="sh-title">Ships</h3>
            <ul className="sh-ships">
              {FLEET.map((ship, i) => (
                <li key={ship.name}>
                  <button
                    type="button"
                    className="sh-ship"
                    data-placed={placements[i].at >= 0 || undefined}
                    aria-pressed={picked === i}
                    onClick={() => (placements[i].at >= 0 ? pickUp(i) : (setPicked(i), sfx('select')))}
                  >
                    <span className="sh-pips" aria-hidden="true">
                      {Array.from({ length: ship.len }, (_, k) => (
                        <i key={k} />
                      ))}
                    </span>
                    <span>{ship.name}</span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="sh-actions">
              <button type="button" className="btn btn-sm" onClick={rotate} title="Rotate (R)">
                <RotateCw size={14} aria-hidden="true" /> {horiz ? 'Horizontal' : 'Vertical'}
              </button>
              <button type="button" className="btn btn-sm" onClick={shuffle}>
                <Shuffle size={14} aria-hidden="true" /> Random
              </button>
              <button type="button" className="btn btn-sm" onClick={clearAll}>
                <Trash2 size={14} aria-hidden="true" /> Clear
              </button>
            </div>
            <button type="button" className="btn btn-primary sh-start" disabled={!allPlaced} onClick={begin}>
              <Crosshair size={16} aria-hidden="true" /> Start battle
            </button>
          </div>
        </div>
      ) : (
        <div className="sh-boards">
          <div className="sh-side is-enemy">
            <h3 className="sh-title">Enemy waters</h3>
            <div
              className="sh-grid"
              data-aiming={yourTurn || undefined}
              role="grid"
              aria-label="Enemy waters"
              onKeyDown={(event) => gridArrows(event, SEA, SEA)}
            >
              {game.yourShots.map((shot, index) => {
                const ship = game.them[index]
                const reveal = shot === SUNK || (game.over !== 0 && ship)
                return (
                  <button
                    key={index}
                    type="button"
                    data-i={index}
                    className="sh-cell"
                    data-hull={reveal ? hullShape(game.them, index) : undefined}
                    data-ghost={reveal && !shot ? true : undefined}
                    data-shot={shot || undefined}
                    data-last={index === lastYou || undefined}
                    data-open={yourTurn && !shot ? true : undefined}
                    tabIndex={index === (lastYou >= 0 ? lastYou : 0) ? 0 : -1}
                    aria-disabled={!yourTurn || !!shot}
                    aria-label={`${coord(index)}: ${
                      shot === MISS ? 'miss' : shot === HIT ? 'hit' : shot === SUNK ? 'sunk' : 'unknown'
                    }`}
                    onClick={() => shoot(index)}
                  >
                    {shot ? <i className="sh-mark" /> : null}
                  </button>
                )
              })}
            </div>
            <Fleet fleet={game.them} shots={game.yourShots} label="Enemy ships" />
          </div>
          {ownBoard}
        </div>
      )}
    </GameShell>
  )
}
