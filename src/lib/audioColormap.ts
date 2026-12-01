/**
 * Perceptual colormaps for spectrograms, as 256-entry RGB lookup tables.
 *
 * The tables are built once from the published sixth-order polynomial fits
 * of matplotlib's viridis and magma (Matt Zucker's fits, within a few
 * 8-bit steps of the originals), which keeps this file small and exact enough
 * that the gradient stays perceptually even and readable in greyscale.
 */

export type ColormapId = 'viridis' | 'magma'

type Coeffs = [number, number, number][]

const VIRIDIS: Coeffs = [
  [0.2777273272234177, 0.005407344544966578, 0.3340998053353061],
  [0.1050930431085774, 1.404613529898575, 1.384590162594685],
  [-0.3308618287255563, 0.214847559468213, 0.09509516302823659],
  [-4.634230498983486, -5.799100973351585, -19.33244095627987],
  [6.228269936347081, 14.17993336680509, 56.69055260068105],
  [4.776384997670288, -13.74514537774601, -65.35303263337234],
  [-5.435455855934631, 4.645852612178535, 26.3124352495832],
]

const MAGMA: Coeffs = [
  [-0.002136485053939582, -0.000749655052795221, -0.005386127855323933],
  [0.2516605407371642, 0.6775232436837668, 2.494026599312351],
  [8.353717279216625, -3.577719514958484, 0.3144679030132573],
  [-27.66873308576866, 14.26473078096533, -13.64921318813922],
  [52.17613981234068, -27.94360607168351, 12.94416944238394],
  [-50.76852536473588, 29.04658282127291, 4.23415299384598],
  [18.65570506591883, -11.48977351997711, -5.601961508734096],
]

function buildLut(coeffs: Coeffs): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3)
  for (let i = 0; i < 256; i += 1) {
    const t = i / 255
    for (let c = 0; c < 3; c += 1) {
      let v = 0
      for (let k = coeffs.length - 1; k >= 0; k -= 1) v = v * t + coeffs[k][c]
      lut[i * 3 + c] = Math.round(Math.max(0, Math.min(1, v)) * 255)
    }
  }
  return lut
}

const cache = new Map<ColormapId, Uint8ClampedArray>()

export function colormapLut(id: ColormapId): Uint8ClampedArray {
  let lut = cache.get(id)
  if (!lut) {
    lut = buildLut(id === 'viridis' ? VIRIDIS : MAGMA)
    cache.set(id, lut)
  }
  return lut
}

/** RGB at position t (0 to 1). */
export function colormapAt(id: ColormapId, t: number): [number, number, number] {
  const lut = colormapLut(id)
  const i = Math.round(Math.max(0, Math.min(1, t)) * 255) * 3
  return [lut[i], lut[i + 1], lut[i + 2]]
}
