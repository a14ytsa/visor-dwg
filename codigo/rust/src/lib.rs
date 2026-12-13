// Convierte un DWG a DXF dentro del navegador usando acadrust.
use acadrust::io::dwg::DwgReader;
use acadrust::DxfWriter;
use std::io::Cursor;
use wasm_bindgen::prelude::*;

#[wasm_bindgen]
pub fn dwg_a_dxf(datos: &[u8]) -> Result<Vec<u8>, JsError> {
    let doc = DwgReader::from_stream(Cursor::new(datos.to_vec()))
        .read()
        .map_err(|e| JsError::new(&format!("lectura DWG: {e}")))?;
    DxfWriter::new(&doc)
        .write_to_vec()
        .map_err(|e| JsError::new(&format!("escritura DXF: {e}")))
}

#[wasm_bindgen]
pub fn version_motor() -> String { "acadrust 0.6.9".into() }
