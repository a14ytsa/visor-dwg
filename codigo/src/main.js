import {
  AcApDocManager,
  AcEdOpenMode,
  LIBREDWG_PARSER_WORKER_FILE,
  MTEXT_RENDERER_WORKER_FILE
} from '@mlightcad/cad-simple-viewer'
import { AcDbDatabaseConverterManager, AcDbFileType } from '@mlightcad/data-model'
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
    } catch (e) {
      console.error(e)
      welcome.hidden = false
      $('openTop').hidden = true
      $('fname').textContent = ''
      err.textContent = 'No se pudo abrir el plano. Puede estar dañado o en una versión no compatible.'
    }
  }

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
