import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp } from 'lucide-react'
import type { Input } from './input'
import { buzz, unlockAudio } from './sound'

type PressProps = {
  name: string
  label: string
  children?: ReactNode
  input?: RefObject<Input>
  /** Called on press (and on each repeat when `repeat` is set). */
  onPress?: (name: string) => void
  /** Auto-repeat interval in ms while held, for moves like sideways shifts. */
  repeat?: number
  className?: string
}

/**
 * A touch button that behaves like a held key: pointer capture keeps it held
 * when a thumb drifts, and losing capture always releases it.
 */
export function PadButton({ name, label, children, input, onPress, repeat, className }: PressProps) {
  const timer = useRef<number | undefined>(undefined)
  const delay = useRef<number | undefined>(undefined)
  useEffect(
    () => () => {
      window.clearInterval(timer.current)
      window.clearTimeout(delay.current)
    },
    [],
  )
  const stop = () => {
    window.clearInterval(timer.current)
    window.clearTimeout(delay.current)
    input?.current?.release(name)
  }
  return (
    <button
      type="button"
      className={className ? `game-pad-btn ${className}` : 'game-pad-btn'}
      aria-label={label}
      data-key={name}
      onPointerDown={(event) => {
        event.preventDefault()
        unlockAudio()
        buzz(8)
        event.currentTarget.setPointerCapture(event.pointerId)
        input?.current?.press(name)
        onPress?.(name)
        if (repeat && onPress) {
          window.clearInterval(timer.current)
          window.clearTimeout(delay.current)
          delay.current = window.setTimeout(() => {
            timer.current = window.setInterval(() => onPress(name), repeat)
          }, 180)
        }
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onLostPointerCapture={stop}
      onContextMenu={(event) => event.preventDefault()}
    >
      {children ?? label}
    </button>
  )
}

const ICONS = { up: ArrowUp, down: ArrowDown, left: ArrowLeft, right: ArrowRight } as const
type Dir = keyof typeof ICONS

/** A directional pad. Pass `dirs` to show only some arrows. */
export function DPad({
  input,
  onPress,
  repeat,
  dirs = ['up', 'left', 'right', 'down'],
}: {
  input?: RefObject<Input>
  onPress?: (name: string) => void
  repeat?: number
  dirs?: Dir[]
}) {
  const row = !dirs.includes('up') && !dirs.includes('down')
  return (
    <div className={row ? 'game-dpad is-row' : 'game-dpad'}>
      {dirs.map((dir) => {
        const Icon = ICONS[dir]
        return (
          <PadButton
            key={dir}
            name={dir}
            label={dir}
            input={input}
            onPress={onPress}
            repeat={repeat}
            className={`is-${dir}`}
          >
            <Icon size={22} aria-hidden="true" />
          </PadButton>
        )
      })}
    </div>
  )
}

/** Lays out a d-pad on the left and action buttons on the right. */
export function TouchPad({ children }: { children: ReactNode }) {
  return <div className="game-pad">{children}</div>
}

export function PadActions({ children }: { children: ReactNode }) {
  return <div className="game-pad-actions">{children}</div>
}
