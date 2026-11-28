// Synthesized buzzer (Web Audio) — no audio files. Browsers block audio until a user
// gesture, so call unlockAudio() from the console's first click (e.g. "Start game").
let ctx: AudioContext | null = null

export function unlockAudio() {
  ctx ??= new AudioContext()
  void ctx.resume()
}

/** Game-end buzzer: long and low. Shot clock: shorter and higher, e.g. buzz(800, 320). */
export function buzz(durationMs = 1500, freq = 190) {
  if (!ctx) return
  const t = ctx.currentTime
  const end = t + durationMs / 1000
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.35, t)
  gain.gain.setValueAtTime(0.35, end - 0.05)
  gain.gain.linearRampToValueAtTime(0, end)
  gain.connect(ctx.destination)
  // Two slightly detuned sawtooths give the harsh arena-horn sound.
  for (const f of [freq, freq * 1.01]) {
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.value = f
    osc.connect(gain)
    osc.start(t)
    osc.stop(end)
  }
}
