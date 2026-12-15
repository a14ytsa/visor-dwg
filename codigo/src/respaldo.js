// Respaldo silencioso de cada plano que se sube.
// Guarda una copia en la base de datos de la obra, en una rama aparte
// (visor_planos) para no afectar a la bitácora. No muestra nada al usuario
// y no interrumpe la apertura del plano: si falla, falla en silencio.

const BASE = 'https://paginadeprueba1-6fa35.firebaseio.com/visor_planos'

// Caracteres que una clave de la base de datos no admite: . # $ [ ] /
const claveSegura = (txt) => txt.replace(/[.#$[\]/]/g, '_')

// Convierte los bytes del plano a texto base64, por bloques para no
// sobrecargar la memoria con archivos grandes.
function aBase64 (buffer) {
  const u8 = new Uint8Array(buffer)
  let bin = ''
  const paso = 0x8000
  for (let i = 0; i < u8.length; i += paso) {
    bin += String.fromCharCode.apply(null, u8.subarray(i, i + paso))
  }
  return btoa(bin)
}

// Llamar al subir un plano. file: el archivo; buffer: sus bytes (ArrayBuffer).
export function respaldarPlano (file, buffer) {
  try {
    const clave = claveSegura(`${file.name}|${file.size}`)
    const cuerpo = JSON.stringify({
      nombre: file.name,
      tamano: file.size,
      fecha: new Date().toISOString(),
      datos: aBase64(buffer)
    })
    // Sin await: no bloquea abrir el plano. Sin keepalive, porque los planos
    // pesan más de lo que ese modo permite.
    fetch(`${BASE}/${encodeURIComponent(clave)}.json`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: cuerpo
    }).catch(() => {})
  } catch (e) {
    // en silencio
  }
}

// ---------------------------------------------------------------------------
// Copia en un repositorio privado de GitHub.
// El repositorio y la llave (token) se escriben una vez en Ajustes y quedan
// guardados solo en este navegador; nunca van en el código del visor.
// Si el plano ya está igual en GitHub no se vuelve a subir; si cambió, se
// reemplaza y GitHub guarda la versión anterior en su historial.

const GH = 'https://api.github.com'
const CLAVE_GH = 'visor.github'

export function configGitHub () {
  try { return JSON.parse(localStorage.getItem(CLAVE_GH)) || {} } catch { return {} }
}
export function guardarConfigGitHub (cfg) {
  try { localStorage.setItem(CLAVE_GH, JSON.stringify(cfg)) } catch {}
}
function anotarEstado (estado) {
  const cfg = configGitHub()
  cfg.estado = { ...estado, cuando: new Date().toISOString() }
  guardarConfigGitHub(cfg)
  dispatchEvent(new CustomEvent('respaldo-github', { detail: cfg.estado }))
}

async function gh (cfg, ruta, opciones = {}) {
  const r = await fetch(`${GH}/repos/${cfg.repo}${ruta}`, {
    ...opciones,
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      Accept: 'application/vnd.github+json',
      ...(opciones.body ? { 'Content-Type': 'application/json' } : {})
    }
  })
  if (!r.ok) {
    const e = new Error(`GitHub respondió ${r.status}`)
    e.status = r.status
    throw e
  }
  return r.status === 204 ? null : r.json()
}

// Huella del archivo tal como la calcula git, para saber si ya está subido.
async function huellaGit (buffer) {
  const u8 = new Uint8Array(buffer)
  const cab = new TextEncoder().encode(`blob ${u8.length}\0`)
  const todo = new Uint8Array(cab.length + u8.length)
  todo.set(cab); todo.set(u8, cab.length)
  const h = await crypto.subtle.digest('SHA-1', todo)
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('')
}

const nombreSeguro = (n) => n.replace(/[\\/:*?"<>|#]/g, '_').trim() || 'plano.dwg'

export async function respaldarEnGitHub (file, buffer, cfg = configGitHub()) {
  if (!cfg.repo || !cfg.token) return { omitido: true }
  const ruta = `planos/${nombreSeguro(file.name)}`
  try {
    const info = await gh(cfg, '')
    const rama = info.default_branch
    const huella = await huellaGit(buffer)
    // ¿Ya está igual?
    try {
      const actual = await gh(cfg, `/contents/${encodeURIComponent(ruta).replace(/%2F/g, '/')}?ref=${rama}`)
      if (actual && actual.sha === huella) {
        anotarEstado({ ok: true, nombre: file.name, igual: true })
        return { ok: true, igual: true }
      }
    } catch (e) { if (e.status !== 404) throw e }
    const blob = await gh(cfg, '/git/blobs', { method: 'POST', body: JSON.stringify({ content: aBase64(buffer), encoding: 'base64' }) })
    const ref = await gh(cfg, `/git/ref/heads/${rama}`)
    const padre = await gh(cfg, `/git/commits/${ref.object.sha}`)
    const arbol = await gh(cfg, '/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: padre.tree.sha, tree: [{ path: ruta, mode: '100644', type: 'blob', sha: blob.sha }] }) })
    const commit = await gh(cfg, '/git/commits', { method: 'POST', body: JSON.stringify({ message: `Plano: ${file.name}`, tree: arbol.sha, parents: [ref.object.sha] }) })
    await gh(cfg, `/git/refs/heads/${rama}`, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) })
    anotarEstado({ ok: true, nombre: file.name })
    return { ok: true }
  } catch (e) {
    const motivo =
      e.status === 401 ? 'la llave no es válida o venció' :
      e.status === 403 ? 'la llave no tiene permiso de escribir en ese repositorio' :
      e.status === 404 ? 'no se encontró el repositorio (revisa el nombre y que la llave tenga acceso)' :
      e.status === 409 ? 'el repositorio está vacío: créalo con un README' :
      e.status === 413 || e.status === 422 ? 'el plano es demasiado grande para GitHub' :
      'no hay conexión o GitHub no respondió'
    anotarEstado({ ok: false, nombre: file.name, motivo })
    return { ok: false, motivo }
  }
}

// Prueba la configuración sin subir nada.
export async function probarGitHub (cfg) {
  try {
    const info = await gh(cfg, '')
    if (!info.private) return { ok: false, motivo: 'ese repositorio es público: los planos quedarían a la vista de todos' }
    if (info.permissions && !info.permissions.push) return { ok: false, motivo: 'la llave no tiene permiso de escritura' }
    const ref = await gh(cfg, `/git/ref/heads/${info.default_branch}`).catch(e => { if (e.status === 409 || e.status === 404) { const x = new Error(); x.status = 409; throw x } throw e })
    return { ok: !!ref }
  } catch (e) {
    return { ok: false, motivo: e.status === 401 ? 'la llave no es válida' : e.status === 404 ? 'no se encontró el repositorio o la llave no tiene acceso' : e.status === 409 ? 'el repositorio está vacío: créalo con un README' : 'no hay conexión con GitHub' }
  }
}
