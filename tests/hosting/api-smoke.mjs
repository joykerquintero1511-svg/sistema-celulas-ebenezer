#!/usr/bin/env node
/* ============================================================================
 * tests/hosting/api-smoke.mjs — Pruebas reales de la API PHP contra MariaDB
 * ----------------------------------------------------------------------------
 * Prepara una base desechable (ebenezer_hosting_api) con tests/hosting/setup-api.php,
 * levanta `php -S` sobre una copia temporal de dist/hosting y recorre todas las
 * acciones del contrato: capacidades, logins, rate limit, registro, reportes,
 * cambio de PIN, administración, auditoría, CSRF/Origin, 404/405, inyección.
 *
 * Nunca usa datos personales reales ni toca ebenezer_celulas o Supabase.
 * Uso: node tests/hosting/api-smoke.mjs
 * ========================================================================== */
import path from 'node:path';
import {
  RAIZ, ENV, BASE_API, mysql as mysqlBase, consultar as consultarBase, reiniciarBase, crearCopiaPaquete, borrarDirectorio,
  iniciarServidorPhp, buscarPuerto, ClienteHttp, crearRunner, ejecutar, hoyCaracas
} from './helpers.mjs';

const ADMIN = { email: 'admin.principal@ejemplo.test', password: 'ClaveAdmin_2026!' };
const ADMIN2 = { email: 'admin.bloqueo@ejemplo.test', password: 'ClaveBloqueo_2026!' };

/** Atajos: todas las consultas SQL de esta prueba van contra la base desechable. */
const mysql = (sql) => mysqlBase(sql, BASE_API);
const consultar = (sql) => consultarBase(sql, BASE_API);

const runner = crearRunner('API PHP · contrato completo (acciones, permisos, rate limit, validaciones)');

function construirBase() {
  reiniciarBase(BASE_API);
  const docroot = crearCopiaPaquete('api');
  const setup = ejecutar(ENV.PHP, [path.join(RAIZ, 'tests', 'hosting', 'setup-api.php')], {
    env: {
      EB_DOCROOT: docroot,
      EB_DB_HOST: ENV.DB_HOST,
      EB_DB_PORT: ENV.DB_PORT,
      EB_DB_NAME: BASE_API,
      EB_DB_USER: ENV.DB_USER,
      EB_DB_PASS: ENV.DB_PASS,
      EB_ADMIN_EMAIL: ADMIN.email,
      EB_ADMIN_PASS: ADMIN.password,
      EB_ADMIN2_EMAIL: ADMIN2.email,
      EB_ADMIN2_PASS: ADMIN2.password
    }
  });
  if (setup.status !== 0) {
    throw new Error(`setup-api.php falló: ${setup.stderr}\n${setup.stdout}`);
  }
  return docroot;
}

async function principal() {
  const docroot = construirBase();
  const puerto = await buscarPuerto(8092);
  const srv = await iniciarServidorPhp(docroot, puerto);
  const nuevo = async () => {
    const c = new ClienteHttp(srv.url);
    await c.iniciar();
    return c;
  };
  let ok = false;
  try {
    /* ================================================================== *
     * A. Núcleo HTTP, capacidades, CSRF y guardias
     * ================================================================== */
    console.log('\n--- A. Núcleo HTTP, capacidades, CSRF y guardias ---');
    const anon = await nuevo();
    let r = await anon.api('capacidades');
    const cap = r.json || {};
    runner.check('capacidades: 200, modo seguro, schema_version 3 y flags true', r.status === 200 && cap.ok === true && cap.modo === 'seguro' && cap.schema_version === 3 && cap.instalado === true && cap.reportes_ampliados === true && cap.red_sector === true && cap.moneda === 'Bs' && cap.inicio_semana === 'lunes' && cap.zona_horaria === 'America/Caracas');
    runner.check('capacidades: csrf_token de 64 hex', /^[0-9a-f]{64}$/.test(cap.csrf_token || ''));
    runner.check('cabeceras JSON: Content-Type, Cache-Control no-store, nosniff y sin CORS', (r.headers.get('content-type') || '').startsWith('application/json') && (r.headers.get('cache-control') || '').includes('no-store') && r.headers.get('x-content-type-options') === 'nosniff' && r.headers.get('access-control-allow-origin') === null);
    r = await anon.api('capacidades');
    runner.check('capacidades: no rota el token CSRF de una sesión existente', r.json.csrf_token === cap.csrf_token);
    const cookieSesion = anon.cookies.get('EBENEZERSESSID') || '';
    runner.check('cookie de sesión PHP emitida (HttpOnly/SameSite no legibles por JS)', cookieSesion.length > 10);

    r = await anon.api('accion_que_no_existe');
    runner.check('acción desconocida → 404 NO_ENCONTRADO con mensaje «Recurso no encontrado.»', r.status === 404 && r.json && r.json.ok === false && r.json.error === 'NO_ENCONTRADO' && r.json.mensaje === 'Recurso no encontrado.');
    r = await anon.api('login_lider', { metodo: 'GET' });
    runner.check('método incorrecto (GET login_lider) → 405 NO_PERMITIDO', r.status === 405 && r.json && r.json.error === 'NO_PERMITIDO');
    r = await anon.api('perfiles', { metodo: 'POST', json: {} });
    runner.check('método incorrecto (POST perfiles) → 405 NO_PERMITIDO', r.status === 405 && r.json && r.json.error === 'NO_PERMITIDO');
    r = await anon.api('login_lider', { metodo: 'OPTIONS' });
    runner.check('OPTIONS → 405 NO_PERMITIDO (sin CORS)', r.status === 405 && r.headers.get('access-control-allow-origin') === null);

    const sinCsrf = await nuevo();
    r = await sinCsrf.api('login_lider', { json: { telefono: '+584125550001', pin: '2580' }, csrf: false });
    runner.check('POST sin CSRF → 403 NO_AUTORIZADO', r.status === 403 && r.json && r.json.error === 'NO_AUTORIZADO' && r.json.mensaje === 'No tienes autorización para esta acción.');
    r = await anon.api('login_lider', { json: { telefono: '+584125550001', pin: '2580' }, headers: { Origin: 'https://malicioso.example' } });
    runner.check('POST con Origin ajeno → 403 NO_AUTORIZADO', r.status === 403 && r.json && r.json.error === 'NO_AUTORIZADO');
    r = await anon.api('login_lider', { json: { telefono: 'abc', pin: '12' }, headers: { Origin: srv.url } });
    runner.check('POST con Origin propio → pasa CSRF (responde VALIDACION, no 403)', r.status === 200 && r.json && r.json.error === 'VALIDACION', JSON.stringify(r.json));
    r = await anon.pedir('/api/index.php?accion=login_lider', { metodo: 'POST', headers: { 'Content-Type': 'text/plain', 'X-CSRF-Token': anon.csrf }, body: '{"telefono":"x"}' });
    runner.check('POST con Content-Type no JSON → 400 VALIDACION «Solicitud inválida.»', r.status === 400 && r.json && r.json.error === 'VALIDACION' && r.json.mensaje === 'Solicitud inválida.');
    r = await anon.pedir('/api/index.php?accion=login_lider', { metodo: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': anon.csrf }, body: '[1,2,3]' });
    runner.check('POST con JSON que no es objeto → 400 VALIDACION', r.status === 400 && r.json && r.json.error === 'VALIDACION');
    r = await anon.pedir('/api/index.php?accion=login_lider', { metodo: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': anon.csrf }, body: '{roto' });
    runner.check('POST con JSON mal formado → 400 VALIDACION', r.status === 400 && r.json && r.json.error === 'VALIDACION');

    r = await anon.pedir('/api/lib/db.php');
    runner.check('acceso directo a api/lib/db.php → 404 y cuerpo vacío (guardia PHP)', r.status === 404 && r.texto === '', `status=${r.status} len=${r.texto.length}`);
    r = await anon.pedir('/api/lib/config.php');
    runner.check('acceso directo a api/lib/config.php → 404 y cuerpo vacío', r.status === 404 && r.texto === '');
    r = await anon.pedir('/config/config.php');
    runner.check('config/config.php servido directamente no imprime nada', r.texto === '', `len=${r.texto.length}`);

    /* ================================================================== *
     * B. Registro público y validaciones
     * ================================================================== */
    console.log('\n--- B. Registro público ---');
    let intentosRegistro = 0;
    const registrar = async (cliente, cuerpo) => {
      intentosRegistro += 1;
      return cliente.api('registro', { json: cuerpo });
    };
    r = await registrar(anon, {});
    runner.check('registro vacío → VALIDACION con los tres campos', r.status === 200 && r.json && r.json.error === 'VALIDACION' && r.json.campos && r.json.campos.nombre_completo === 'Debe tener entre 3 y 120 caracteres.' && r.json.campos.telefono === 'Debe ser un teléfono de 7 a 15 dígitos.' && r.json.campos.categoria_predeterminada === 'Categoría no válida.', JSON.stringify(r.json));
    r = await registrar(anon, { nombre_completo: 'Líder Alfa Sintético', telefono: '+58 412-555-0001', categoria_predeterminada: 'Adultos' });
    const idA = r.json && r.json.id;
    runner.check('registro válido → {ok:true,id} UUID v4', r.status === 200 && r.json && r.json.ok === true && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(idA || ''), JSON.stringify(r.json));
    const filaA = consultar(`SELECT nombre_completo, rol, aprobado, suspendido_en, red, sector FROM perfiles WHERE id = '${idA}'`)[0];
    runner.check('el perfil registrado queda pendiente (aprobado=0, rol lider_celula) y sin credencial', JSON.stringify(filaA) === JSON.stringify(['Líder Alfa Sintético', 'lider_celula', '0', 'NULL', 'NULL', 'NULL']) && consultar(`SELECT COUNT(*) FROM credenciales WHERE perfil_id = '${idA}'`)[0][0] === '0', JSON.stringify(filaA));
    r = await registrar(anon, { nombre_completo: 'Líder Alfa Duplicado', telefono: '+584125550001', categoria_predeterminada: 'Adultos' });
    runner.check('teléfono repetido (normalizado) → TELEFONO_REGISTRADO', r.status === 200 && r.json && r.json.error === 'TELEFONO_REGISTRADO');
    const antesSinCsrf = consultar('SELECT COUNT(*) FROM intentos_registro')[0][0];
    r = await sinCsrf.api('registro', { json: { nombre_completo: 'Sin CSRF', telefono: '+584125550099', categoria_predeterminada: 'Adultos' }, csrf: false });
    runner.check('registro sin CSRF → 403 y no consume intento por IP', r.status === 403 && consultar('SELECT COUNT(*) FROM intentos_registro')[0][0] === antesSinCsrf);
    r = await registrar(anon, { nombre_completo: 'Líder Beta Sintético', telefono: '+584125550002', categoria_predeterminada: 'Jóvenes' });
    const idB = r.json.id;
    r = await registrar(anon, { nombre_completo: 'Líder Gamma Sintético', telefono: '+584125550003', categoria_predeterminada: 'Niños' });
    const idC = r.json.id;
    r = await registrar(anon, { nombre_completo: 'Líder Delta Sintético', telefono: '+584125550004', categoria_predeterminada: 'Adultos' });
    const idD = r.json.id;
    runner.check('se registran los líderes B, C y D como pendientes (6 perfiles: 2 admin + 4 líderes)', [idB, idC, idD].every((x) => /^[0-9a-f-]{36}$/.test(x || '')) && consultar('SELECT COUNT(*) FROM perfiles')[0][0] === '6' && consultar(`SELECT COUNT(*) FROM perfiles WHERE id IN ('${idB}','${idC}','${idD}') AND aprobado = 0 AND rol = 'lider_celula'`)[0][0] === '3');
    const ipHash = consultar('SELECT ip_hash FROM intentos_registro LIMIT 1')[0][0];
    runner.check('intentos_registro guarda SHA-256 de IP|sal (64 hex), nunca la IP en claro', /^[0-9a-f]{64}$/.test(ipHash) && !ipHash.includes('127.0.0.1'));

    /* ================================================================== *
     * C. Login de administración y bloqueo por intentos
     * ================================================================== */
    console.log('\n--- C. Login de administración y rate limit ---');
    const bloq = await nuevo();
    r = await bloq.api('login_admin', { json: { email: 'no.existe@ejemplo.test', password: 'loquesea' } });
    runner.check('login_admin con correo inexistente → AUTH_INVALIDA genérico + intentos_restantes', r.json && r.json.error === 'AUTH_INVALIDA' && r.json.intentos_restantes === 4 && r.json.mensaje === 'Correo electrónico o contraseña incorrectos.');
    r = await bloq.api('login_admin', { json: { email: 'no-es-correo', password: '' } });
    runner.check('login_admin con formato inválido → VALIDACION admin-email/admin-password', r.json && r.json.error === 'VALIDACION' && r.json.campos['admin-email'] === 'Ingresa un correo electrónico válido.' && r.json.campos['admin-password'] === 'Ingresa tu contraseña.');
    const restantesEsperados = [4, 3, 2, 1];
    let bloqueoOk = true;
    for (let i = 0; i < 4; i += 1) {
      r = await bloq.api('login_admin', { json: { email: ADMIN2.email, password: 'Incorrecta_1' } });
      if (!(r.json && r.json.error === 'AUTH_INVALIDA' && r.json.intentos_restantes === restantesEsperados[i])) { bloqueoOk = false; }
    }
    runner.check('login_admin: 4 fallos → AUTH_INVALIDA con intentos_restantes 4,3,2,1', bloqueoOk);
    r = await bloq.api('login_admin', { json: { email: ADMIN2.email, password: 'Incorrecta_5' } });
    runner.check('login_admin: 5.º fallo → CUENTA_BLOQUEADA con bloqueado_hasta ISO e intentos_restantes 0', r.json && r.json.error === 'CUENTA_BLOQUEADA' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/.test(r.json.bloqueado_hasta || '') && r.json.intentos_restantes === 0, JSON.stringify(r.json));
    const credBloq = consultar(`SELECT intentos_fallidos, bloqueado_hasta FROM credenciales WHERE perfil_id = (SELECT id FROM perfiles WHERE email = '${ADMIN2.email}') AND tipo = 'password'`)[0];
    runner.check('tras el bloqueo: contador a 0 y bloqueado_hasta en BD (UTC)', credBloq[0] === '0' && credBloq[1] !== 'NULL', JSON.stringify(credBloq));
    r = await bloq.api('login_admin', { json: { email: ADMIN2.email, password: ADMIN2.password } });
    runner.check('login_admin con contraseña correcta durante el bloqueo → CUENTA_BLOQUEADA', r.json && r.json.error === 'CUENTA_BLOQUEADA' && r.json.intentos_restantes === 0);

    const admin = await nuevo();
    r = await admin.api('login_admin', { json: { email: ADMIN.email, password: 'OtraIncorrecta' } });
    runner.check('login_admin fallo (admin principal) → AUTH_INVALIDA intentos_restantes 4', r.json.error === 'AUTH_INVALIDA' && r.json.intentos_restantes === 4);
    const csrfPrevio = admin.csrf;
    r = await admin.api('login_admin', { json: { email: ADMIN.email.toUpperCase(), password: ADMIN.password } });
    runner.check('login_admin correcto (correo en mayúsculas) → ok, perfil admin, expira_en y csrf rotado', r.json && r.json.ok === true && r.json.perfil && r.json.perfil.rol === 'admin' && r.json.perfil.email === ADMIN.email && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/.test(r.json.expira_en || '') && /^[0-9a-f]{64}$/.test(r.json.csrf_token || '') && r.json.csrf_token !== csrfPrevio);
    runner.check('el perfil público no expone sesion_version, hash ni contadores', r.json.perfil && !('sesion_version' in r.json.perfil) && !('hash' in r.json.perfil) && !('intentos_fallidos' in r.json.perfil) && r.json.perfil.aprobado === true && r.json.perfil.suspendido_en === null);
    const idAdmin1 = r.json.perfil.id;
    r = await admin.api('login_admin', { json: { email: ADMIN.email, password: ADMIN.password } });
    runner.check('login_admin posterior a un login correcto reinicia el contador', r.json.ok === true && consultar(`SELECT intentos_fallidos FROM credenciales WHERE perfil_id = '${idAdmin1}' AND tipo = 'password'`)[0][0] === '0');
    r = await admin.api('sesion', { parametros: { tipo: 'admin' } });
    runner.check('sesion?tipo=admin → ok, tipo admin, perfil y csrf_token', r.json && r.json.ok === true && r.json.tipo === 'admin' && r.json.perfil.id === idAdmin1 && /^[0-9a-f]{64}$/.test(r.json.csrf_token || ''));
    r = await admin.api('sesion');
    runner.check('sesion sin tipo → prefiere admin', r.json && r.json.ok === true && r.json.tipo === 'admin');
    r = await admin.api('sesion', { parametros: { tipo: 'lider' } });
    runner.check('sesion?tipo=lider sin slot líder → ok:false SESION_INVALIDA con csrf_token', r.json && r.json.ok === false && r.json.error === 'SESION_INVALIDA' && /^[0-9a-f]{64}$/.test(r.json.csrf_token || ''));
    r = await admin.api('sesion', { parametros: { tipo: 'otro' } });
    runner.check('sesion?tipo inválido → VALIDACION', r.json && r.json.error === 'VALIDACION');
    r = await admin.api('perfiles');
    runner.check('perfiles (admin) → 6 perfiles ordenados (aprobado ASC, nombre ASC)', r.json && r.json.ok === true && Array.isArray(r.json.perfiles) && r.json.perfiles.length === 6 && r.json.perfiles[0].aprobado === false && r.json.perfiles[5].aprobado === true && r.json.perfiles.filter((p) => p.rol === 'admin').length === 2);

    /* ================================================================== *
     * D. Login de líder, estados y aprobación
     * ================================================================== */
    console.log('\n--- D. Login de líder, estados y aprobación ---');
    const liderA = await nuevo();
    r = await liderA.api('login_lider', { json: { telefono: '+58 412 555 0001', pin: '2580' } });
    runner.check('login_lider sin credencial PIN → CREDENCIALES_INVALIDAS (no revela el estado)', r.json && r.json.error === 'CREDENCIALES_INVALIDAS' && r.json.intentos_restantes === 4);
    r = await liderA.api('login_lider', { json: { telefono: 'abc', pin: '12' } });
    runner.check('login_lider con formato inválido → VALIDACION telefono/pin con mensajes de api.js', r.json && r.json.error === 'VALIDACION' && r.json.campos.telefono === 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).' && r.json.campos.pin === 'El PIN debe tener entre 4 y 8 dígitos.');
    r = await admin.api('admin_aprobar', { json: { id: idA, pin: '1234' } });
    runner.check('admin_aprobar con PIN secuencial → PIN_INVALIDO', r.json && r.json.error === 'PIN_INVALIDO' && r.json.mensaje === 'El PIN debe tener entre 4 y 8 dígitos, sin secuencias ni dígitos repetidos.');
    r = await admin.api('admin_aprobar', { json: { id: idA, pin: '4444' } });
    runner.check('admin_aprobar con PIN repetido → PIN_INVALIDO', r.json && r.json.error === 'PIN_INVALIDO');
    r = await admin.api('admin_aprobar', { json: { id: idA, pin: '2580' } });
    runner.check('admin_aprobar válido → ok', r.json && r.json.ok === true);
    const trasAprobar = consultar(`SELECT aprobado, suspendido_en, sesion_version FROM perfiles WHERE id = '${idA}'`)[0];
    const credA = consultar(`SELECT requiere_cambio, intentos_fallidos FROM credenciales WHERE perfil_id = '${idA}' AND tipo = 'pin'`)[0];
    runner.check('aprobar: perfil activo, sin suspensión, sesion_version+1 y PIN con requiere_cambio=1', trasAprobar[0] === '1' && trasAprobar[1] === 'NULL' && trasAprobar[2] === '2' && credA[0] === '1' && credA[1] === '0', `${JSON.stringify(trasAprobar)} ${JSON.stringify(credA)}`);
    r = await admin.api('admin_aprobar', { json: { id: idAdmin1, pin: '2580' } });
    runner.check('admin_aprobar sobre un perfil admin → NO_PERMITIDO', r.json && r.json.error === 'NO_PERMITIDO' && r.json.mensaje === 'Esta acción no está permitida.');
    r = await admin.api('admin_aprobar', { json: { id: '99999999-9999-4999-8999-999999999999', pin: '2580' } });
    runner.check('admin_aprobar sobre perfil inexistente → NO_ENCONTRADO', r.json && r.json.error === 'NO_ENCONTRADO');
    r = await liderA.api('login_lider', { json: { telefono: '+584125550001', pin: '2581' } });
    runner.check('login_lider con PIN incorrecto → CREDENCIALES_INVALIDAS intentos_restantes 4', r.json && r.json.error === 'CREDENCIALES_INVALIDAS' && r.json.intentos_restantes === 4);
    const csrfLiderPrevio = liderA.csrf;
    r = await liderA.api('login_lider', { json: { telefono: '+584125550001', pin: '2580' } });
    runner.check('login_lider correcto → ok, perfil, requiere_cambio=true, expira_en, csrf rotado', r.json && r.json.ok === true && r.json.perfil.id === idA && r.json.perfil.aprobado === true && r.json.requiere_cambio === true && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/.test(r.json.expira_en || '') && r.json.csrf_token !== csrfLiderPrevio, JSON.stringify(r.json));
    r = await liderA.api('sesion', { parametros: { tipo: 'lider' } });
    runner.check('sesion?tipo=lider → ok, requiere_cambio=true', r.json && r.json.ok === true && r.json.tipo === 'lider' && r.json.requiere_cambio === true && r.json.perfil.id === idA);

    // PENDIENTE_APROBACION: PIN correcto con perfil pendiente (estado heredado simulado por SQL).
    await admin.api('admin_aprobar', { json: { id: idB, pin: '2581' } });
    mysql(`UPDATE perfiles SET aprobado = 0, suspendido_en = NULL WHERE id = '${idB}'`);
    const liderB = await nuevo();
    r = await liderB.api('login_lider', { json: { telefono: '+584125550002', pin: '2581' } });
    runner.check('PIN correcto con perfil pendiente → PENDIENTE_APROBACION', r.json && r.json.error === 'PENDIENTE_APROBACION' && r.json.mensaje === 'Tu solicitud aún está pendiente de aprobación por la administración.');
    r = await liderB.api('login_lider', { json: { telefono: '+584125550002', pin: '9999' } });
    runner.check('PIN incorrecto con perfil pendiente → CREDENCIALES_INVALIDAS (no revela el estado)', r.json && r.json.error === 'CREDENCIALES_INVALIDAS');
    r = await liderB.api('login_lider', { json: { telefono: '+584125550002', pin: '2581' } });
    runner.check('PIN correcto con perfil suspendido → CUENTA_SUSPENDIDA', await (async () => {
      mysql(`UPDATE perfiles SET aprobado = 0, suspendido_en = '2026-01-01 00:00:00' WHERE id = '${idB}'`);
      const x = await liderB.api('login_lider', { json: { telefono: '+584125550002', pin: '2581' } });
      return x.json && x.json.error === 'CUENTA_SUSPENDIDA' && x.json.mensaje === 'Tu cuenta está suspendida. Contacta a la administración.';
    })());
    r = await admin.api('admin_aprobar', { json: { id: idB, pin: '2582' } });
    runner.check('re-aprobar (reactivar) con PIN nuevo → ok y limpia suspendido_en', r.json.ok === true && consultar(`SELECT aprobado, suspendido_en FROM perfiles WHERE id = '${idB}'`)[0].join('|') === '1|NULL');
    r = await liderB.api('login_lider', { json: { telefono: '+584125550002', pin: '2581' } });
    runner.check('tras reactivar, el PIN anterior ya no vale', r.json && r.json.error === 'CREDENCIALES_INVALIDAS');

    // Bloqueo de líder (perfil C).
    await admin.api('admin_aprobar', { json: { id: idC, pin: '2583' } });
    const bloqLider = await nuevo();
    let bloqueoLiderOk = true;
    for (let i = 0; i < 4; i += 1) {
      r = await bloqLider.api('login_lider', { json: { telefono: '+584125550003', pin: String(4000 + i) } });
      if (!(r.json && r.json.error === 'CREDENCIALES_INVALIDAS' && r.json.intentos_restantes === restantesEsperados[i])) { bloqueoLiderOk = false; }
    }
    runner.check('login_lider: 4 fallos → CREDENCIALES_INVALIDAS con intentos_restantes 4,3,2,1', bloqueoLiderOk);
    r = await bloqLider.api('login_lider', { json: { telefono: '+584125550003', pin: '4009' } });
    runner.check('login_lider: 5.º fallo → CUENTA_BLOQUEADA con bloqueado_hasta', r.json && r.json.error === 'CUENTA_BLOQUEADA' && /^\d{4}-\d{2}-\d{2}T/.test(r.json.bloqueado_hasta || '') && r.json.intentos_restantes === 0);
    r = await bloqLider.api('login_lider', { json: { telefono: '+584125550003', pin: '2583' } });
    runner.check('login_lider con PIN correcto durante el bloqueo → CUENTA_BLOQUEADA', r.json && r.json.error === 'CUENTA_BLOQUEADA');

    /* ================================================================== *
     * E. Reportes del líder
     * ================================================================== */
    console.log('\n--- E. Reportes del líder ---');
    r = await admin.api('perfil_actualizar', { json: { id: idA, cambios: { red: 'Red Centro', sector: 'Sector Centro', anfitrion: 'Familia Alfa', nombre_celula: 'Célula Alfa' } } });
    runner.check('perfil_actualizar (admin) metadata del líder A → ok', r.json && r.json.ok === true);
    const hoy = hoyCaracas();
    const ayer = hoyCaracas(-1);
    const anteayer = hoyCaracas(-2);
    const manana = hoyCaracas(1);
    const baseReporte = { fecha_reunion: anteayer, categoria_celula: 'Adultos', tipo_celula: 'Oración', ubicacion: 'Casa Alfa (prueba)', hombres: 3, mujeres: 4, jovenes: 2, jovencitas: 1, ninos: 1 };
    const validaciones = [
      ['cuerpo vacío', {}, ['fecha_reunion', 'categoria_celula', 'tipo_celula', 'ubicacion', 'asistencia']],
      ['fecha inexistente', Object.assign({}, baseReporte, { fecha_reunion: '2020-02-30' }), ['fecha_reunion']],
      ['fecha futura', Object.assign({}, baseReporte, { fecha_reunion: manana }), ['fecha_reunion']],
      ['fecha anterior a 2020', Object.assign({}, baseReporte, { fecha_reunion: '2019-12-31' }), ['fecha_reunion']],
      ['categoría inválida', Object.assign({}, baseReporte, { categoria_celula: 'Otros' }), ['categoria_celula']],
      ['tipo inválido', Object.assign({}, baseReporte, { tipo_celula: 'Otro' }), ['tipo_celula']],
      ['ubicación vacía', Object.assign({}, baseReporte, { ubicacion: '   ' }), ['ubicacion']],
      ['ubicación > 200', Object.assign({}, baseReporte, { ubicacion: 'x'.repeat(201) }), ['ubicacion']],
      ['observaciones > 1000', Object.assign({}, baseReporte, { observaciones: 'y'.repeat(1001) }), ['observaciones']],
      ['hombres negativo', Object.assign({}, baseReporte, { hombres: -1 }), ['hombres']],
      ['mujeres > 10000', Object.assign({}, baseReporte, { mujeres: 10001 }), ['mujeres']],
      ['sin asistentes', Object.assign({}, baseReporte, { hombres: 0, mujeres: 0, jovenes: 0, jovencitas: 0, ninos: 0 }), ['asistencia']],
      ['visitantes > 100000', Object.assign({}, baseReporte, { visitantes: 100001 }), ['visitantes']],
      ['miembros_nuevos negativo', Object.assign({}, baseReporte, { miembros_nuevos: -1 }), ['miembros_nuevos']],
      ['ofrenda con 3 decimales', Object.assign({}, baseReporte, { ofrenda: '12.345' }), ['ofrenda']],
      ['ofrenda no numérica', Object.assign({}, baseReporte, { ofrenda: '1e5' }), ['ofrenda']],
      ['ofrenda fuera de rango', Object.assign({}, baseReporte, { ofrenda: '1000000000' }), ['ofrenda']]
    ];
    let validacionesOk = true;
    const detalleValidacion = [];
    for (const [nombre, cuerpo, esperados] of validaciones) {
      r = await liderA.api('reporte_crear', { json: cuerpo });
      const campos = (r.json && r.json.campos) || {};
      const cumple = r.json && r.json.error === 'VALIDACION' && r.json.mensaje === 'Revisa los campos marcados.' && esperados.every((k) => typeof campos[k] === 'string' && campos[k] !== '');
      if (!cumple) {
        validacionesOk = false;
        detalleValidacion.push(`${nombre}: ${JSON.stringify(campos)}`);
      }
    }
    runner.check(`reporte_crear: ${validaciones.length} casos inválidos → VALIDACION con el campo y mensaje esperados`, validacionesOk, detalleValidacion.join(' | '));
    r = await liderA.api('reporte_crear', { json: Object.assign({}, baseReporte, { fecha_reunion: '2020-02-30' }) });
    runner.check('mensaje de fecha inválida: «Selecciona una fecha válida.»', r.json.campos.fecha_reunion === 'Selecciona una fecha válida.');
    r = await liderA.api('reporte_crear', { json: Object.assign({}, baseReporte, { fecha_reunion: manana }) });
    runner.check('mensaje de fecha futura: «La fecha no puede ser futura.»', r.json.campos.fecha_reunion === 'La fecha no puede ser futura.');
    r = await liderA.api('reporte_crear', { json: Object.assign({}, baseReporte, { fecha_reunion: '2019-12-31' }) });
    runner.check('mensaje de fecha antigua: «La fecha no puede ser anterior al 01/01/2020.»', r.json.campos.fecha_reunion === 'La fecha no puede ser anterior al 01/01/2020.');
    runner.check('ningún reporte se insertó con datos inválidos', consultar('SELECT COUNT(*) FROM reportes_celulas')[0][0] === '0');

    r = await liderA.api('reporte_crear', { json: Object.assign({}, baseReporte, { observaciones: '  Reunión de prueba  ', visitantes: 2, miembros_nuevos: 1, ofrenda: '125,5', red: 'Red Hackeada', sector: 'Sector Hackeado' }) });
    const idR1 = r.json && r.json.id;
    runner.check('reporte_crear válido → ok:true e id entero', r.status === 200 && r.json && r.json.ok === true && Number.isInteger(idR1) && idR1 > 0, JSON.stringify(r.json));
    const filaR1 = consultar(`SELECT lider_id, fecha_reunion, ubicacion, hombres, mujeres, jovenes, jovencitas, ninos, observaciones, visitantes, miembros_nuevos, ofrenda, red, sector, created_at FROM reportes_celulas WHERE id = ${idR1}`)[0];
    runner.check('reporte guardado: ofrenda "125,5" → 125.50; observaciones con trim; red/sector del perfil (no del cliente)', filaR1[11] === '125.50' && filaR1[8] === 'Reunión de prueba' && filaR1[12] === 'Red Centro' && filaR1[13] === 'Sector Centro' && filaR1[0] === idA, JSON.stringify(filaR1));
    runner.check('reporte guardado: segmentos y campos ampliados con sus tipos', filaR1[2] === 'Casa Alfa (prueba)' && filaR1[3] === '3' && filaR1[4] === '4' && filaR1[5] === '2' && filaR1[6] === '1' && filaR1[7] === '1' && filaR1[9] === '2' && filaR1[10] === '1', JSON.stringify(filaR1));
    runner.check('created_at del reporte en UTC (cercano a ahora)', Math.abs(new Date(filaR1[14].replace(' ', 'T') + 'Z').getTime() - Date.now()) < 120000, filaR1[14]);
    r = await liderA.api('reporte_crear', { json: Object.assign({}, baseReporte, { red: 'Otra', sector: 'Otro' }) });
    runner.check('reporte duplicado (mismo líder y fecha) → REPORTE_DUPLICADO', r.json && r.json.error === 'REPORTE_DUPLICADO' && r.json.mensaje === 'Ya enviaste un reporte para esa fecha.');
    r = await liderA.api('reporte_crear', { json: { fecha_reunion: ayer, categoria_celula: 'Jóvenes', tipo_celula: 'Crecimiento', ubicacion: 'Salón Alfa', mujeres: 5, miembros_nuevos: 0 } });
    const idR2 = r.json && r.json.id;
    runner.check('segundo reporte (ayer, sin ofrenda/visitantes, miembros_nuevos=0) → ok', r.json && r.json.ok === true && idR2 !== idR1);
    const filaR2 = consultar(`SELECT ofrenda, visitantes, miembros_nuevos, observaciones, hombres FROM reportes_celulas WHERE id = ${idR2}`)[0];
    runner.check('no informado queda NULL y el 0 informado se conserva', filaR2[0] === 'NULL' && filaR2[1] === 'NULL' && filaR2[2] === '0' && filaR2[3] === 'NULL' && filaR2[4] === '0', JSON.stringify(filaR2));

    r = await liderA.api('mis_reportes');
    const lista = (r.json && r.json.reportes) || [];
    runner.check('mis_reportes → 2 reportes ordenados por fecha descendente', r.json && r.json.ok === true && lista.length === 2 && lista[0].id === idR2 && lista[1].id === idR1);
    runner.check('mis_reportes: forma del reporte (id número, ofrenda número|null, created_at ISO UTC, sin campos internos)', lista[1].id === idR1 && lista[1].ofrenda === 125.5 && lista[0].ofrenda === null && lista[1].visitantes === 2 && lista[0].miembros_nuevos === 0 && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+00:00$/.test(lista[1].created_at) && !('lider_id_hash' in lista[1]) && !('created_at_local' in lista[1]));
    runner.check('mis_reportes: instantánea red/sector y campos completos', lista[1].red === 'Red Centro' && lista[1].sector === 'Sector Centro' && lista[1].fecha_reunion === anteayer && lista[1].categoria_celula === 'Adultos' && lista[1].tipo_celula === 'Oración' && lista[1].observaciones === 'Reunión de prueba');
    const busquedas = [
      ['casa', 1], ['SALÓN', 1], ['crecimiento', 1], ['Oración', 1], ['reunión de prueba', 1],
      [anteayer.split('-').reverse().join('/'), 1], [ayer.split('-').reverse().join('/'), 1],
      ['zzz', 0], ['%', 0], ['_', 0], ["' OR '1'='1", 0]
    ];
    let busquedasOk = true;
    const detalleBusquedas = [];
    for (const [q, esperado] of busquedas) {
      r = await liderA.api('mis_reportes', { parametros: { busqueda: q } });
      const n = r.json && Array.isArray(r.json.reportes) ? r.json.reportes.length : -1;
      if (n !== esperado) { busquedasOk = false; detalleBusquedas.push(`${q}→${n}`); }
    }
    runner.check('mis_reportes: búsqueda literal sin comodines (texto, acentos/mayúsculas, fecha DD/MM/YYYY, inyección)', busquedasOk, detalleBusquedas.join(' '));
    r = await liderA.api('mis_reportes', { parametros: { limite: 1 } });
    runner.check('mis_reportes: limite=1 respeta el máximo', r.json.reportes.length === 1);
    r = await liderA.api('mis_reportes', { parametros: { limite: 0 } });
    runner.check('mis_reportes: limite no válido → 20 por defecto', r.json.reportes.length === 2);
    r = await liderA.api('mis_reportes', { parametros: { limite: 1000 } });
    runner.check('mis_reportes: limite se acota a 100', r.json.reportes.length === 2);
    r = await admin.api('reportes');
    runner.check('reportes (admin) → todos los reportes con campos v3', r.json && r.json.ok === true && r.json.reportes.length === 2 && r.json.reportes[1].ofrenda === 125.5 && r.json.reportes[1].red === 'Red Centro');

    // Permisos: el slot líder no sirve para acciones de administración.
    r = await liderA.api('perfiles');
    runner.check('líder en perfiles → 403 NO_AUTORIZADO', r.status === 403 && r.json && r.json.error === 'NO_AUTORIZADO');
    r = await liderA.api('reportes');
    runner.check('líder en reportes (admin) → 403 NO_AUTORIZADO', r.status === 403 && r.json && r.json.error === 'NO_AUTORIZADO');
    r = await liderA.api('admin_suspender', { json: { id: idA } });
    runner.check('líder en admin_suspender → 403 NO_AUTORIZADO', r.status === 403 && r.json && r.json.error === 'NO_AUTORIZADO');
    r = await liderA.api('perfil_actualizar', { json: { id: idA, cambios: { nombre_celula: 'Hackeo' } } });
    runner.check('líder en perfil_actualizar → 403 NO_AUTORIZADO y sin cambios', r.status === 403 && consultar(`SELECT nombre_celula FROM perfiles WHERE id = '${idA}'`)[0][0] === 'Célula Alfa');
    r = await admin.api('mis_reportes');
    runner.check('admin sin slot líder en mis_reportes → SESION_INVALIDA', r.json && r.json.error === 'SESION_INVALIDA');
    r = await anon.api('reporte_crear', { json: baseReporte });
    runner.check('anónimo en reporte_crear → SESION_INVALIDA', r.json && r.json.error === 'SESION_INVALIDA');
    r = await anon.api('mis_reportes');
    runner.check('anónimo en mis_reportes → SESION_INVALIDA', r.json && r.json.error === 'SESION_INVALIDA');

    /* ================================================================== *
     * F. Cambio de PIN
     * ================================================================== */
    console.log('\n--- F. Cambio de PIN ---');
    const liderA2 = await nuevo();
    r = await liderA2.api('login_lider', { json: { telefono: '+584125550001', pin: '2580' } });
    runner.check('segunda sesión del líder A (otro cliente) → ok', r.json && r.json.ok === true && r.json.requiere_cambio === true);
    r = await liderA.api('cambiar_pin', { json: { pin_actual: '2581', pin_nuevo: '3691' } });
    runner.check('cambiar_pin con PIN actual incorrecto → CREDENCIALES_INVALIDAS intentos_restantes 4', r.json && r.json.error === 'CREDENCIALES_INVALIDAS' && r.json.intentos_restantes === 4 && r.json.mensaje === 'Teléfono o PIN incorrectos.');
    r = await liderA.api('cambiar_pin', { json: { pin_actual: '2580', pin_nuevo: '12345' } });
    runner.check('cambiar_pin con PIN nuevo secuencial → PIN_INVALIDO sin consumir intento', r.json && r.json.error === 'PIN_INVALIDO' && consultar(`SELECT intentos_fallidos FROM credenciales WHERE perfil_id = '${idA}' AND tipo = 'pin'`)[0][0] === '1');
    r = await liderA.api('cambiar_pin', { json: { pin_actual: '2580', pin_nuevo: '2580' } });
    runner.check('cambiar_pin con PIN nuevo igual al actual → PIN_INVALIDO con mensaje contextual', r.json && r.json.error === 'PIN_INVALIDO' && r.json.mensaje === 'El PIN nuevo debe ser distinto del actual.');
    const versionAntes = consultar(`SELECT sesion_version FROM perfiles WHERE id = '${idA}'`)[0][0];
    r = await liderA.api('cambiar_pin', { json: { pin_actual: '2580', pin_nuevo: '3691' } });
    runner.check('cambiar_pin válido → ok', r.json && r.json.ok === true);
    const versionDespues = consultar(`SELECT sesion_version FROM perfiles WHERE id = '${idA}'`)[0][0];
    const credDespues = consultar(`SELECT requiere_cambio, intentos_fallidos, bloqueado_hasta FROM credenciales WHERE perfil_id = '${idA}' AND tipo = 'pin'`)[0];
    runner.check('cambiar_pin: requiere_cambio=0, intentos a 0 y sesion_version+1', credDespues[0] === '0' && credDespues[1] === '0' && credDespues[2] === 'NULL' && Number(versionDespues) === Number(versionAntes) + 1, `${JSON.stringify(credDespues)} ${versionAntes}→${versionDespues}`);
    r = await liderA.api('mis_reportes');
    runner.check('la sesión actual sigue válida tras cambiar el PIN', r.json && r.json.ok === true && r.json.reportes.length === 2);
    r = await liderA2.api('mis_reportes');
    runner.check('la otra sesión del mismo perfil queda revocada → SESION_INVALIDA', r.json && r.json.error === 'SESION_INVALIDA');
    r = await liderA2.api('reporte_crear', { json: Object.assign({}, baseReporte, { fecha_reunion: hoy, ubicacion: 'Otra' }) });
    runner.check('la sesión revocada tampoco puede crear reportes → SESION_INVALIDA', r.json && r.json.error === 'SESION_INVALIDA');
    const liderA3 = await nuevo();
    r = await liderA3.api('login_lider', { json: { telefono: '+584125550001', pin: '2580' } });
    runner.check('el PIN anterior deja de funcionar tras el cambio', r.json && r.json.error === 'CREDENCIALES_INVALIDAS');
    r = await liderA3.api('login_lider', { json: { telefono: '+584125550001', pin: '3691' } });
    runner.check('login_lider con el PIN nuevo → ok y requiere_cambio=false', r.json && r.json.ok === true && r.json.requiere_cambio === false);

    /* ================================================================== *
     * G. Administración de perfiles y auditoría
     * ================================================================== */
    console.log('\n--- G. Administración de perfiles y auditoría ---');
    r = await admin.api('perfil_actualizar', { json: { id: idA, cambios: {} } });
    runner.check('perfil_actualizar sin cambios → VALIDACION campos {}', r.json && r.json.error === 'VALIDACION' && JSON.stringify(r.json.campos) === '{}');
    r = await admin.api('perfil_actualizar', { json: { id: idA, cambios: { nombre_completo: 'ab' } } });
    runner.check('perfil_actualizar nombre corto → VALIDACION nombre_completo', r.json && r.json.error === 'VALIDACION' && r.json.campos.nombre_completo === 'El nombre debe tener entre 3 y 120 caracteres.');
    r = await admin.api('perfil_actualizar', { json: { id: idA, cambios: { telefono: 'abc' } } });
    runner.check('perfil_actualizar teléfono inválido → VALIDACION telefono', r.json && r.json.error === 'VALIDACION' && r.json.campos.telefono === 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).');
    r = await admin.api('perfil_actualizar', { json: { id: idA, cambios: { rol: 'superadmin' } } });
    runner.check('perfil_actualizar rol inválido → VALIDACION rol', r.json && r.json.error === 'VALIDACION' && r.json.campos.rol === 'Selecciona un rol.');
    r = await admin.api('perfil_actualizar', { json: { id: idA, cambios: { red: 'x'.repeat(101), sector: 'y'.repeat(101), anfitrion: 'z'.repeat(151), nombre_celula: 'c'.repeat(121) } } });
    runner.check('perfil_actualizar longitudes máximas → VALIDACION en red, sector, anfitrion, nombre_celula', r.json && r.json.error === 'VALIDACION' && r.json.campos.red === 'El campo no puede superar los 100 caracteres.' && r.json.campos.sector === 'El campo no puede superar los 100 caracteres.' && r.json.campos.anfitrion === 'El anfitrión no puede superar los 150 caracteres.' && r.json.campos.nombre_celula === 'El nombre de la célula no puede superar los 120 caracteres.');
    r = await admin.api('perfil_actualizar', { json: { id: idA, cambios: { desconocido: 'x' } } });
    runner.check('perfil_actualizar solo con claves desconocidas → VALIDACION campos {}', r.json && r.json.error === 'VALIDACION' && JSON.stringify(r.json.campos) === '{}');
    r = await admin.api('perfil_actualizar', { json: { id: '99999999-9999-4999-8999-999999999999', cambios: { nombre_celula: 'X' } } });
    runner.check('perfil_actualizar perfil inexistente → NO_ENCONTRADO', r.json && r.json.error === 'NO_ENCONTRADO' && r.json.mensaje === 'El perfil ya no existe.');
    r = await admin.api('perfil_actualizar', { json: { id: '', cambios: { nombre_celula: 'X' } } });
    runner.check('perfil_actualizar id vacío → NO_ENCONTRADO', r.json && r.json.error === 'NO_ENCONTRADO');
    r = await admin.api('perfil_actualizar', { json: { id: idD, cambios: { telefono: '+584125550001' } } });
    runner.check('perfil_actualizar teléfono duplicado → VALIDACION campos.telefono', r.json && r.json.error === 'VALIDACION' && r.json.campos.telefono === 'Este número de teléfono ya está registrado en otro perfil.');
    r = await admin.api('perfil_actualizar', { json: { id: idD, cambios: { nombre_completo: 'Líder Delta Renombrado <script>alert(1)</script>', email: 'hack@ejemplo.test', aprobado: true, suspendido_en: '2026-01-01 00:00:00', sesion_version: 999, id: idAdmin1 } } });
    const filaD = consultar(`SELECT nombre_completo, email, aprobado, suspendido_en, sesion_version FROM perfiles WHERE id = '${idD}'`)[0];
    runner.check('perfil_actualizar ignora email/aprobado/suspendido_en/sesion_version/id (lista blanca)', r.json && r.json.ok === true && filaD[1] === 'NULL' && filaD[2] === '0' && filaD[3] === 'NULL' && filaD[4] === '1', JSON.stringify(filaD));
    runner.check('perfil_actualizar guarda el nombre literal (el escape es responsabilidad de la UI)', filaD[0] === 'Líder Delta Renombrado <script>alert(1)</script>');
    r = await admin.api('perfil_actualizar', { json: { id: idD, cambios: { rol: 'lider_red' } } });
    runner.check('perfil_actualizar rol lider_red sobre perfil pendiente → ok', r.json && r.json.ok === true && consultar(`SELECT rol FROM perfiles WHERE id = '${idD}'`)[0][0] === 'lider_red');
    r = await admin.api('perfil_actualizar', { json: { id: idD, cambios: { rol: 'lider_celula' } } });
    runner.check('perfil_actualizar devuelve el rol a lider_celula → ok', r.json && r.json.ok === true && consultar(`SELECT rol FROM perfiles WHERE id = '${idD}'`)[0][0] === 'lider_celula');

    // Último administrador activo: se desactiva temporalmente al segundo admin por SQL.
    mysql(`UPDATE perfiles SET aprobado = 0 WHERE email = '${ADMIN2.email}'`);
    r = await admin.api('perfil_actualizar', { json: { id: idAdmin1, cambios: { rol: 'lider_celula' } } });
    runner.check('degradar al último administrador activo → ULTIMO_ADMIN', r.json && r.json.error === 'ULTIMO_ADMIN' && r.json.mensaje === 'No se puede desactivar al último administrador activo.' && consultar(`SELECT rol FROM perfiles WHERE id = '${idAdmin1}'`)[0][0] === 'admin');
    mysql(`UPDATE perfiles SET aprobado = 1 WHERE email = '${ADMIN2.email}'`);

    r = await admin.api('admin_suspender', { json: { id: idAdmin1 } });
    runner.check('admin_suspender sobre sí mismo → NO_PERMITIDO', r.json && r.json.error === 'NO_PERMITIDO');
    r = await admin.api('admin_restablecer_pin', { json: { id: idAdmin1, pin: '2580' } });
    runner.check('admin_restablecer_pin sobre un admin → NO_PERMITIDO', r.json && r.json.error === 'NO_PERMITIDO');
    r = await admin.api('admin_restablecer_pin', { json: { id: idA, pin: '1234' } });
    runner.check('admin_restablecer_pin con PIN trivial → PIN_INVALIDO', r.json && r.json.error === 'PIN_INVALIDO');
    r = await admin.api('admin_restablecer_pin', { json: { id: idA, pin: '2581' } });
    runner.check('admin_restablecer_pin válido → ok', r.json && r.json.ok === true);
    r = await liderA3.api('mis_reportes');
    runner.check('restablecer PIN revoca las sesiones activas del líder → SESION_INVALIDA', r.json && r.json.error === 'SESION_INVALIDA');
    r = await liderA3.api('login_lider', { json: { telefono: '+584125550001', pin: '3691' } });
    runner.check('tras restablecer, el PIN anterior no vale', r.json && r.json.error === 'CREDENCIALES_INVALIDAS');
    r = await liderA3.api('login_lider', { json: { telefono: '+584125550001', pin: '2581' } });
    runner.check('tras restablecer, el PIN nuevo entra con requiere_cambio=true', r.json && r.json.ok === true && r.json.requiere_cambio === true);

    r = await admin.api('admin_suspender', { json: { id: idA } });
    runner.check('admin_suspender líder → ok', r.json && r.json.ok === true);
    const suspendido = consultar(`SELECT aprobado, suspendido_en, sesion_version FROM perfiles WHERE id = '${idA}'`)[0];
    const credSusp = consultar(`SELECT COUNT(*) FROM credenciales WHERE perfil_id = '${idA}' AND tipo = 'pin'`)[0][0];
    runner.check('suspender: aprobado=0, suspendido_en fijado, sesion_version+1 y PIN conservado', suspendido[0] === '0' && suspendido[1] !== 'NULL' && credSusp === '1', JSON.stringify(suspendido));
    r = await liderA3.api('mis_reportes');
    runner.check('la sesión del líder suspendido deja de valer en la siguiente petición → SESION_INVALIDA', r.json && r.json.error === 'SESION_INVALIDA');
    r = await liderA3.api('login_lider', { json: { telefono: '+584125550001', pin: '2581' } });
    runner.check('login de líder suspendido con PIN correcto → CUENTA_SUSPENDIDA', r.json && r.json.error === 'CUENTA_SUSPENDIDA');
    r = await admin.api('admin_suspender', { json: { id: idD } });
    runner.check('admin_suspender segundo líder (D) → ok', r.json && r.json.ok === true);
    r = await admin.api('admin_aprobar', { json: { id: idA, pin: '3692' } });
    runner.check('reactivar líder A con PIN nuevo → ok', r.json && r.json.ok === true);
    r = await liderA3.api('login_lider', { json: { telefono: '+584125550001', pin: '3692' } });
    runner.check('líder reactivado entra con el PIN nuevo', r.json && r.json.ok === true && r.json.requiere_cambio === true);

    // Auditoría: sin secretos.
    const acciones = consultar("SELECT accion, COUNT(*) FROM auditoria WHERE accion <> 'instalacion' GROUP BY accion ORDER BY accion");
    const mapaAcciones = Object.fromEntries(acciones.map(([a, n]) => [a, Number(n)]));
    runner.check('auditoría: hay filas de perfil_actualizar, admin_aprobar, admin_suspender y admin_restablecer_pin', ['perfil_actualizar', 'admin_aprobar', 'admin_suspender', 'admin_restablecer_pin'].every((a) => mapaAcciones[a] > 0), JSON.stringify(mapaAcciones));
    const detalles = consultar('SELECT COALESCE(detalle, \'\') FROM auditoria').map((f) => f[0]).join(' ');
    runner.check('auditoría: los detalles no contienen PIN, contraseñas ni hashes', !/2580|2581|2582|2583|3691|3692|ClaveAdmin|ClaveBloqueo|\$2y\$/.test(detalles), detalles.slice(0, 200));
    const detalleUpd = consultar("SELECT detalle FROM auditoria WHERE accion = 'perfil_actualizar' ORDER BY id DESC LIMIT 1")[0][0];
    runner.check('auditoría perfil_actualizar registra solo nombres de campo', /^\{"campos":\[/.test(detalleUpd), detalleUpd);
    const actor = consultar("SELECT actor_id, actor_rol FROM auditoria WHERE accion = 'admin_suspender' ORDER BY id DESC LIMIT 1")[0];
    runner.check('auditoría registra actor y rol del slot admin', actor[0] === idAdmin1 && actor[1] === 'admin', JSON.stringify(actor));

    /* ================================================================== *
     * H. Logout
     * ================================================================== */
    console.log('\n--- H. Logout ---');
    r = await liderA3.api('logout', { json: { tipo: 'lider' } });
    runner.check('logout tipo=lider → ok', r.json && r.json.ok === true);
    r = await liderA3.api('mis_reportes');
    runner.check('tras logout de líder, mis_reportes → SESION_INVALIDA', r.json && r.json.error === 'SESION_INVALIDA');
    r = await admin.api('logout', { json: { tipo: 'admin' } });
    runner.check('logout tipo=admin → ok con csrf_token vigente', r.json && r.json.ok === true && /^[0-9a-f]{64}$/.test(r.json.csrf_token || ''));
    r = await admin.api('perfiles');
    runner.check('tras logout de admin, perfiles → 403 NO_AUTORIZADO', r.status === 403 && r.json && r.json.error === 'NO_AUTORIZADO');
    r = await admin.api('logout', { json: { tipo: 'admin' } });
    runner.check('logout de admin repetido → ok (idempotente)', r.json && r.json.ok === true);
    r = await admin.api('logout', { json: { tipo: 'invalido' } });
    runner.check('logout con tipo inválido → VALIDACION', r.json && r.json.error === 'VALIDACION');
    r = await admin.api('logout', { json: {} });
    runner.check('logout sin tipo → ok y destruye la sesión (cookie eliminada)', r.json && r.json.ok === true && !admin.cookies.has('EBENEZERSESSID'));
    r = await anon.api('logout', { json: {} });
    runner.check('logout sin tipo es idempotente (otro cliente) → ok', r.json && r.json.ok === true);

    /* ================================================================== *
     * I. Rate limit del registro público (30 / 10 min por IP)
     * ================================================================== */
    console.log('\n--- I. Rate limit del registro público ---');
    // Cliente nuevo: el anterior destruyó su sesión al hacer logout sin tipo.
    const reg = await nuevo();
    const usados = intentosRegistro;
    let permitidosOk = true;
    for (let i = usados; i < 30; i += 1) {
      r = await registrar(reg, {});
      if (!(r.status === 200 && r.json && r.json.error === 'VALIDACION')) { permitidosOk = false; break; }
    }
    runner.check(`registro: los intentos ${usados + 1}..30 no se bloquean`, permitidosOk);
    r = await registrar(reg, {});
    runner.check('registro: intento 31 en 10 min → HTTP 429 DEMASIADAS_SOLICITUDES', r.status === 429 && r.json && r.json.error === 'DEMASIADAS_SOLICITUDES' && r.json.mensaje === 'Demasiadas solicitudes en poco tiempo. Intenta más tarde.');
    r = await registrar(reg, { nombre_completo: 'Líder Tardío Sintético', telefono: '+584125550077', categoria_predeterminada: 'Adultos' });
    runner.check('registro: incluso un cuerpo válido recibe 429 al superar el límite', r.status === 429 && r.json.error === 'DEMASIADAS_SOLICITUDES');
    runner.check('rate limit: los 32 intentos (30 permitidos + 2 rechazados) quedan contados en la ventana', Number(consultar("SELECT COUNT(*) FROM intentos_registro WHERE creado_en >= UTC_TIMESTAMP() - INTERVAL 10 MINUTE")[0][0]) === 32);

    ok = runner.resumen();
  } catch (error) {
    console.error('ERROR inesperado en api-smoke:', error);
    ok = false;
  } finally {
    srv.detener();
    borrarDirectorio(docroot);
  }
  return ok;
}

const ok = await principal();
process.exit(ok ? 0 : 1);
