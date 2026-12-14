// Pan con la mano frente a la cámara (reconocimiento de la mano con MediaPipe Hands).
// - Mano abierta: el plano se desplaza en sentido contrario al movimiento de la mano
//   (la mano va a la izquierda -> el plano va a la derecha; la mano sube -> el plano baja).
// - Mano cerrada o sin mano: pausa (sirve para "recoger" la mano y volver a empezar, como levantar el ratón).
// La cámara solo está encendida mientras hay un plano abierto en pantalla y la opción está activa.
import { AcGePoint2d } from '@mlightcad/data-model'

const BASE = new URL('mediapipe/', document.baseURI).href
const GANANCIA = 1.6          // recorrer todo el ancho de la cámara mueve 1,6 veces el ancho visible del plano
const ZONA_MUERTA = 0.003     // movimientos menores (temblor de la mano) no mueven el plano
const SUAVIZADO = 0.45        // 0 = sin suavizar, 1 = muy suave

export function initMano ({ $, getManager, store }) {
  const btn = $('manoBtn'), caja = $('manoCam'), video = $('manoVideo'), lienzo = $('manoDibujo'), estado = $('manoEstado')
  const g = lienzo.getContext('2d')
  let hands = null, stream = null, corriendo = false, ocupado = false, planVisible = false
  let anterior = null, suave = { x: 0, y: 0 }, ultimoPan = 0

  const activado = () => store.get('visor.mano') !== '0'          // activado por defecto
  const invertido = () => store.get('visor.manoInvertir') === '1'
  const ponerEstado = (t, clase = '') => { estado.textContent = t; estado.className = 'manoEstado ' + clase }
  const pintarBoton = () => { btn.classList.toggle('on', activado()); btn.setAttribute('aria-pressed', activado()) }

  function cargarLibreria () {
    if (window.Hands) return Promise.resolve()
    return new Promise((ok, mal) => {
      const s = document.createElement('script')
      s.src = BASE + 'hands.js'; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar el reconocimiento de la mano'))
      document.head.appendChild(s)
    })
  }

  async function encender () {
    if (corriendo || !planVisible || !activado()) return
    corriendo = true
    caja.hidden = false
    ponerEstado('Activando cámara…')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Este navegador no permite usar la cámara')
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'user', width: { ideal: 320 }, height: { ideal: 240 } }, audio: false
      })
      if (!corriendo) { soltarCamara(); return }
      video.srcObject = stream
      await video.play()
      ponerEstado('Cargando reconocimiento…')
      await cargarLibreria()
      if (!hands) {
        hands = new window.Hands({ locateFile: f => BASE + f })
        hands.setOptions({ maxNumHands: 1, modelComplexity: 0, selfieMode: true, minDetectionConfidence: 0.6, minTrackingConfidence: 0.5 })
        hands.onResults(alResultado)
        await hands.initialize()
      }
      ponerEstado('Abre la mano para mover')
      ciclo()
    } catch (e) {
      console.warn('mano', e)
      corriendo = false
      soltarCamara()
      const negado = e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')
      ponerEstado(negado ? 'Sin permiso para la cámara' : 'No se pudo usar la cámara', 'error')
      if (negado) { store.set('visor.mano', '0'); pintarBoton() }
      setTimeout(() => { if (!corriendo) caja.hidden = true }, 3500)
    }
  }

  function soltarCamara () {
    if (stream) stream.getTracks().forEach(t => t.stop())
    stream = null; video.srcObject = null
  }
  function apagar () {
    corriendo = false; anterior = null
    soltarCamara()
    g.clearRect(0, 0, lienzo.width, lienzo.height)
    caja.hidden = true
  }

  async function ciclo () {
    while (corriendo) {
      if (!ocupado && video.readyState >= 2) {
        ocupado = true
        try { await hands.send({ image: video }) } catch (e) { console.warn('mano', e) }
        ocupado = false
      }
      await new Promise(r => setTimeout(r, 50))
    }
  }

  // Dedo estirado: la punta está bastante más lejos de la muñeca que la articulación media.
  function manoAbierta (lm) {
    const d = (a, b) => Math.hypot(lm[a].x - lm[b].x, lm[a].y - lm[b].y)
    let estirados = 0
    for (const [punta, medio] of [[8, 6], [12, 10], [16, 14], [20, 18]]) if (d(punta, 0) > d(medio, 0) * 1.15) estirados++
    return estirados >= 4
  }

  function alResultado (r) {
    const lm = r.multiHandLandmarks && r.multiHandLandmarks[0]
    dibujarMano(lm)
    if (!lm) { anterior = null; ponerEstado('Abre la mano para mover'); return }
    procesar(lm)
  }

  // Separado de alResultado para poder probarlo con puntos simulados.
  function procesar (lm) {
    if (!manoAbierta(lm)) { anterior = null; suave = { x: 0, y: 0 }; ponerEstado('✊ Pausa'); return }
    const c = [0, 5, 9, 13, 17].reduce((s, i) => ({ x: s.x + lm[i].x / 5, y: s.y + lm[i].y / 5 }), { x: 0, y: 0 })
    if (anterior) {
      const dx = c.x - anterior.x, dy = c.y - anterior.y
      suave = { x: suave.x * SUAVIZADO + dx * (1 - SUAVIZADO), y: suave.y * SUAVIZADO + dy * (1 - SUAVIZADO) }
      if (Math.hypot(suave.x, suave.y) > ZONA_MUERTA) desplazar(suave.x, suave.y)
    }
    anterior = c
    ponerEstado('✋ Moviendo el plano', 'ok')
  }

  // La imagen está en espejo (selfieMode): x crece hacia la derecha del usuario, y crece hacia abajo.
  function desplazar (dx, dy) {
    const view = getManager()?.curView
    const cam = view?.internalCamera
    if (!view || !cam) return
    const anchoVisible = (cam.right - cam.left) / cam.zoom
    const altoVisible = (cam.top - cam.bottom) / cam.zoom
    const s = invertido() ? -1 : 1
    // El centro actual de la vista es la posición de la cámara (en vista de planta).
    const c = cam.position
    // Mano a la izquierda (dx < 0): el centro de la vista va a la izquierda, el plano se ve ir a la derecha.
    // Mano hacia arriba (dy < 0): el centro sube, el plano se ve bajar.
    view.center = new AcGePoint2d(c.x + s * dx * GANANCIA * anchoVisible, c.y - s * dy * GANANCIA * altoVisible)
    view.isDirty = true
    ultimoPan = performance.now()
  }

  const CONEXIONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]]
  function dibujarMano (lm) {
    const W = lienzo.width = lienzo.clientWidth * 2, H = lienzo.height = lienzo.clientHeight * 2
    g.clearRect(0, 0, W, H)
    if (!lm) return
    g.strokeStyle = '#ffc531'; g.lineWidth = 3
    g.beginPath()
    for (const [a, b] of CONEXIONES) { g.moveTo(lm[a].x * W, lm[a].y * H); g.lineTo(lm[b].x * W, lm[b].y * H) }
    g.stroke()
  }

  // ---------- botón y ciclo de vida ----------
  btn.addEventListener('click', () => {
    store.set('visor.mano', activado() ? '0' : '1')
    pintarBoton()
    activado() ? encender() : apagar()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) apagar(); else encender()
  })
  pintarBoton()

  return {
    // true cuando hay un plano a la vista (se llama al abrir un plano y al mostrar u ocultar la biblioteca)
    planVisible (v) {
      planVisible = v
      btn.hidden = !v
      v ? encender() : apagar()
    },
    debug: { procesar, desplazar, manoAbierta, estado: () => ({ corriendo, ultimoPan }) }
  }
}
