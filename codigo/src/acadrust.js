// Lector de DWG con acadrust: corre en un worker para no congelar la pantalla.
let worker = null, seq = 0
const pend = new Map()

function getWorker () {
  if (worker) return worker
  worker = new Worker(new URL('./acadrust-worker.js', import.meta.url), { type: 'module' })
  worker.onmessage = (e) => {
    const p = pend.get(e.data.id); if (!p) return
    pend.delete(e.data.id)
    // El módulo Rust se queda con toda la memoria que usó (unos 600 MB con un plano
    // grande) y en el iPhone eso hacía que Safari cerrara la página al guardar.
    // Se cierra el worker al terminar cada trabajo para devolver esa memoria.
    if (!pend.size) { worker.terminate(); worker = null }
    e.data.ok ? p.resolve(e.data) : p.reject(new Error(e.data.error))
  }
  worker.onerror = (e) => { for (const p of pend.values()) p.reject(new Error(e.message || 'worker')); pend.clear(); worker = null }
  return worker
}

// DXF (como lo arma el visor al guardar) → DWG. Devuelve { dxf: ArrayBuffer con el DWG, ms }.
export function dxfADwg (bytes) {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pend.set(id, { resolve, reject })
    getWorker().postMessage({ id, bytes, op: 'dxf_a_dwg' }, [bytes])
  })
}

// Devuelve { dxf: ArrayBuffer, ms } o lanza un error si acadrust no puede leer el archivo.
export function dwgADxf (bytes) {
  const id = ++seq
  return new Promise((resolve, reject) => {
    pend.set(id, { resolve, reject })
    getWorker().postMessage({ id, bytes }, [bytes])
  })
}
