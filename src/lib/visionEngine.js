// Visión por computadora local con MediaPipe Face Landmarker + inferencia ML (sin grabar ni subir video)
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision'
import { cargarModeloAtencion, predecirAtencion } from './mlClassifier'

const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm'
const MODEL_TASK_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'

let landmarkerPromise = null

async function obtenerFaceLandmarker() {
  if (landmarkerPromise) return landmarkerPromise

  landmarkerPromise = (async () => {
    try {
      const vision = await FilesetResolver.forVisionTasks(WASM_URL)
      try {
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_TASK_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 2,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        })
      } catch {
        return await FaceLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: MODEL_TASK_URL, delegate: 'CPU' },
          runningMode: 'VIDEO',
          numFaces: 2,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true
        })
      }
    } catch (err) {
      landmarkerPromise = null
      throw err
    }
  })()

  return landmarkerPromise
}

/**
 * Precarga en segundo plano el modelo RandomForest local y el motor MediaPipe Face Landmarker.
 */
export function precargarVision() {
  return Promise.all([cargarModeloAtencion(), obtenerFaceLandmarker()]).catch(() => {})
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v))
}

function obtenerAngulosCabeza(matrixData) {
  if (!matrixData || matrixData.length < 16) {
    return { pitch: 0, yaw: 0, roll: 0 }
  }
  // Matriz 4x4 en orden columna-mayor (WebGL / MediaPipe)
  const r00 = matrixData[0]
  const r10 = matrixData[1]
  const r20 = matrixData[2]
  const r21 = matrixData[6]
  const r22 = matrixData[10]

  const pitch = Math.atan2(r21, r22) * (180 / Math.PI)
  const yaw = Math.atan2(-r20, Math.sqrt(r21 * r21 + r22 * r22)) * (180 / Math.PI)
  const roll = Math.atan2(r10, r00) * (180 / Math.PI)
  return { pitch, yaw, roll }
}

function buscarBlendshape(categories, nombre) {
  if (!categories) return 0
  const item = categories.find((c) => c.categoryName === nombre)
  return item ? item.score : 0
}

// Construye exactamente el mismo vector de 14 rasgos que ml/entrenar_modelo.py
export function construirVectorRasgos(result) {
  const faces = result?.faceLandmarks || []
  const noOfFace = Math.min(2, faces.length)

  if (noOfFace === 0) {
    return {
      vector: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      angulos: { pitch: 0, yaw: 0, roll: 0 },
      rostroDetectado: false
    }
  }

  const lm = faces[0]
  const matrix = result.facialTransformationMatrixes?.[0]?.data
  const blend = result.faceBlendshapes?.[0]?.categories
  const angulos = obtenerAngulosCabeza(matrix)

  let minX = 1
  let maxX = 0
  let minY = 1
  let maxY = 0
  for (let i = 0; i < Math.min(468, lm.length); i++) {
    if (lm[i].x < minX) minX = lm[i].x
    if (lm[i].x > maxX) maxX = lm[i].x
    if (lm[i].y < minY) minY = lm[i].y
    if (lm[i].y > maxY) maxY = lm[i].y
  }
  const fw = Math.max(maxX - minX, 0.01)
  const fh = Math.max(maxY - minY, 0.01)

  const leftEyeX = (lm[33].x + lm[133].x) / 2
  const leftEyeY = (lm[33].y + lm[133].y) / 2
  const rightEyeX = (lm[362].x + lm[263].x) / 2
  const rightEyeY = (lm[362].y + lm[263].y) / 2
  const midEyeX = (leftEyeX + rightEyeX) / 2
  const midEyeY = (leftEyeY + rightEyeY) / 2
  const eyeDx = Math.abs(rightEyeX - leftEyeX)

  const noseX = lm[1].x
  const noseY = lm[1].y
  const mouthX = (lm[13].x + lm[14].x) / 2

  const hasIris = lm.length >= 478
  const pupilLeftX = hasIris ? lm[468].x : leftEyeX
  const pupilLeftY = hasIris ? lm[468].y : leftEyeY
  const pupilRightX = hasIris ? lm[473].x : rightEyeX
  const pupilRightY = hasIris ? lm[473].y : rightEyeY

  const poseSide = Math.abs(angulos.yaw) > 20 ? 1 : 0
  const poseDown = angulos.pitch > 18 ? 1 : 0
  const poseForward = poseSide === 0 && poseDown === 0 ? 1 : 0

  const lookOut = Math.max(
    buscarBlendshape(blend, 'eyeLookOutLeft'),
    buscarBlendshape(blend, 'eyeLookOutRight'),
    buscarBlendshape(blend, 'eyeLookInLeft'),
    buscarBlendshape(blend, 'eyeLookInRight')
  )
  const lookVert = Math.max(
    buscarBlendshape(blend, 'eyeLookUpLeft'),
    buscarBlendshape(blend, 'eyeLookUpRight'),
    buscarBlendshape(blend, 'eyeLookDownLeft'),
    buscarBlendshape(blend, 'eyeLookDownRight')
  )
  const blink = (buscarBlendshape(blend, 'eyeBlinkLeft') + buscarBlendshape(blend, 'eyeBlinkRight')) / 2

  const miradaDesviada = lookOut > 0.55 || lookVert > 0.65 || blink > 0.75 || poseSide === 1 || poseDown === 1
  const gazeOnScreen = miradaDesviada ? 0 : 1
  const gazeCenter = gazeOnScreen

  const eyeSpanRatio = clamp(eyeDx / fw, 0, 2)
  const noseOffsetX = clamp((noseX - midEyeX) / fw, -1, 1)
  const noseOffsetY = clamp((noseY - midEyeY) / fh, -1, 1)
  const eyeTilt = clamp((rightEyeY - leftEyeY) / Math.max(eyeDx, 0.001), -1, 1)
  const mouthOffsetX = clamp((mouthX - midEyeX) / fw, -1, 1)
  const pupilOffsetX = clamp(((pupilLeftX - leftEyeX) + (pupilRightX - rightEyeX)) / (2 * fw), -1, 1)
  const pupilOffsetY = clamp(((pupilLeftY - leftEyeY) + (pupilRightY - rightEyeY)) / (2 * fh), -1, 1)

  return {
    vector: [
      1, // face_present
      noOfFace, // no_of_face
      gazeOnScreen, // gaze_on_screen
      poseForward, // pose_forward
      poseSide, // pose_side
      poseDown, // pose_down
      gazeCenter, // gaze_center
      eyeSpanRatio,
      noseOffsetX,
      noseOffsetY,
      eyeTilt,
      mouthOffsetX,
      pupilOffsetX,
      pupilOffsetY
    ],
    angulos,
    rostroDetectado: true
  }
}

export class VisionEngine {
  constructor() {
    this.stream = null
    this.videoEl = null
    this.timerId = null
    this.activo = false
    this.camaraActiva = false
    this.modelo = null
    this.landmarker = null
    this.totalMuestras = 0
    this.muestrasAtentas = 0
    this.totalDistracciones = 0
    this.estabaDistraido = false
    this.distractionTimestamps = []
  }

  async iniciar(videoEl, onSample) {
    this.detener()
    this.videoEl = videoEl
    this.totalMuestras = 0
    this.muestrasAtentas = 0
    this.totalDistracciones = 0
    this.estabaDistraido = false
    this.distractionTimestamps = []

    let streamLocal = null
    try {
      const [modelo, landmarker, stream] = await Promise.all([
        cargarModeloAtencion(),
        obtenerFaceLandmarker(),
        navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
          audio: false
        })
      ])
      streamLocal = stream
      this.modelo = modelo
      this.landmarker = landmarker
      this.stream = stream
    } catch (err) {
      if (streamLocal) {
        for (const track of streamLocal.getTracks()) track.stop()
      }
      throw err
    }

    this.videoEl.srcObject = this.stream
    this.videoEl.muted = true
    this.videoEl.playsInline = true
    await this.videoEl.play()

    this.camaraActiva = true
    this.activo = true

    this.timerId = window.setInterval(() => {
      if (!this.activo || !this.videoEl || this.videoEl.readyState < 2 || this.videoEl.videoWidth === 0) return
      const ahora = performance.now()
      let result
      try {
        result = this.landmarker.detectForVideo(this.videoEl, ahora)
      } catch {
        return
      }

      const { vector, rostroDetectado } = construirVectorRasgos(result)
      const pred = predecirAtencion(this.modelo, vector)

      this.totalMuestras += 1
      const distraido = pred.clase === 1
      if (!distraido) {
        this.muestrasAtentas += 1
      } else if (!this.estabaDistraido) {
        // Contamos cada nuevo evento de distracción (transición Atento -> Distraído)
        this.totalDistracciones += 1
        this.distractionTimestamps.push(ahora)
      }
      this.estabaDistraido = distraido

      const porcentajeAtencion =
        this.totalMuestras > 0
          ? Number(((this.muestrasAtentas / this.totalMuestras) * 100).toFixed(2))
          : null

      if (onSample) {
        onSample({
          etiqueta: pred.etiqueta,
          probDistraido: pred.probDistraido,
          rostroDetectado,
          porcentajeAtencion,
          totalDistracciones: this.totalDistracciones,
          muestras: this.totalMuestras
        })
      }
    }, 500)
  }

  obtenerResumen(peakTimestamps = []) {
    const porcentajeAtencion =
      this.camaraActiva && this.totalMuestras > 0
        ? Number(((this.muestrasAtentas / this.totalMuestras) * 100).toFixed(2))
        : null

    // Correlación: distracciones ocurridas dentro de 0..3000 ms tras un pico de ruido FFT
    let distraccionesEnPico = 0
    if (peakTimestamps.length > 0 && this.distractionTimestamps.length > 0) {
      for (const dt of this.distractionTimestamps) {
        const coincide = peakTimestamps.some((pt) => dt >= pt && dt - pt <= 3000)
        if (coincide) distraccionesEnPico += 1
      }
    }

    return {
      camaraActiva: this.camaraActiva,
      porcentajeAtencion,
      totalDistracciones: this.totalDistracciones,
      distraccionesEnPico,
      totalMuestras: this.totalMuestras
    }
  }

  detener() {
    this.activo = false
    if (this.timerId) {
      clearInterval(this.timerId)
      this.timerId = null
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop()
      }
      this.stream = null
    }
    if (this.videoEl) {
      this.videoEl.srcObject = null
    }
  }
}
