import { trackCommands, debugState } from './snap-perpendicular.js'
import {
  AcApDocManager,
  AcApSettingManager,
  AcEdOpenMode,
  LIBREDWG_PARSER_WORKER_FILE,
  MTEXT_RENDERER_WORKER_FILE
} from '@mlightcad/cad-simple-viewer'
import { AcDbDatabaseConverterManager, AcDbFileType, AcDbOsnapMode, acdbHasOsnapMode, acdbToggleOsnapMode } from '@mlightcad/data-model'
import { AcDbLibreDwgConverter } from '@mlightcad/libredwg-converter'

{
  const $ = id => document.getElementById(id)
  const welcome = $('welcome'), err = $('err'), fileInput = $('file')
  const base = new URL('./', location.href).href
  const dwgWorker = new URL('workers/' + LIBREDWG_PARSER_WORKER_FILE, base).href
  const mtextWorker = new URL('workers/' + MTEXT_RENDERER_WORKER_FILE, base).href

  let manager = null
  function getManager () {
    if (manager) return manager
    AcDbDatabaseConverterManager.instance.register(
      AcDbFileType.DWG,
      new AcDbLibreDwgConverter({ convertByEntityType: false, useWorker: true, parserWorkerUrl: dwgWorker })
    )
    manager = AcApDocManager.createInstance({
      container: $('viewer'),
      autoResize: true,
      baseUrl: base,
      openFileProgressShowBrand: false,
      webworkerFileUrls: { dwgParser: dwgWorker, mtextRender: mtextWorker }
    })
    trackCommands(manager)
    window.visor = { manager, debugState } // acceso para depurar desde la consola
    return manager
  }

  async function openFile (file) {
    if (!file) return
    const ext = file.name.split('.').pop().toLowerCase()
    err.textContent = ''
    if (ext !== 'dwg' && ext !== 'dxf') {
      err.textContent = 'Ese archivo no es un plano DWG ni DXF.'
      return
    }
    try {
      const m = getManager()
      welcome.hidden = true
      $('fname').textContent = file.name
      $('openTop').hidden = false
      const buf = await file.arrayBuffer()
      const ok = await m.openDocument(file.name, buf, { mode: AcEdOpenMode.Review })
      if (!ok) throw new Error('open failed')
      onOpened(m, file.name)
    } catch (e) {
      console.error(e)
      welcome.hidden = false
      $('openTop').hidden = true
      $('fname').textContent = ''
      err.textContent = 'No se pudo abrir el plano. Puede estar dañado o en una versión no compatible.'
    }
  }

  // ---------- Unidades del plano ----------
  const UNIT_NAME = { 0: 'sin unidad', 1: 'pulgadas', 2: 'pies', 4: 'milímetros', 5: 'centímetros', 6: 'metros' }
  const store = {
    get (k) { try { return localStorage.getItem(k) } catch { return null } },
    set (k, v) { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v) } catch {} }
  }
  let current = null // { db, name, fileUnits }

  // Si el archivo dice mm/cm pero el dibujo es pequeño, casi seguro está en metros.
  function guessMeters (db, fileUnits) {
    try {
      const a = db.extmin, b = db.extmax
      const span = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y))
      return (fileUnits === 4 || fileUnits === 5) && span > 0 && span < 2000
    } catch { return false }
  }

  function applyUnits () {
    if (!current) return
    const v = $('unitSel').value
    current.db.insunits = v === '' ? current.fileUnits : Number(v)
    store.set('visor.unidad.' + current.name, v === '' ? null : v)
    const fu = UNIT_NAME[current.fileUnits] ?? ('código ' + current.fileUnits)
    let note = `El archivo dice: <b>${fu}</b>.`
    if (v === '' && guessMeters(current.db, current.fileUnits)) {
      note += ' Por el tamaño del dibujo, parece estar en <b>metros</b>: si las medidas te salen raras, elige Metros.'
    }
    $('unitNote').innerHTML = note
  }

  function onOpened (m, name) {
    const db = m.curDocument.database
    current = { db, name, fileUnits: db.insunits ?? 0 }
    $('unitSel').value = store.get('visor.unidad.' + name) ?? ''
    applyUnits()
    $('setBtn').hidden = false
  }
  $('unitSel').addEventListener('change', applyUnits)

  // ---------- Snaps ----------
  const SNAPS = [
    ['Extremo', AcDbOsnapMode.EndPoint], ['Punto medio', AcDbOsnapMode.MidPoint],
    ['Centro', AcDbOsnapMode.Center], ['Intersección', AcDbOsnapMode.Intersection],
    ['Cuadrante', AcDbOsnapMode.Quadrant], ['Perpendicular', AcDbOsnapMode.Perpendicular],
    ['Cercano', AcDbOsnapMode.Nearest]
  ]
  const settings = () => AcApSettingManager.instance
  // Perpendicular activado de entrada (una sola vez; luego manda lo que elijas).
  if (store.get('visor.perpInicial') !== '1') {
    const mask = settings().osnapModes
    if (!acdbHasOsnapMode(mask, AcDbOsnapMode.Perpendicular)) settings().osnapModes = acdbToggleOsnapMode(mask, AcDbOsnapMode.Perpendicular)
    store.set('visor.perpInicial', '1')
  }
  function renderSnaps () {
    const mask = settings().osnapModes
    $('snaps').innerHTML = SNAPS.map(([label, mode]) =>
      `<label class="${mode === AcDbOsnapMode.Perpendicular ? 'hi' : ''}"><input type="checkbox" data-mode="${mode}" ${acdbHasOsnapMode(mask, mode) ? 'checked' : ''}>${label}</label>`).join('')
  }
  $('snaps').addEventListener('change', e => {
    const mode = Number(e.target.dataset.mode)
    if (!mode) return
    settings().osnapModes = acdbToggleOsnapMode(settings().osnapModes, mode)
    renderSnaps()
  })

  const panel = $('panel')
  $('setBtn').addEventListener('click', () => { renderSnaps(); panel.hidden = !panel.hidden })
  $('closePanel').addEventListener('click', () => { panel.hidden = true })
  addEventListener('keydown', e => { if (e.key === 'Escape') panel.hidden = true })

  $('openBtn').addEventListener('click', () => fileInput.click())
  $('openTop').addEventListener('click', () => fileInput.click())
  fileInput.addEventListener('change', () => { openFile(fileInput.files[0]); fileInput.value = '' })

  addEventListener('dragover', e => { e.preventDefault(); welcome.classList.add('drag') })
  addEventListener('dragleave', e => { if (!e.relatedTarget) welcome.classList.remove('drag') })
  addEventListener('drop', e => {
    e.preventDefault(); welcome.classList.remove('drag')
    openFile(e.dataTransfer.files[0])
  })
}

// En tu propio hosting (https) esto permite instalarla y usarla sin conexión.
try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}) } catch {}
