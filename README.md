# Visor DWG

Visor de planos DWG y DXF que funciona en el navegador, en el computador o en el celular.
El plano se lee en el propio navegador: no se sube a ningún servidor.

Los DWG se leen con **acadrust** (librería en Rust compilada a WebAssembly), que abre el plano más rápido y
respeta mejor los colores de AutoCAD. Si un archivo no lo puede leer, el visor usa automáticamente el lector
clásico (LibreDWG).

## Contenido del repositorio

- La raíz es la app ya compilada que sirve GitHub Pages (`index.html`, `assets/`, `workers/`, `fonts/`).
- `codigo/`: el código fuente, por si quieres modificarla.

## Publicarla

1. En GitHub: Settings → Pages → Source: *Deploy from a branch*, rama `main`, carpeta `/ (root)`. O sube la raíz a cualquier hosting con HTTPS: tu propio servidor, cPanel, GitHub Pages, Netlify, Vercel, etc.
2. Abre la dirección en el navegador.

Importante: **no funciona con doble clic** sobre `index.html` desde tu disco. El navegador bloquea los
componentes que leen el DWG cuando la página se abre como archivo local. Tiene que servirse desde un servidor.

Para probarla en tu computador, desde la raíz del repositorio:

```
python -m http.server 8000
```

y abre http://localhost:8000

## Instalarla en Android

Con la app publicada en HTTPS, ábrela en Chrome → menú ⋮ → **Instalar app** (o "Agregar a la pantalla principal").
Queda con su propio ícono, en pantalla completa, y después de la primera visita abre sin conexión.

## Uso

- **Abrir plano**: elige un .dwg o .dxf, o arrástralo a la ventana.
- **Mis planos**: cada plano que abres queda guardado en ese dispositivo (IndexedDB del navegador) con una
  miniatura. Al entrar ves la lista y lo abres con un toque, sin volver a cargarlo. *Borrar* lo quita (pide
  confirmación con un segundo toque). Los planos no se suben a internet ni se comparten entre equipos.
  En iPhone conviene agregar el visor a la pantalla de inicio: Safari puede borrar los datos de sitios que no
  visitas en varias semanas, y las apps de pantalla de inicio quedan exentas.
- Zoom con la rueda del ratón o pellizcando; mover arrastrando con un dedo.
- La barra de herramientas trae capas (Layers), medir (Measure), buscar texto (Find), vistas de presentación (Layout) y notas (Review).
  Esa barra viene en inglés porque es parte de la librería.
- **Dibujar** (botón arriba, aparece al abrir un plano): barra de herramientas al estilo AutoCAD.
  - *Lápiz*: dibujo a mano alzada con trazo de tinta: el grosor varía con la presión (lápiz óptico como
    S Pen o Apple Pencil) o con la velocidad (dedo o mouse: más rápido, más fino), con puntas afinadas.
    Tres grosores (Fino, Medio, Grueso), ocho colores y uno personalizado; se pueden cambiar entre trazo
    y trazo. Cada trazo queda en el plano como polilínea con ancho variable (compatible con AutoCAD).
    Con el lápiz activo, un dedo dibuja y dos dedos hacen zoom y mueven el plano (no dibujan).
  - *Línea, Polilínea, Rectángulo, Círculo, Arco, Texto, Cota, Nube*: los comandos de AutoCAD (con snaps).
  - *Mover, Copiar, Girar, Desfase, Recortar, Borrar*, *Deshacer / Rehacer* y *Cancelar*.
  - *Guardar* (siempre visible a la derecha de la barra; un punto rojo indica cambios sin guardar): guarda el plano con lo dibujado en "Mis planos" como `<nombre>-editado.dxf` (el original
    no se toca) y ofrece descargarlo o, en el celular, compartirlo / guardarlo en Archivos. Se guarda en
    DXF, que AutoCAD abre directamente; guardar en DWG no está disponible.
- **Unidades y snaps** (botón arriba a la derecha, aparece al abrir un plano):
  - *¿En qué unidad está dibujado el plano?*: si el archivo dice una unidad equivocada (por ejemplo,
    dice milímetros pero está dibujado en metros), elige la correcta y las medidas saldrán bien.
    Se recuerda por nombre de archivo en ese navegador.
  - *Snaps al medir*: activa o desactiva Extremo, Punto medio, Centro, Intersección, Cuadrante,
    Perpendicular y Cercano.
  - *Perpendicular* funciona como en AutoCAD: marca el primer punto y acerca el dedo (o el cursor) a una
    línea o polilínea; el segundo punto cae en el pie de la perpendicular desde el primero. También en
    círculos (punto del círculo en la dirección del centro). Su marca en pantalla es una T. Los tramos en arco de las polilíneas no se
    consideran. Viene activado de entrada.
  - *Área de toque*: qué tan cerca de una línea basta tocar para seleccionarla o para que el snap la
    encuentre (*Normal*, *Grande* o *Muy grande*). En celular viene en *Grande*.
  - *Lector de archivos DWG*: *Rápido (Rust)*, el recomendado, o *Clásico (LibreDWG)*. Si el rápido falla con
    un plano, se usa el clásico solo. El cambio aplica al abrir el siguiente plano.

## Modificarla

Desde `codigo/`:

```
npm install
npx vite build      # genera la carpeta dist/ (lo que va en la raíz)
npx vite            # servidor de desarrollo
```

El lector en Rust está en `codigo/rust/` (crate `dwgwasm`, usa `acadrust` 0.6.9). Para recompilarlo hace falta
Rust con el destino `wasm32-unknown-unknown` y `wasm-bindgen-cli` 0.2.100:

```
cd codigo/rust
cargo build --release --target wasm32-unknown-unknown
wasm-bindgen --target web --out-dir ../src/rust target/wasm32-unknown-unknown/release/dwgwasm.wasm
```

Las fuentes de AutoCAD (`public/fonts/`) son un subconjunto de 84 fuentes occidentales (unos 2,6 MB). Las fuentes
chinas y japonesas grandes se dejaron fuera; los textos que las usen se verán con una fuente sustituta.

## Licencias

- Visor: `@mlightcad/cad-simple-viewer` (MIT).
- Lectura de DWG (rápida): `acadrust` (MPL-2.0), https://github.com/hakanaktt/acadrust
- Lectura de DWG (respaldo): `@mlightcad/libredwg-converter` / LibreDWG (**GPL-3.0**). Si distribuyes la app a terceros,
  la GPL te obliga a ofrecer también su código fuente (la carpeta `codigo/` sirve para eso). Para uso propio o
  interno no hay obligación.
- Fuentes: repositorio `mlightcad/cad-data`.

## Mover el plano con la mano (cámara)

Con el botón ✋ de la barra superior se activa la cámara frontal mientras haya un plano abierto.

- **Mano abierta:** el plano se mueve al lado contrario de la mano (la mano va a la izquierda, el plano va a la
  derecha; la mano sube, el plano baja).
- **Mano cerrada o fuera de cámara:** pausa. Sirve para recoger la mano y volver a empezar.
- En *Unidades y snaps* se puede invertir la dirección.
- El reconocimiento corre en el propio celular (MediaPipe Hands, Apache-2.0); la imagen no se envía a ningún lado.
