#!/usr/bin/env node
/* ============================================================================
 * tests/hosting/mock-supabase.mjs — Supabase REST falso para las pruebas
 * ----------------------------------------------------------------------------
 * Sirve /rest/v1/perfiles y /rest/v1/reportes_celulas con paginación real
 * (limit/offset, orden por id ascendente):
 *   - perfiles: 4 perfiles del fixture + 500 perfiles sintéticos pendientes = 504 (2 páginas de 500)
 *   - reportes_celulas: 3 reportes del fixture + 500 sintéticos = 503 (2 páginas de 500)
 * Con la clave anon 'rechazada' (o sin cabecera apikey) responde 401, para probar
 * el mensaje de «Supabase rechazó la lectura».
 * Los datos son 100 % sintéticos; nunca contacta con Supabase real.
 * Uso: node tests/hosting/mock-supabase.mjs [puerto]
 * ========================================================================== */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const FIXTURE = path.join(__dirname, 'fixtures', 'supabase-export.json');

export const RELLENO_PERFILES = 500;
export const RELLENO_REPORTES = 500;

function sumarDias(fecha, dias) {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + dias)).toISOString().slice(0, 10);
}

/** Construye los datos que sirve el mock: fixture + relleno sintético. */
export function datosMock() {
  const fixture = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
  const perfiles = fixture.perfiles.slice();
  for (let i = 0; i < RELLENO_PERFILES; i += 1) {
    const hex = (i + 1).toString(16).padStart(12, '0');
    perfiles.push({
      id: `f0000000-0000-4000-8000-${hex}`,
      nombre_completo: `Líder Relleno ${i + 1} (sintético)`,
      rol: 'lider_celula',
      email: null,
      telefono: `+58499${String(i + 1).padStart(8, '0')}`,
      nombre_celula: null,
      categoria_predeterminada: 'Adultos',
      red: null,
      sector: null,
      anfitrion: null,
      aprobado: false,
      suspendido_en: null,
      created_at: '2025-01-01T00:00:00+00:00'
    });
  }
  const reportes = fixture.reportes_celulas.slice();
  const lider = fixture.perfiles.find((p) => p.rol === 'lider_celula' && p.aprobado === true);
  for (let i = 0; i < RELLENO_REPORTES; i += 1) {
    reportes.push({
      id: 1001 + i,
      lider_id: lider.id,
      fecha_reunion: sumarDias('2025-03-01', i),
      categoria_celula: 'Adultos',
      tipo_celula: 'Oración',
      ubicacion: `Casa de relleno ${i + 1} (sintética)`,
      hombres: 1,
      mujeres: 0,
      jovenes: 0,
      jovencitas: 0,
      ninos: 0,
      observaciones: null,
      visitantes: null,
      miembros_nuevos: null,
      ofrenda: null,
      red: null,
      sector: null,
      created_at: '2025-03-01T12:00:00+00:00'
    });
  }
  return { perfiles, reportes_celulas: reportes };
}

/**
 * Inicia el servidor falso. Devuelve {url, puerto, peticiones, cerrar()}.
 */
export async function iniciarMockSupabase(puerto = 0) {
  const datos = datosMock();
  const peticiones = [];
  const servidor = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const clave = req.headers.apikey || '';
    const autorizacion = req.headers.authorization || '';
    peticiones.push({ metodo: req.method, ruta: url.pathname, consulta: Object.fromEntries(url.searchParams.entries()), clave });
    const responder = (estado, cuerpo) => {
      const texto = JSON.stringify(cuerpo);
      res.writeHead(estado, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(texto) });
      res.end(texto);
    };
    if (!clave || clave === 'rechazada' || !/^Bearer\s+\S+/i.test(autorizacion)) {
      responder(401, { message: 'JWT verification failed (mock): clave rechazada' });
      return;
    }
    const tabla = url.pathname === '/rest/v1/perfiles' ? 'perfiles' : (url.pathname === '/rest/v1/reportes_celulas' ? 'reportes_celulas' : null);
    if (!tabla || req.method !== 'GET') {
      responder(404, { message: 'not found (mock)' });
      return;
    }
    const limite = Math.min(Math.max(parseInt(url.searchParams.get('limit') || '500', 10) || 500, 1), 500);
    const offset = Math.max(parseInt(url.searchParams.get('offset') || '0', 10) || 0, 0);
    const filas = datos[tabla].slice().sort((a, b) => {
      if (tabla === 'perfiles') { return String(a.id).localeCompare(String(b.id)); }
      return Number(a.id) - Number(b.id);
    });
    responder(200, filas.slice(offset, offset + limite));
  });
  await new Promise((resolve) => servidor.listen(puerto, '127.0.0.1', resolve));
  const asignado = servidor.address().port;
  return {
    url: `http://127.0.0.1:${asignado}`,
    puerto: asignado,
    peticiones,
    totales: { perfiles: datos.perfiles.length, reportes_celulas: datos.reportes_celulas.length },
    cerrar: () => new Promise((resolve) => servidor.close(resolve))
  };
}

const esEjecucionDirecta = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (esEjecucionDirecta) {
  const puerto = parseInt(process.argv[2] || '0', 10) || 0;
  iniciarMockSupabase(puerto).then((mock) => {
    console.log(`Mock Supabase escuchando en ${mock.url} (perfiles: ${mock.totales.perfiles}, reportes: ${mock.totales.reportes_celulas}). Ctrl+C para detener.`);
  });
}
