/**
 * The band-limited resampler of audioDsp.ts for sound that arrives in pieces, so an hour of audio can change its
 * rate without all of it being in memory first.
 */

const ZERO_CROSSINGS = 16

function kernel(x: number): number {
  const at = Math.abs(x)
  if (at >= ZERO_CROSSINGS) return 0
  const sinc = at === 0 ? 1 : Math.sin(Math.PI * at) / (Math.PI * at)
  const p = 0.5 + at / (2 * ZERO_CROSSINGS)
  return sinc * (0.42 - 0.5 * Math.cos(2 * Math.PI * p) + 0.08 * Math.cos(4 * Math.PI * p))
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a)

export class StreamResampler {
  private readonly up: number
  private readonly down: number
  private readonly half: number
  private readonly phases: Float32Array[] = []
  private readonly direct: boolean
  private held: Float32Array[]
  /** Input position of the first held sample. */
  private base = 0
  private received = 0
  private written = 0

  constructor(
    from: number,
    to: number,
    private readonly channelCount: number,
  ) {
    const common = gcd(Math.round(from), Math.round(to))
    this.up = Math.round(to) / common
    this.down = Math.round(from) / common
    this.direct = this.up === this.down
    this.half = Math.ceil(ZERO_CROSSINGS / Math.min(1, this.up / this.down))
    this.held = Array.from({ length: channelCount }, () => new Float32Array(0))
  }

  /** Filter for one position between two input samples; there are only `up` different ones. */
  private phase(index: number): Float32Array {
    const cutoff = Math.min(1, this.up / this.down)
    return (this.phases[index] ??= Float32Array.from(
      { length: this.half * 2 + 1 },
      (_, i) => kernel((i - this.half - index / this.up) * cutoff) * cutoff,
    ))
  }

  /** Takes the next piece and returns what is ready. Pieces come out a little later than they go in. */
  push(channels: Float32Array[]): Float32Array[] {
    if (this.direct) return channels
    const added = channels[0]?.length ?? 0
    this.held = this.held.map((old, c) => {
      const next = new Float32Array(old.length + added)
      next.set(old)
      next.set(channels[c] ?? channels[0], old.length)
      return next
    })
    this.received += added
    return this.produce(false)
  }

  /** The tail. Call once at the end. */
  finish(): Float32Array[] {
    return this.direct ? this.held : this.produce(true)
  }

  private produce(last: boolean): Float32Array[] {
    const { up, down, half } = this
    const total = Math.round((this.received * up) / down)
    // The filter reaches `half` samples past the centre, which must have arrived.
    const ready = Math.floor(((this.received - 1 - half) * up) / down)
    const end = last ? total : Math.max(this.written, Math.min(total, ready))
    const out = Array.from({ length: this.channelCount }, () => new Float32Array(Math.max(0, end - this.written)))
    for (let o = this.written; o < end; o += 1) {
      const whole = Math.floor((o * down) / up)
      const weights = this.phase((o * down) % up)
      const from = whole - half
      const lo = Math.max(from, this.base, 0)
      const hi = Math.min(whole + half, this.received - 1)
      for (let c = 0; c < this.channelCount; c += 1) {
        const held = this.held[c]
        let sum = 0
        for (let i = lo; i <= hi; i += 1) sum += held[i - this.base] * weights[i - from]
        out[c][o - this.written] = sum
      }
    }
    this.written = Math.max(this.written, end)
    const keep = Math.max(this.base, Math.floor((this.written * down) / up) - half)
    if (keep > this.base) {
      this.held = this.held.map((held) => held.slice(keep - this.base))
      this.base = keep
    }
    return out
  }
}
