// Panel de propiedades del objeto seleccionado (como la paleta Propiedades de AutoCAD).
// Solo muestra; arriba, en grande, la longitud (y el área si es cerrada). Con varias
// líneas o polilíneas seleccionadas suma las longitudes.

const TIPOS = {
  Line: 'Línea', Polyline: 'Polilínea', '2dPolyline': 'Polilínea 2D', '3dPolyline': 'Polilínea 3D', Circle: 'Círculo', Arc: 'Arco',
  Ellipse: 'Elipse', Spline: 'Spline', BlockReference: 'Referencia a bloque', MText: 'Texto múltiple', Text: 'Texto',
  Hatch: 'Sombreado', RotatedDimension: 'Cota lineal', AlignedDimension: 'Cota alineada', RadialDimension: 'Cota de radio',
  DiametricDimension: 'Cota de diámetro', AngularDimension: 'Cota angular', '3PointAngularDimension': 'Cota angular',
  OrdinateDimension: 'Cota de coordenada', ArcDimension: 'Cota de arco', Point: 'Punto', Leader: 'Directriz', MLeader: 'Directriz múltiple',
  Solid: 'Sólido 2D', Ray: 'Rayo', Xline: 'Línea auxiliar', Image: 'Imagen', Table: 'Tabla'
}
const GRUPOS = { general: 'General', geometry: 'Geometría', text: 'Texto', pattern: 'Patrón', others: 'Otros', misc: 'Varios', dimension: 'Cota', lines: 'Líneas y flechas', table: 'Tabla' }
const NOMBRES = {
  handle: 'Identificador', color: 'Color', layer: 'Capa', linetype: 'Tipo de línea', linetypeScale: 'Escala tipo de línea',
  lineWeight: 'Grosor de línea', transparency: 'Transparencia', length: 'Longitud', area: 'Área', closed: 'Cerrada',
  startX: 'Inicio X', startY: 'Inicio Y', startZ: 'Inicio Z', endX: 'Fin X', endY: 'Fin Y', endZ: 'Fin Z',
  centerX: 'Centro X', centerY: 'Centro Y', centerZ: 'Centro Z', radius: 'Radio', diameter: 'Diámetro', circumference: 'Circunferencia',
  startAngle: 'Ángulo inicial', endAngle: 'Ángulo final', totalAngle: 'Ángulo total', arcLength: 'Longitud de arco',
  positionX: 'Posición X', positionY: 'Posición Y', positionZ: 'Posición Z', locationX: 'Posición X', locationY: 'Posición Y', locationZ: 'Posición Z',
  rotation: 'Rotación', scaleFactorsX: 'Escala X', scaleFactorsY: 'Escala Y', scaleFactorsZ: 'Escala Z', blockName: 'Nombre del bloque',
  vertices: 'Vértices', constantWidth: 'Ancho global', elevation: 'Elevación', thickness: 'Altura de objeto',
  contents: 'Contenido', textString: 'Contenido', styleName: 'Estilo', textHeight: 'Altura', height: 'Altura', widthFactor: 'Factor de anchura',
  annotative: 'Anotativo', attachmentPoint: 'Justificación', lineSpacingFactor: 'Interlineado', definedWidth: 'Ancho definido',
  patternName: 'Nombre del patrón', patternType: 'Tipo', patternAngle: 'Ángulo', patternScale: 'Escala', associative: 'Asociativo', isSolidFill: 'Relleno sólido',
  measurement: 'Medida', dimensionText: 'Texto de cota', dimensionStyleName: 'Estilo de cota'
}
const OCULTAR = /^(normal|direction|column|background|gradient|shadeTint|hatchObjectType|lineSpacingStyle|useBackgroundColor|drawingDirection|patternDouble|hatchStyle|extentsWidth|annotationHeight)/

let fmtNum = (v, d = 4) => Number(v).toLocaleString('es-CO', { maximumFractionDigits: d })
const esAngulo = (n) => /rotation|angle$/i.test(n)
const limpiarMText = (t) => String(t).replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;\\{}]*;/g, '').replace(/[{}]/g, '').replace(/\\\\/g, '\\').trim()
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

function valorTexto (p, v) {
  if (v === undefined || v === null || v === '') return '—'
  switch (p.type) {
    case 'boolean': return v ? 'Sí' : 'No'
    case 'color': {
      const s = String(v)
      if (s === 'ByLayer') return 'PorCapa'
      if (s === 'ByBlock') return 'PorBloque'
      const m = s.match(/RGB:(\d+),(\d+),(\d+)/)
      if (m) return `<i class="pr-sw" style="background:rgb(${m[1]},${m[2]},${m[3]})"></i>${m[1]}, ${m[2]}, ${m[3]}`
      return esc(s)
    }
    case 'linetype': return v === 'ByLayer' ? 'PorCapa' : v === 'ByBlock' ? 'PorBloque' : esc(v)
    case 'lineweight': return v === -1 ? 'PorCapa' : v === -2 ? 'PorBloque' : v === -3 ? 'Predeterminado' : fmtNum(v / 100, 2) + ' mm'
    case 'transparency': {
      const s = String(v)
      if (s === 'ByLayer') return 'PorCapa'
      if (s === 'ByBlock') return 'PorBloque'
      return esc(s)
    }
    case 'enum': {
      const o = (p.options || []).find((x) => x.value === v)
      return esc(o ? o.label : v)
    }
    case 'array': return Array.isArray(v) ? `${v.length}` : '—'
    case 'float': case 'int':
      if (esAngulo(p.name)) return fmtNum((v * 180) / Math.PI, 2) + '°'
      return fmtNum(v)
    default:
      return esc(p.name === 'contents' ? limpiarMText(v) : v)
  }
}

function leer (ent) {
  const P = ent.properties
  const datos = { tipo: P.type, grupos: [], longitud: null, area: null, cerrada: false }
  for (const g of P.groups || []) {
    const filas = []
    for (const p of g.properties) {
      let v
      try { v = p.accessor.get() } catch (_) { continue }
      if (p.name === 'length') datos.longitud = v
      if (p.name === 'area') datos.area = v
      if (p.name === 'closed') datos.cerrada = !!v
      if (OCULTAR.test(p.name)) continue
      filas.push({ p, v })
    }
    if (filas.length) datos.grupos.push({ nombre: g.groupName, filas })
  }
  return datos
}

export function initPropiedades ({ getManager, unidades }) {
  const btn = document.createElement('button')
  btn.id = 'propBtn'
  btn.className = 'prop-btn'
  btn.hidden = true
  btn.innerHTML = 'ⓘ <span>Propiedades</span>'
  const panel = document.createElement('aside')
  panel.id = 'propPanel'
  panel.className = 'prop-panel'
  panel.hidden = true
  panel.setAttribute('aria-label', 'Propiedades del objeto seleccionado')
  document.body.append(btn, panel)

  let ids = [], cual = 0, vista = null
  let quiereAbierto = false // si el usuario lo abrió, se reabre solo al seleccionar otra cosa
  const ent = (id) => {
    const bt = getManager()?.curDocument?.database?.tables?.blockTable
    if (!bt) return null
    let e = bt.modelSpace.getIdAt(id)
    if (!e) for (const r of bt.newIterator()) { e = r.getIdAt?.(id); if (e) break }
    return e || null
  }
  const u = () => unidades() || ''

  function pintar () {
    if (panel.hidden) return
    const es = ids.map(ent).filter(Boolean)
    if (!es.length) { panel.innerHTML = '<p class="pr-vacio">No hay nada seleccionado.</p>'; return }
    if (cual >= es.length) cual = 0
    const d = leer(es[cual])
    // suma de longitudes de todo lo seleccionado que tenga longitud
    let suma = 0, conLong = 0
    for (const e of es) { try { const l = e.properties.groups.flatMap((g) => g.properties).find((p) => p.name === 'length'); if (l) { const v = l.accessor.get(); if (Number.isFinite(v)) { suma += v; conLong++ } } } catch (_) {} }
    const tipo = TIPOS[d.tipo] || d.tipo
    panel.innerHTML = `
      <div class="pr-cab">
        <b>${esc(tipo)}</b>
        ${es.length > 1 ? `<span class="pr-nav"><button type="button" data-a="-1" aria-label="Objeto anterior">‹</button>${cual + 1} de ${es.length}<button type="button" data-a="1" aria-label="Objeto siguiente">›</button></span>` : ''}
        <button type="button" class="pr-x" data-a="x" aria-label="Cerrar propiedades">✕</button>
      </div>
      ${d.longitud != null ? `<div class="pr-grande"><span>Longitud</span><b>${fmtNum(d.longitud)} ${esc(u())}</b></div>` : ''}
      ${d.area != null && (d.cerrada || d.tipo === 'Circle' || d.tipo === 'Hatch') ? `<div class="pr-grande pr-area"><span>Área</span><b>${fmtNum(d.area)} ${u() ? esc(u()) + '²' : ''}</b></div>` : ''}
      ${es.length > 1 && conLong > 1 ? `<div class="pr-grande pr-suma"><span>Longitud total de ${conLong} objetos</span><b>${fmtNum(suma)} ${esc(u())}</b></div>` : ''}
      ${d.grupos.map((g) => `<details class="pr-g" ${g.nombre === 'general' || g.nombre === 'geometry' ? 'open' : ''}><summary>${esc(GRUPOS[g.nombre] || g.nombre)}</summary>
        <dl>${g.filas.map(({ p, v }) => `<dt>${esc(NOMBRES[p.name] || p.name)}</dt><dd>${valorTexto(p, v)}</dd>`).join('')}</dl></details>`).join('')}`
  }
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-a]')
    if (!b) return
    if (b.dataset.a === 'x') { quiereAbierto = false; panel.hidden = true; actualizar(); return }
    cual = (cual + Number(b.dataset.a) + ids.length) % ids.length
    pintar()
  })
  btn.addEventListener('click', () => { quiereAbierto = true; panel.hidden = false; btn.hidden = true; pintar() })

  function actualizar () {
    ids = vista ? vista.selectionSet.ids : []
    if (!ids.length) { panel.hidden = true; btn.hidden = true; return }
    btn.querySelector('span').textContent = ids.length > 1 ? `Propiedades (${ids.length})` : 'Propiedades'
    panel.hidden = !quiereAbierto
    btn.hidden = quiereAbierto
    pintar()
  }
  // conectar con la selección de la vista actual (cambia al abrir otro plano)
  const conectadas = new WeakSet()
  function enganchar () {
    const v = getManager()?.curView
    if (!v || !v.selectionSet) return
    vista = v
    if (!conectadas.has(v.selectionSet)) {
      conectadas.add(v.selectionSet)
      v.selectionSet.events.selectionAdded.addEventListener(() => { cual = 0; actualizar() })
      v.selectionSet.events.selectionRemoved.addEventListener(() => actualizar())
    }
    actualizar()
  }
  return { enganchar, ocultar () { ids = []; panel.hidden = true; btn.hidden = true } }
}
