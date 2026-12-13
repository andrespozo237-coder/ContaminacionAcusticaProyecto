// Motor de audio local con Web Audio API: bucle continuo calibrado sobre umbral de Zhao et al. (2022)
// y detección de picos por FFT + RMS dBFS sobre la pista sin atenuar (sin micrófono)

// Ganancias calibradas por condición usando la fórmula de Zhao et al. (2022, p. 19) con el umbral
// validado en interior silencioso (Expt 1c, p. 6: ~26.0 dB(A)) sobre calibracion_zhao_v3.wav
// (RMS = 0.000399 = -68.0 dBFS):
//   - ruido.mp3 (tráfico) y ruido2.mp3 (gente hablando en plaza) (-14.3 LUFS / -15.5 dBFS RMS):
//       objetivo 75.0 dB(A) -> 75.0 - 26.0 = 49.0 dB sobre umbral -> 49.0 - 52.5 = -3.5 dB (gain ≈ 0.6683)
//       resultado estimado: ~72-75 dB(A) en interior silencioso (y < 79 dB(A) en aula, siempre < 85 dB(A)).
//   - calma.mp3 (ambiente) y calma2.mp3 (lluvia ligera) (-49.3 LUFS / -50.5 dBFS RMS):
//       ganancia unitaria 0.0 dB (gain = 1.0) -> +17.5 dB sobre umbral (~40-43 dB(A), ambiente tranquilo
//       claramente audible sin causar fatiga ni desconcentración). Contraste efectivo fijo: 31.5 dB.
export const ATENUACION_RUIDO_ZHAO_DB = -3.5
export const GAIN_RUIDO_ZHAO = Number(Math.pow(10, ATENUACION_RUIDO_ZHAO_DB / 20).toFixed(6)) // 0.668344
export const ATENUACION_CALMA_ZHAO_DB = 0.0
export const GAIN_CALMA_ZHAO = 1.0

export const PISTAS_AUDIO = {
  ruido: {
    clave: 'ruido',
    tipo: 'ruido',
    ruta: '/audio/ruido.mp3',
    etiqueta: 'Ruido urbano con tráfico',
    etiquetaCorta: 'Tráfico'
  },
  ruido2: {
    clave: 'ruido2',
    tipo: 'ruido',
    ruta: '/audio/ruido2.mp3',
    etiqueta: 'Ruido urbano con gente hablando',
    etiquetaCorta: 'Gente hablando'
  },
  calma: {
    clave: 'calma',
    tipo: 'calma',
    ruta: '/audio/calma.mp3',
    etiqueta: 'Calma ambiental',
    etiquetaCorta: 'Ambiente'
  },
  calma2: {
    clave: 'calma2',
    tipo: 'calma',
    ruta: '/audio/calma2.mp3',
    etiqueta: 'Calma con lluvia',
    etiquetaCorta: 'Lluvia'
  }
}

export function resolverPistaAudio(pistaOTipo) {
  if (pistaOTipo && PISTAS_AUDIO[pistaOTipo]) {
    return PISTAS_AUDIO[pistaOTipo]
  }
  return pistaOTipo === 'ruido' ? PISTAS_AUDIO.ruido : PISTAS_AUDIO.calma
}

export function obtenerEtiquetaPista(pista, tipoFallback = 'calma') {
  if (pista && PISTAS_AUDIO[pista]) return PISTAS_AUDIO[pista].etiqueta
  return tipoFallback === 'ruido' ? PISTAS_AUDIO.ruido.etiqueta : PISTAS_AUDIO.calma.etiqueta
}

export function obtenerEtiquetaCortaPista(pista, tipoFallback = 'calma') {
  if (pista && PISTAS_AUDIO[pista]) return PISTAS_AUDIO[pista].etiquetaCorta
  return tipoFallback === 'ruido' ? PISTAS_AUDIO.ruido.etiquetaCorta : PISTAS_AUDIO.calma.etiquetaCorta
}

export function obtenerGainCalibrado(pistaOTipo) {
  const pista = resolverPistaAudio(pistaOTipo)
  return pista.tipo === 'ruido' ? GAIN_RUIDO_ZHAO : GAIN_CALMA_ZHAO
}

const audioArrayBufferCache = new Map()

/**
 * Precarga en memoria (y caché HTTP) el ArrayBuffer del MP3 sin requerir AudioContext previo.
 */
export function precargarAudio(pistaOTipo) {
  const { clave, ruta } = resolverPistaAudio(pistaOTipo)
  if (audioArrayBufferCache.has(clave)) {
    return audioArrayBufferCache.get(clave)
  }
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

  async iniciar(pistaOTipo, onUpdate) {
    this.detener()

    const AudioCtx = window.AudioContext || window.webkitAudioContext
    this.ctx = new AudioCtx()
    const resumePromesa = this.ctx.state === 'suspended' ? this.ctx.resume() : Promise.resolve()

    const [rawBuffer] = await Promise.all([precargarAudio(pistaOTipo), resumePromesa])
    // Copiamos el ArrayBuffer porque decodeAudioData desvincula (detaches) el buffer entregado
    const audioBuffer = await this.ctx.decodeAudioData(rawBuffer.slice(0))

    this.source = this.ctx.createBufferSource()
    this.source.buffer = audioBuffer
    this.source.loop = true

    this.analyser = this.ctx.createAnalyser()
    this.analyser.fftSize = 2048
    this.analyser.smoothingTimeConstant = 0.35

    this.gainNode = this.ctx.createGain()
    this.gainNode.gain.value = obtenerGainCalibrado(pistaOTipo)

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
