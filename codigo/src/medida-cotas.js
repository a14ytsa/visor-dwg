// La herramienta Medir escribe el texto con la misma altura promedio de las
// cotas del plano (en unidades del dibujo), así se ve igual que las cotas.
import { acapSetMeasurementTextHeight, acapResetMeasurementDrawStyle } from '@mlightcad/cad-simple-viewer'

// Altura del texto de cada cota: la del texto dentro de su bloque o, si no lo
// tiene, DIMTXT × DIMSCALE de su estilo. Si el plano no tiene cotas de AutoCAD,
// usa los textos de las capas que se llamen como cotas (COTA, DIM…).
export function alturaPromedioCotas (db) {
  const bt = db.tables.blockTable
  const alturas = []
  const textosCota = []
  for (const e of bt.modelSpace.newIterator()) {
    const tipo = (e.dxfTypeName || '') + ' ' + e.constructor.name
    if (/DIMENSION|Dimension/.test(tipo)) {
      let h = 0
      const blk = e.dimBlockId ? bt.getIdAt(e.dimBlockId) : null
      if (blk) for (const t of blk.newIterator()) { if (/TEXT|Text/.test((t.dxfTypeName || '') + t.constructor.name) && t.height > 0) { h = t.height; break } }
      if (!h) { const st = e.dimensionStyle; if (st) h = (st.dimtxt || 0) * (st.dimscale || 1) }
      if (h > 0) alturas.push(h)
    } else if (/TEXT|Text/.test(tipo) && e.height > 0 && /cot|dim/i.test(e.layer || '')) {
      textosCota.push(e.height)
    }
  }
  const lista = alturas.length ? alturas : textosCota
  if (!lista.length) return 0
  return lista.reduce((s, x) => s + x, 0) / lista.length
}

export function ajustarTextoMedir (db) {
  try {
    const h = alturaPromedioCotas(db)
    if (h > 0) acapSetMeasurementTextHeight('custom', h)
    else acapResetMeasurementDrawStyle() // sin cotas: tamaño automático de siempre
    return h
  } catch (e) {
    console.error('altura de medición', e)
    return 0
  }
}
