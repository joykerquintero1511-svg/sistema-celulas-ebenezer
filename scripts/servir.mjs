#!/usr/bin/env node
/* ============================================================================
 * scripts/servir.mjs — Servidor estático local para probar Red Ebenezer v3
 * ----------------------------------------------------------------------------
 * Uso:
 *   npm run servir
 *   PORT=8081 npm run servir
 *
 * Solo publica los archivos de la aplicación (HTML, CSS, JS, imágenes y
 * vendor). No expone scripts de instalación, pruebas, migraciones, node_modules
 * ni artefactos de .triada. Escucha en 127.0.0.1 por defecto.
 * ========================================================================== */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUERTO = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

// Carpetas y archivos que sí forman parte del frontend público.
const CARPETAS_PUBLICAS = ['css', 'js', 'img', 'vendor'];
const ARCHIVOS_PUBLICOS = new Set(['index.html', 'registro.html', 'lider.html', 'admin.html', 'reportes.html']);

function esRutaPublica(relativa) {
  const normalizada = relativa.split(path.sep).join('/');
  if (ARCHIVOS_PUBLICOS.has(normalizada)) return true;
  const partes = normalizada.split('/');
  if (partes.length < 2) return false;
  return CARPETAS_PUBLICAS.includes(partes[0]) && !normalizada.includes('..');
}

function resolverArchivo(urlPath) {
  let decodificada;
  try { decodificada = decodeURIComponent(urlPath); } catch { return null; }
  if (decodificada.includes('\0')) return null;

  const relativa = decodificada === '/' ? 'index.html' : decodificada.replace(/^\/+/, '');
  const absoluta = path.resolve(RAIZ, relativa);
  if (!absoluta.startsWith(RAIZ + path.sep)) return null;
  const rel = path.relative(RAIZ, absoluta);
  if (!esRutaPublica(rel)) return null;

  try {
    const stat = fs.statSync(absoluta);
    if (!stat.isFile()) return null;
    return absoluta;
  } catch { return null; }
}

const servidor = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
    res.end('Método no permitido');
    return;
  }

  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const archivo = resolverArchivo(url.pathname);
  if (!archivo) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end('404 · Recurso no encontrado');
    return;
  }

  fs.readFile(archivo, (error, contenido) => {
    if (error) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('No se pudo leer el archivo');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(archivo).toLowerCase()] || 'application/octet-stream',
      'Content-Length': contenido.length,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    });
    res.end(req.method === 'HEAD' ? undefined : contenido);
  });
});

servidor.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`El puerto ${PUERTO} ya está ocupado. Prueba con: PORT=${PUERTO + 1} npm run servir`);
  } else {
    console.error('No se pudo iniciar el servidor local:', error.message);
  }
  process.exit(1);
});

servidor.listen(PUERTO, HOST, () => {
  console.log('Red Ebenezer v3 · servidor local de prueba');
  console.log(`Abre: http://localhost:${PUERTO}/index.html`);
  console.log('Modo esperado sin migraciones: compatibilidad (la app lo indica en pantalla).');
  console.log('Detén el servidor con Ctrl+C.');
});
