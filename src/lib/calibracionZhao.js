// Reproductor en bucle del estímulo de calibración por umbral exacto de Zhao et al. (2022)
// Archivo WAV PCM 24-bit: ruido blanco 80-8000 Hz, 1 s, rampas raised-cosine 100 ms, RMS = 0.000399 (-67.98 dBFS / 26 dB Praat)

const RUTA_CALIBRACION_ZHAO = '/audio/calibracion_zhao_v3.wav'
let calibracionBufferPromise = null

/**
 * Precarga en caché el archivo WAV 24-bit sin compresión para reproducción instantánea.
 */
export function precargarCalibracionZhao() {
  if (calibracionBufferPromise) {
    return calibracionBufferPromise
  }
  calibracionBufferPromise = fetch(RUTA_CALIBRACION_ZHAO)
    .then((resp) => {
      if (!resp.ok) {
        throw new Error(`No se pudo cargar el estímulo de calibración: ${RUTA_CALIBRACION_ZHAO}`)
      }
      return resp.arrayBuffer()
    })
    .catch((err) => {
      calibracionBufferPromise = null
      throw err
    })
  return calibracionBufferPromise
}

export class CalibradorZhao {
  constructor() {
    this.ctx = null
    this.source = null
    this.gainNode = null
    this.running = false
  }

  async iniciar() {
    this.detener()

    const AudioCtx = window.AudioContext || window.webkitAudioContext
    if (!AudioCtx) {
      throw new Error('Tu navegador no soporta Web Audio API.')
    }

    this.ctx = new AudioCtx()
    const resumePromesa = this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve()
    const [rawBuffer] = await Promise.all([precargarCalibracionZhao(), resumePromesa])

    const audioBuffer = await this.ctx.decodeAudioData(rawBuffer.slice(0))

    this.source = this.ctx.createBufferSource()
    this.source.buffer = audioBuffer
    this.source.loop = true

    // Ganancia unitaria exacta (1.0) para preservar RMS = 0.000399 (-67.98 dBFS / 26.00 dB Praat)
    this.gainNode = this.ctx.createGain()
    this.gainNode.gain.value = 1.0

    this.source.connect(this.gainNode)
    this.gainNode.connect(this.ctx.destination)

    this.running = true
    this.source.start(0)
  }

  detener() {
    this.running = false
    if (this.source) {
      try {
        this.source.stop()
      } catch {
        // ya detenido
      }
      try {
        this.source.disconnect()
      } catch {
        // ignorar
      }
      this.source = null
    }
    if (this.gainNode) {
      try {
        this.gainNode.disconnect()
      } catch {
        // ignorar
      }
      this.gainNode = null
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {})
      this.ctx = null
    }
  }
}
