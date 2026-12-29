import { trackCommands, debugState, setRadioSnap } from './snap-perpendicular.js'
import { ajustarTextoMedir } from './medida-cotas.js'
import { initPropiedades } from './propiedades.js'
import { initPestanas } from './pestanas.js'
import {
  AcApDocManager,
  AcApSettingManager,
  AcApRasterImageConvertor,
  AcEdOpenMode,
  LIBREDWG_PARSER_WORKER_FILE,
  MTEXT_RENDERER_WORKER_FILE
} from '@mlightcad/cad-simple-viewer'
import { AcGeBox2d, AcDbDatabaseConverterManager, AcDbFileType, AcDbOsnapMode, acdbHasOsnapMode, acdbToggleOsnapMode, AcDbSysVarManager, AcDbSystemVariables } from '@mlightcad/data-model'
import { AcDbLibreDwgConverter } from '@mlightcad/libredwg-converter'
import { savePlan, savePlanAs, setThumb, touchPlan, listPlans, getPlan, deletePlan, askPersistence, planId } from './biblioteca.js'
import { respaldarPlano, respaldarEnGitHub } from './respaldo.js'
import { initDibujo } from './dibujo.js'
import { dwgADxf, dxfADwg } from './acadrust.js'

// Motor de lectura de DWG: 'rust' (acadrust, por defecto) o 'libredwg'.
const motor = () => { try { return localStorage.getItem('visor.motor') || 'rust' } catch { return 'rust' } }

{
  const $ = id => document.getElementById(id)
  const welcome = $('welcome'), err = $('err'), fileInput = $('file')
  const base = new URL('./', location.href).href
  const dwgWorker = new URL('workers/' + LIBREDWG_PARSER_WORKER_FILE, base).href
  const mtextWorker = new URL('workers/' + MTEXT_RENDERER_WORKER_FILE, base).href

  const panel = $('panel')
  let manager = null
  let pestanas = null // se crea más abajo, después del dibujo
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
    window.visor = { manager, debugState, AcGeBox2d, getCurrent: () => current } // acceso para depurar desde la consola
    return manager
  }

  // Abre un archivo elegido o arrastrado: lo muestra y lo guarda en la biblioteca.
  async function openFile (file) {
    if (!file) return
    const ext = file.name.split('.').pop().toLowerCase()
    err.textContent = ''
    if (ext !== 'dwg' && ext !== 'dxf') {
      err.textContent = 'Ese archivo no es un plano DWG ni DXF.'
      return
    }
    const bytes = await file.arrayBuffer()
    const id = planId(file)
    idAbierto = id
    // Guardar una copia antes de abrir (el visor puede quedarse con el buffer).
    const saved = savePlan(file, bytes.slice(0)).catch(e => { console.warn('No se pudo guardar el plano', e); return null })
    respaldarPlano(file, bytes.slice(0))
    respaldarEnGitHub(file, bytes.slice(0))
    if (await openBytes(file.name, bytes)) {
      if (await saved) { askPersistence(); scheduleThumb(id) }
    }
  }

  // Abre un plano ya guardado en la biblioteca.
  async function openSaved (id, desdePestana) {
    err.textContent = ''
    const rec = await getPlan(id).catch(() => null)
    if (!rec) { err.textContent = 'Ese plano ya no está guardado en este dispositivo.'; renderLibrary(); return }
    const bytes = await rec.data.arrayBuffer()
    idAbierto = id
    // También se copia a GitHub (si ya está igual allá, no sube nada).
    if (!desdePestana) respaldarEnGitHub({ name: rec.name }, bytes.slice(0))
    if (await openBytes(rec.name, bytes)) {
      touchPlan(id)
      if (!rec.thumb) scheduleThumb(id)
      return true
    }
    return false
  }

  // ---------- Porcentaje de carga ----------
  // Tres tramos: leer el DWG con Rust (sin avance propio: se estima por tamaño), procesar el plano
  // (avance real que entrega la librería) y dibujarlo (hasta que la escena queda lista).
  const carga = {
    pct: 0, timer: null, tramo: null,
    mostrar (nombre) {
      this.id = (this.id || 0) + 1; this.pct = 0; this.poner(0, 'Leyendo el archivo…')
      $('cargaNom').textContent = nombre; $('carga').hidden = false
    },
    poner (p, etapa) {
      p = Math.max(this.pct, Math.min(100, p)); this.pct = p   // nunca retrocede
      $('cargaPct').textContent = Math.floor(p) + ' %'
      $('cargaBar').style.width = p + '%'
      if (etapa) $('cargaEtapa').textContent = etapa
    },
    // Avance estimado mientras no hay datos reales: se acerca a "hasta" sin llegar.
    estimar (desde, hasta, ms, etapa) {
      this.parar(); const t0 = performance.now(); this.poner(desde, etapa)
      this.timer = setInterval(() => {
        const k = 1 - Math.exp(-(performance.now() - t0) / ms * 2.2)
        this.poner(desde + (hasta - desde) * k * 0.97)
      }, 120)
    },
    parar () { clearInterval(this.timer); this.timer = null },
    ocultar () { this.parar(); this.tramo = null; $('carga').hidden = true }
  }
  let cargaDesde = 0, cargaHasta = 85
  function enganchar (m) {
    if (m.__cargaOk) return
    m.__cargaOk = true
    m.events.documentToBeOpened.addEventListener(({ doc }) => {
      doc?.database?.events?.openProgress?.addEventListener(d => {
        if ($('carga').hidden) return
        carga.parar()
        carga.poner(cargaDesde + (cargaHasta - cargaDesde) * (d.percentage || 0) / 100, 'Procesando capas y elementos…')
        if (d.percentage >= 100) carga.estimar(cargaHasta, 99.5, 4000, 'Dibujando el plano…')
      })
    })
    m.events.initialSceneReady.addEventListener(() => {
      // ya están todas las entidades: el texto de Medir toma la altura de las cotas
      if (current && m.curDocument) current.alturaMedir = ajustarTextoMedir(m.curDocument.database)
      propiedades.enganchar()
      pestanas?.alEscenaLista()
      if ($('carga').hidden) return
      carga.parar(); carga.poner(100, 'Listo'); setTimeout(() => carga.ocultar(), 350)
    })
  }

  let idAbierto = null // id del plano en Mis planos
  let originalAbierto = null // copia del archivo abierto, para Compartir sin cambios
  async function openBytes (name, bytes) {
    pestanas?.antesDeSalir()
    propiedades.ocultar()
    originalAbierto = new Blob([bytes])
    try {
      const m = getManager()
      enganchar(m)
      carga.mostrar(name)
      welcome.hidden = true
      $('setBtn').hidden = true
      $('drawBtn').hidden = true
      $('topSave').hidden = true
      $('topShare').hidden = true
      $('drawBar').hidden = true
      $('drawBtn').classList.remove('on')
      $('fname').textContent = name
      $('openTop').hidden = false
      const t0 = performance.now()
      let ok = false, motorUsado = 'LibreDWG', msLectura = 0
      // DWG: primero el motor en Rust (acadrust); si no puede, el de siempre (LibreDWG).
      if (/\.dwg$/i.test(name) && motor() === 'rust') {
        try {
          cargaDesde = 35; cargaHasta = 85
          carga.estimar(0, 35, Math.max(900, bytes.byteLength / 1e6 * 450), 'Leyendo el archivo…')
          const r = await dwgADxf(bytes.slice(0))
          carga.parar(); carga.poner(35, 'Procesando capas y elementos…')
          msLectura = r.ms
          $('fname').textContent = name
          ok = await m.openDocument(name.replace(/\.dwg$/i, '.dxf'), r.dxf, { mode: AcEdOpenMode.Write })
          if (ok) motorUsado = 'Rust'
        } catch (e) { console.warn('acadrust no pudo leer el plano; uso LibreDWG', e) }
        $('fname').textContent = name
      }
      if (!ok) {
        cargaDesde = carga.pct; cargaHasta = Math.max(carga.pct, 85)
        carga.estimar(carga.pct, carga.pct + 10, 3000, 'Leyendo el archivo…')
        ok = await m.openDocument(name, bytes, { mode: AcEdOpenMode.Write })
      }
      if (!ok) throw new Error('open failed')
      window.visor.carga = { motor: motorUsado, msLectura, msTotal: Math.round(performance.now() - t0) }
      if (!$('carga').hidden && carga.pct < cargaHasta) carga.estimar(Math.max(carga.pct, cargaHasta), 99.5, 4000, 'Dibujando el plano…')
      const idCarga = carga.id
      setTimeout(() => { if (carga.id === idCarga) carga.ocultar() }, 60000)   // seguro por si no llega el aviso
      onOpened(m, name)
      return true
    } catch (e) {
      console.error(e)
      carga.ocultar()
      showLibrary()
      $('openTop').hidden = true
      $('fname').textContent = ''
      err.textContent = 'No se pudo abrir el plano. Puede estar dañado o en una versión no compatible.'
      return false
    }
  }

  // Miniatura: captura del plano completo, sobre el fondo oscuro del visor.
  function scheduleThumb (id) {
    setTimeout(async () => {
      try {
        const png = await new AcApRasterImageConvertor('png').captureToDataUrl(undefined, 640)
        if (!png) return
        const img = new Image()
        await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = png })
        // Recorta al dibujo: la captura trae bandas vacías según la forma de la pantalla.
        const src = document.createElement('canvas'); src.width = img.width; src.height = img.height
        const sg = src.getContext('2d', { willReadFrequently: true }); sg.drawImage(img, 0, 0)
        const px = sg.getImageData(0, 0, img.width, img.height).data
        let x0 = img.width, y0 = img.height, x1 = -1, y1 = -1
        for (let y = 0; y < img.height; y += 2) {
          for (let x = 0; x < img.width; x += 2) {
            const i = (y * img.width + x) * 4
            if (px[i + 3] > 0 && px[i] + px[i + 1] + px[i + 2] > 60) {
              if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y
            }
          }
        }
        if (x1 < 0) { x0 = 0; y0 = 0; x1 = img.width - 1; y1 = img.height - 1 }
        const cw = x1 - x0 + 1, ch = y1 - y0 + 1
        const W = 480, H = 360
        const c = document.createElement('canvas'); c.width = W; c.height = H
        const g = c.getContext('2d')
        g.fillStyle = '#0c0f12'; g.fillRect(0, 0, W, H)
        const k = Math.min((W - 24) / cw, (H - 24) / ch)
        const w = cw * k, h = ch * k
        g.drawImage(src, x0, y0, cw, ch, (W - w) / 2, (H - h) / 2, w, h)
        await setThumb(id, c.toDataURL('image/jpeg', 0.82))
      } catch (e) { console.warn('Sin miniatura', e) }
    }, 1500)
  }

  // ---------- Biblioteca ----------
  const esc = v => String(v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]))
  const fmtSize = n => n >= 1e6 ? (n / 1e6).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB'
  const fmtDate = t => new Date(t).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' })
  const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="#5cc8ff" stroke-width="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 3v18"/></svg>'

  async function renderLibrary () {
    let plans = []
    try { plans = await listPlans() } catch (e) { console.warn(e) }
    const lib = $('lib')
    lib.hidden = plans.length === 0
    welcome.classList.toggle('has-lib', plans.length > 0)
    $('libCount').textContent = plans.length === 1 ? '1 plano' : plans.length + ' planos'
    $('grid').innerHTML = plans.map(p => `
      <article class="plan">
        <button class="open" data-id="${esc(p.id)}" aria-label="Abrir ${esc(p.name)}">
          <div class="thumb">${p.thumb ? `<img src="${esc(p.thumb)}" alt="">` : ICON}</div>
          <div class="meta"><b>${esc(p.name)}</b><small>${fmtSize(p.size)} · abierto el ${fmtDate(p.openedAt)}</small></div>
        </button>
        <button class="del" data-del="${esc(p.id)}" aria-label="Borrar ${esc(p.name)} de este dispositivo">Borrar</button>
      </article>`).join('')
  }

  $('grid').addEventListener('click', async e => {
    const del = e.target.closest('[data-del]')
    if (del) {
      if (!del.classList.contains('confirm')) {
        del.classList.add('confirm'); del.textContent = '¿Borrar?'
        setTimeout(() => { if (del.isConnected) { del.classList.remove('confirm'); del.textContent = 'Borrar' } }, 4000)
        return
      }
      await deletePlan(del.dataset.del).catch(() => {})
      pestanas?.alBorrarPlan(del.dataset.del)
      renderLibrary()
      return
    }
    const open = e.target.closest('[data-id]')
    if (open) openSaved(open.dataset.id)
  })

  function showLibrary () {
    pestanas?.antesDeSalir()
    panel.hidden = true
    welcome.hidden = false
    pestanas?.pintar()
    $('backBtn').hidden = !current
    if (current) $('backBtn').textContent = 'Volver a ' + current.name
    renderLibrary()
  }
  $('backBtn').addEventListener('click', () => { welcome.hidden = true; pestanas?.pintar() })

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

  // Panel de propiedades del objeto seleccionado
  const SIMBOLO = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km' }
  const propiedades = initPropiedades({
    getManager: () => manager,
    // si el archivo dice mm pero el dibujo parece estar en metros, no se muestra una unidad equivocada
    unidades: () => {
      if (!current) return ''
      if ($('unitSel').value === '' && guessMeters(current.db, current.fileUnits)) return ''
      return SIMBOLO[current.db.insunits] || ''
    }
  })

  function onOpened (m, name) {
    const db = m.curDocument.database
    current = { db, name, fileUnits: db.insunits ?? 0, original: originalAbierto, id: idAbierto }
    pestanas?.alAbrir(idAbierto, name)
    $('unitSel').value = store.get('visor.unidad.' + name) ?? ''
    applyUnits()
    $('setBtn').hidden = false
    $('drawBtn').hidden = false
    $('topSave').hidden = false
    $('topShare').hidden = false
    dibujo.reset()
    aplicarToque()
  }
  $('unitSel').addEventListener('change', applyUnits)

  // ---------- Área de toque ----------
  // Tamaño (en píxeles de pantalla) de la zona invisible alrededor del dedo o del ratón
  // que cuenta como "tocar" un elemento: PICKBOX para seleccionar y radio del imán de los snaps.
  const tactil = window.matchMedia('(pointer: coarse)').matches
  const TOQUE = { // nivel: [pickbox ratón, pickbox dedo, snap ratón, snap dedo]
    1: [8, 20, 20, 28], 2: [12, 32, 24, 40], 3: [18, 46, 32, 56]
  }
  const nivelToque = () => store.get('visor.toque') || (tactil ? '2' : '1')
  function aplicarToque () {
    const [pbR, pbD, snR, snD] = TOQUE[nivelToque()] || TOQUE[1]
    setRadioSnap(tactil ? snD : snR)
    try {
      const db = manager?.curDocument?.database
      if (db) AcDbSysVarManager.instance().setVar(AcDbSystemVariables.PICKBOX, tactil ? pbD : pbR, db)
    } catch (e) { console.warn('PICKBOX', e) }
  }
  $('toqueSel').value = nivelToque()
  $('toqueSel').addEventListener('change', () => { store.set('visor.toque', $('toqueSel').value); aplicarToque() })
  aplicarToque()

  // ---------- Lector de DWG ----------
  $('motorSel').value = motor()
  $('motorSel').addEventListener('change', () => { try { localStorage.setItem('visor.motor', $('motorSel').value) } catch {} })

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

  $('setBtn').addEventListener('click', () => { renderSnaps(); panel.hidden = !panel.hidden })
  $('closePanel').addEventListener('click', () => { panel.hidden = true })
  addEventListener('keydown', e => { if (e.key === 'Escape') panel.hidden = true })

  $('openBtn').addEventListener('click', () => fileInput.click())
  $('openTop').addEventListener('click', showLibrary)
  fileInput.addEventListener('change', () => { openFile(fileInput.files[0]); fileInput.value = '' })

  addEventListener('dragover', e => { e.preventDefault(); welcome.classList.add('drag') })
  addEventListener('dragleave', e => { if (!e.relatedTarget) welcome.classList.remove('drag') })
  addEventListener('drop', e => {
    e.preventDefault(); welcome.classList.remove('drag')
    openFile(e.dataTransfer.files[0])
  })

  const dibujo = initDibujo({
    $, getManager: () => manager, getCurrent: () => current,
    savePlanAs, scheduleThumb, renderLibrary,
    deletePlan, dxfADwg,
    onSaved: (name, bytes, id) => { if (current) { pestanas?.alGuardar(current.id, id, name); current.name = name; current.id = id; current.original = new Blob([bytes]) } $('fname').textContent = name; setTimeout(() => respaldarEnGitHub({ name }, bytes.buffer), 2500) }
  })
  pestanas = initPestanas({
    $, getManager: () => manager, getCurrent: () => current, dibujo, AcGeBox2d,
    abrir: (id) => openSaved(id, true),
    irABiblioteca: () => showLibrary()
  })
  pestanas.pintar()


  renderLibrary()
}

// En tu propio hosting (https) esto permite instalarla y usarla sin conexión.
try { if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {}) } catch {}
