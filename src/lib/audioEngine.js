// Motor de audio local con Web Audio API: bucle continuo calibrado sobre umbral de Zhao et al. (2022)
// y detección de picos por FFT + RMS dBFS sobre la pista sin atenuar (sin micrófono)

// Atenuación fija de salida (-8.0 dB, gain ≈ 0.3981) aplicada por igual a ruido.mp3 (-14.3 LUFS / -15.5 dBFS RMS)
// y calma.mp3 (-49.3 LUFS), calculada con la fórmula de Zhao et al. (2022, p. 19) sobre el estímulo original
// calibracion_zhao_v3.wav (RMS = 0.000399 = -68.0 dBFS, umbral promedio ~29.4 dBA):
//   Objetivo sobre umbral: 74 - 29.4 = 44.6 dB
//   Diferencia pista vs estímulo: -15.5 - (-68.0) = 52.5 dB
//   Ganancia requerida: 44.6 - 52.5 = -7.9 dB ≈ -8.0 dB (gain ≈ 0.40) -> ruido ~74 dBA, calma ~39 dBA (Δ = 35 dB).
export const ATENUACION_SALIDA_ZHAO_DB = -8.0
export const GAIN_SALIDA_ZHAO = Number(Math.pow(10, ATENUACION_SALIDA_ZHAO_DB / 20).toFixed(6)) // 0.398107

const audioArrayBufferCache = new Map()

/**
 * Precarga en memoria (y caché HTTP) el ArrayBuffer del MP3 sin requerir AudioContext previo.
 */
export function precargarAudio(tipoEscenario) {
  const clave = tipoEscenario === 'ruido' ? 'ruido' : 'calma'
  if (audioArrayBufferCache.has(clave)) {
    return audioArrayBufferCache.get(clave)
  }
  const ruta = clave === 'ruido' ? '/audio/ruido.mp3' : '/audio/calma.mp3'
  const promesa = fetch(ruta)
    .then((resp) => {
      if (!resp.ok) {
        throw new Error(`No se pudo cargar la pista de audio: ${ruta}`)
      }
      return resp.arrayBuffer()
    })
    .catch((err) => {
      audioArrayBufferCache.delete(clave)
      throw err
    })
  audioArrayBufferCache.set(clave, promesa)
  return promesa
}

export class AudioEngine {
  constructor() {
    this.ctx = null
    this.source = null
    this.gainNode = null
    this.analyser = null
    this.timerId = null
    this.running = false
    this.lastPeakAt = 0
    this.peakTimestamps = []
    this.latestEnergy = 0
    this.bandHistory = []
    this.dbHistory = []
  }

  async iniciar(tipoEscenario, onUpdate) {
    this.detener()

    const AudioCtx = window.AudioContext || window.webkitAudioContext
    this.ctx = new AudioCtx()
    const resumePromesa = this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve()

    const [rawBuffer] = await Promise.all([precargarAudio(tipoEscenario), resumePromesa])
    // Copiamos el ArrayBuffer porque decodeAudioData desvincula (detaches) el buffer entregado
    const audioBuffer = await this.ctx.decodeAudioData(rawBuffer.slice(0))

    this.source = this.ctx.createBufferSource()
    this.source.buffer = audioBuffer
    this.source.loop = true

    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.35

    this.gainNode = this.ctx.createGain()
    this.gainNode.gain.value = GAIN_SALIDA_ZHAO

    // El AnalyserNode lee la señal antes del GainNode para mantener consistencia en el grafo de audio
    this.source.connect(this.analyser)
    this.analyser.connect(this.gainNode)
    this.gainNode.connect(this.ctx.destination)

    this.lastPeakAt = 0
    this.peakTimestamps = []
    this.bandHistory = []
    this.dbHistory = []
    this.running = true

    this.source.start(0)

    const freqBins = new Uint8Array(this.analyser.frequencyBinCount)
    const timeBuf = new Float32Array(this.analyser.fftSize)
    const maxVentana = 40

    this.timerId = window.setInterval(() => {
      if (!this.running || !this.analyser) return

      this.analyser.getByteFrequencyData(freqBins)
      this.analyser.getFloatTimeDomainData(timeBuf)

      let sumSq = 0
      for (let i = 0; i < timeBuf.length; i++) {
        sumSq += timeBuf[i] * timeBuf[i]
      }
      const rms = Math.sqrt(sumSq / timeBuf.length) + 1e-9
      const rmsDb = 20 * Math.log10(rms)

      let sumBand = 0
      const binInicio = 28
      const binFin = Math.min(210, freqBins.length)
      for (let i = binInicio; i < binFin; i++) {
        sumBand += freqBins[i]
      }
      const bandMean = sumBand / (binFin - binInicio)

      this.latestEnergy = Math.max(0, Math.min(100, Math.round(((rmsDb + 60) / 56) * 100)))

      let esPico = false
      const ahora = performance.now()

      if (this.bandHistory.length >= 12) {
        const n = this.bandHistory.length
        let muBand = 0
        let muDb = 0
        for (let i = 0; i < n; i++) {
          muBand += this.bandHistory[i]
          muDb += this.dbHistory[i]
        }
        muBand /= n
        muDb /= n

        let varBand = 0
        for (let i = 0; i < n; i++) {
          const d = this.bandHistory[i] - muBand
          varBand += d * d
        }
        const sdBand = Math.max(Math.sqrt(varBand / n), 2.5)

        const saltoEspectral = bandMean > muBand + 1.8 * sdBand
        const saltoVolumen = rmsDb > muDb + 3.5
        if (rmsDb > -32 && (saltoEspectral || saltoVolumen) && ahora - this.lastPeakAt > 2500) {
          esPico = true
          this.lastPeakAt = ahora
          this.peakTimestamps.push(ahora)
        }
      }

      this.bandHistory.push(bandMean)
      this.dbHistory.push(rmsDb)
      if (this.bandHistory.length > maxVentana) {
        this.bandHistory.shift()
        this.dbHistory.shift()
      }

      if (onUpdate) {
        onUpdate({
          energiaPct: this.latestEnergy,
          picosRuido: this.peakTimestamps.length,
          rmsDb: Number(rmsDb.toFixed(1)),
          esPico
        })
      }
    }, 150)
  }

  obtenerResumen() {
    return {
      picosRuido: this.peakTimestamps.length,
      peakTimestamps: [...this.peakTimestamps]
    }
  }

  detener() {
    this.running = false
    if (this.timerId) {
      clearInterval(this.timerId)
      this.timerId = null
    }
    if (this.source) {
      try {
        this.source.stop()
      } catch {
        // ya detenido
      }
      this.source.disconnect()
      this.source = null
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {})
      this.ctx = null
    }
    this.analyser = null
    this.gainNode = null
  }
}
