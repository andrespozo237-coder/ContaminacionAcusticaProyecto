// Evaluador local del modelo RandomForest entrenado con Students Attention Detection Dataset V3

let modeloCache = null

export async function cargarModeloAtencion() {
  if (modeloCache) return modeloCache
  const resp = await fetch('/models/modelo_atencion.json')
  if (!resp.ok) {
    throw new Error('No se pudo cargar /models/modelo_atencion.json')
  }
  modeloCache = await resp.json()
  return modeloCache
}

function evaluarArbol(nodos, vector) {
  let idx = 0
  while (true) {
    const nodo = nodos[idx]
    if (nodo.p !== undefined) {
      return nodo.p
    }
    const val = vector[nodo.f] ?? 0
    idx = val <= nodo.t ? nodo.l : nodo.r
  }
}

export function predecirAtencion(modelo, vector) {
  if (!modelo || !Array.isArray(modelo.trees) || modelo.trees.length === 0) {
    return { clase: 0, etiqueta: 'Atento', probDistraido: 0, probAtento: 1 }
  }

  let sumaProb = 0
  for (let i = 0; i < modelo.trees.length; i++) {
    sumaProb += evaluarArbol(modelo.trees[i], vector)
  }
  const probDistraido = sumaProb / modelo.trees.length
  const umbral = modelo.umbral_distraido ?? 0.5
  const clase = probDistraido >= umbral ? 1 : 0

  return {
    clase,
    etiqueta: clase === 1 ? 'Distraído' : 'Atento',
    probDistraido: Number(probDistraido.toFixed(4)),
    probAtento: Number((1 - probDistraido).toFixed(4))
  }
}
