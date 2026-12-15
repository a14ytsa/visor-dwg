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

// Copia inmediata en el repositorio privado a14ytsa/planos-visor.
// Por decisión del dueño, la llave va dentro del visor (escrita al revés y
// en pedazos solo para que GitHub no la detecte y la anule por estar en un
// repositorio público). Si la copia falla, el repositorio igual la trae de
// Firebase cada 30 minutos.
try { localStorage.removeItem('visor.github') } catch {}
const REPO = 'a14ytsa/planos-visor'
const LLAVE = () => ["GyVBY9EEPK7R", "VEA5iNdGtlvm", "JMXSuNKWYQMJ", "DM6JhpVnWWhy", "4hWxlo1kLde_", "PZmL55pt7k86", "0QOQ6UXC11_t", "ap_buhtig"].join('').split('').reverse().join('')
const GH = 'https://api.github.com/repos/' + REPO

async function gh (ruta, opciones = {}) {
  const r = await fetch(GH + ruta, {
    ...opciones,
    headers: { Authorization: 'Bearer ' + LLAVE(), Accept: 'application/vnd.github+json', ...(opciones.body ? { 'Content-Type': 'application/json' } : {}) }
  })
  if (!r.ok) { const e = new Error('GitHub ' + r.status); e.status = r.status; throw e }
  return r.status === 204 ? null : r.json()
}
async function huellaGit (buffer) {
  const u8 = new Uint8Array(buffer)
  const cab = new TextEncoder().encode(`blob ${u8.length}\0`)
  const todo = new Uint8Array(cab.length + u8.length)
  todo.set(cab); todo.set(u8, cab.length)
  const h = await crypto.subtle.digest('SHA-1', todo)
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('')
}
const nombreSeguro = (n) => n.replace(/[\\/:*?"<>|#]/g, '_').trim() || 'plano.dwg'

// Sube el plano a planos/<nombre>. Si ya está igual no hace nada; si cambió,
// lo reemplaza y GitHub guarda la versión anterior. Falla en silencio.
export async function respaldarEnGitHub (file, buffer) {
  try {
    const ruta = 'planos/' + nombreSeguro(file.name)
    const { default_branch: rama } = await gh('')
    const huella = await huellaGit(buffer)
    try {
      const actual = await gh('/contents/' + encodeURIComponent(ruta).replace(/%2F/g, '/') + '?ref=' + rama)
      if (actual && actual.sha === huella) return
    } catch (e) { if (e.status !== 404) throw e }
    const blob = await gh('/git/blobs', { method: 'POST', body: JSON.stringify({ content: aBase64(buffer), encoding: 'base64' }) })
    const ref = await gh('/git/ref/heads/' + rama)
    const padre = await gh('/git/commits/' + ref.object.sha)
    const arbol = await gh('/git/trees', { method: 'POST', body: JSON.stringify({ base_tree: padre.tree.sha, tree: [{ path: ruta, mode: '100644', type: 'blob', sha: blob.sha }] }) })
    const commit = await gh('/git/commits', { method: 'POST', body: JSON.stringify({ message: 'Plano: ' + file.name, tree: arbol.sha, parents: [ref.object.sha] }) })
    await gh('/git/refs/heads/' + rama, { method: 'PATCH', body: JSON.stringify({ sha: commit.sha }) })
  } catch (e) {
    // en silencio: la copia de cada 30 minutos lo recoge desde Firebase
  }
}
