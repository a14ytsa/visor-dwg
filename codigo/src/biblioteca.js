// Biblioteca de planos guardados en el propio dispositivo (IndexedDB del navegador).
// Nada se sube a internet: cada equipo tiene su propia lista.

const DB_NAME = 'visor-dwg'
const STORE = 'planos'
let dbPromise = null

function openDb () {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    dbPromise.catch(() => { dbPromise = null })
  }
  return dbPromise
}

async function tx (mode, fn) {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const store = t.objectStore(STORE)
    let out
    Promise.resolve(fn(store)).then(v => { out = v })
    t.oncomplete = () => resolve(out)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error || new Error('abortado'))
  })
}
const req2p = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error) })

// Un plano se identifica por nombre y tamaño: volver a abrir el mismo archivo no lo duplica.
export const planId = file => `${file.name}|${file.size}`

export async function savePlan (file, bytes) {
  const id = planId(file)
  const now = Date.now()
  return tx('readwrite', async store => {
    const prev = await req2p(store.get(id))
    store.put({
      id,
      name: file.name,
      size: file.size,
      addedAt: prev ? prev.addedAt : now,
      openedAt: now,
      thumb: prev ? prev.thumb : null,
      data: new Blob([bytes])
    })
    return id
  })
}

// Guarda con un id propio (por ejemplo, la copia editada de un plano).
export async function savePlanAs (id, name, bytes) {
  const now = Date.now()
  return tx('readwrite', async store => {
    const prev = await req2p(store.get(id))
    store.put({ id, name, size: bytes.byteLength, addedAt: prev ? prev.addedAt : now, openedAt: now,
      thumb: prev ? prev.thumb : null, data: new Blob([bytes]) })
    return id
  })
}

export async function setThumb (id, thumb) {
  return tx('readwrite', async store => {
    const rec = await req2p(store.get(id))
    if (rec) { rec.thumb = thumb; store.put(rec) }
  })
}

export async function touchPlan (id) {
  return tx('readwrite', async store => {
    const rec = await req2p(store.get(id))
    if (rec) { rec.openedAt = Date.now(); store.put(rec) }
  })
}

// Lista sin los bytes del plano (solo lo necesario para mostrarla).
export async function listPlans () {
  const all = await tx('readonly', store => req2p(store.getAll()))
  return (all || [])
    .map(({ data, ...meta }) => meta)
    .sort((a, b) => b.openedAt - a.openedAt)
}

export async function getPlan (id) {
  return tx('readonly', store => req2p(store.get(id)))
}

export async function deletePlan (id) {
  return tx('readwrite', store => { store.delete(id) })
}

// Pide al navegador que no borre la biblioteca por falta de espacio o inactividad.
export async function askPersistence () {
  try { return navigator.storage && navigator.storage.persist ? await navigator.storage.persist() : false } catch { return false }
}

export async function storageInfo () {
  try { return navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null } catch { return null }
}
