// Worker: convierte DWG a DXF con acadrust (Rust compilado a WebAssembly).
import init, { dwg_a_dxf } from './rust/dwgwasm.js'
import wasmUrl from './rust/dwgwasm_bg.wasm?url'

let listo = null
self.onmessage = async (e) => {
  const { id, bytes } = e.data
  try {
    listo ??= init({ module_or_path: wasmUrl })
    await listo
    const t = performance.now()
    const out = dwg_a_dxf(new Uint8Array(bytes))
    const ms = Math.round(performance.now() - t)
    self.postMessage({ id, ok: true, dxf: out.buffer, ms }, [out.buffer])
  } catch (err) {
    self.postMessage({ id, ok: false, error: String(err && err.message || err) })
  }
}
