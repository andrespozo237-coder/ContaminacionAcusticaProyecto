/**
 * Reproduce un tono puro suave de verificación en un solo canal estéreo ('izquierdo' o 'derecho')
 * usando Web Audio API sin requerir archivos externos.
 */
export async function reproducirTonoLateral(lado, duracionSeg = 0.65) {
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) {
    throw new Error('Tu navegador no soporta Web Audio API.')
  }

  const ctx = new AudioCtx()
  if (ctx.state === 'suspended') {
    await ctx.resume()
  }

  const ahora = ctx.currentTime
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()

  osc.type = 'sine'
  osc.frequency.setValueAtTime(lado === 'izquierdo' ? 480 : 580, ahora)

  // Envolvente suave para evitar chasquidos al iniciar o cortar el tono
  gain.gain.setValueAtTime(0.0001, ahora)
  gain.gain.exponentialRampToValueAtTime(0.22, ahora + 0.04)
  gain.gain.setValueAtTime(0.22, ahora + Math.max(0.08, duracionSeg - 0.08))
  gain.gain.exponentialRampToValueAtTime(0.0001, ahora + duracionSeg)

  osc.connect(gain)

  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner()
    panner.pan.setValueAtTime(lado === 'izquierdo' ? -1 : 1, ahora)
    gain.connect(panner)
    panner.connect(ctx.destination)
  } else {
    const merger = ctx.createChannelMerger(2)
    gain.connect(merger, 0, lado === 'izquierdo' ? 0 : 1)
    merger.connect(ctx.destination)
  }

  osc.start(ahora)
  osc.stop(ahora + duracionSeg + 0.02)

  return new Promise((resolve) => {
    osc.onended = () => {
      ctx.close().catch(() => {})
      resolve()
    }
  })
}
