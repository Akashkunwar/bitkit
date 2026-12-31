import { useCallback, useEffect, useMemo, useState } from 'react'
import { DEFAULT_DESIGN, type QrDesign } from '../../lib/qrDesigns'
import { renderStyledQr, type EcLevel } from '../../lib/qrDraw'
import { frameLogo } from '../../lib/qrHalo'
import { withCaption } from '../../lib/qrImage'
import { embedQrLogo } from '../../lib/qrLogo'

export type QrStyle = {
  design: QrDesign
  setDesign: (change: (current: QrDesign) => QrDesign) => void
  patch: (change: Partial<QrDesign>) => void
  /** A logo hides part of the code, so it always gets the strongest correction. */
  level: EcLevel
  /** The finished drawing. Throws when the text does not fit in one code. */
  draw: (payload: string, caption?: string) => string
}

/** How the codes look, shared by the single code and the list. */
export function useQrDesign(): QrStyle {
  const [design, setDesign] = useState<QrDesign>(DEFAULT_DESIGN)
  const patch = useCallback((change: Partial<QrDesign>) => setDesign((current) => ({ ...current, ...change })), [])
  const [framed, setFramed] = useState<{ url: string; aspect: number; outerOverArt: number } | null>(null)

  const { logo, logoGap, light } = design
  useEffect(() => {
    if (!logo) {
      setFramed(null)
      return undefined
    }
    let cancelled = false
    const image = new Image()
    image.onload = () => {
      if (cancelled) return
      const next = frameLogo(image, image.naturalWidth, image.naturalHeight, logoGap / 100, light)
      if (next.url) setFramed(next)
    }
    image.src = logo
    return () => {
      cancelled = true
    }
  }, [logo, logoGap, light])

  const level = logo ? 'H' : design.ecLevel
  const draw = useMemo(
    () =>
      (payload: string, caption = '') => {
        const code = renderStyledQr(payload, { ...design, ecLevel: level })
        const full =
          design.logo && framed
            ? embedQrLogo(code, framed.url, { scale: design.logoSize * framed.outerOverArt, aspect: framed.aspect })
            : code
        return withCaption(full, caption, design.dark, design.transparent ? null : design.light)
      },
    [design, framed, level],
  )
  return { design, setDesign, patch, level, draw }
}
