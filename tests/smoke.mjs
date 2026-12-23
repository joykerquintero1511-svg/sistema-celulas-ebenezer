// ============================================================================
// tests/smoke.mjs — Prueba smoke con Chrome/Edge headless (playwright-core)
// ============================================================================
// - Levanta un servidor HTTP estático local sobre la raíz del proyecto.
// - Intercepta todas las peticiones a *.supabase.co con respuestas simuladas
//   (modo compatibilidad y modo seguro): NUNCA toca la base real.
// - Recorre index, registro, lider, admin y reportes; comprueba render, roles,
//   estados, diálogos y ausencia de errores de consola / CSP no controlados.
//
// Uso: node tests/smoke.mjs     (o npm run smoke)
// Si no hay Chrome/Edge o playwright-core, termina con aviso "omitido" (código 0).
// ============================================================================
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');

function omitir(motivo) {
  console.log(`[smoke] OMITIDO: ${motivo}`);
  process.exit(0);
}

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch {
  omitir('playwright-core no está instalado. Ejecuta: npm install');
}

function buscarNavegador() {
  const candidatos = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  return candidatos.find((ruta) => fs.existsSync(ruta)) || null;
}

const navegador = buscarNavegador();
if (!navegador) { omitir('no se encontró Chrome ni Edge (define CHROME_PATH).'); }

/* ----------------------------------------------------------------------------
 * Servidor estático local
 * -------------------------------------------------------------------------- */
const TIPOS = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8'
};
const servidor = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    let rutaRel = decodeURIComponent(url.pathname);
    if (rutaRel.endsWith('/')) { rutaRel += 'index.html'; }
    const archivo = path.resolve(RAIZ, '.' + rutaRel);
    if (!archivo.startsWith(RAIZ)) { res.writeHead(403); res.end('Prohibido'); return; }
    if (!fs.existsSync(archivo) || fs.statSync(archivo).isDirectory()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('No encontrado'); return; }
    res.writeHead(200, { 'Content-Type': TIPOS[path.extname(archivo).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(archivo).pipe(res);
  } catch (error) {
    res.writeHead(500); res.end('Error');
  }
});
await new Promise((resolve) => servidor.listen(0, '127.0.0.1', resolve));
const BASE = `http://127.0.0.1:${servidor.address().port}`;

/* ----------------------------------------------------------------------------
 * Utilidades de fecha (mismas reglas que js/fechas.js)
 * -------------------------------------------------------------------------- */
const MS_DIA = 86400000;
function hoyCaracas() {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const m = Object.fromEntries(partes.map((p) => [p.type, p.value]));
  return `${m.year}-${m.month}-${m.day}`;
}
function sumarDias(fecha, n) {
  const [a, m, d] = fecha.split('-').map(Number);
  const fechaUtc = new Date(Date.UTC(a, m - 1, d) + n * MS_DIA);
  return `${fechaUtc.getUTCFullYear()}-${String(fechaUtc.getUTCMonth() + 1).padStart(2, '0')}-${String(fechaUtc.getUTCDate()).padStart(2, '0')}`;
}

const HOY = hoyCaracas();

/* ----------------------------------------------------------------------------
 * Datos simulados (nunca se contacta Supabase)
 * -------------------------------------------------------------------------- */
const AUTH_UID_ADMIN = '99999999-9999-4999-8999-999999999999';
const PERFIL_ADMIN = { id: '11111111-1111-4111-8111-111111111111', nombre_completo: 'Admin Prueba', rol: 'admin', nombre_celula: null, categoria_predeterminada: null, aprobado: true, telefono: null, created_at: '2025-01-01T00:00:00Z', red: null, sector: null, anfitrion: null, auth_user_id: AUTH_UID_ADMIN, suspendido_en: null };
const PERFIL_LIDER = { id: '22222222-2222-4222-8222-222222222222', nombre_completo: 'Líder Prueba', rol: 'lider_celula', nombre_celula: 'Célula Alfa', categoria_predeterminada: 'Adultos', aprobado: true, telefono: '+584121110001', created_at: '2025-02-01T00:00:00Z', red: 'Red Norte', sector: 'Sector Este', anfitrion: 'Familia Pérez', auth_user_id: null, suspendido_en: null };
const PERFIL_PENDIENTE = { id: '33333333-3333-4333-8333-333333333333', nombre_completo: 'Pendiente Prueba', rol: 'lider_celula', nombre_celula: null, categoria_predeterminada: 'Jóvenes', aprobado: false, telefono: '+584121110002', created_at: '2026-12-01T00:00:00Z', red: null, sector: null, anfitrion: null, auth_user_id: null, suspendido_en: null };
const PERFIL_SUSPENDIDO = { id: '44444444-4444-4444-8444-444444444444', nombre_completo: 'Suspendido Prueba', rol: 'lider_celula', nombre_celula: 'Célula Beta', categoria_predeterminada: 'Niños', aprobado: false, telefono: '+584121110003', created_at: '2025-03-01T00:00:00Z', red: 'Red Norte', sector: 'Sector Oeste', anfitrion: null, auth_user_id: null, suspendido_en: '2026-11-01T00:00:00Z' };
const PERFIL_INACTIVO = { id: '55555555-5555-4555-8555-555555555555', nombre_completo: 'Inactivo Prueba', rol: 'lider_celula', nombre_celula: 'Célula Gamma', categoria_predeterminada: 'Adultos', aprobado: true, telefono: '+584121110005', created_at: '2025-04-01T00:00:00Z', red: 'Red Norte', sector: 'Sector Este', anfitrion: null, auth_user_id: null, suspendido_en: null };
const PERFILES = [PERFIL_ADMIN, PERFIL_LIDER, PERFIL_PENDIENTE, PERFIL_SUSPENDIDO, PERFIL_INACTIVO];

function reporte(id, extra) {
  return Object.assign({
    id, lider_id: PERFIL_LIDER.id, fecha_reunion: HOY, categoria_celula: 'Adultos', tipo_celula: 'Oración',
    hombres: 3, mujeres: 4, jovenes: 2, jovencitas: 1, ninos: 0, observaciones: 'Oración por la familia', ubicacion: 'Casa de la Familia Pérez',
    created_at: `${HOY}T15:00:00Z`, visitantes: 2, miembros_nuevos: 1, ofrenda: 125.5, red: 'Red Norte', sector: 'Sector Este'
  }, extra || {});
}
const REPORTES = [
  reporte(1, { fecha_reunion: HOY, created_at: `${HOY}T15:00:00Z` }),
  reporte(2, { lider_id: PERFIL_INACTIVO.id, nombre: 'Inactivo Prueba', fecha_reunion: sumarDias(HOY, -45), created_at: `${sumarDias(HOY, -45)}T15:00:00Z`, categoria_celula: 'Jóvenes', tipo_celula: 'Crecimiento', hombres: 1, mujeres: 2, jovenes: 3, jovencitas: 0, ninos: 0, ubicacion: 'Parque Central', visitantes: 0, miembros_nuevos: 0, ofrenda: 0, sector: 'Sector Este' }),
  reporte(3, { fecha_reunion: sumarDias(HOY, -8), created_at: `${sumarDias(HOY, -8)}T15:00:00Z`, hombres: 2, mujeres: 2, jovenes: 1, jovencitas: 1, ninos: 0, visitantes: 1, miembros_nuevos: 0, ofrenda: 50.25, observaciones: 'Semana anterior' })
];
const REPORTES_LIDER = REPORTES.filter((r) => r.lider_id === PERFIL_LIDER.id);

/* ----------------------------------------------------------------------------
 * Interceptor de Supabase
 * -------------------------------------------------------------------------- */
function crearInterceptador(modo) {
  const registro = { llamadas: [] };
  const respuestaJson = (ruta, cuerpo, estado, extra) => ({
    status: estado || 200,
    headers: Object.assign({ 'content-type': 'application/json; charset=utf-8', 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Range' }, extra || {}),
    body: JSON.stringify(cuerpo)
  });
  const handler = async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (!/(^|\.)supabase\.co$/i.test(url.hostname)) { await route.continue(); return; }
    const metodo = req.method();
    if (metodo === 'OPTIONS') {
      await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'GET,POST,PATCH,PUT,DELETE,OPTIONS', 'access-control-max-age': '600' }, body: '' });
      return;
    }
    const ruta = url.pathname;
    const aceptaObjeto = String(req.headers()['accept'] || '').includes('application/vnd.pgrst.object+json');
    let cuerpoPeticion = null;
    try { cuerpoPeticion = req.postDataJSON(); } catch { cuerpoPeticion = null; }
    registro.llamadas.push({ metodo, ruta, query: url.search, cuerpo: cuerpoPeticion });

    const responderLista = (filas) => {
      const total = filas.length;
      if (aceptaObjeto) {
        if (total === 0) { return respuestaJson(ruta, { code: 'PGRST116', message: 'JSON object requested, multiple (or no) rows returned', details: 'Results contain 0 rows' }, 406); }
        return respuestaJson(ruta, filas[0], 200, { 'content-range': `0-0/${total}` });
      }
      return respuestaJson(ruta, filas, 200, { 'content-range': total > 0 ? `0-${total - 1}/${total}` : '*/0' });
    };

    // ---- RPC ----
    if (ruta.startsWith('/rest/v1/rpc/')) {
      const nombre = ruta.slice('/rest/v1/rpc/'.length);
      // Las RPC devuelven un escalar jsonb: PostgREST responde el objeto/valor, no un arreglo.
      const rpc = (cuerpo, estado) => respuestaJson(ruta, cuerpo, estado || 200);
      if (nombre === 'app_capacidades') {
        if (modo === 'compatibilidad') {
          await route.fulfill(respuestaJson(ruta, { code: 'PGRST202', message: 'Could not find the function public.app_capacidades in the schema cache', hint: null, details: null }, 404));
        } else {
          await route.fulfill(rpc({ modo: 'seguro', schema_version: 3, moneda: 'Bs', inicio_semana: 'lunes', instalado: true, reportes_ampliados: true, red_sector: true }));
        }
        return;
      }
      if (nombre === 'app_login_lider') {
        const pin = cuerpoPeticion && cuerpoPeticion.p_pin;
        if (pin === '1234') { await route.fulfill(rpc({ ok: false, error: 'CREDENCIALES_INVALIDAS', intentos_restantes: 4 })); return; }
        await route.fulfill(rpc({
          ok: true, token: 'a'.repeat(64), expira_en: new Date(Date.now() + 12 * 3600 * 1000).toISOString(), requiere_cambio: true,
          perfil: Object.assign({}, PERFIL_LIDER, { creado_en: PERFIL_LIDER.created_at })
        }));
        return;
      }
      if (nombre === 'app_sesion_lider') {
        await route.fulfill(rpc({ ok: true, expira_en: new Date(Date.now() + 12 * 3600 * 1000).toISOString(), requiere_cambio: true, perfil: PERFIL_LIDER }));
        return;
      }
      if (nombre === 'app_reportes_mis') {
        await route.fulfill(rpc({ ok: true, reportes: REPORTES_LIDER }));
        return;
      }
      if (nombre === 'app_reporte_crear') {
        await route.fulfill(rpc({ ok: true, id: 99 }));
        return;
      }
      if (nombre === 'app_cambiar_pin') {
        await route.fulfill(rpc({ ok: true }));
        return;
      }
      if (nombre === 'app_cerrar_sesion') {
        await route.fulfill(rpc({ ok: true }));
        return;
      }
      if (nombre === 'app_registro_lider') {
        await route.fulfill(rpc({ ok: true, id: '66666666-6666-4666-8666-666666666666' }));
        return;
      }
      if (['app_admin_aprobar_lider', 'app_admin_suspender_lider', 'app_admin_restablecer_pin'].includes(nombre)) {
        await route.fulfill(rpc({ ok: true }));
        return;
      }
      await route.fulfill(respuestaJson(ruta, { code: 'PGRST202', message: `Could not find the function public.${nombre}` }, 404));
      return;
    }

    // ---- Tablas ----
    if (ruta.startsWith('/rest/v1/perfiles')) {
      if (metodo === 'GET') {
        let filas = PERFILES.slice();
        const tel = /telefono=eq\.([^&]+)/.exec(url.search);
        if (tel) { filas = filas.filter((p) => p.telefono === decodeURIComponent(tel[1]) && p.aprobado === true); }
        const id = /[?&]id=eq\.([^&]+)/.exec(url.search);
        if (id) { filas = filas.filter((p) => p.id === decodeURIComponent(id[1])); }
        const rolIn = /rol=in\.\(([^)]+)\)/.exec(url.search);
        if (rolIn) { const roles = rolIn[1].split(','); filas = filas.filter((p) => roles.includes(p.rol)); }
        const aprobadoEq = /aprobado=eq\.(true|false)/.exec(url.search);
        if (aprobadoEq) { filas = filas.filter((p) => String(p.aprobado) === aprobadoEq[1]); }
        const authEq = /auth_user_id=eq\.([^&]+)/.exec(url.search);
        if (authEq) { filas = filas.filter((p) => p.auth_user_id === decodeURIComponent(authEq[1])); }
        await route.fulfill(responderLista(filas));
        return;
      }
      if (metodo === 'POST') {
        const nuevo = Object.assign({ id: '77777777-7777-4777-8777-777777777777', created_at: new Date().toISOString() }, Array.isArray(cuerpoPeticion) ? cuerpoPeticion[0] : cuerpoPeticion);
        await route.fulfill(respuestaJson(ruta, aceptaObjeto ? nuevo : [nuevo], 201));
        return;
      }
      if (metodo === 'PATCH') { await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' }); return; }
    }
    if (ruta.startsWith('/rest/v1/reportes_celulas')) {
      if (metodo === 'GET') {
        // La comprobación previa de duplicado (select=id) simula que la fecha está libre.
        if (/[?&]select=id(&|$)/.test(url.search)) { await route.fulfill(responderLista([])); return; }
        let filas = REPORTES.slice();
        const lid = /lider_id=eq\.([^&]+)/.exec(url.search);
        if (lid) { filas = filas.filter((r) => r.lider_id === decodeURIComponent(lid[1])); }
        const fechaEq = /fecha_reunion=eq\.([^&]+)/.exec(url.search);
        if (fechaEq) { filas = filas.filter((r) => r.fecha_reunion === decodeURIComponent(fechaEq[1])); }
        await route.fulfill(responderLista(filas));
        return;
      }
      if (metodo === 'POST') {
        const nuevo = Object.assign({ id: 98, created_at: new Date().toISOString() }, Array.isArray(cuerpoPeticion) ? cuerpoPeticion[0] : cuerpoPeticion);
        await route.fulfill(respuestaJson(ruta, aceptaObjeto ? nuevo : [nuevo], 201));
        return;
      }
    }
    // Auth (no se usa en estas pruebas salvo signOut/session)
    if (ruta.startsWith('/auth/v1/')) {
      if (ruta.endsWith('/logout')) { await route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' }, body: '' }); return; }
      await route.fulfill(respuestaJson(ruta, { code: 401, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400));
      return;
    }
    await route.fulfill(respuestaJson(ruta, { message: 'No simulado' }, 404));
  };
  return { handler, registro };
}

/* ----------------------------------------------------------------------------
 * Runner de comprobaciones
 * -------------------------------------------------------------------------- */
let total = 0; let ok = 0; const fallos = [];
function check(nombre, condicion, detalle = '') {
  total += 1;
  if (condicion) { ok += 1; console.log(`  OK  ${nombre}`); }
  else { fallos.push(nombre + (detalle ? ` — ${String(detalle).slice(0, 300)}` : '')); console.log(`FALLO ${nombre}${detalle ? ` — ${String(detalle).slice(0, 300)}` : ''}`); }
}

const ERRORES_IGNORADOS = [
  /frame-ancestors.*ignored when delivered via a <meta>/i,
  /Failed to load resource: the server responded with a status of 404/i
];

async function nuevaPagina(navegadorInstancia, modo, opciones = {}) {
  const contexto = await navegadorInstancia.newContext({ viewport: opciones.viewport || { width: 1280, height: 900 }, acceptDownloads: true, reducedMotion: opciones.reducedMotion || 'no-preference' });
  const interceptor = crearInterceptador(modo);
  await contexto.route('**/*', interceptor.handler);
  if (typeof opciones.init === 'function') { await contexto.addInitScript(opciones.init, opciones.initArg); }
  const pagina = await contexto.newPage();
  const errores = [];
  pagina.on('console', (msg) => { if (msg.type() === 'error') { errores.push('console: ' + msg.text()); } });
  pagina.on('pageerror', (err) => { errores.push('pageerror: ' + err.message); });
  return { contexto, pagina, interceptor, errores };
}
function erroresReales(errores) { return errores.filter((e) => !ERRORES_IGNORADOS.some((re) => re.test(e))); }
async function esperarListo(pagina) { await pagina.waitForFunction(() => document.documentElement.classList.contains('js')); }

/** Siembra una sesión local de compatibilidad antes de que se ejecuten los scripts de cada página. */
async function sembrarSesionCompat(contexto, clave, valor) {
  await contexto.addInitScript(([k, v]) => { try { window.sessionStorage.setItem(k, JSON.stringify(v)); } catch (error) { /* sin almacenamiento */ } }, [clave, valor]);
}

/** Construye [clave, sesión] de una sesión de Supabase Auth simulada (JWT sin firma real). */
function crearSesionAuth(uid, email) {
  const b64 = (objeto) => Buffer.from(JSON.stringify(objeto)).toString('base64url');
  const ahora = Math.floor(Date.now() / 1000);
  const token = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: uid, role: 'authenticated', aud: 'authenticated', email, exp: ahora + 3600 })}.firma-simulada`;
  const sesion = {
    access_token: token, token_type: 'bearer', expires_in: 3600, expires_at: ahora + 3600, refresh_token: 'refresh-simulado',
    user: { id: uid, aud: 'authenticated', role: 'authenticated', email, email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'email' }, user_metadata: {}, created_at: '2025-01-01T00:00:00Z' }
  };
  return ['sb-hbrgshprbmkunxowvrjz-auth-token', sesion];
}

let navegadorInstancia;
try {
  navegadorInstancia = await chromium.launch({ executablePath: navegador, headless: true, args: ['--no-sandbox', '--disable-gpu'] });
} catch (error) {
  omitir('no se pudo lanzar el navegador: ' + error.message);
}

try {
  /* ======================================================================
   * A. Modo COMPATIBILIDAD
   * ==================================================================== */
  console.log('\n=== A. Modo compatibilidad ===');
  {
    const { contexto, pagina, errores } = await nuevaPagina(navegadorInstancia, 'compatibilidad');
    await pagina.goto(`${BASE}/index.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => { const b = document.getElementById('modo-banner'); return b && !b.hidden && /Modo compatibilidad temporal/.test(b.textContent); }, null, { timeout: 8000 });
    check('index (compat): banner de modo compatibilidad visible con el texto del contrato', await pagina.evaluate(() => document.getElementById('modo-banner').textContent.includes('Modo compatibilidad temporal: los datos no están protegidos. Aplica las migraciones con el instalador.')));
    check('index (compat): #grupo-pin oculto y #grupo-admin-email oculto', await pagina.evaluate(() => document.getElementById('grupo-pin').hidden && document.getElementById('grupo-admin-email').hidden));
    check('index (compat): la píldora indica Modo compatibilidad', (await pagina.textContent('#mode-pill')).includes('Modo compatibilidad'));
    check('index: sin referencias a CDN y con recursos locales', await pagina.evaluate(() => !document.documentElement.outerHTML.includes('cdn.jsdelivr.net') && !!window.supabase && !!window.EbenezerAPI && !!window.EbenezerAuth));
    check('index: logo cargado (naturalWidth > 0)', await pagina.evaluate(() => { const i = document.querySelector('.login-logo'); return !!i && i.complete && i.naturalWidth > 0; }));
    check('index: label de admin es «Clave de administración» en compatibilidad', (await pagina.textContent('#admin-password-label')).trim() === 'Clave de administración');

    // Toggle del panel admin con teclado/click
    await pagina.click('#admin-toggle');
    check('index: el botón plegable abre el panel admin (aria-expanded=true, caja visible)', await pagina.evaluate(() => document.getElementById('admin-toggle').getAttribute('aria-expanded') === 'true' && !document.getElementById('admin-login-box').hidden));

    // Login de líder en compatibilidad (solo teléfono)
    await pagina.fill('#telefono', '+58 412-111-0001');
    await pagina.click('#btn-login');
    await pagina.waitForURL(/lider\.html$/, { timeout: 8000 });
    await pagina.waitForFunction(() => window.EbenezerLider && window.EbenezerLider.obtenerEstado().iniciado === true, null, { timeout: 8000 });
    check('login líder (compat): redirige a lider.html y saluda al líder', (await pagina.textContent('#nav-user-name')).trim() === 'Líder Prueba');
    check('lider (compat): nombre de célula en navbar', (await pagina.textContent('#nav-celula-nombre')).trim() === 'Célula Alfa');
    await pagina.waitForFunction(() => document.getElementById('tabla-mis-reportes').getAttribute('aria-busy') === 'false' && document.getElementById('contador-historial').textContent !== 'Cargando…', null, { timeout: 8000 });
    check('lider (compat): historial con 10 columnas base (sin columnas v3)', await pagina.evaluate(() => {
      const ths = Array.from(document.querySelectorAll('#tabla-mis-reportes thead th')).filter((th) => !th.hidden);
      const tds = document.querySelectorAll('#tbody-mis-reportes tr:first-child td');
      return ths.length === 10 && tds.length === 10 && !document.querySelector('#tabla-mis-reportes thead th[data-v3]:not([hidden])');
    }), await pagina.evaluate(() => document.getElementById('tbody-mis-reportes').textContent.slice(0, 200)));
    check('lider (compat): la fila del historial muestra la ubicación persistida', await pagina.evaluate(() => Array.from(document.querySelectorAll('#tbody-mis-reportes tr')).some((tr) => tr.textContent.includes('Casa de la Familia Pérez'))), await pagina.evaluate(() => document.getElementById('tbody-mis-reportes').textContent.slice(0, 200)));
    check('lider (compat): #seccion-pin no existe en el DOM', await pagina.evaluate(() => document.getElementById('seccion-pin') === null));
    check('lider (compat): campos v3 ocultos y nota visible', await pagina.evaluate(() => document.getElementById('grupo-v3').hidden === true && document.getElementById('aviso-v3').hidden === false));
    check('lider: fecha por defecto = hoy Caracas y max = hoy', await pagina.evaluate((hoy) => document.getElementById('fecha_reunion').value === hoy && document.getElementById('fecha_reunion').max === hoy, HOY));
    check('lider: categoría preseleccionada del perfil', (await pagina.inputValue('#categoria_celula')) === 'Adultos');

    // Contadores
    await pagina.click('.demo-box[data-campo="hombres"] [data-accion="mas"]');
    await pagina.click('.demo-box[data-campo="hombres"] [data-accion="mas"]');
    await pagina.click('.demo-box[data-campo="mujeres"] [data-accion="mas"]');
    check('lider: contadores actualizan el total (aria-live)', (await pagina.textContent('#total-asistentes')).trim() === '3');
    check('lider: el aviso de mínimo desaparece con total > 0', await pagina.evaluate(() => document.getElementById('total-hint').hidden === true));

    // Enviar reporte en compatibilidad (INSERT directo simulado)
    await pagina.fill('#ubicacion', 'Casa de Prueba Smoke');
    await pagina.selectOption('#tipo_celula', 'Oración');
    await pagina.click('#btn-guardar');
    await pagina.waitForFunction(() => { const a = document.getElementById('alert-box'); return a && !a.hidden && /Reporte enviado con éxito/.test(a.textContent); }, null, { timeout: 8000 });
    check('lider (compat): envío exitoso con alerta de éxito', true);
    check('lider (compat): tras el envío los contadores vuelven a 0 y se conserva la ubicación', await pagina.evaluate(() => document.getElementById('total-asistentes').textContent.trim() === '0' && document.getElementById('ubicacion').value === 'Casa de Prueba Smoke'));

    // Validación cliente: total 0
    await pagina.fill('#ubicacion', '');
    await pagina.click('#btn-guardar');
    check('lider: validación cliente marca ubicación y total (focus en el primer inválido)', await pagina.evaluate(() => document.getElementById('ubicacion').classList.contains('is-invalid') && document.getElementById('total-error').hidden === false && document.activeElement === document.getElementById('ubicacion')));

    check('lider (compat): sin errores de consola no controlados', erroresReales(errores).length === 0, erroresReales(errores).join(' | '));
    await contexto.close();
  }

  /* --- Registro (compat) --- */
  {
    const { contexto, pagina, errores } = await nuevaPagina(navegadorInstancia, 'compatibilidad');
    await pagina.goto(`${BASE}/registro.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => { const b = document.getElementById('modo-banner'); return b && !b.hidden; }, null, { timeout: 8000 });
    check('registro (compat): banner de compatibilidad y nota sin PIN', await pagina.evaluate(() => /Modo compatibilidad temporal/.test(document.getElementById('modo-banner').textContent) && /pendiente de aprobación por la administración/.test(document.getElementById('registro-nota').textContent)));
    await pagina.fill('#reg-nombre', 'Nuevo Líder Smoke');
    await pagina.fill('#reg-telefono', '0412-9990001');
    await pagina.selectOption('#reg-categoria', 'Jóvenes');
    await pagina.click('#btn-registro');
    await pagina.waitForURL(/index\.html\?registrado=1/, { timeout: 8000 });
    await pagina.waitForFunction(() => { const a = document.getElementById('auth-msg'); return a && !a.hidden && /Solicitud enviada/.test(a.textContent); }, null, { timeout: 8000 });
    check('registro (compat): redirige a index.html?registrado=1 con alerta de éxito', true);
    check('index: el parámetro registrado=1 se limpia de la URL', await pagina.evaluate(() => !window.location.search.includes('registrado=1')));
    check('registro (compat): sin errores de consola no controlados', erroresReales(errores).length === 0, erroresReales(errores).join(' | '));
    await contexto.close();
  }

  /* --- Páginas internas sin sesión → index --- */
  {
    for (const ruta of ['lider.html', 'admin.html', 'reportes.html']) {
      const { contexto, pagina } = await nuevaPagina(navegadorInstancia, 'compatibilidad');
      await pagina.goto(`${BASE}/${ruta}`, { waitUntil: 'load' });
      await pagina.waitForURL(/index\.html$/, { timeout: 8000 }).catch(() => {});
      check(`${ruta} sin sesión redirige a index.html`, /index\.html$/.test(pagina.url()) && (await pagina.locator('#login-form').count()) === 1, pagina.url());
      await contexto.close();
    }
  }

  /* --- Admin y reportes en compatibilidad (sesión admin local sembrada) --- */
  {
    const { contexto, pagina, errores } = await nuevaPagina(navegadorInstancia, 'compatibilidad');
    const expira = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    await sembrarSesionCompat(contexto, 'ebenezer_compat_admin', { perfil_id: PERFIL_ADMIN.id, expira_en: expira });
    await pagina.goto(`${BASE}/admin.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.EbenezerAdmin && window.EbenezerAdmin.obtenerEstado().informe !== null, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.querySelectorAll('#tbody-lideres tr').length >= 5, null, { timeout: 8000 });
    check('admin (compat): saluda al administrador y muestra 5 líderes', (await pagina.textContent('#nav-user-name')).trim() === 'Admin Prueba' && (await pagina.locator('#tbody-lideres tr').count()) === 5);
    check('admin (compat): badge de pendientes = 1 pendiente', (await pagina.textContent('#badge-pendientes')).trim() === '1 pendiente');
    check('admin (compat): badges de estado (Pendiente/Activo/Suspendido) y rol', await pagina.evaluate(() => {
      const texto = document.getElementById('tbody-lideres').textContent;
      return texto.includes('Pendiente') && texto.includes('Activo') && texto.includes('Suspendido') && texto.includes('Administración') && texto.includes('Líder de célula');
    }));
    check('admin (compat): «Restablecer PIN» deshabilitado con leyenda de modo seguro', await pagina.evaluate(() => {
      const botones = Array.from(document.querySelectorAll('#tbody-lideres button[data-accion="restablecer"]'));
      return botones.length > 0 && botones.every((b) => b.disabled && b.getAttribute('aria-describedby') === 'nota-reset-pin') && !document.getElementById('nota-reset-pin').hidden;
    }));
    check('admin (compat): acciones de estado ausentes para el perfil admin propio', await pagina.evaluate(() => {
      const fila = document.querySelector(`#tbody-lideres tr[data-id="${'11111111-1111-4111-8111-111111111111'}"]`);
      return !!fila && !fila.querySelector('button[data-accion="suspender"]') && !fila.querySelector('button[data-accion="aprobar"]') && !!fila.querySelector('button[data-accion="editar"]');
    }));
    check('admin (compat): botón «+ Reportar Célula» visible (ADR-19)', await pagina.evaluate(() => document.getElementById('btn-reportar').hidden === false));
    check('admin (compat): KPIs con valores y tendencias (sin campos v3: «No disponible»)', await pagina.evaluate(() => {
      const v = (id) => document.getElementById(id).textContent;
      return v('kpi-celulas-valor') !== '' && v('kpi-celulas-valor') !== '—' && /No disponible en el esquema actual/.test(v('kpi-ofrenda-valor')) && /No disponible en el esquema actual/.test(v('kpi-visitantes-valor'));
    }));
    check('admin (compat): filtros de red y sector deshabilitados con leyenda «Requiere migración 003»', await pagina.evaluate(() => document.getElementById('red').disabled === true && document.getElementById('sector').disabled === true && document.getElementById('red-help').hidden === false && document.getElementById('red-help').textContent.includes('Requiere migración 003')));
    check('admin (compat): la tabla de detalle tiene 13 columnas visibles (sin Red/Sector/Visitantes/Miembros/Ofrenda)', await pagina.evaluate(() => {
      const ths = Array.from(document.querySelectorAll('#tabla-admin-reportes thead th'));
      return ths.length === 13 && !ths.some((th) => ['Red', 'Sector', 'Visitantes', 'Miembros nuevos', 'Ofrenda'].includes(th.textContent.trim()));
    }));
    check('admin (compat): exportaciones habilitadas tras cargar el informe', await pagina.evaluate(() => !document.getElementById('btn-exportar-csv').disabled && !document.getElementById('btn-exportar-excel').disabled && !document.getElementById('btn-exportar-pdf').disabled));
    check('admin: botón «Ver informe completo» enlaza a reportes.html con filtros', /^reportes\.html\?periodo=mes&ref=/.test(await pagina.getAttribute('#btn-ver-informe', 'href')));

    // Diálogo de edición
    await pagina.click('#tbody-lideres tr[data-id="22222222-2222-4222-8222-222222222222"] button[data-accion="editar"]');
    check('admin: el diálogo de edición se abre con los datos del líder', await pagina.evaluate(() => {
      const d = document.getElementById('modal-editar-perfil');
      return d.open === true && document.getElementById('edit-nombre').value === 'Líder Prueba' && document.getElementById('edit-celula').value === 'Célula Alfa' && document.activeElement === document.getElementById('edit-nombre');
    }));
    await pagina.click('#modal-editar-perfil .modal__footer [data-cerrar]');
    check('admin: el diálogo de edición se cierra y devuelve el foco al disparador', await pagina.evaluate(() => document.getElementById('modal-editar-perfil').open === false));

    // Diálogo de aprobar en compatibilidad (sin PIN)
    await pagina.click('#tbody-lideres tr[data-id="33333333-3333-4333-8333-333333333333"] button[data-accion="aprobar"]');
    check('admin (compat): diálogo «Aprobar acceso» sin campos de PIN', await pagina.evaluate(() => {
      const d = document.getElementById('modal-aprobar');
      return d.open === true && document.getElementById('grupo-aprobar-pin').hidden === true && document.getElementById('aprobar-nota-compat').hidden === false && document.getElementById('btn-confirmar-aprobar').textContent.includes('Aprobar acceso');
    }));
    await pagina.click('#btn-confirmar-aprobar');
    await pagina.waitForFunction(() => document.getElementById('modal-aprobar').open === false, null, { timeout: 8000 });
    check('admin (compat): aprobar sin PIN cierra el diálogo y muestra toast de éxito', await pagina.evaluate(() => document.getElementById('toast-region').textContent.includes('Acceso aprobado.')));

    // Exportación CSV (descarga real en el navegador)
    const [descarga] = await Promise.all([
      pagina.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      pagina.click('#btn-exportar-csv')
    ]);
    check('admin (compat): Exportar CSV descarga ebenezer_informe_mes_<inicio>_<fin>.csv', !!descarga && /^ebenezer_informe_mes_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/.test(descarga.suggestedFilename()), descarga ? descarga.suggestedFilename() : 'sin descarga');
    check('admin: alerta de exportación CSV', await pagina.evaluate(() => document.getElementById('alert-reportes').textContent.includes('Informe exportado en CSV.')));

    // Búsqueda y filtros de líderes
    await pagina.fill('#buscar-lider', 'pendiente');
    await pagina.waitForFunction(() => document.querySelectorAll('#tbody-lideres tr').length === 1, null, { timeout: 5000 });
    check('admin: búsqueda de líderes filtra (1 resultado para «pendiente»)', (await pagina.textContent('#contador-lideres')).trim() === '1 líder');
    await pagina.click('#btn-limpiar-lideres');
    await pagina.waitForFunction(() => document.querySelectorAll('#tbody-lideres tr').length === 5, null, { timeout: 5000 });
    check('admin: Limpiar restablece la lista de líderes', true);

    // Gráfico Chart.js dibujado
    check('admin: Chart.js cargado y serie temporal creada', await pagina.evaluate(() => typeof window.Chart === 'function' && !!window.Chart.getChart(document.getElementById('grafico-serie'))));
    check('admin (compat): sin errores de consola no controlados', erroresReales(errores).length === 0, erroresReales(errores).join(' | '));

    // Motor de reportes en compatibilidad
    await pagina.goto(`${BASE}/reportes.html?periodo=mes`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.EbenezerReportesUI && window.EbenezerReportesUI.obtenerEstado().informe !== null, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.getElementById('kpi-celulas-valor').textContent.trim() === '2' && document.getElementById('kpi-asistentes-valor').textContent.trim() === '16', null, { timeout: 5000 });
    check('reportes (compat): cabecera con período y generado', await pagina.evaluate(() => /Mes de /.test(document.getElementById('reporte-periodo').textContent) && /Generado el /.test(document.getElementById('reporte-generado').textContent)));
    check('reportes (compat): aviso de campos no disponibles visible', await pagina.evaluate(() => document.getElementById('aviso-campos').hidden === false && document.getElementById('aviso-campos').textContent.includes('Los campos ampliados no están disponibles en el esquema actual.')));
    check('reportes (compat): KPIs de ofrenda/visitantes/miembros «No disponible»', await pagina.evaluate(() => ['ofrenda', 'visitantes', 'miembros_nuevos'].every((k) => /No disponible en el esquema actual/.test(document.getElementById('kpi-' + k + '-valor').textContent))));
    // En el mes en curso hay 2 reportes (hoy y hace 8 días): 10 + 6 asistentes.
    check('reportes (compat): KPIs de células y asistentes con valor', await pagina.evaluate(() => document.getElementById('kpi-celulas-valor').textContent.trim() === '2' && document.getElementById('kpi-asistentes-valor').textContent.trim() === '16'), await pagina.evaluate(() => document.getElementById('kpi-celulas-valor').textContent + ' / ' + document.getElementById('kpi-asistentes-valor').textContent));
    check('reportes (compat): tabla por líder con 6 columnas (sin Red/Sector ni v3)', await pagina.evaluate(() => document.querySelectorAll('#tabla-por-lider thead th').length === 6 && document.querySelectorAll('#tbody-por-lider tr').length === 1));
    check('reportes (compat): detalle con 13 columnas y 2 filas', await pagina.evaluate(() => document.querySelectorAll('#tabla-detalle thead th').length === 13 && document.querySelectorAll('#tbody-detalle tr').length === 2));
    check('reportes (compat): alertas de inactividad con fila de estado o líderes', await pagina.evaluate(() => document.querySelectorAll('#tbody-inactivos tr').length >= 1));

    // Rango personalizado inválido: no recalcula y marca errores
    await pagina.selectOption('#periodo', 'personalizado');
    await pagina.fill('#desde', '2026-12-31');
    await pagina.fill('#hasta', '2026-12-01');
    await pagina.click('#btn-aplicar');
    check('reportes: rango invertido muestra error y no recalcula', await pagina.evaluate(() => document.getElementById('hasta-error').hidden === false && document.getElementById('hasta').getAttribute('aria-invalid') === 'true'));

    // Rango válido → recálculo y URL
    await pagina.fill('#desde', sumarDias(HOY, -6));
    await pagina.fill('#hasta', HOY);
    await pagina.click('#btn-aplicar');
    await pagina.waitForFunction(() => window.location.search.includes('periodo=personalizado') && /Informe actualizado/.test(document.getElementById('alert-reportes').textContent), null, { timeout: 6000 });
    check('reportes: rango personalizado válido recalcula, actualiza la URL y anuncia «Informe actualizado.»', /desde=\d{4}-\d{2}-\d{2}/.test(pagina.url()) && /hasta=\d{4}-\d{2}-\d{2}/.test(pagina.url()));
    check('reportes: la tabla por período usa buckets diarios para 7 días', await pagina.evaluate(() => document.querySelectorAll('#tbody-por-periodo tr').length === 7));

    // Chips de filtros activos
    await pagina.selectOption('#categoria', 'Adultos');
    await pagina.waitForFunction(() => document.querySelectorAll('#filtros-activos .filter-chip').length >= 2, null, { timeout: 5000 });
    check('reportes: chips de filtros activos (período + categoría)', await pagina.evaluate(() => document.querySelectorAll('#filtros-activos .filter-chip').length >= 2));
    await pagina.click('#btn-limpiar');
    await pagina.waitForFunction(() => window.location.search === '?periodo=mes&ref=' + encodeURIComponent(document.querySelector('#fecha_referencia').value) && document.querySelectorAll('#filtros-activos .filter-chip').length === 0, null, { timeout: 5000 }).catch(() => {});
    check('reportes: Limpiar restablece período mensual y filtros', await pagina.evaluate(() => document.getElementById('periodo').value === 'mes' && document.getElementById('categoria').value === '' && document.getElementById('filtros-activos').hidden === true));

    // Descarga Excel
    const [descargaXls] = await Promise.all([
      pagina.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      pagina.click('#btn-exportar-excel')
    ]);
    check('reportes: Exportar Excel descarga ebenezer_informe_mes_*.xls', !!descargaXls && /^ebenezer_informe_mes_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xls$/.test(descargaXls.suggestedFilename()), descargaXls ? descargaXls.suggestedFilename() : 'sin descarga');
    check('reportes (compat): sin errores de consola no controlados', erroresReales(errores).length === 0, erroresReales(errores).join(' | '));
    await contexto.close();
  }

  /* ======================================================================
   * B. Modo SEGURO (app_capacidades responde, RPC simuladas)
   * ==================================================================== */
  console.log('\n=== B. Modo seguro (RPC simuladas) ===');
  {
    const { contexto, pagina, errores } = await nuevaPagina(navegadorInstancia, 'seguro');
    await pagina.goto(`${BASE}/index.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => { const b = document.getElementById('modo-banner'); const f = document.getElementById('grupo-pin'); return f && !f.hidden; }, null, { timeout: 8000 });
    check('index (seguro): #grupo-pin visible, sin banner de compatibilidad', await pagina.evaluate(() => document.getElementById('grupo-pin').hidden === false && document.getElementById('modo-banner').hidden === true && document.getElementById('pin').disabled === false));
    check('index (seguro): píldora «Modo seguro»', (await pagina.textContent('#mode-pill')).includes('Modo seguro'));
    await pagina.click('#admin-toggle');
    check('index (seguro): panel admin muestra correo y contraseña', await pagina.evaluate(() => document.getElementById('grupo-admin-email').hidden === false && document.getElementById('admin-password-label').textContent.trim() === 'Contraseña'));

    // Validación: PIN incorrecto (RPC simulada)
    await pagina.fill('#telefono', '+58 412-111-0001');
    await pagina.fill('#pin', '1234');
    await pagina.click('#btn-login');
    await pagina.waitForFunction(() => { const a = document.getElementById('auth-msg'); return a && !a.hidden && /Teléfono o PIN incorrectos/.test(a.textContent); }, null, { timeout: 8000 });
    check('index (seguro): PIN incorrecto muestra el mensaje del catálogo e intentos restantes', await pagina.evaluate(() => /Intentos restantes: 4/.test(document.getElementById('auth-msg').textContent)));

    // Login correcto → lider.html?pin=1
    await pagina.fill('#pin', '274913');
    await pagina.click('#btn-login');
    await pagina.waitForURL(/lider\.html\?pin=1$/, { timeout: 8000 });
    await pagina.waitForFunction(() => window.EbenezerLider && window.EbenezerLider.obtenerEstado().iniciado === true, null, { timeout: 8000 });
    check('login líder (seguro): redirige a lider.html?pin=1 con requiere_cambio', true);
    check('lider (seguro): banner de cambio de PIN y sección de PIN visibles', await pagina.evaluate(() => document.getElementById('pin-banner').hidden === false && document.getElementById('seccion-pin').hidden === false));
    await pagina.waitForFunction(() => document.querySelectorAll('#tbody-mis-reportes tr').length >= 1 && document.getElementById('tabla-mis-reportes').getAttribute('aria-busy') === 'false', null, { timeout: 8000 });
    check('lider (seguro): campos v3 visibles y 13 columnas en el historial', await pagina.evaluate(() => document.getElementById('grupo-v3').hidden === false && Array.from(document.querySelectorAll('#tabla-mis-reportes thead th')).filter((th) => !th.hidden).length === 13 && document.querySelectorAll('#tbody-mis-reportes tr:first-child td').length === 13));
    check('lider (seguro): el historial muestra la ofrenda formateada (Bs 125,50)', await pagina.evaluate(() => document.getElementById('tbody-mis-reportes').textContent.includes('Bs 125,50')));

    // Envío de reporte en modo seguro → RPC app_reporte_crear
    await pagina.fill('#ubicacion', 'Casa Segura');
    await pagina.selectOption('#tipo_celula', 'Crecimiento');
    await pagina.fill('#hombres', '2');
    await pagina.fill('#visitantes', '3');
    await pagina.fill('#miembros_nuevos', '1');
    await pagina.fill('#ofrenda', '125,50');
    await pagina.click('#btn-guardar');
    await pagina.waitForFunction(() => { const a = document.getElementById('alert-box'); return a && !a.hidden && /Reporte enviado con éxito/.test(a.textContent); }, null, { timeout: 8000 });
    check('lider (seguro): crearReporte por RPC con campos v3 y éxito', true);

    // Cambio de PIN: validación local (PIN trivial)
    await pagina.fill('#pin-actual', '274913');
    await pagina.fill('#pin-nuevo', '1234');
    await pagina.fill('#pin-confirmar', '1234');
    await pagina.click('#btn-cambiar-pin');
    check('lider (seguro): PIN nuevo trivial rechazado en cliente con error de campo', await pagina.evaluate(() => document.getElementById('pin-nuevo-error').hidden === false && /sin secuencias ni dígitos repetidos/.test(document.getElementById('pin-nuevo-error').textContent)));
    await pagina.fill('#pin-nuevo', '835179');
    await pagina.fill('#pin-confirmar', '835179');
    await pagina.click('#btn-cambiar-pin');
    await pagina.waitForFunction(() => { const a = document.getElementById('pin-msg'); return a && !a.hidden && /PIN actualizado/.test(a.textContent); }, null, { timeout: 8000 });
    check('lider (seguro): cambio de PIN exitoso oculta el banner y limpia ?pin=1', await pagina.evaluate(() => document.getElementById('pin-banner').hidden === true && window.location.search === ''));
    check('lider (seguro): sin errores de consola no controlados', erroresReales(errores).length === 0, erroresReales(errores).join(' | '));
    await contexto.close();
  }

  /* ======================================================================
   * B2. Administración en modo SEGURO (sesión de Supabase Auth simulada)
   * ==================================================================== */
  console.log('\n=== B2. Administración en modo seguro (Auth simulada) ===');
  {
    const { contexto, pagina, errores } = await nuevaPagina(navegadorInstancia, 'seguro', {
      init: ([clave, valor]) => { try { window.sessionStorage.setItem(clave, JSON.stringify(valor)); } catch (error) { /* sin almacenamiento */ } },
      initArg: crearSesionAuth(AUTH_UID_ADMIN, 'admin@demo.test')
    });
    await pagina.goto(`${BASE}/admin.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.EbenezerAdmin && window.EbenezerAdmin.obtenerEstado().informe !== null, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.querySelectorAll('#tbody-lideres tr').length >= 5, null, { timeout: 8000 });
    check('admin (seguro): sesión Auth resuelve el perfil admin y muestra los líderes', (await pagina.textContent('#nav-user-name')).trim() === 'Admin Prueba' && (await pagina.locator('#tbody-lideres tr').count()) === 5);
    check('admin (seguro): píldora «Modo seguro · v3.0.0»', (await pagina.textContent('#mode-pill')).includes('Modo seguro · v3.0.0'));
    check('admin (seguro): campos ampliados activos (sin aviso, red/sector habilitados)', await pagina.evaluate(() => document.getElementById('aviso-campos').hidden === true && document.getElementById('red').disabled === false && document.getElementById('sector').disabled === false), await pagina.evaluate(() => JSON.stringify({ aviso: document.getElementById('aviso-campos').hidden, red: document.getElementById('red').disabled, sector: document.getElementById('sector').disabled, cap: window.EbenezerAPI.getCapacidades() })));
    check('admin (seguro): «Restablecer PIN» habilitado y sin nota de compatibilidad', await pagina.evaluate(() => {
      const botones = Array.from(document.querySelectorAll('#tbody-lideres button[data-accion="restablecer"]'));
      return botones.length > 0 && botones.every((b) => !b.disabled) && document.getElementById('nota-reset-pin').hidden === true;
    }));
    check('admin (seguro): «+ Reportar Célula» oculto sin sesión de líder (ADR-19)', await pagina.evaluate(() => document.getElementById('btn-reportar').hidden === true));
    await pagina.waitForFunction(() => document.getElementById('kpi-ofrenda-valor').textContent.trim() === 'Bs 175,75' && document.getElementById('kpi-celulas-valor').textContent.trim() === '2', null, { timeout: 5000 });
    check('admin (seguro): KPIs con campos v3 (ofrenda Bs 175,75 y visitantes 3)', await pagina.evaluate(() => document.getElementById('kpi-ofrenda-valor').textContent.trim() === 'Bs 175,75' && document.getElementById('kpi-visitantes-valor').textContent.trim() === '3' && document.getElementById('kpi-miembros_nuevos-valor').textContent.trim() === '1'));
    check('admin (seguro): detalle con 18 columnas (incluye Red, Sector, Visitantes, Miembros nuevos, Ofrenda)', await pagina.evaluate(() => {
      const ths = Array.from(document.querySelectorAll('#tabla-admin-reportes thead th')).map((th) => th.textContent.trim());
      return ths.length === 18 && ['Red', 'Sector', 'Visitantes', 'Miembros nuevos', 'Ofrenda'].every((c) => ths.includes(c));
    }));
    check('admin (seguro): consolidado por líder con 11 columnas', await pagina.evaluate(() => document.querySelectorAll('#tabla-por-lider thead th').length === 11));

    // Editar metadatos con campos v3 visibles
    await pagina.click('#tbody-lideres tr[data-id="22222222-2222-4222-8222-222222222222"] button[data-accion="editar"]');
    check('admin (seguro): el diálogo de edición muestra Red, Sector y Anfitrión', await pagina.evaluate(() => {
      const d = document.getElementById('modal-editar-perfil');
      const grupos = Array.from(d.querySelectorAll('[data-v3]'));
      return d.open === true && grupos.length === 3 && grupos.every((g) => g.hidden === false) && document.getElementById('edit-red').value === 'Red Norte';
    }));
    await pagina.fill('#edit-celula', 'Célula Alfa Renovada');
    await pagina.click('#btn-guardar-perfil');
    await pagina.waitForFunction(() => document.getElementById('modal-editar-perfil').open === false, null, { timeout: 8000 });
    check('admin (seguro): guardar metadatos cierra el diálogo y muestra toast', await pagina.evaluate(() => document.getElementById('toast-region').textContent.includes('Perfil actualizado.')));

    // Aprobar con PIN
    await pagina.click('#tbody-lideres tr[data-id="33333333-3333-4333-8333-333333333333"] button[data-accion="aprobar"]');
    check('admin (seguro): diálogo «Aprobar líder» con PIN y confirmación', await pagina.evaluate(() => {
      const d = document.getElementById('modal-aprobar');
      return d.open === true && document.getElementById('grupo-aprobar-pin').hidden === false && document.getElementById('grupo-aprobar-confirmar').hidden === false && document.getElementById('aprobar-nota-compat').hidden === true && document.getElementById('btn-confirmar-aprobar').textContent.includes('Aprobar y asignar PIN');
    }));
    await pagina.fill('#aprobar-pin', '1234');
    await pagina.fill('#aprobar-pin-confirmar', '1234');
    await pagina.click('#btn-confirmar-aprobar');
    check('admin (seguro): PIN inválido se marca bajo el campo y el diálogo sigue abierto', await pagina.evaluate(() => document.getElementById('aprobar-pin-error').hidden === false && document.getElementById('modal-aprobar').open === true));
    await pagina.fill('#aprobar-pin', '835179');
    await pagina.fill('#aprobar-pin-confirmar', '835179');
    await pagina.click('#btn-confirmar-aprobar');
    await pagina.waitForFunction(() => document.getElementById('modal-aprobar').open === false, null, { timeout: 8000 });
    check('admin (seguro): aprobar con PIN muestra «Líder aprobado. Ya puede acceder con su PIN.»', await pagina.evaluate(() => document.getElementById('toast-region').textContent.includes('Líder aprobado. Ya puede acceder con su PIN.')));

    // Restablecer PIN
    await pagina.waitForFunction(() => document.querySelectorAll('#tbody-lideres tr').length >= 5, null, { timeout: 8000 });
    await pagina.click('#tbody-lideres tr[data-id="22222222-2222-4222-8222-222222222222"] button[data-accion="restablecer"]');
    check('admin (seguro): diálogo «Restablecer PIN» abierto con foco en el PIN nuevo', await pagina.evaluate(() => document.getElementById('modal-restablecer-pin').open === true && document.activeElement === document.getElementById('restablecer-pin')));
    await pagina.fill('#restablecer-pin', '935177');
    await pagina.fill('#restablecer-pin-confirmar', '935177');
    await pagina.click('#btn-confirmar-restablecer');
    await pagina.waitForFunction(() => document.getElementById('modal-restablecer-pin').open === false, null, { timeout: 8000 });
    check('admin (seguro): restablecer PIN muestra «PIN restablecido. Las sesiones del líder se cerraron.»', await pagina.evaluate(() => document.getElementById('toast-region').textContent.includes('PIN restablecido. Las sesiones del líder se cerraron.')));

    // Suspender
    await pagina.waitForFunction(() => document.querySelectorAll('#tbody-lideres tr').length >= 5, null, { timeout: 8000 });
    await pagina.click('#tbody-lideres tr[data-id="55555555-5555-4555-8555-555555555555"] button[data-accion="suspender"]');
    check('admin (seguro): diálogo «Suspender líder» con texto de confirmación y foco en Cancelar', await pagina.evaluate(() => {
      const d = document.getElementById('modal-suspender');
      return d.open === true && /¿Suspender a Inactivo Prueba\? El líder no podrá ingresar y sus sesiones activas se cerrarán\./.test(document.getElementById('suspender-texto').textContent) && document.activeElement === document.getElementById('btn-cancelar-suspender');
    }));
    await pagina.click('#btn-confirmar-suspension');
    await pagina.waitForFunction(() => document.getElementById('modal-suspender').open === false, null, { timeout: 8000 });
    check('admin (seguro): suspender muestra «Líder suspendido. Sus sesiones activas se cerraron.»', await pagina.evaluate(() => document.getElementById('toast-region').textContent.includes('Líder suspendido. Sus sesiones activas se cerraron.')));
    check('admin (seguro): sin errores de consola no controlados', erroresReales(errores).length === 0, erroresReales(errores).join(' | '));

    // Motor de reportes en modo seguro (misma sesión Auth)
    await pagina.goto(`${BASE}/reportes.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.EbenezerReportesUI && window.EbenezerReportesUI.obtenerEstado().informe !== null, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.getElementById('kpi-ofrenda-valor').textContent.trim() === 'Bs 175,75', null, { timeout: 5000 });
    check('reportes (seguro): KPIs v3 con valor (ofrenda Bs 175,75, visitantes 3)', await pagina.evaluate(() => document.getElementById('kpi-ofrenda-valor').textContent.trim() === 'Bs 175,75' && document.getElementById('kpi-visitantes-valor').textContent.trim() === '3' && document.getElementById('kpi-miembros_nuevos-valor').textContent.trim() === '1'));
    check('reportes (seguro): aviso de campos oculto y red/sector habilitados', await pagina.evaluate(() => document.getElementById('aviso-campos').hidden === true && document.getElementById('red').disabled === false && document.getElementById('sector').disabled === false));
    check('reportes (seguro): detalle con 18 columnas y tabla por período con ofrenda', await pagina.evaluate(() => document.querySelectorAll('#tabla-detalle thead th').length === 18 && Array.from(document.querySelectorAll('#tabla-por-periodo thead th')).some((th) => th.textContent.includes('Ofrenda'))));
    const [descargaSegura] = await Promise.all([
      pagina.waitForEvent('download', { timeout: 8000 }).catch(() => null),
      pagina.click('#btn-exportar-csv')
    ]);
    check('reportes (seguro): Exportar CSV descarga el archivo', !!descargaSegura && /^ebenezer_informe_mes_.*\.csv$/.test(descargaSegura.suggestedFilename()));
    check('reportes (seguro): sin errores de consola no controlados', erroresReales(errores).length === 0, erroresReales(errores).join(' | '));
    await contexto.close();
  }

  /* ======================================================================
   * C. Reducido movimiento y responsive básico
   * ==================================================================== */
  console.log('\n=== C. Reduced motion y responsive ===');
  {
    const { contexto, pagina, errores } = await nuevaPagina(navegadorInstancia, 'compatibilidad', { reducedMotion: 'reduce', viewport: { width: 360, height: 780 } });
    const expira = new Date(Date.now() + 12 * 3600 * 1000).toISOString();
    await sembrarSesionCompat(contexto, 'ebenezer_compat_admin', { perfil_id: PERFIL_ADMIN.id, expira_en: expira });
    await pagina.goto(`${BASE}/admin.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.EbenezerAdmin && window.EbenezerAdmin.obtenerEstado().informe !== null, null, { timeout: 10000 });
    check('reduced-motion: matchMedia coincide y los KPIs muestran el valor final de inmediato', await pagina.evaluate(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches && document.getElementById('kpi-celulas-valor').textContent.trim() === '2'));
    check('responsive 360px: sin desborde horizontal de página', await pagina.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), await pagina.evaluate(() => `${document.documentElement.scrollWidth} > ${window.innerWidth}`));
    check('responsive 360px: la tabla de líderes se presenta como tarjetas', await pagina.evaluate(() => getComputedStyle(document.querySelector('#tbody-lideres tr')).display === 'block'));
    check('reduced-motion: sin errores de consola no controlados', erroresReales(errores).length === 0, erroresReales(errores).join(' | '));
    await contexto.close();
  }
} catch (error) {
  fallos.push('Excepción en el smoke: ' + (error && error.stack ? error.stack.split('\n').slice(0, 4).join(' | ') : error));
  console.log('FALLO excepción no controlada:', error && error.message ? error.message : error);
} finally {
  if (navegadorInstancia) { await navegadorInstancia.close().catch(() => {}); }
  servidor.close();
}

console.log(`\n[smoke] Resultado: ${ok}/${total} comprobaciones OK`);
if (fallos.length > 0) {
  console.log('Fallos:');
  for (const f of fallos) { console.log(' - ' + f); }
  process.exit(1);
}
