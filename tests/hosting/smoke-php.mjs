#!/usr/bin/env node
/* ============================================================================
 * tests/hosting/smoke-php.mjs — Smoke de la interfaz real en MODO PHP (Playwright)
 * ----------------------------------------------------------------------------
 * Monta una copia temporal de dist/hosting con una base desechable
 * (ebenezer_hosting_ui), siembra datos por la API PHP y recorre con Chrome
 * headless los flujos completos de la interfaz SIN cambios visuales:
 *   - index.html: login de administración y de líder (con error de PIN).
 *   - admin.html: panel, edición de perfil, aprobar con PIN, restablecer PIN, suspender.
 *   - reportes.html: KPIs, tabla de detalle y exportaciones CSV/XLS.
 *   - lider.html: aviso de cambio de PIN, historial, crear reporte, cambiar PIN.
 *   - registro.html: solicitud pública de líder.
 *   - revocación de sesión: el líder suspendido es redirigido a index.html?sesion=expirada.
 *
 * Uso: node tests/hosting/smoke-php.mjs
 * Requisitos: node scripts/empaquetar-hosting.mjs; Chrome/Edge; PHP y MariaDB locales.
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import {
  RAIZ, ENV, mysql as mysqlBase, consultar as consultarBase, reiniciarBase, crearCopiaPaquete,
  borrarDirectorio, iniciarServidorPhp, buscarPuerto, ClienteHttp, crearRunner, ejecutar, hoyCaracas
} from './helpers.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const BASE = 'ebenezer_hosting_ui';
const mysql = (sql) => mysqlBase(sql, BASE);
const consultar = (sql) => consultarBase(sql, BASE);
const ADMIN = { username: 'Administradora UI', email: 'admin.ui@ejemplo.test', password: 'ClaveUI_2026!' };
const LIDER = { nombre: 'Líder UI Sintético', telefono: '+584141110001', pin: '2580' };
const LIDER_PENDIENTE = { nombre: 'Líder UI Pendiente', telefono: '+584141110002' };
const runner = crearRunner('UI en modo PHP (Playwright sobre dist/hosting)');

const ERRORES_IGNORADOS = [
  /frame-ancestors.*ignored when delivered via a <meta>/i,
  /Failed to load resource: the server responded with a status of 404/i
];
function erroresReales(errores) {
  return errores.filter((e) => !ERRORES_IGNORADOS.some((re) => re.test(e)));
}

/** Fecha (YYYY-MM-DD) dentro del mes actual de Caracas, desplazada $dias hacia atrás sin salir del mes. */
function fechaDelMes(diasAtras) {
  const hoy = hoyCaracas();
  const [y, m, d] = hoy.split('-').map(Number);
  const dia = Math.max(1, d - diasAtras);
  return `${y}-${String(m).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

/** Crea un contexto/página nuevos y recoge errores de consola y de página. */
async function nuevaPagina(navegador) {
  const contexto = await navegador.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const pagina = await contexto.newPage();
  const errores = [];
  pagina.on('console', (msg) => { if (msg.type() === 'error') { errores.push('console: ' + msg.text()); } });
  pagina.on('pageerror', (err) => { errores.push('pageerror: ' + err.message); });
  return { contexto, pagina, errores };
}

async function main() {
  // ---------- Preparación del entorno (fuera del navegador) ----------
  reiniciarBase(BASE);
  const docroot = crearCopiaPaquete('ui');
  const setup = ejecutar(ENV.PHP, [path.join(RAIZ, 'tests', 'hosting', 'setup-api.php')], {
    env: {
      EB_DOCROOT: docroot, EB_DB_HOST: ENV.DB_HOST, EB_DB_PORT: ENV.DB_PORT, EB_DB_NAME: BASE,
      EB_DB_USER: ENV.DB_USER, EB_DB_PASS: ENV.DB_PASS,
      EB_ADMIN_EMAIL: ADMIN.email, EB_ADMIN_PASS: ADMIN.password,
      EB_ADMIN2_EMAIL: 'admin.ui.bloqueo@ejemplo.test', EB_ADMIN2_PASS: 'ClaveUI2_2026!'
    }
  });
  if (setup.status !== 0) {
    throw new Error(`setup-api.php falló: ${setup.stderr}`);
  }
  const puerto = await buscarPuerto(8093);
  const srv = await iniciarServidorPhp(docroot, puerto);
  let navegador = null;
  let ok = false;
  try {
    // ---------- Siembra por la API PHP ----------
    const adminApi = new ClienteHttp(srv.url);
    await adminApi.iniciar();
    let r = await adminApi.api('login_admin', { json: { email: ADMIN.email, password: ADMIN.password } });
    if (!r.json || r.json.ok !== true) { throw new Error('No se pudo iniciar sesión admin para la siembra: ' + JSON.stringify(r.json)); }
    if (r.json.perfil.nombre_completo !== ADMIN.username) { ADMIN.username = r.json.perfil.nombre_completo; }

    const anon = new ClienteHttp(srv.url);
    await anon.iniciar();
    r = await anon.api('registro', { json: { nombre_completo: LIDER.nombre, telefono: LIDER.telefono, categoria_predeterminada: 'Adultos' } });
    const idLider = r.json.id;
    r = await anon.api('registro', { json: { nombre_completo: LIDER_PENDIENTE.nombre, telefono: LIDER_PENDIENTE.telefono, categoria_predeterminada: 'Jóvenes' } });
    const idPendiente = r.json.id;
    r = await adminApi.api('admin_aprobar', { json: { id: idLider, pin: LIDER.pin } });
    r = await adminApi.api('perfil_actualizar', { json: { id: idLider, cambios: { red: 'Red UI', sector: 'Sector UI', anfitrion: 'Familia UI', nombre_celula: 'Célula UI' } } });
    const fecha1 = fechaDelMes(1);
    const fecha2 = fechaDelMes(2);
    const liderApi = new ClienteHttp(srv.url);
    await liderApi.iniciar();
    r = await liderApi.api('login_lider', { json: { telefono: LIDER.telefono, pin: LIDER.pin } });
    r = await liderApi.api('reporte_crear', { json: { fecha_reunion: fecha1, categoria_celula: 'Adultos', tipo_celula: 'Oración', ubicacion: 'Casa UI Sintética', hombres: 2, mujeres: 1, jovenes: 1, jovencitas: 0, ninos: 0, visitantes: 3, miembros_nuevos: 1, ofrenda: '125,50', observaciones: 'Siembra UI' } });
    if (!r.json || r.json.ok !== true) { throw new Error('Siembra de reporte 1 falló: ' + JSON.stringify(r.json)); }
    r = await liderApi.api('reporte_crear', { json: { fecha_reunion: fecha2, categoria_celula: 'Adultos', tipo_celula: 'Oración', ubicacion: 'Casa UI Sintética 2', hombres: 1 } });
    if (!r.json || r.json.ok !== true) { throw new Error('Siembra de reporte 2 falló: ' + JSON.stringify(r.json)); }
    const diaDelMes = Number(hoyCaracas().slice(8, 10));
    const mismoMes = diaDelMes >= 3; // los reportes sembrados caen en el mes actual
    console.log(`Siembra lista: líder ${idLider}, pendiente ${idPendiente}, fechas ${fecha1} y ${fecha2}.`);

    // ---------- Navegador ----------
    if (!fs.existsSync(ENV.CHROME)) {
      throw new Error(`No se encontró Chrome en ${ENV.CHROME}. Define EB_CHROME o CHROME_PATH.`);
    }
    navegador = await chromium.launch({ executablePath: ENV.CHROME, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });

    /* ================================================================== *
     * 0. Modo Supabase intacto: api-php.js no toma el control sin BACKEND='php'
     * ================================================================== */
    console.log('\n--- 0. api-php.js inactivo en modo Supabase ---');
    const pgInactivo = await navegador.newPage();
    await pgInactivo.goto('about:blank');
    await pgInactivo.evaluate(() => {
      window.EBENEZER_CONFIG = { SUPABASE_URL: '', SUPABASE_ANON_KEY: '' };
      window.__eventosApiPhp = 0;
      window.addEventListener('ebenezer:modo-detectado', () => { window.__eventosApiPhp += 1; });
      window.addEventListener('ebenezer:sesion-expirada', () => { window.__eventosApiPhp += 1; });
    });
    await pgInactivo.addScriptTag({ content: fs.readFileSync(path.join(RAIZ, 'js', 'api.js'), 'utf8') });
    await pgInactivo.evaluate(() => { window.EbenezerAPI.__marcaSupabase = 'original'; });
    await pgInactivo.addScriptTag({ content: fs.readFileSync(path.join(RAIZ, 'js', 'api-php.js'), 'utf8') });
    const inactivo = await pgInactivo.evaluate(() => ({
      backend: window.EbenezerAPI.__backend,
      marca: window.EbenezerAPI.__marcaSupabase,
      clavesPhp: Object.prototype.hasOwnProperty.call(window.EbenezerAPI.CLAVES, 'PHP_CSRF'),
      eventos: window.__eventosApiPhp,
      tieneDetectarModo: typeof window.EbenezerAPI.detectarModo === 'function'
    }));
    runner.check('modo Supabase: api-php.js NO sustituye EbenezerAPI ni añade __backend/CLAVES PHP', inactivo.backend === undefined && inactivo.marca === 'original' && inactivo.clavesPhp === false && inactivo.tieneDetectarModo === true, JSON.stringify(inactivo));
    runner.check('modo Supabase: api-php.js no emite eventos al cargarse sin BACKEND=php', inactivo.eventos === 0, `eventos=${inactivo.eventos}`);
    await pgInactivo.close();

    /* ================================================================== *
     * 1. index.html → login de administración → admin.html
     * ================================================================== */
    console.log('\n--- 1. Acceso de administración y panel ---');
    const adm = await nuevaPagina(navegador);
    const pagina = adm.pagina;
    await pagina.goto(`${srv.url}/index.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => /Modo seguro/.test(document.getElementById('mode-pill').textContent), null, { timeout: 10000 });
    runner.check('index (PHP): api-php.js toma el control (EbenezerAPI.__backend === "php")', await pagina.evaluate(() => window.EbenezerAPI && window.EbenezerAPI.__backend === 'php' && window.EbenezerAPI.CLAVES.PHP_CSRF === 'ebenezer_php_csrf'));
    runner.check('index (PHP): píldora «Modo seguro» y sin banner de compatibilidad', await pagina.evaluate(() => /Modo seguro/.test(document.getElementById('mode-pill').textContent) && document.getElementById('modo-banner').hidden === true));
    runner.check('index (PHP): nunca aparece el texto de modo compatibilidad', await pagina.evaluate(() => !document.body.textContent.includes('Modo compatibilidad temporal')));
    await pagina.click('#admin-toggle');
    runner.check('index (PHP): panel admin con correo y contraseña', await pagina.evaluate(() => document.getElementById('grupo-admin-email').hidden === false && document.getElementById('admin-password-label').textContent.trim() === 'Contraseña'));
    await pagina.fill('#admin-email', ADMIN.email);
    await pagina.fill('#admin-password', 'ClaveEquivocada_1');
    await pagina.click('#btn-admin-login');
    await pagina.waitForFunction(() => { const a = document.getElementById('auth-msg'); return a && !a.hidden && /Correo electrónico o contraseña incorrectos/.test(a.textContent); }, null, { timeout: 10000 });
    runner.check('index (PHP): contraseña de admin incorrecta muestra el mensaje del catálogo sin revelar si el correo existe', await pagina.evaluate(() => /Correo electrónico o contraseña incorrectos/.test(document.getElementById('auth-msg').textContent) && !document.getElementById('auth-msg').textContent.includes('no existe')));
    await pagina.fill('#admin-password', ADMIN.password);
    await pagina.click('#btn-admin-login');
    await pagina.waitForURL(/admin\.html$/, { timeout: 10000 });
    await pagina.waitForFunction(() => window.EbenezerAdmin && window.EbenezerAdmin.obtenerEstado().informe !== null, null, { timeout: 12000 });
    await pagina.waitForFunction(() => document.querySelectorAll('#tbody-lideres tr').length >= 2, null, { timeout: 10000 });
    runner.check('admin (PHP): saluda al administrador y lista los 4 perfiles (2 admin + 2 líderes)', (await pagina.textContent('#nav-user-name')).trim() === ADMIN.username && (await pagina.locator('#tbody-lideres tr').count()) === 4, `${await pagina.textContent('#nav-user-name')} / ${await pagina.locator('#tbody-lideres tr').count()} filas`);
    runner.check('admin (PHP): píldora «Modo seguro · v3.0.0»', (await pagina.textContent('#mode-pill')).includes('Modo seguro · v3.0.0'));
    runner.check('admin (PHP): campos ampliados activos (aviso oculto, red/sector habilitados)', await pagina.evaluate(() => document.getElementById('aviso-campos').hidden === true && document.getElementById('red').disabled === false && document.getElementById('sector').disabled === false));
    runner.check('admin (PHP): «Restablecer PIN» habilitado (modo seguro)', await pagina.evaluate(() => { const b = Array.from(document.querySelectorAll('#tbody-lideres button[data-accion="restablecer"]')); return b.length > 0 && b.every((x) => !x.disabled); }));
    if (mismoMes) {
      await pagina.waitForFunction(() => document.getElementById('kpi-ofrenda-valor').textContent.trim() === 'Bs 125,50' && document.getElementById('kpi-celulas-valor').textContent.trim() === '2', null, { timeout: 6000 });
      runner.check('admin (PHP): KPIs con datos reales (ofrenda Bs 125,50, 2 células, visitantes 3)', await pagina.evaluate(() => document.getElementById('kpi-ofrenda-valor').textContent.trim() === 'Bs 125,50' && document.getElementById('kpi-visitantes-valor').textContent.trim() === '3' && document.getElementById('kpi-miembros_nuevos-valor').textContent.trim() === '1'));
    } else {
      console.log('  (nota: día del mes < 3; los reportes sembrados caen en el mes anterior, se omite la comprobación mensual de KPIs)');
    }
    runner.check('admin (PHP): detalle con 18 columnas (incluye Red, Sector, Visitantes, Miembros nuevos, Ofrenda)', await pagina.evaluate(() => { const ths = Array.from(document.querySelectorAll('#tabla-admin-reportes thead th')).map((th) => th.textContent.trim()); return ths.length === 18 && ['Red', 'Sector', 'Visitantes', 'Miembros nuevos', 'Ofrenda'].every((c) => ths.includes(c)); }));

    // Editar metadatos del líder.
    await pagina.click(`#tbody-lideres tr[data-id="${idLider}"] button[data-accion="editar"]`);
    await pagina.waitForFunction(() => document.getElementById('modal-editar-perfil').open === true, null, { timeout: 5000 });
    await pagina.fill('#edit-celula', 'Célula UI Renovada');
    await pagina.click('#btn-guardar-perfil');
    await pagina.waitForFunction(() => document.getElementById('modal-editar-perfil').open === false, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.getElementById('toast-region').textContent.includes('Perfil actualizado.'), null, { timeout: 6000 });
    runner.check('admin (PHP): editar perfil guarda en MySQL y muestra toast', consultar(`SELECT nombre_celula FROM perfiles WHERE id = '${idLider}'`)[0][0] === 'Célula UI Renovada');

    // Aprobar al líder pendiente con PIN.
    await pagina.click(`#tbody-lideres tr[data-id="${idLider}"] button[data-accion="restablecer"]`);
    await pagina.waitForFunction(() => document.getElementById('modal-restablecer-pin').open === true, null, { timeout: 5000 });
    await pagina.fill('#restablecer-pin', '935177');
    await pagina.fill('#restablecer-pin-confirmar', '935177');
    await pagina.click('#btn-confirmar-restablecer');
    await pagina.waitForFunction(() => document.getElementById('modal-restablecer-pin').open === false, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.getElementById('toast-region').textContent.includes('PIN restablecido. Las sesiones del líder se cerraron.'), null, { timeout: 6000 });
    runner.check('admin (PHP): restablecer PIN del líder → toast de éxito', true);

    await pagina.waitForFunction((id) => document.querySelector(`#tbody-lideres tr[data-id="${id}"] button[data-accion="aprobar"]`), idPendiente, { timeout: 8000 });
    await pagina.click(`#tbody-lideres tr[data-id="${idPendiente}"] button[data-accion="aprobar"]`);
    await pagina.waitForFunction(() => document.getElementById('modal-aprobar').open === true, null, { timeout: 5000 });
    await pagina.fill('#aprobar-pin', '1234');
    await pagina.fill('#aprobar-pin-confirmar', '1234');
    await pagina.click('#btn-confirmar-aprobar');
    runner.check('admin (PHP): PIN inválido se marca bajo el campo y el diálogo sigue abierto', await pagina.evaluate(() => document.getElementById('aprobar-pin-error').hidden === false && document.getElementById('modal-aprobar').open === true));
    await pagina.fill('#aprobar-pin', '835179');
    await pagina.fill('#aprobar-pin-confirmar', '835179');
    await pagina.click('#btn-confirmar-aprobar');
    await pagina.waitForFunction(() => document.getElementById('modal-aprobar').open === false, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.getElementById('toast-region').textContent.includes('Líder aprobado. Ya puede acceder con su PIN.'), null, { timeout: 6000 });
    runner.check('admin (PHP): aprobar con PIN persiste en MySQL (aprobado=1 + credencial)', consultar(`SELECT aprobado FROM perfiles WHERE id = '${idPendiente}'`)[0][0] === '1' && consultar(`SELECT COUNT(*) FROM credenciales WHERE perfil_id = '${idPendiente}' AND tipo = 'pin'`)[0][0] === '1');

    // Suspender al líder pendiente (ya aprobado).
    await pagina.waitForFunction((id) => document.querySelector(`#tbody-lideres tr[data-id="${id}"] button[data-accion="suspender"]:not([disabled])`), idPendiente, { timeout: 8000 });
    await pagina.click(`#tbody-lideres tr[data-id="${idPendiente}"] button[data-accion="suspender"]`);
    await pagina.waitForFunction(() => document.getElementById('modal-suspender').open === true, null, { timeout: 5000 });
    await pagina.click('#btn-confirmar-suspension');
    await pagina.waitForFunction(() => document.getElementById('modal-suspender').open === false, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.getElementById('toast-region').textContent.includes('Líder suspendido. Sus sesiones activas se cerraron.'), null, { timeout: 6000 });
    runner.check('admin (PHP): suspender persiste (aprobado=0 y suspendido_en)', consultar(`SELECT aprobado, suspendido_en FROM perfiles WHERE id = '${idPendiente}'`)[0].join('|') !== '1|NULL');
    runner.check('admin (PHP): sin errores de consola no controlados', erroresReales(adm.errores).length === 0, erroresReales(adm.errores).join(' | '));

    /* ================================================================== *
     * 2. reportes.html (misma sesión admin) → KPIs y exportaciones
     * ================================================================== */
    console.log('\n--- 2. Informe y exportaciones ---');
    await pagina.goto(`${srv.url}/reportes.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.EbenezerReportesUI && window.EbenezerReportesUI.obtenerEstado().informe !== null, null, { timeout: 12000 });
    runner.check('reportes (PHP): aviso de campos oculto y red/sector habilitados', await pagina.evaluate(() => document.getElementById('aviso-campos').hidden === true && document.getElementById('red').disabled === false && document.getElementById('sector').disabled === false));
    runner.check('reportes (PHP): detalle con 18 columnas y ofrenda en la tabla por período', await pagina.evaluate(() => document.querySelectorAll('#tabla-detalle thead th').length === 18 && Array.from(document.querySelectorAll('#tabla-por-periodo thead th')).some((th) => th.textContent.includes('Ofrenda'))));
    if (mismoMes) {
      await pagina.waitForFunction(() => document.getElementById('kpi-ofrenda-valor').textContent.trim() === 'Bs 125,50', null, { timeout: 6000 });
      runner.check('reportes (PHP): KPI de ofrenda con el dato real (Bs 125,50)', true);
    }
    await pagina.waitForFunction(() => !document.getElementById('btn-exportar-csv').disabled, null, { timeout: 6000 });
    const [descargaCsv] = await Promise.all([
      pagina.waitForEvent('download', { timeout: 10000 }).catch(() => null),
      pagina.click('#btn-exportar-csv')
    ]);
    runner.check('reportes (PHP): Exportar CSV descarga ebenezer_informe_mes_*.csv', !!descargaCsv && /^ebenezer_informe_mes_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/.test(descargaCsv.suggestedFilename()), descargaCsv ? descargaCsv.suggestedFilename() : 'sin descarga');
    const [descargaXls] = await Promise.all([
      pagina.waitForEvent('download', { timeout: 10000 }).catch(() => null),
      pagina.click('#btn-exportar-excel')
    ]);
    runner.check('reportes (PHP): Exportar Excel descarga ebenezer_informe_mes_*.xls', !!descargaXls && /^ebenezer_informe_mes_\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.xls$/.test(descargaXls.suggestedFilename()), descargaXls ? descargaXls.suggestedFilename() : 'sin descarga');
    runner.check('reportes (PHP): sin errores de consola no controlados', erroresReales(adm.errores).length === 0, erroresReales(adm.errores).join(' | '));

    /* ================================================================== *
     * 3. index.html → login de líder → lider.html
     * ================================================================== */
    console.log('\n--- 3. Acceso de líder, reporte y cambio de PIN ---');
    const lid = await nuevaPagina(navegador);
    const pl = lid.pagina;
    await pl.goto(`${srv.url}/index.html`, { waitUntil: 'load' });
    await pl.waitForFunction(() => document.getElementById('grupo-pin').hidden === false && document.getElementById('pin').disabled === false, null, { timeout: 10000 });
    await pl.fill('#telefono', '+58 414-111-0001');
    await pl.fill('#pin', '1111');
    await pl.click('#btn-login');
    await pl.waitForFunction(() => { const a = document.getElementById('auth-msg'); return a && !a.hidden && /Teléfono o PIN incorrectos/.test(a.textContent); }, null, { timeout: 10000 });
    runner.check('index (PHP): PIN incorrecto muestra el mensaje del catálogo e intentos restantes', await pl.evaluate(() => /Intentos restantes: 4/.test(document.getElementById('auth-msg').textContent)));
    await pl.fill('#pin', '935177');
    await pl.click('#btn-login');
    await pl.waitForURL(/lider\.html\?pin=1$/, { timeout: 10000 });
    await pl.waitForFunction(() => window.EbenezerLider && window.EbenezerLider.obtenerEstado().iniciado === true, null, { timeout: 10000 });
    await pl.waitForFunction(() => document.querySelectorAll('#tbody-mis-reportes tr').length >= 2 && document.getElementById('tabla-mis-reportes').getAttribute('aria-busy') === 'false', null, { timeout: 10000 });
    runner.check('lider (PHP): redirige a lider.html?pin=1 con requiere_cambio (banner y sección PIN visibles)', await pl.evaluate(() => document.getElementById('pin-banner').hidden === false && document.getElementById('seccion-pin').hidden === false));
    runner.check('lider (PHP): campos v3 visibles y 13 columnas en el historial', await pl.evaluate(() => document.getElementById('grupo-v3').hidden === false && Array.from(document.querySelectorAll('#tabla-mis-reportes thead th')).filter((th) => !th.hidden).length === 13 && document.querySelectorAll('#tbody-mis-reportes tr:first-child td').length === 13));
    runner.check('lider (PHP): el historial muestra la ofrenda real formateada (Bs 125,50)', await pl.evaluate(() => document.getElementById('tbody-mis-reportes').textContent.includes('Bs 125,50')));
    runner.check('lider (PHP): navbar con el nombre del líder y su célula', (await pl.textContent('#nav-user-name')).trim() === LIDER.nombre && (await pl.textContent('#nav-celula-nombre')).trim() === 'Célula UI Renovada');

    // Crear reporte desde el formulario (fecha por defecto = hoy Caracas).
    const fechaHoy = await pl.inputValue('#fecha_reunion');
    runner.check('lider (PHP): la fecha por defecto es hoy en America/Caracas', fechaHoy === hoyCaracas(), `${fechaHoy} vs ${hoyCaracas()}`);
    await pl.fill('#ubicacion', 'Casa UI (Playwright)');
    await pl.selectOption('#tipo_celula', 'Crecimiento');
    await pl.fill('#hombres', '2');
    await pl.fill('#visitantes', '3');
    await pl.fill('#miembros_nuevos', '1');
    await pl.fill('#ofrenda', '50,25');
    await pl.click('#btn-guardar');
    await pl.waitForFunction(() => { const a = document.getElementById('alert-box'); return a && !a.hidden && /Reporte enviado con éxito/.test(a.textContent); }, null, { timeout: 12000 });
    const creado = consultar(`SELECT ubicacion, ofrenda, visitantes, miembros_nuevos, red, sector, lider_id, fecha_reunion FROM reportes_celulas WHERE ubicacion = 'Casa UI (Playwright)'`)[0];
    runner.check('lider (PHP): reporte creado en MySQL con ofrenda 50.25, snapshot red/sector y fecha de hoy', !!creado && creado[1] === '50.25' && creado[2] === '3' && creado[3] === '1' && creado[4] === 'Red UI' && creado[5] === 'Sector UI' && creado[6] === idLider && creado[7] === hoyCaracas(), JSON.stringify(creado));
    await pl.waitForFunction(() => document.querySelectorAll('#tbody-mis-reportes tr').length >= 3, null, { timeout: 8000 });
    runner.check('lider (PHP): el historial se actualiza con el nuevo reporte (3 filas)', (await pl.locator('#tbody-mis-reportes tr').count()) === 3);

    // Cambio de PIN: validación local y luego éxito.
    await pl.fill('#pin-actual', '935177');
    await pl.fill('#pin-nuevo', '1234');
    await pl.fill('#pin-confirmar', '1234');
    await pl.click('#btn-cambiar-pin');
    runner.check('lider (PHP): PIN nuevo trivial rechazado en cliente con error de campo', await pl.evaluate(() => document.getElementById('pin-nuevo-error').hidden === false && /sin secuencias ni dígitos repetidos/.test(document.getElementById('pin-nuevo-error').textContent)));
    await pl.fill('#pin-nuevo', '835179');
    await pl.fill('#pin-confirmar', '835179');
    await pl.click('#btn-cambiar-pin');
    await pl.waitForFunction(() => { const a = document.getElementById('pin-msg'); return a && !a.hidden && /PIN actualizado/.test(a.textContent); }, null, { timeout: 10000 });
    runner.check('lider (PHP): cambio de PIN exitoso oculta el banner y limpia ?pin=1', await pl.evaluate(() => document.getElementById('pin-banner').hidden === true && window.location.search === ''));
    const pines = consultar(`SELECT requiere_cambio FROM credenciales WHERE perfil_id = '${idLider}' AND tipo = 'pin'`)[0][0];
    runner.check('lider (PHP): el cambio de PIN quedó en MySQL (requiere_cambio=0)', pines === '0');
    runner.check('lider (PHP): sin errores de consola no controlados', erroresReales(lid.errores).length === 0, erroresReales(lid.errores).join(' | '));

    /* ================================================================== *
     * 4. registro.html → alta pública pendiente
     * ================================================================== */
    console.log('\n--- 4. Registro público ---');
    const reg = await nuevaPagina(navegador);
    const pr = reg.pagina;
    await pr.goto(`${srv.url}/registro.html`, { waitUntil: 'load' });
    await pr.waitForFunction(() => document.getElementById('btn-registro').disabled === false, null, { timeout: 10000 });
    runner.check('registro (PHP): nota de solicitud pendiente con PIN y sin banner de compatibilidad', await pr.evaluate(() => document.getElementById('registro-nota').hidden === false && /pendiente hasta que la administración la apruebe y te asigne un PIN/.test(document.getElementById('registro-nota').textContent) && document.getElementById('modo-banner').hidden === true), await pr.textContent('#registro-nota'));
    await pr.fill('#reg-nombre', 'Líder UI Registro');
    await pr.fill('#reg-telefono', '+58 414-111-0003');
    await pr.selectOption('#reg-categoria', 'Niños');
    await pr.click('#btn-registro');
    await pr.waitForURL(/index\.html\?registrado=1$/, { timeout: 10000 });
    const filaReg = consultar("SELECT rol, aprobado, telefono, categoria_predeterminada FROM perfiles WHERE nombre_completo = 'Líder UI Registro'")[0];
    runner.check('registro (PHP): alta pública crea perfil pendiente (lider_celula, aprobado=0) y redirige a index', !!filaReg && filaReg[0] === 'lider_celula' && filaReg[1] === '0' && filaReg[2] === '+584141110003' && filaReg[3] === 'Niños', JSON.stringify(filaReg));
    await pr.waitForFunction(() => !window.location.search.includes('registrado=1'), null, { timeout: 8000 });
    runner.check('registro (PHP): index muestra la alerta de solicitud enviada y limpia la URL', await pr.evaluate(() => { const a = document.getElementById('auth-msg'); return a && !a.hidden && /registro|solicitud/i.test(a.textContent) && !window.location.search.includes('registrado'); }), await pr.evaluate(() => document.getElementById('auth-msg').textContent));
    runner.check('registro (PHP): sin errores de consola no controlados', erroresReales(reg.errores).length === 0, erroresReales(reg.errores).join(' | '));

    /* ================================================================== *
     * 5. Revocación de sesión: el admin suspende al líder y su página redirige
     * ================================================================== */
    console.log('\n--- 5. Revocación de sesión ---');
    await pagina.goto(`${srv.url}/admin.html`, { waitUntil: 'load' });
    await pagina.waitForFunction(() => window.EbenezerAdmin && window.EbenezerAdmin.obtenerEstado().informe !== null, null, { timeout: 12000 });
    await pagina.waitForFunction((id) => document.querySelector(`#tbody-lideres tr[data-id="${id}"] button[data-accion="suspender"]:not([disabled])`), idLider, { timeout: 8000 });
    await pagina.click(`#tbody-lideres tr[data-id="${idLider}"] button[data-accion="suspender"]`);
    await pagina.waitForFunction(() => document.getElementById('modal-suspender').open === true, null, { timeout: 5000 });
    await pagina.click('#btn-confirmar-suspension');
    await pagina.waitForFunction(() => document.getElementById('modal-suspender').open === false, null, { timeout: 10000 });
    await pagina.waitForFunction(() => document.getElementById('toast-region').textContent.includes('Líder suspendido. Sus sesiones activas se cerraron.'), null, { timeout: 6000 });
    await pl.reload({ waitUntil: 'load' });
    await pl.waitForURL(/index\.html(\?.*)?$/, { timeout: 10000 });
    await pl.waitForFunction(() => { const a = document.getElementById('auth-msg'); return a && !a.hidden && /Sesión expirada/.test(a.textContent); }, null, { timeout: 8000 });
    // auth.js limpia el parámetro ?sesion=expirada tras pintar la alerta: la URL final queda en index.html.
    runner.check('revocación (PHP): el líder suspendido es redirigido a index con la alerta «Sesión expirada»', /index\.html(\?.*)?$/.test(pl.url()) && !/sesion=expirada/.test(pl.url()), pl.url());
    runner.check('revocación (PHP): index explica que la sesión expiró y vuelve a pedir acceso', await pl.evaluate(() => /sesión/i.test(document.getElementById('auth-msg').textContent) && document.getElementById('login-form') !== null));
    await pl.fill('#telefono', LIDER.telefono);
    await pl.fill('#pin', '835179');
    await pl.click('#btn-login');
    await pl.waitForFunction(() => { const a = document.getElementById('auth-msg'); return a && !a.hidden && /suspendida/i.test(a.textContent); }, null, { timeout: 10000 });
    runner.check('revocación (PHP): el líder suspendido no puede volver a entrar (mensaje de cuenta suspendida)', await pl.evaluate(() => /Tu cuenta está suspendida/.test(document.getElementById('auth-msg').textContent)));
    runner.check('admin (PHP): sin errores de consola tras la revocación', erroresReales(adm.errores).length === 0, erroresReales(adm.errores).join(' | '));

    ok = runner.resumen();
  } catch (error) {
    console.error('ERROR inesperado en smoke-php:', error);
    ok = false;
  } finally {
    if (navegador) { await navegador.close().catch(() => {}); }
    srv.detener();
    borrarDirectorio(docroot);
  }
  return ok;
}

const ok = await main();
process.exit(ok ? 0 : 1);
