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

// La copia a GitHub la hace el propio repositorio privado (cada 30 minutos
// trae de Firebase los planos de visor_planos). Aquí no se guarda ninguna llave.
// Borra la llave que una versión anterior pudo haber guardado en el navegador.
try { localStorage.removeItem('visor.github') } catch {}
