import { useEffect, useRef } from 'react'
import { useI18n } from '../../lib/i18n'
import { SOCIAL_PLATFORMS, SOCIAL_SIZES, sizeWord, type SocialSize } from '../../lib/socialSizes'

type Props = { chosen: string[]; onChange: (ids: string[]) => void }

/** Every size with a tick box, in groups by platform. */
export function SizePicker({ chosen, onChange }: Props) {
  const { language } = useI18n()
  return (
    <div className="simg-sizes">
      {SOCIAL_PLATFORMS.map((platform) => (
        <fieldset key={platform} className="soc-fieldset">
          <legend>{platform}</legend>
          {SOCIAL_SIZES.filter((size) => size.platform === platform).map((size) => (
            <label key={size.id} className="row simg-tick">
              <input
                type="checkbox"
                checked={chosen.includes(size.id)}
                onChange={(event) =>
                  onChange(event.target.checked ? [...chosen, size.id] : chosen.filter((id) => id !== size.id))
                }
              />
              <span>
                {sizeWord(size, language)}{' '}
                <span className="muted">
                  {size.width}×{size.height}
                </span>
              </span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  )
}

/** The longest side of a small picture. */
const THUMB = 360

/** How the design looks at one size. Drawn small, so many can stand together. */
export function SizeThumb({
  size,
  draw,
  note,
}: {
  size: SocialSize
  /** Draws at full size; the scale is already set. Says whether the words did not fit. */
  draw: (ctx: CanvasRenderingContext2D, size: SocialSize) => void
  note?: string
}) {
  const { language } = useI18n()
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const scale = Math.min(1, THUMB / Math.max(size.width, size.height))
    el.width = Math.max(1, Math.round(size.width * scale))
    el.height = Math.max(1, Math.round(size.height * scale))
    ctx.setTransform(scale, 0, 0, scale, 0, 0)
    draw(ctx, size)
  }, [size, draw])
  const name = `${size.platform} ${sizeWord(size, language)}`
  return (
    <figure className="simg-thumb">
      <div>
        <canvas ref={canvas} role="img" aria-label={name} />
      </div>
      <figcaption>
        {name}
        <span className="muted">
          {size.width}×{size.height}
        </span>
        {note ? <span className="simg-warn">{note}</span> : null}
      </figcaption>
    </figure>
  )
}
