// Herramientas de dibujo al estilo AutoCAD, en español, más un lápiz a mano alzada
// pensado para el dedo y la opción de guardar lo dibujado (DXF).

import { AcDbPolyline, AcGePoint2d, AcCmColor } from '@mlightcad/data-model'

// [etiqueta, comando de la librería (AutoCAD), icono]
const DIBUJO = [
  ['Lápiz', '@lapiz', 'M4 20c3-1 4-4 6-7s4-6 6-7 2 1 1 3-4 5-6 7-3 3-7 4'],
  ['Línea', 'line', 'M4 20L20 4'],
  ['Polilínea', 'pline', 'M3 19l6-9 5 5 7-11'],
  ['Rectángulo', 'rectang', 'M4 6h16v12H4z'],
  ['Círculo', 'circle', 'M12 4a8 8 0 1 0 0.01 0'],
  ['Arco', 'arc', 'M4 18A9 9 0 0 1 20 18'],
  ['Texto', 'mtext', 'M5 6h14M12 6v13'],
  ['Cota', 'dimaligned', 'M4 9v8M20 9v8M4 13h16M7 10l-3 3 3 3M17 10l3 3-3 3'],
  ['Nube', 'revcloud', 'M6 16a3 3 0 0 1 0-6 4 4 0 0 1 7-2 3 3 0 0 1 5 2 3 3 0 0 1 0 6z']
]
const MODIFICAR = [
  ['Mover', 'move', 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3'],
  ['Copiar', 'copy', 'M8 8h12v12H8zM4 4h12v2M4 4v12h2'],
  ['Girar', 'rotate', 'M20 12a8 8 0 1 1-3-6.2M20 4v5h-5'],
  ['Desfase', 'offset', 'M4 8h16M4 16h16'],
  ['Recortar', 'trim', 'M6 4l12 16M18 4L6 20M4 12h6'],
  ['Borrar', 'erase', 'M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13']
]
const COLORES = [['Rojo', '#ff4040'], ['Amarillo', '#ffd23a'], ['Cian', '#38d6ff'], ['Blanco', '#f2f2f2']]

export function initDibujo ({ $, getManager, getCurrent, savePlanAs, scheduleThumb, renderLibrary, onSaved }) {
  const bar = $('drawBar'), toggle = $('drawBtn'), viewer = $('viewer')
  let color = COLORES[0][1]
  let pencil = false
  let dirty = false

  const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
  const btn = ([label, cmd, d]) => `<button class="tool" data-cmd="${cmd}" title="${label}">${icon(d)}<span>${label}</span></button>`
  bar.innerHTML = `
    <div class="grp">${DIBUJO.map(btn).join('')}</div>
    <div class="grp colors" aria-label="Color del lápiz">${COLORES.map(([n, c], i) =>
      `<button class="sw${i === 0 ? ' on' : ''}" data-color="${c}" title="${n}" style="--c:${c}" aria-label="Color ${n}"></button>`).join('')}</div>
    <div class="grp">${MODIFICAR.map(btn).join('')}</div>
    <div class="grp">
      <button class="tool" data-act="undo" title="Deshacer">${icon('M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3')}<span>Deshacer</span></button>
      <button class="tool" data-act="redo" title="Rehacer">${icon('M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3')}<span>Rehacer</span></button>
      <button class="tool" data-act="cancel" title="Cancelar el comando">${icon('M6 6l12 12M18 6L6 18')}<span>Cancelar</span></button>
      <button class="tool save" data-act="save" title="Guardar">${icon('M5 4h11l3 3v13H5zM8 4v5h8V4M8 20v-6h8v6')}<span>Guardar</span></button>
    </div>
    <div class="msg" id="drawMsg" role="status"></div>`

  const msg = t => { $('drawMsg').textContent = t }
  const setDirty = v => { dirty = v; bar.querySelector('.save').classList.toggle('dirty', v) }
  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = '' } })

  function cancel () {
    for (const t of [document.activeElement || document.body, document, window]) {
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }))
    }
  }

  function selectTool (cmd) {
    bar.querySelectorAll('.tool[data-cmd]').forEach(b => b.classList.toggle('on', b.dataset.cmd === cmd))
  }

  // ---------- Lápiz a mano alzada ----------
  const ink = document.createElement('canvas')
  ink.className = 'ink'
  ink.hidden = true
  viewer.appendChild(ink)
  const g = ink.getContext('2d')
  let stroke = null

  function sizeInk () {
    const r = viewer.getBoundingClientRect(), dpr = devicePixelRatio || 1
    ink.width = Math.round(r.width * dpr); ink.height = Math.round(r.height * dpr)
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
  }
  function setPencil (on) {
    pencil = on
    ink.hidden = !on
    if (on) { cancel(); sizeInk(); selectTool('@lapiz'); msg('Lápiz: dibuja con el dedo o el mouse. Para mover el plano, toca otra herramienta o "Lápiz" otra vez.') } else { selectTool(null); msg('') }
  }
  addEventListener('resize', () => { if (pencil) sizeInk() })

  ink.addEventListener('pointerdown', e => {
    e.preventDefault(); ink.setPointerCapture(e.pointerId)
    const r = ink.getBoundingClientRect()
    stroke = [{ x: e.clientX - r.left, y: e.clientY - r.top }]
    g.strokeStyle = color; g.lineWidth = 2; g.lineJoin = g.lineCap = 'round'
  })
  ink.addEventListener('pointermove', e => {
    if (!stroke) return
    const r = ink.getBoundingClientRect()
    const p = { x: e.clientX - r.left, y: e.clientY - r.top }, q = stroke[stroke.length - 1]
    if (Math.hypot(p.x - q.x, p.y - q.y) < 2) return
    stroke.push(p)
    g.beginPath(); g.moveTo(q.x, q.y); g.lineTo(p.x, p.y); g.stroke()
  })
  const endStroke = () => {
    if (!stroke) return
    const pts = stroke; stroke = null
    g.clearRect(0, 0, ink.width, ink.height)
    if (pts.length < 2) return
    addPolyline(pts)
  }
  ink.addEventListener('pointerup', endStroke)
  ink.addEventListener('pointercancel', endStroke)

  // Simplifica el trazo (Douglas-Peucker, tolerancia en píxeles) y lo guarda en el plano.
  function simplify (pts, tol) {
    if (pts.length < 3) return pts
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1
    const stack = [[0, pts.length - 1]]
    while (stack.length) {
      const [a, b] = stack.pop(); let idx = -1, max = 0
      const A = pts[a], B = pts[b], dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1
      for (let i = a + 1; i < b; i++) {
        const d = Math.abs(dy * pts[i].x - dx * pts[i].y + B.x * A.y - B.y * A.x) / L
        if (d > max) { max = d; idx = i }
      }
      if (max > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]) }
    }
    return pts.filter((_, i) => keep[i])
  }

  function addPolyline (screenPts) {
    const m = getManager(), view = m && m.curView, doc = m && m.curDocument
    if (!view || !doc) return
    const pts = simplify(screenPts, 0.8)
    const pl = new AcDbPolyline()
    pts.forEach((p, i) => { const w = view.screenToWorld(p); pl.addVertexAt(i, new AcGePoint2d(w.x, w.y)) })
    try { pl.layer = doc.database.clayer || '0' } catch {}
    try { pl.color = new AcCmColor().setRGBFromCss(color) } catch {}
    doc.database.tables.blockTable.modelSpace.appendEntity(pl)
    strokes.push(pl)
    setDirty(true)
  }
  const strokes = [] // trazos del lápiz, por si el deshacer de la librería no los alcanza

  // ---------- Barra ----------
  bar.addEventListener('click', async e => {
    const sw = e.target.closest('[data-color]')
    if (sw) {
      color = sw.dataset.color
      bar.querySelectorAll('.sw').forEach(b => b.classList.toggle('on', b === sw))
      if (!pencil) setPencil(true)
      return
    }
    const t = e.target.closest('.tool')
    if (!t) return
    const m = getManager()
    if (t.dataset.cmd === '@lapiz') { setPencil(!pencil); return }
    if (t.dataset.cmd) {
      setPencil(false); cancel()
      selectTool(t.dataset.cmd)
      msg(t.title + ': sigue las indicaciones en pantalla. "Cancelar" termina el comando.')
      setTimeout(() => m.sendStringToExecute(t.dataset.cmd), 30)
      setDirty(true)
      return
    }
    const act = t.dataset.act
    if (act === 'cancel') { setPencil(false); cancel(); selectTool(null); msg('') }
    if (act === 'undo') {
      if (pencil && strokes.length) { strokes.pop().erase(); return }
      cancel(); setTimeout(() => m.sendStringToExecute('undo'), 30)
    }
    if (act === 'redo') { cancel(); setTimeout(() => m.sendStringToExecute('redo'), 30) }
    if (act === 'save') guardar()
  })

  toggle.addEventListener('click', () => {
    const open = bar.hidden
    bar.hidden = !open
    toggle.classList.toggle('on', open)
    toggle.setAttribute('aria-pressed', String(open))
    if (!open) { setPencil(false); cancel() }
  })

  // ---------- Guardar ----------
  function nombreEditado () {
    const cur = getCurrent()
    const base = (cur ? cur.name : 'plano').replace(/\.(dwg|dxf)$/i, '').replace(/-editado$/i, '')
    return base + '-editado.dxf'
  }

  async function guardar () {
    const m = getManager(), doc = m && m.curDocument
    if (!doc) return
    setPencil(false); cancel()
    msg('Guardando…')
    try {
      const out = doc.database.dxfOut(undefined, 6)
      const bytes = typeof out === 'string' ? new TextEncoder().encode(out) : new Uint8Array(out)
      const name = nombreEditado()
      const id = 'editado|' + name
      await savePlanAs(id, name, bytes)
      scheduleThumb(id)
      setDirty(false)
      onSaved && onSaved(name)
      showSaved(name, bytes)
    } catch (e) {
      console.error(e)
      msg('No se pudo guardar: ' + (e && e.message ? e.message : e))
    }
  }

  // Tras guardar: queda en "Mis planos"; además se puede descargar o compartir el DXF.
  function showSaved (name, bytes) {
    const file = new File([bytes], name, { type: 'application/dxf' })
    $('drawMsg').innerHTML = ''
    const t = document.createElement('span'); t.textContent = `Guardado en Mis planos como "${name}". `
    const b = document.createElement('button'); b.className = 'linkbtn'
    const canShare = navigator.canShare && navigator.canShare({ files: [file] })
    b.textContent = canShare ? 'Compartir o guardar en Archivos' : 'Descargar DXF'
    b.addEventListener('click', async () => {
      if (canShare) { try { await navigator.share({ files: [file], title: name }) } catch {} return }
      const url = URL.createObjectURL(file), a = document.createElement('a')
      a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
    })
    $('drawMsg').append(t, b)
    renderLibrary()
  }

  return {
    reset () { setPencil(false); strokes.length = 0; setDirty(false); msg('') },
    get dirty () { return dirty }
  }
}
