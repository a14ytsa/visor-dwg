// Pestañas de planos abiertos. Para no llenar la memoria del celular solo se
// mantiene cargado el plano de la pestaña activa: al cambiar de pestaña el plano
// se vuelve a abrir desde "Mis planos" y queda en la misma vista donde se dejó.
const CLAVE = 'visor.pestanas'

export function initPestanas ({ $, abrir, getCurrent, getManager, dibujo, irABiblioteca, AcGeBox2d }) {
  let tabs = []
  try { tabs = JSON.parse(localStorage.getItem(CLAVE)) || [] } catch (_) {}
  let activa = null
  let vistaPendiente = null
  const guardar = () => { try { localStorage.setItem(CLAVE, JSON.stringify(tabs)) } catch (_) {} }

  const barra = document.createElement('nav')
  barra.id = 'tabsBar'
  barra.className = 'tabs'
  barra.setAttribute('aria-label', 'Planos abiertos')
  document.querySelector('header.top').after(barra)

  const corto = (n) => n.replace(/\.(dwg|dxf)$/i, '')
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

  function pintar () {
    const enBiblioteca = !$('welcome').hidden
    barra.innerHTML = tabs.map((t) => `
      <div class="tab${t.id === activa && !enBiblioteca ? ' on' : ''}" data-id="${esc(t.id)}" role="tab" aria-selected="${t.id === activa}">
        <button type="button" class="tab-n" title="${esc(t.name)}">${esc(corto(t.name))}</button>
        <button type="button" class="tab-x" aria-label="Cerrar ${esc(t.name)}">✕</button>
      </div>`).join('')
    barra.hidden = !tabs.length
    document.body.classList.toggle('con-pestanas', tabs.length > 0)
    const on = barra.querySelector('.tab.on')
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  // vista actual (centro y ancho visible) para volver al mismo lugar
  function leerVista () {
    try {
      const v = getManager()?.curView, cam = v?.internalCamera
      if (!cam) return null
      const w = (cam.right - cam.left) / cam.zoom, h = (cam.top - cam.bottom) / cam.zoom
      return { x: cam.position.x, y: cam.position.y, w, h }
    } catch (_) { return null }
  }
  function ponerVista (s) {
    try {
      const v = getManager()?.curView
      if (!v || !s) return
      v.zoomTo(new AcGeBox2d({ x: s.x - s.w / 2, y: s.y - s.h / 2 }, { x: s.x + s.w / 2, y: s.y + s.h / 2 }), 1)
      v.isDirty = true
    } catch (_) {}
  }
  function guardarVistaActiva () {
    const t = tabs.find((x) => x.id === activa)
    if (t) { t.vista = leerVista(); guardar() }
  }

  async function cambiarA (id) {
    if (id === activa && $('welcome').hidden) return
    if (id === activa) { $('welcome').hidden = true; pintar(); return } // volver desde Mis planos
    if (dibujo.dirty) {
      const nombre = getCurrent()?.name || 'este plano'
      if (confirm(`Tienes cambios sin guardar en "${nombre}".\n\nAceptar = guardarlos antes de cambiar de plano\nCancelar = cambiar sin guardar`)) {
        await dibujo.guardar()
      }
    }
    const t = tabs.find((x) => x.id === id)
    vistaPendiente = t && t.vista ? t.vista : null
    activa = id
    pintar()
    const ok = await abrir(id)
    if (!ok) { cerrar(id, true) }
  }

  function cerrar (id, sinPreguntar) {
    const i = tabs.findIndex((t) => t.id === id)
    if (i < 0) return
    if (id === activa && dibujo.dirty && !sinPreguntar) {
      if (!confirm(`"${tabs[i].name}" tiene cambios sin guardar. ¿Cerrar la pestaña sin guardarlos?`)) return
    }
    tabs.splice(i, 1)
    guardar()
    if (id === activa) {
      activa = null
      const sig = tabs[i] || tabs[i - 1]
      if (sig) { cambiarA(sig.id); return }
      irABiblioteca()
    }
    pintar()
  }

  barra.addEventListener('click', (e) => {
    const tab = e.target.closest('.tab')
    if (!tab) return
    if (e.target.closest('.tab-x')) cerrar(tab.dataset.id)
    else cambiarA(tab.dataset.id)
  })

  return {
    // se llama cada vez que se abre un plano (de archivo, de Mis planos o de una pestaña)
    alAbrir (id, name) {
      if (!id) return
      if (!tabs.some((t) => t.id === id)) tabs.push({ id, name })
      activa = id
      guardar()
      pintar()
    },
    // antes de abrir otro plano (o ir a Mis planos) se guarda la vista del actual
    antesDeSalir () { if (activa && getCurrent()) guardarVistaActiva() },
    // al guardar cambia el id del plano (nombre|tamaño): la pestaña lo sigue
    alGuardar (idViejo, idNuevo, name) {
      const t = tabs.find((x) => x.id === idViejo)
      if (t) { t.id = idNuevo; t.name = name }
      if (activa === idViejo) activa = idNuevo
      guardar(); pintar()
    },
    alBorrarPlan (id) {
      const i = tabs.findIndex((t) => t.id === id)
      if (i < 0) return
      tabs.splice(i, 1)
      if (activa === id) activa = null
      guardar(); pintar()
    },
    // cuando el plano ya está dibujado: volver a la vista que tenía la pestaña
    alEscenaLista () {
      if (vistaPendiente) { const v = vistaPendiente; vistaPendiente = null; setTimeout(() => ponerVista(v), 80); setTimeout(() => ponerVista(v), 500) }
    },
    pintar
  }
}
