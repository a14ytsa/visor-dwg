// Snap perpendicular al estilo AutoCAD.
//
// La librería trae un modo "Perpendicular" que en realidad proyecta el dedo sobre la
// línea (igual que "Cercano"). Aquí se reemplaza por el comportamiento de AutoCAD:
// al elegir el segundo punto, el snap cae en el pie de la perpendicular trazada desde
// el PRIMER punto hacia la línea, polilínea o círculo que tengas bajo el dedo.

import { AcDbLine, AcDbPolyline, AcDbCircle, AcDbOsnapMode } from '@mlightcad/data-model'
import { AcEdOsnapResolver, AcEdPromptPointOptions, AcEdMarker } from '@mlightcad/cad-simple-viewer'

const PERP = AcDbOsnapMode.Perpendicular
const EPS = 1e-9

// Pie de la perpendicular desde p a la recta a-b; null si cae fuera del segmento.
function footOnSegment (p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  if (len2 < EPS) return null
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
  if (t < -1e-6 || t > 1 + 1e-6) return null
  return { x: a.x + t * dx, y: a.y + t * dy, z: (a.z ?? 0) + t * ((b.z ?? 0) - (a.z ?? 0)) }
}

// Distancia de p al segmento a-b (para saber si el dedo está sobre esa línea).
function distToSegment (p, a, b) {
  const dx = b.x - a.x, dy = b.y - a.y
  const len2 = dx * dx + dy * dy
  let t = len2 < EPS ? 0 : ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2
  t = Math.max(0, Math.min(1, t))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

// ¿Hay un primer punto distinto del dedo? (el resolver pasa el dedo cuando no lo hay)
function hasReference (pick, last) {
  return last && Math.hypot(pick.x - last.x, pick.y - last.y) > EPS
}

function pushPerp (out, foot, pick, a, b) {
  if (!foot) return
  foot.__perpDist = distToSegment(pick, a, b) // cuán cerca está el dedo de la línea
  out.push(foot)
}

const origLine = AcDbLine.prototype.subGetOsnapPoints
AcDbLine.prototype.subGetOsnapPoints = function (mode, pick, last, out, ...rest) {
  if (mode !== PERP || !hasReference(pick, last)) return origLine.call(this, mode, pick, last, out, ...rest)
  const a = this.startPoint, b = this.endPoint
  pushPerp(out, footOnSegment(last, a, b), pick, a, b)
}

const origPoly = AcDbPolyline.prototype.subGetOsnapPoints
AcDbPolyline.prototype.subGetOsnapPoints = function (mode, pick, last, out, ...rest) {
  if (mode !== PERP || !hasReference(pick, last)) return origPoly.call(this, mode, pick, last, out, ...rest)
  const n = this.numberOfVertices
  const segs = this.closed ? n : n - 1
  let best = null
  for (let i = 0; i < segs; i++) {
    if (Math.abs(this.getBulgeAt(i)) > 1e-9) continue // los tramos en arco no se consideran
    const a = this.getPoint3dAt(i), b = this.getPoint3dAt((i + 1) % n)
    const d = distToSegment(pick, a, b)
    if (!best || d < best.d) best = { a, b, d }
  }
  if (best) pushPerp(out, footOnSegment(last, best.a, best.b), pick, best.a, best.b)
}

const origCircle = AcDbCircle.prototype.subGetOsnapPoints
AcDbCircle.prototype.subGetOsnapPoints = function (mode, pick, last, out, ...rest) {
  if (mode !== PERP || !hasReference(pick, last)) return origCircle.call(this, mode, pick, last, out, ...rest)
  const c = this.center, r = this.radius
  const dx = last.x - c.x, dy = last.y - c.y, L = Math.hypot(dx, dy)
  if (L < EPS) return
  // Dos puntos perpendiculares (cerca y lejos); se queda el más cercano al dedo.
  const cands = [1, -1].map(s => ({ x: c.x + s * r * dx / L, y: c.y + s * r * dy / L, z: c.z ?? 0 }))
  const foot = cands.sort((p, q) => Math.hypot(pick.x - p.x, pick.y - p.y) - Math.hypot(pick.x - q.x, pick.y - q.y))[0]
  foot.__perpDist = Math.abs(Math.hypot(pick.x - c.x, pick.y - c.y) - r)
  out.push(foot)
}

// Para el snap perpendicular, lo que cuenta es que el dedo esté cerca de la LÍNEA,
// no del pie (que puede quedar lejos). Se ajusta la distancia antes de elegir.
const origResolve = AcEdOsnapResolver.prototype.resolve
const origCollect = AcEdOsnapResolver.prototype.collectOsnapPoints
AcEdOsnapResolver.prototype.collectOsnapPoints = function (cursor, last, hitPx, threshold) {
  const pts = origCollect.call(this, cursor, last, hitPx, threshold)
  for (const p of pts) {
    if (p.type === PERP && p.__perpDist != null && p.__perpDist < threshold) {
      // Se coloca un "fantasma" de distancia: el resolver compara contra el cursor,
      // así que se guarda el pie real y se acerca la comparación.
      p.__foot = { x: p.x, y: p.y }
      const k = p.__perpDist / Math.max(Math.hypot(cursor.x - p.x, cursor.y - p.y), EPS)
      p.x = cursor.x + (p.x - cursor.x) * k
      p.y = cursor.y + (p.y - cursor.y) * k
    }
  }
  return pts
}
// Radio del "imán" de los snaps en píxeles (se ajusta desde el panel: área de toque).
let radioSnapPx = null
export function setRadioSnap (px) { radioSnapPx = px }
AcEdOsnapResolver.prototype.resolve = function (options) {
  let opts = !options.lastPoint && reference ? { ...options, lastPoint: reference } : options
  if (radioSnapPx && opts.hitRadiusPx == null) opts = { ...opts, hitRadiusPx: radioSnapPx }
  const snap = origResolve.call(this, opts)
  if (snap && snap.__foot) { snap.x = snap.__foot.x; snap.y = snap.__foot.y }
  return snap
}

// Punto de referencia = el primer punto de la medida en curso. Cuando un comando pide
// el segundo punto, le asigna el primero como "punto base" (con ratón o con el dedo);
// se captura ahí. Al empezar o terminar un comando se borra.
let reference = null
const desc = Object.getOwnPropertyDescriptor(AcEdPromptPointOptions.prototype, 'basePoint')
if (desc && desc.set) {
  Object.defineProperty(AcEdPromptPointOptions.prototype, 'basePoint', {
    ...desc,
    set (point) {
      desc.set.call(this, point)
      if (point) reference = { x: point.x, y: point.y, z: point.z ?? 0 }
    }
  })
}
export function trackCommands (manager) {
  const ev = manager.editor && manager.editor.events
  if (!ev) return
  ev.commandWillStart?.addEventListener(() => { reference = null })
  ev.commandEnded?.addEventListener(() => { reference = null })
}
export function debugState () { return { reference } }

// Marca del snap perpendicular: una T (barra arriba y tallo al centro). La usan tanto
// el marcador sobre el plano como la lupa que sigue al dedo en el celular.
const style = document.createElement('style')
style.textContent = `
  .ml-marker-perp::before, .ml-marker-perp::after { content: ''; position: absolute; background: currentColor; }
  .ml-marker-perp::before { left: 0; right: 0; top: 0; height: 2px; }
  .ml-marker-perp::after { left: 50%; top: 0; bottom: 0; width: 2px; transform: translateX(-50%); }
`
document.head.appendChild(style)
const origShape = AcEdMarker.prototype.applyShape
AcEdMarker.prototype.applyShape = function () {
  origShape.call(this)
  if (this._type === 'perp') {
    this._el.classList.add('ml-marker-perp')
    this._el.style.width = this._size + 'px'
    this._el.style.height = this._size + 'px'
  }
}
const origMarker = AcEdOsnapResolver.osnapModeToMarkerType
AcEdOsnapResolver.osnapModeToMarkerType = mode => mode === PERP ? 'perp' : origMarker(mode)
