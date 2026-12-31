import { morseUnits } from './textlab'

/** One message at a time: a second press starts over. */
let playing: AudioContext | null = null

export async function playMorse(code: string) {
  const units = morseUnits(code)
  void playing?.close().catch(() => undefined)
  const ctx = new AudioContext()
  playing = ctx
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.frequency.value = 600
  osc.connect(gain)
  gain.connect(ctx.destination)
  gain.gain.value = 0
  osc.start()
  let at = ctx.currentTime + 0.05
  const unit = 0.08
  for (const mark of units) {
    if (mark > 0) {
      gain.gain.setValueAtTime(0.08, at)
      at += mark * unit
      gain.gain.setValueAtTime(0, at)
    } else {
      at += -mark * unit
    }
  }
  osc.stop(at + 0.05)
  osc.onended = () => {
    if (playing !== ctx) return
    playing = null
    void ctx.close()
  }
}
