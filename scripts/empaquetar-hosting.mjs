#!/usr/bin/env node
/* ============================================================================
 * scripts/empaquetar-hosting.mjs — Empaquetador del hosting cPanel (PHP + MySQL)
 * ----------------------------------------------------------------------------
 * Construye, por LISTA BLANCA y sin dependencias npm:
 *   - dist/hosting/            árbol listo para subir por cPanel File Manager
 *   - dist/ebenezer-hosting.zip  el mismo árbol en un ZIP (deflate + CRC-32 propios)
 *
 * Transformaciones:
 *   - Quita la etiqueta <script src="vendor/supabase-js/supabase.min.js"> de las
 *     5 páginas (debe aparecer exactamente una vez).
 *   - Verifica que js/api.js y js/api-php.js se cargan en ese orden.
 *   - Sustituye js/supabase-config.js por hosting/js/supabase-config.js (modo PHP).
 *   - Copia los .htaccess de hosting/ a su destino y hosting/config.example.php.
 *
 * Si algo falla, termina con código ≠ 0 sin publicar un dist/hosting parcial:
 * se construye en dist/.hosting-tmp y solo se renombra tras validar.
 *
 * Uso: node scripts/empaquetar-hosting.mjs   (o npm run empaquetar:hosting)
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const PAGINAS = ['index.html', 'registro.html', 'lider.html', 'admin.html', 'reportes.html'];
const ETIQUETA_SUPABASE = '<script src="vendor/supabase-js/supabase.min.js"></script>';
const ETIQUETA_API = '<script src="js/api.js"></script>';
const ETIQUETA_API_PHP = '<script src="js/api-php.js"></script>';

/** Archivos/carpetas que nunca deben existir en el paquete (rutas relativas a la raíz). */
const PROHIBIDOS = [
  'config/config.php',
  'config/instalar.lock',
  'vendor/supabase-js',
  'node_modules',
  '.git',
  '.triada',
  'tests',
  'scripts',
  'supabase',
  '.env',
  'package.json',
  'package-lock.json'
];

/** Cadenas que delatarían claves o proyecto Supabase real en el paquete. */
const CADENAS_PROHIBIDAS = ['hbrgshprbmkunxowvrjz', 'sb_publishable_', 'service_role'];

/** Lista los archivos de una carpeta (rutas relativas con '/'), ordenados. */
function listarArchivos(dir) {
  const salida = [];
  if (!fs.existsSync(dir)) {
    return salida;
  }
  const recorrer = (actual, relativa) => {
    const entradas = fs.readdirSync(actual, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entrada of entradas) {
      const completa = path.join(actual, entrada.name);
      const rel = relativa ? `${relativa}/${entrada.name}` : entrada.name;
      if (entrada.isDirectory()) {
        recorrer(completa, rel);
      } else if (entrada.isFile()) {
        salida.push(rel);
      }
    }
  };
  recorrer(dir, '');
  return salida;
}

/**
 * Lista blanca origen → destino. Cada entrada: { origen, destino, tipo }.
 * tipo: 'html' (se transforma), 'texto' (se copia tal cual como UTF-8) o 'binario'.
 */
export function leerListaBlanca(raiz = RAIZ) {
  const entradas = [];
  const agregar = (origen, destino, tipo = 'binario') => {
    const absoluta = path.join(raiz, origen);
    if (!fs.existsSync(absoluta) || !fs.statSync(absoluta).isFile()) {
      throw new Error(`Falta un archivo de origen de la lista blanca: ${origen}`);
    }
    entradas.push({ origen, destino, tipo });
  };
  const agregarCarpeta = (carpeta, filtro = null, tipo = 'binario') => {
    const absoluta = path.join(raiz, carpeta);
    if (!fs.existsSync(absoluta) || !fs.statSync(absoluta).isDirectory()) {
      throw new Error(`Falta una carpeta de origen de la lista blanca: ${carpeta}/`);
    }
    const archivos = listarArchivos(absoluta).filter((rel) => !filtro || filtro(rel));
    if (archivos.length === 0) {
      throw new Error(`La carpeta ${carpeta}/ no tiene archivos que empaquetar.`);
    }
    for (const rel of archivos) {
      agregar(`${carpeta}/${rel}`, `${carpeta}/${rel}`, tipo);
    }
  };

  for (const pagina of PAGINAS) {
    agregar(pagina, pagina, 'html');
  }
  agregarCarpeta('css');
  agregarCarpeta('img');
  agregarCarpeta('js', (rel) => rel.endsWith('.js') && rel !== 'supabase-config.js');
  agregar('hosting/js/supabase-config.js', 'js/supabase-config.js', 'texto');
  agregarCarpeta('vendor/chart.js');
  agregarCarpeta('vendor/fonts');
  agregarCarpeta('api', (rel) => rel.endsWith('.php'));
  agregar('sql/001_esquema.sql', 'sql/001_esquema.sql', 'texto');
  agregar('sql/002_datos_iniciales.sql', 'sql/002_datos_iniciales.sql', 'texto');
  agregar('instalar.php', 'instalar.php', 'texto');
  agregarCarpeta('instalar-inc', (rel) => rel.endsWith('.php'));
  agregar('hosting/.htaccess', '.htaccess', 'texto');
  agregar('hosting/htaccess/api.htaccess', 'api/.htaccess', 'texto');
  agregar('hosting/htaccess/api-lib.htaccess', 'api/lib/.htaccess', 'texto');
  agregar('hosting/htaccess/config.htaccess', 'config/.htaccess', 'texto');
  agregar('hosting/htaccess/sql.htaccess', 'sql/.htaccess', 'texto');
  agregar('hosting/htaccess/instalar-inc.htaccess', 'instalar-inc/.htaccess', 'texto');
  agregar('hosting/config.example.php', 'config/config.example.php', 'texto');
  agregar('hosting/LEEME-HOSTING.md', 'LEEME-HOSTING.md', 'texto');

  // Sin destinos duplicados.
  const vistos = new Set();
  for (const entrada of entradas) {
    if (vistos.has(entrada.destino)) {
      throw new Error(`Destino duplicado en la lista blanca: ${entrada.destino}`);
    }
    vistos.add(entrada.destino);
  }
  return entradas;
}

/**
 * Transforma una página HTML:
 *  - elimina la línea de vendor/supabase-js (exactamente una);
 *  - exige js/api.js y js/api-php.js (exactamente una vez) y en ese orden.
 */
export function transformarHtml(texto, archivo = 'HTML') {
  const teniaSaltoFinal = /\r?\n$/.test(texto);
  const lineas = texto.split(/\r?\n/);
  const indicesSupabase = [];
  lineas.forEach((linea, i) => {
    if (linea.includes('supabase-js') || linea.includes(ETIQUETA_SUPABASE)) {
      indicesSupabase.push(i);
    }
  });
  if (indicesSupabase.length !== 1 || lineas[indicesSupabase[0]].trim() !== ETIQUETA_SUPABASE) {
    throw new Error(`[${archivo}] La etiqueta ${ETIQUETA_SUPABASE} debe aparecer exactamente una vez en su propia línea (encontradas: ${indicesSupabase.length}).`);
  }
  const sinSupabase = lineas.filter((_, i) => i !== indicesSupabase[0]);

  const indiceApi = sinSupabase.findIndex((linea) => linea.trim() === ETIQUETA_API);
  const indicesApiPhp = [];
  sinSupabase.forEach((linea, i) => {
    if (linea.includes('api-php.js')) {
      indicesApiPhp.push(i);
    }
  });
  if (indiceApi < 0) {
    throw new Error(`[${archivo}] Falta <script src="js/api.js"></script>.`);
  }
  if (indicesApiPhp.length !== 1 || sinSupabase[indicesApiPhp[0]].trim() !== ETIQUETA_API_PHP) {
    throw new Error(`[${archivo}] Debe existir exactamente una etiqueta ${ETIQUETA_API_PHP} (encontradas: ${indicesApiPhp.length}).`);
  }
  if (indicesApiPhp[0] <= indiceApi) {
    throw new Error(`[${archivo}] js/api-php.js debe cargarse después de js/api.js.`);
  }
  return sinSupabase.join('\n') + (teniaSaltoFinal ? '\n' : '');
}

/** Copia una entrada de la lista blanca al directorio destino. */
export function copiar(entrada, origenBase, destinoBase) {
  const origen = path.join(origenBase, entrada.origen);
  const destino = path.join(destinoBase, entrada.destino);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  if (entrada.tipo === 'html') {
    const texto = fs.readFileSync(origen, 'utf8');
    fs.writeFileSync(destino, transformarHtml(texto, entrada.origen), 'utf8');
  } else {
    fs.copyFileSync(origen, destino);
  }
}

/** Comprueba que el árbol generado cumple todas las reglas antes de publicarlo. */
export function validarSalida(dir, entradas = null) {
  const errores = [];
  const existe = (rel) => fs.existsSync(path.join(dir, rel));

  // 1. Todo lo esperado existe.
  if (entradas) {
    for (const entrada of entradas) {
      if (!existe(entrada.destino)) {
        errores.push(`Falta en el paquete: ${entrada.destino}`);
      }
    }
  }
  // 2. Nada prohibido existe.
  for (const rel of PROHIBIDOS) {
    if (existe(rel)) {
      errores.push(`Archivo o carpeta prohibida en el paquete: ${rel}`);
    }
  }
  const archivos = listarArchivos(dir);
  for (const rel of archivos) {
    const partes = rel.split('/');
    if (partes.some((p) => ['node_modules', '.git', '.triada', 'tests', 'scripts', 'supabase'].includes(p))) {
      errores.push(`Ruta prohibida dentro del paquete: ${rel}`);
    }
  }
  // 3. Páginas transformadas.
  for (const pagina of PAGINAS) {
    const ruta = path.join(dir, pagina);
    if (!fs.existsSync(ruta)) {
      errores.push(`Falta la página ${pagina}`);
      continue;
    }
    const html = fs.readFileSync(ruta, 'utf8');
    if (html.includes('supabase-js')) {
      errores.push(`${pagina} todavía referencia supabase-js`);
    }
    if (!html.includes(ETIQUETA_API_PHP)) {
      errores.push(`${pagina} no carga js/api-php.js`);
    }
    const iApi = html.indexOf(ETIQUETA_API);
    const iPhp = html.indexOf(ETIQUETA_API_PHP);
    if (iApi < 0 || iPhp < 0 || iPhp < iApi) {
      errores.push(`${pagina} no carga js/api.js y js/api-php.js en el orden correcto`);
    }
  }
  // 4. Configuración pública en modo PHP.
  const rutaConfig = path.join(dir, 'js/supabase-config.js');
  if (!fs.existsSync(rutaConfig)) {
    errores.push('Falta js/supabase-config.js');
  } else {
    const config = fs.readFileSync(rutaConfig, 'utf8');
    if (!/BACKEND:\s*'php'/.test(config)) {
      errores.push("js/supabase-config.js no declara BACKEND: 'php'");
    }
    if (!/SUPABASE_ANON_KEY:\s*''/.test(config)) {
      errores.push('js/supabase-config.js no deja SUPABASE_ANON_KEY vacía');
    }
    if (config.includes('createClient')) {
      errores.push('js/supabase-config.js no debe llamar a createClient');
    }
  }
  // 5. Sin claves ni proyecto Supabase reales en ningún archivo de texto.
  for (const rel of archivos) {
    const ext = path.extname(rel).toLowerCase();
    if (!['.html', '.js', '.css', '.php', '.md', '.sql', '.json', '.txt', '.htaccess', ''].includes(ext)) {
      continue;
    }
    if (rel.startsWith('vendor/')) {
      continue;
    }
    const contenido = fs.readFileSync(path.join(dir, rel), 'utf8');
    for (const cadena of CADENAS_PROHIBIDAS) {
      if (contenido.includes(cadena)) {
        errores.push(`${rel} contiene una cadena prohibida (${cadena})`);
      }
    }
  }
  // 6. Configuración de ejemplo sin secretos reales y con claves documentadas.
  const ejemplo = path.join(dir, 'config/config.example.php');
  if (!fs.existsSync(ejemplo)) {
    errores.push('Falta config/config.example.php');
  } else {
    const texto = fs.readFileSync(ejemplo, 'utf8');
    for (const clave of ["'db'", "'sesion'", "'seguridad'", "'ip_salt'"]) {
      if (!texto.includes(clave)) {
        errores.push(`config/config.example.php no documenta ${clave}`);
      }
    }
  }
  if (errores.length > 0) {
    throw new Error(`Validación del paquete fallida:\n  - ${errores.join('\n  - ')}`);
  }
  return { archivos: archivos.length, bytes: archivos.reduce((total, rel) => total + fs.statSync(path.join(dir, rel)).size, 0) };
}

/* ----------------------------------------------------------------------------
 * ZIP mínimo (deflate + CRC-32 propios, sin dependencias)
 * -------------------------------------------------------------------------- */

const TABLA_CRC = (() => {
  const tabla = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    }
    tabla[n] = c >>> 0;
  }
  return tabla;
})();

function crc32(buffer) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = TABLA_CRC[(crc ^ buffer[i]) & 0xFF] ^ (crc >>> 8);
  }
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/** Fecha/hora DOS fija (2026-01-01 00:00:00) para un ZIP reproducible. */
const DOS_HORA = 0;
const DOS_FECHA = ((2026 - 1980) << 9) | (1 << 5) | 1;

export function crearZip(dir, destino) {
  const archivos = listarArchivos(dir).sort((a, b) => (a < b ? -1 : (a > b ? 1 : 0)));
  const locales = [];
  const centrales = [];
  let offset = 0;
  for (const rel of archivos) {
    const datos = fs.readFileSync(path.join(dir, rel));
    const crc = crc32(datos);
    const comprimido = zlib.deflateRawSync(datos, { level: 9 });
    const usarDeflate = comprimido.length < datos.length;
    const cuerpo = usarDeflate ? comprimido : datos;
    const metodo = usarDeflate ? 8 : 0;
    const nombre = Buffer.from(rel.split(path.sep).join('/'), 'utf8');

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0x0800, 6); // nombres UTF-8
    local.writeUInt16LE(metodo, 8);
    local.writeUInt16LE(DOS_HORA, 10);
    local.writeUInt16LE(DOS_FECHA, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(cuerpo.length, 18);
    local.writeUInt32LE(datos.length, 22);
    local.writeUInt16LE(nombre.length, 26);
    local.writeUInt16LE(0, 28);
    locales.push(local, nombre, cuerpo);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(0x0314, 4); // creado por UNIX, versión 2.0
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(metodo, 10);
    central.writeUInt16LE(DOS_HORA, 12);
    central.writeUInt16LE(DOS_FECHA, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(cuerpo.length, 20);
    central.writeUInt32LE(datos.length, 24);
    central.writeUInt16LE(nombre.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0o100644 * 65536, 38); // atributos externos: archivo regular 0644
    central.writeUInt32LE(offset, 42);
    centrales.push(central, nombre);

    offset += local.length + nombre.length + cuerpo.length;
  }
  const directorio = Buffer.concat(centrales);
  const fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0);
  fin.writeUInt16LE(0, 4);
  fin.writeUInt16LE(0, 6);
  fin.writeUInt16LE(archivos.length, 8);
  fin.writeUInt16LE(archivos.length, 10);
  fin.writeUInt32LE(directorio.length, 12);
  fin.writeUInt32LE(offset, 16);
  fin.writeUInt16LE(0, 20);
  const salida = Buffer.concat([...locales, directorio, fin]);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.writeFileSync(destino, salida);
  return { archivos: archivos.length, bytes: salida.length };
}

/** Borra una carpeta de forma recursiva si existe. */
function borrarCarpeta(dir) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

/** Construye dist/hosting y dist/ebenezer-hosting.zip. Devuelve un resumen. */
export function main(raiz = RAIZ) {
  const dist = path.join(raiz, 'dist');
  const temporal = path.join(dist, '.hosting-tmp');
  const destino = path.join(dist, 'hosting');
  const zip = path.join(dist, 'ebenezer-hosting.zip');

  // 1. Lista blanca (falla antes de tocar dist si falta algún origen).
  const entradas = leerListaBlanca(raiz);

  // 2. Construcción en un directorio temporal.
  borrarCarpeta(temporal);
  fs.mkdirSync(temporal, { recursive: true });
  try {
    for (const entrada of entradas) {
      copiar(entrada, raiz, temporal);
    }
    const resumen = validarSalida(temporal, entradas);
    // 3. Publicación atómica dentro de dist/.
    borrarCarpeta(destino);
    fs.renameSync(temporal, destino);
    // 4. ZIP.
    const resumenZip = crearZip(destino, zip);
    console.log(`Paquete PHP generado en dist/hosting (${resumen.archivos} archivos, ${resumen.bytes} bytes).`);
    console.log(`ZIP generado en dist/ebenezer-hosting.zip (${resumenZip.archivos} archivos, ${resumenZip.bytes} bytes).`);
    return { resumen, resumenZip };
  } catch (error) {
    borrarCarpeta(temporal);
    throw error;
  }
}

const esEjecucionDirecta = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (esEjecucionDirecta) {
  try {
    main();
  } catch (error) {
    console.error(`ERROR: ${error.message}`);
    process.exit(1);
  }
}
