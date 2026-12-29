// Herramientas de dibujo al estilo AutoCAD, en español, más un lápiz a mano alzada
// pensado para el dedo y la opción de guardar lo dibujado (DXF).

import { AcDbPolyline, AcGePoint2d, AcGeBox2d, AcCmColor } from '@mlightcad/data-model'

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
const COLORES = [['Rojo', '#ff3b30'], ['Naranja', '#ff9500'], ['Amarillo', '#ffd60a'], ['Verde', '#34c759'],
  ['Cian', '#32d2ff'], ['Azul', '#2f6bff'], ['Magenta', '#e040fb'], ['Blanco', '#f5f5f5']]
// Grosor base del trazo en píxeles de pantalla (al zoom en que se dibuja).
const GROSORES = [['Fino', 1.6], ['Medio', 3.2], ['Grueso', 6.5]]

export function initDibujo ({ $, getManager, getCurrent, savePlanAs, deletePlan, dxfADwg, scheduleThumb, renderLibrary, onSaved }) {
  const bar = $('drawBar'), toggle = $('drawBtn'), viewer = $('viewer')
  let color = COLORES[0][1]
  let baseWidth = GROSORES[1][1]
  let pencil = false
  let dirty = false

  const icon = d => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`
  const btn = ([label, cmd, d]) => `<button class="tool" data-cmd="${cmd}" title="${label}">${icon(d)}<span>${label}</span></button>`
  bar.innerHTML = `
    <div class="scroller">
      <div class="grp">${DIBUJO.map(btn).join('')}</div>
      <div class="grp">${MODIFICAR.map(btn).join('')}</div>
      <div class="grp">
        <button class="tool" data-act="redo" title="Rehacer">${icon('M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3')}<span>Rehacer</span></button>
        <button class="tool" data-act="cancel" title="Cancelar el comando">${icon('M6 6l12 12M18 6L6 18')}<span>Cancelar</span></button>
      </div>
    </div>
    <div class="pinned">
      <button class="tool" data-act="undo" title="Deshacer">${icon('M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3')}<span>Deshacer</span></button>
    </div>
    <div class="penrow" id="penRow" hidden>
      <div class="widths" role="group" aria-label="Grosor del lápiz">${GROSORES.map(([n, w], i) =>
        `<button class="wbtn${i === 1 ? ' on' : ''}" data-width="${w}" title="${n}" aria-label="Grosor ${n}"><i style="width:${Math.round(w * 2 + 3)}px;height:${Math.round(w * 2 + 3)}px"></i><span>${n}</span></button>`).join('')}</div>
      <div class="colors" role="group" aria-label="Color del lápiz">${COLORES.map(([n, c], i) =>
        `<button class="sw${i === 0 ? ' on' : ''}" data-color="${c}" title="${n}" style="--c:${c}" aria-label="Color ${n}"></button>`).join('')}
        <label class="sw custom" title="Otro color" aria-label="Elegir otro color"><input type="color" id="penCustom" value="#ff3b30"></label>
      </div>
    </div>
    <div class="msg" id="drawMsg" role="status"></div>`

  const msg = () => {} // la barra de dibujo no muestra textos
  let guardado = null // último archivo guardado, listo para compartir
  const setDirty = v => {
    dirty = v
    $('topSave').classList.toggle('dirty', v)
    if (v) guardado = null // con cambios nuevos, Compartir arma el archivo otra vez
  }
  addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = '' } })

  function cancel () {
    for (const t of [document.activeElement || document.body, document, window]) {
      t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', keyCode: 27, bubbles: true }))
    }
  }

  function selectTool (cmd) {
    bar.querySelectorAll('.tool[data-cmd]').forEach(b => b.classList.toggle('on', b.dataset.cmd === cmd))
  }

  // ---------- Lápiz a mano alzada con presión ----------
  // Cada trazo se guarda como polilínea con ancho variable por vértice (como en AutoCAD),
  // así el plano conserva el aspecto de tinta. Con lápiz óptico (S Pen, Apple Pencil) se usa
  // la presión real; con el dedo o el mouse se simula con la velocidad (rápido = más fino).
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
    $('penRow').hidden = !on
    if (on) { cancel(); sizeInk(); selectTool('@lapiz'); msg('Lápiz: dibuja con un dedo, el lápiz óptico o el mouse. Con dos dedos haces zoom y mueves el plano.') } else { if (bar.querySelector('.tool.on[data-cmd="@lapiz"]')) selectTool(null); msg('') }
  }
  addEventListener('resize', () => { if (pencil) sizeInk() })

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v))
  function pressureOf (e, speed) {
    if (e.pointerType === 'pen' && e.pressure > 0) return clamp(0.25 + e.pressure * 1.1, 0.3, 1.35)
    return clamp(1.25 - speed * 0.35, 0.45, 1.25) // px/ms
  }

  function drawSeg (p, q) {
    g.strokeStyle = color; g.lineCap = 'round'; g.lineJoin = 'round'
    g.lineWidth = Math.max(0.6, (p.w + q.w) / 2)
    g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(q.x, q.y); g.stroke()
  }

  // Con un dedo se dibuja; con dos se hace zoom y se mueve el plano (el trazo que
  // estuviera empezando se descarta). Mientras queden dedos apoyados no se dibuja.
  const touches = new Map()
  let gesture = null

  function visibleBox (view, W, H) {
    const a = view.screenToWorld({ x: 0, y: 0 }), b = view.screenToWorld({ x: W, y: H })
    return { left: Math.min(a.x, b.x), right: Math.max(a.x, b.x), bottom: Math.min(a.y, b.y), top: Math.max(a.y, b.y) }
  }
  function startGesture () {
    const m = getManager(), view = m && m.curView
    if (!view) return
    if (stroke) { stroke = null; g.clearRect(0, 0, ink.width, ink.height) }
    const r = ink.getBoundingClientRect()
    const [p1, p2] = [...touches.values()]
    const c = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
    const box = visibleBox(view, r.width, r.height)
    const ww = box.right - box.left, hh = box.top - box.bottom
    gesture = {
      W: r.width, H: r.height, ww, hh,
      d0: Math.max(10, Math.hypot(p1.x - p2.x, p1.y - p2.y)),
      // punto del plano que estaba bajo el centro de los dos dedos
      P: { x: box.left + (c.x / r.width) * ww, y: box.top - (c.y / r.height) * hh },
      raf: 0
    }
  }
  function moveGesture () {
    if (!gesture || touches.size < 2 || gesture.raf || !gesture.d0) return
    gesture.raf = requestAnimationFrame(() => {
      gesture && (gesture.raf = 0)
      const m = getManager(), view = m && m.curView
      if (!view || !gesture || touches.size < 2) return
      const [p1, p2] = [...touches.values()]
      const c = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 }
      const s = Math.max(0.05, Math.hypot(p1.x - p2.x, p1.y - p2.y) / gesture.d0)
      const w = gesture.ww / s, h = gesture.hh / s
      const left = gesture.P.x - (c.x / gesture.W) * w
      const top = gesture.P.y + (c.y / gesture.H) * h
      view.zoomTo(new AcGeBox2d({ x: left, y: top - h }, { x: left + w, y: top }), 1)
    })
  }

  ink.addEventListener('pointerdown', e => {
    e.preventDefault(); ink.setPointerCapture(e.pointerId)
    const r = ink.getBoundingClientRect()
    if (e.pointerType === 'touch') {
      touches.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top })
      if (touches.size >= 2) { startGesture(); return }
      if (gesture) return // queda un dedo de un zoom anterior
    }
    const p = { x: e.clientX - r.left, y: e.clientY - r.top, t: e.timeStamp, k: pressureOf(e, 0) }
    p.w = baseWidth * p.k
    stroke = { pts: [p], kSmooth: p.k }
  })
  ink.addEventListener('pointermove', e => {
    const r = ink.getBoundingClientRect()
    if (e.pointerType === 'touch' && touches.has(e.pointerId)) {
      touches.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top })
      if (gesture) { moveGesture(); return }
    }
    if (!stroke) return
    const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e]
    for (const ev of (evs.length ? evs : [e])) {
      const q = stroke.pts[stroke.pts.length - 1]
      const x = ev.clientX - r.left, y = ev.clientY - r.top
      const d = Math.hypot(x - q.x, y - q.y)
      if (d < 1.5) continue
      const speed = d / Math.max(1, ev.timeStamp - q.t)
      stroke.kSmooth = stroke.kSmooth * 0.7 + pressureOf(ev, speed) * 0.3
      const p = { x, y, t: ev.timeStamp, k: stroke.kSmooth, w: baseWidth * stroke.kSmooth }
      stroke.pts.push(p)
      drawSeg(q, p)
    }
  })
  const endStroke = e => {
    if (e && e.pointerType === 'touch') {
      touches.delete(e.pointerId)
      if (gesture) {
        if (touches.size === 0) { cancelAnimationFrame(gesture.raf); gesture = null }
        else if (touches.size === 1) gesture.d0 = 0 // ya no hay pellizco: esperar a soltar
        return
      }
    }
    if (!stroke) return
    const pts = stroke.pts; stroke = null
    g.clearRect(0, 0, ink.width, ink.height)
    if (pts.length < 2) return
    addPolyline(pts)
  }
  ink.addEventListener('pointerup', endStroke)
  ink.addEventListener('pointercancel', endStroke)

  // Suaviza posiciones (media móvil), afina las puntas y simplifica conservando la forma.
  function prepare (pts) {
    const n = pts.length
    const sm = pts.map((p, i) => {
      if (i === 0 || i === n - 1) return { ...p }
      const a = pts[i - 1], c = pts[i + 1]
      return { ...p, x: (a.x + 2 * p.x + c.x) / 4, y: (a.y + 2 * p.y + c.y) / 4 }
    })
    const taper = Math.min(5, Math.floor(n / 3))
    for (let i = 0; i < taper; i++) {
      const f = 0.35 + 0.65 * (i / taper)
      sm[i].w *= f
      sm[n - 1 - i].w *= f
    }
    return simplify(sm, 0.45)
  }

  function simplify (pts, tol) {
    if (pts.length < 3) return pts
    const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1
    const stack = [[0, pts.length - 1]]
    while (stack.length) {
      const [a, b] = stack.pop(); let idx = -1, max = 0
      const A = pts[a], B = pts[b], dx = B.x - A.x, dy = B.y - A.y, L = Math.hypot(dx, dy) || 1
      for (let i = a + 1; i < b; i++) {
        const dd = Math.abs(dy * pts[i].x - dx * pts[i].y + B.x * A.y - B.y * A.x) / L
        const dw = Math.abs(pts[i].w - (A.w + B.w) / 2) // conservar cambios de grosor
        const score = Math.max(dd, dw * 0.8)
        if (score > max) { max = score; idx = i }
      }
      if (max > tol && idx > 0) { keep[idx] = 1; stack.push([a, idx], [idx, b]) }
    }
    return pts.filter((_, i) => keep[i])
  }

  const actions = [] // 'trazo' (lápiz) o 'cmd' (comando de la librería), para Deshacer
  const strokes = []

  function addPolyline (screenPts) {
    const m = getManager(), view = m && m.curView, doc = m && m.curDocument
    if (!view || !doc) return
    const pts = prepare(screenPts)
    const o = view.screenToWorld({ x: 0, y: 0 }), u = view.screenToWorld({ x: 100, y: 0 })
    const px = Math.hypot(u.x - o.x, u.y - o.y) / 100 // tamaño de 1 píxel en unidades del plano
    const pl = new AcDbPolyline()
    pts.forEach((p, i) => {
      const w = view.screenToWorld(p)
      const next = pts[i + 1] || p
      pl.addVertexAt(i, new AcGePoint2d(w.x, w.y), 0, p.w * px, next.w * px)
    })
    try { pl.layer = doc.database.clayer || '0' } catch {}
    try { pl.color = new AcCmColor().setRGBFromCss(color) } catch {}
    doc.database.tables.blockTable.modelSpace.appendEntity(pl)
    strokes.push(pl); actions.push('trazo')
    setDirty(true)
  }

  // ---------- Barra ----------
  bar.addEventListener('click', async e => {
    const sw = e.target.closest('[data-color]')
    if (sw) {
      color = sw.dataset.color
      bar.querySelectorAll('.sw').forEach(b => b.classList.toggle('on', b === sw))
      return
    }
    const wb = e.target.closest('[data-width]')
    if (wb) {
      baseWidth = Number(wb.dataset.width)
      bar.querySelectorAll('.wbtn').forEach(b => b.classList.toggle('on', b === wb))
      return
    }
    const t = e.target.closest('.tool, .savebtn')
    if (!t) return
    const m = getManager()
    if (t.dataset.cmd === '@lapiz') { setPencil(!pencil); return }
    if (t.dataset.cmd) {
      setPencil(false); cancel()
      selectTool(t.dataset.cmd)
      msg(t.title + ': sigue las indicaciones en pantalla. "Cancelar" termina el comando.')
      setTimeout(() => m.sendStringToExecute(t.dataset.cmd), 30)
      actions.push('cmd')
      setDirty(true)
      return
    }
    const act = t.dataset.act
    if (act === 'cancel') { setPencil(false); cancel(); selectTool(null); msg('') }
    if (act === 'undo') {
      if (actions[actions.length - 1] === 'trazo' && strokes.length) {
        actions.pop(); strokes.pop().erase(); return
      }
      actions.pop()
      cancel(); setTimeout(() => m.sendStringToExecute('undo'), 30)
    }
    if (act === 'redo') { cancel(); setTimeout(() => m.sendStringToExecute('redo'), 30) }
    if (act === 'save') guardar()
    if (act === 'share') compartir()
  })
  $('penCustom').addEventListener('input', e => {
    color = e.target.value
    bar.querySelectorAll('.sw').forEach(b => b.classList.toggle('on', b.classList.contains('custom')))
    e.target.parentElement.style.setProperty('--c', color)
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

  // Guarda sobre el mismo plano, con su mismo nombre y formato (DWG o DXF),
  // sin crear otro en Mis planos.
  let guardando = null
  async function armarArchivo () {
    const m = getManager(), doc = m && m.curDocument, cur = getCurrent()
    if (!doc || !cur) return null
    const armarDxf = () => {
      const out = doc.database.dxfOut(undefined, 6)
      return typeof out === 'string' ? new TextEncoder().encode(out) : new Uint8Array(out)
    }
    let name = cur.name, bytes
    if (/\.dwg$/i.test(name)) {
      try {
        // se pasa el DXF al worker sin copiarlo, para no duplicar la memoria
        bytes = new Uint8Array((await dxfADwg(armarDxf().buffer)).dxf)
      } catch (e) {
        // Si no se pudo armar el DWG, se guarda como DXF para no perder los cambios
        console.error(e)
        name = name.replace(/\.dwg$/i, '.dxf'); bytes = armarDxf()
        alert('No se pudo guardar como DWG; se guardó como "' + name + '".')
      }
    }
    if (!bytes) bytes = armarDxf()
    return { name, bytes, cur }
  }
  async function guardar () {
    if (guardando) return guardando
    setPencil(false); cancel()
    guardando = (async () => {
      try {
        const r = await armarArchivo()
        if (!r) return null
        const { name, bytes, cur } = r
        const id = name + '|' + bytes.byteLength
        await savePlanAs(id, name, bytes)
        if (cur.id && cur.id !== id) await deletePlan(cur.id).catch(() => {})
        scheduleThumb(id)
        setDirty(false)
        onSaved && onSaved(name, bytes, id)
        showSaved(name, bytes)
        return guardado
      } catch (e) {
        console.error(e)
        alert('No se pudo guardar: ' + (e && e.message ? e.message : e))
        return null
      } finally { guardando = null }
    })()
    return guardando
  }

  // Tras guardar: queda en "Mis planos" y aparece el botón Compartir.
  function showSaved (name, bytes) {
    guardado = new File([bytes], name, { type: 'application/octet-stream' })
    const b = $('topSave')
    b.classList.add('ok')
    setTimeout(() => b.classList.remove('ok'), 2000)
    renderLibrary()
  }

  // Compartir (WhatsApp, correo, Archivos…) o, si el navegador no deja, descargar.
  async function compartir () {
    let file = guardado
    if (!file) {
      const cur = getCurrent()
      if (!dirty && cur && cur.original) {
        file = new File([cur.original], cur.name, { type: 'application/octet-stream' })
      } else {
        // Hay cambios sin guardar: primero se guardan sobre el mismo plano
        file = await guardar()
        if (!file) return
      }
    }
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: file.name })
      } catch (e) {
        // El iPhone no deja abrir el menú si guardar tardó: el botón parpadea para tocarlo otra vez
        if (e && e.name === 'NotAllowedError') { const b = $('topShare'); b.classList.add('listo'); setTimeout(() => b.classList.remove('listo'), 6000) }
      }
      return
    }
    const url = URL.createObjectURL(file), a = document.createElement('a')
    a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 4000)
  }

  // Guardar y Compartir están en la barra de arriba, siempre visibles
  $('topSave').addEventListener('click', guardar)
  $('topShare').addEventListener('click', compartir)

  return {
    reset () { setPencil(false); strokes.length = 0; actions.length = 0; setDirty(false); guardado = null; msg('') },
    get dirty () { return dirty },
    guardar
  }
}
