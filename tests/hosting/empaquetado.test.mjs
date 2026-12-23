/* ============================================================================
 * tests/hosting/empaquetado.test.mjs — Pruebas del empaquetador de hosting
 * ----------------------------------------------------------------------------
 * Ejecuta `node scripts/empaquetar-hosting.mjs` y valida:
 *   - transformarHtml (casos válidos y de error);
 *   - árbol dist/hosting (lista blanca, prohibidos ausentes, HTML transformado,
 *     supabase-config.js en modo PHP, sin claves reales);
 *   - validarSalida detecta archivos prohibidos;
 *   - ZIP: mismas entradas que el árbol, extraíble con `tar`, reproducible.
 * Uso: node --test tests/hosting/empaquetado.test.mjs   (o npm run test:hosting)
 * ========================================================================== */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  PAGINAS, leerListaBlanca, transformarHtml, validarSalida, crearZip, main
} from '../../scripts/empaquetar-hosting.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..', '..');
const DIST = path.join(RAIZ, 'dist', 'hosting');
const ZIP = path.join(RAIZ, 'dist', 'ebenezer-hosting.zip');

function listar(dir) {
  const salida = [];
  const recorrer = (actual, rel) => {
    for (const e of fs.readdirSync(actual, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const completa = path.join(actual, e.name);
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { recorrer(completa, r); } else { salida.push(r); }
    }
  };
  recorrer(dir, '');
  return salida;
}

function sha256(archivo) {
  return crypto.createHash('sha256').update(fs.readFileSync(archivo)).digest('hex');
}

const HTML_BASE = [
  '<!DOCTYPE html>',
  '<html><head><title>t</title></head><body>',
  '    <script src="vendor/supabase-js/supabase.min.js"></script>',
  '    <script src="js/supabase-config.js"></script>',
  '    <script src="js/api.js"></script>',
  '    <script src="js/api-php.js"></script>',
  '    <script src="js/auth.js"></script>',
  '</body></html>',
  ''
].join('\n');

test('transformarHtml elimina supabase-js y conserva api.js → api-php.js en orden', () => {
  const salida = transformarHtml(HTML_BASE, 'index.html');
  assert.equal(salida.includes('supabase-js'), false);
  assert.equal(salida.includes('<script src="js/api-php.js"></script>'), true);
  const iApi = salida.indexOf('<script src="js/api.js"></script>');
  const iPhp = salida.indexOf('<script src="js/api-php.js"></script>');
  assert.ok(iApi > -1 && iPhp > iApi, 'api-php.js debe ir después de api.js');
  assert.equal(salida.split('\n').length, HTML_BASE.split('\n').length, 'solo se elimina una línea');
  assert.equal(salida.endsWith('\n'), true);
});

test('transformarHtml falla si falta, sobra o se desordena alguna etiqueta', () => {
  assert.throws(() => transformarHtml(HTML_BASE.replace('    <script src="vendor/supabase-js/supabase.min.js"></script>\n', ''), 'x.html'), /exactamente una vez/);
  assert.throws(() => transformarHtml(HTML_BASE.replace('<script src="js/api.js"></script>', '<script src="js/api.js"></script>\n    <script src="js/api-php.js"></script>'), 'x.html'), /exactamente una/);
  const sinPhp = HTML_BASE.replace('    <script src="js/api-php.js"></script>\n', '');
  assert.throws(() => transformarHtml(sinPhp, 'x.html'), /api-php\.js/);
  const desordenado = HTML_BASE
    .replace('    <script src="js/api.js"></script>\n    <script src="js/api-php.js"></script>', '    <script src="js/api-php.js"></script>\n    <script src="js/api.js"></script>');
  assert.throws(() => transformarHtml(desordenado, 'x.html'), /después de js\/api\.js/);
  assert.throws(() => transformarHtml(HTML_BASE.replace('    <script src="vendor/supabase-js/supabase.min.js"></script>\n', '    <script src="vendor/supabase-js/supabase.min.js"></script>\n    <script src="vendor/supabase-js/supabase.min.js"></script>\n'), 'x.html'), /exactamente una vez/);
});

test('el empaquetador se ejecuta y publica dist/hosting y el ZIP sin residuos temporales', () => {
  const r = spawnSync(process.execPath, [path.join(RAIZ, 'scripts', 'empaquetar-hosting.mjs')], { cwd: RAIZ, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  assert.match(r.stdout, /Paquete PHP generado en dist\/hosting/);
  assert.match(r.stdout, /ZIP generado en dist\/ebenezer-hosting\.zip/);
  assert.equal(fs.existsSync(DIST), true);
  assert.equal(fs.existsSync(ZIP), true);
  assert.equal(fs.existsSync(path.join(RAIZ, 'dist', '.hosting-tmp')), false);
});

test('dist/hosting contiene la lista blanca y ningún archivo prohibido', () => {
  const prohibidos = ['config/config.php', 'config/instalar.lock', 'vendor/supabase-js', 'node_modules', '.git', '.triada', 'tests', 'scripts', 'supabase', '.env', 'package.json', 'package-lock.json'];
  for (const rel of prohibidos) {
    assert.equal(fs.existsSync(path.join(DIST, rel)), false, `no debe existir ${rel}`);
  }
  const requeridos = [
    '.htaccess', 'LEEME-HOSTING.md', 'instalar.php', 'api/index.php', 'api/.htaccess', 'api/lib/.htaccess',
    'api/lib/http.php', 'api/lib/config.php', 'api/lib/db.php', 'api/lib/validacion.php', 'api/lib/sesion.php',
    'api/lib/autenticacion.php', 'api/lib/perfiles.php', 'api/lib/reportes.php', 'api/lib/auditoria.php',
    'config/.htaccess', 'config/config.example.php', 'sql/.htaccess', 'sql/001_esquema.sql', 'sql/002_datos_iniciales.sql',
    'instalar-inc/.htaccess', 'instalar-inc/bootstrap.php', 'instalar-inc/entorno.php', 'instalar-inc/conexion.php',
    'instalar-inc/esquema.php', 'instalar-inc/importacion.php', 'instalar-inc/administrador.php', 'instalar-inc/pins.php',
    'instalar-inc/configuracion.php', 'instalar-inc/vista.php', 'js/api-php.js', 'js/supabase-config.js',
    'js/api.js', 'js/auth.js', 'js/errores.js', 'vendor/chart.js/chart.umd.min.js'
  ];
  for (const rel of requeridos) {
    assert.equal(fs.existsSync(path.join(DIST, rel)), true, `falta ${rel}`);
  }
  // Todo lo listado en la lista blanca existe.
  const entradas = leerListaBlanca(RAIZ);
  for (const e of entradas) {
    assert.equal(fs.existsSync(path.join(DIST, e.destino)), true, `falta en el paquete: ${e.destino}`);
  }
  assert.equal(fs.existsSync(path.join(DIST, 'vendor/supabase-js')), false);
});

test('las 5 páginas del paquete están transformadas; la config del paquete está en modo PHP', () => {
  for (const pagina of PAGINAS) {
    const html = fs.readFileSync(path.join(DIST, pagina), 'utf8');
    assert.equal(html.includes('supabase-js'), false, `${pagina} no debe referenciar supabase-js`);
    assert.equal(html.includes('<script src="js/api-php.js"></script>'), true, `${pagina} debe cargar api-php.js`);
    assert.ok(html.indexOf('<script src="js/api-php.js"></script>') > html.indexOf('<script src="js/api.js"></script>'), `${pagina}: orden incorrecto`);
    assert.equal(html.includes('hbrgshprbmkunxowvrjz'), false, `${pagina} no debe contener el proyecto Supabase real`);
  }
  const config = fs.readFileSync(path.join(DIST, 'js/supabase-config.js'), 'utf8');
  assert.match(config, /BACKEND:\s*'php'/);
  assert.match(config, /SUPABASE_ANON_KEY:\s*''/);
  assert.equal(config.includes('createClient'), false);
  assert.ok(config.includes('window.supabaseClient = null'));
  // La config de Supabase del repo no se copió.
  const configRepo = fs.readFileSync(path.join(RAIZ, 'js/supabase-config.js'), 'utf8');
  assert.equal(config.includes('sb_publishable_'), false);
  assert.notEqual(config, configRepo);
  // config.example.php no tiene secretos reales y no imprime nada al ejecutarse.
  const ejemplo = fs.readFileSync(path.join(DIST, 'config/config.example.php'), 'utf8');
  assert.equal(ejemplo.includes('hbrgshprbmkunxowvrjz'), false);
  assert.match(ejemplo, /'ip_salt'/);
});

test('validarSalida falla si aparece un archivo prohibido o falta uno esperado', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-validar-'));
  try {
    // Directorio vacío: falla por páginas faltantes.
    assert.throws(() => validarSalida(tmp), /Validación del paquete fallida/);
    // Copia del paquete con un config.php: falla por prohibido.
    fs.cpSync(DIST, tmp, { recursive: true });
    assert.doesNotThrow(() => validarSalida(tmp));
    fs.writeFileSync(path.join(tmp, 'config', 'config.php'), '<?php return [];');
    assert.throws(() => validarSalida(tmp), /config\/config\.php/);
    fs.unlinkSync(path.join(tmp, 'config', 'config.php'));
    fs.writeFileSync(path.join(tmp, 'js', 'supabase-config.js'), "window.EBENEZER_CONFIG = { SUPABASE_URL: 'https://hbrgshprbmkunxowvrjz.supabase.co' };");
    assert.throws(() => validarSalida(tmp), /cadena prohibida|BACKEND/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('el ZIP contiene exactamente los archivos de dist/hosting y se extrae con los mismos hashes', () => {
  const archivos = listar(DIST).sort();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-zip-'));
  try {
    const r = spawnSync('tar', ['-xf', ZIP, '-C', tmp], { encoding: 'utf8' });
    assert.equal(r.status, 0, `tar falló: ${r.stderr}`);
    const extraidos = listar(tmp).sort();
    assert.deepEqual(extraidos, archivos);
    for (const rel of archivos) {
      assert.equal(sha256(path.join(tmp, rel)), sha256(path.join(DIST, rel)), `hash distinto en ${rel}`);
    }
    // El propio ZIP no está dentro del ZIP.
    assert.equal(archivos.includes('ebenezer-hosting.zip'), false);
    // Firma local de archivo ZIP (PK\x03\x04).
    const cabecera = fs.readFileSync(ZIP).subarray(0, 4).toString('latin1');
    assert.equal(cabecera, 'PK\u0003\u0004');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('el ZIP es reproducible (mismos bytes en dos generaciones)', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eb-zip-rep-'));
  try {
    const a = path.join(tmp, 'a.zip');
    const b = path.join(tmp, 'b.zip');
    const r1 = crearZip(DIST, a);
    const r2 = crearZip(DIST, b);
    assert.equal(r1.archivos, r2.archivos);
    assert.deepEqual(fs.readFileSync(a), fs.readFileSync(b));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('main() es idempotente y deja el árbol y el ZIP consistentes', () => {
  const antes = listar(DIST).sort();
  const res = main(RAIZ);
  const despues = listar(DIST).sort();
  assert.deepEqual(despues, antes);
  assert.equal(res.resumen.archivos, antes.length);
  assert.equal(res.resumenZip.archivos, antes.length);
});
