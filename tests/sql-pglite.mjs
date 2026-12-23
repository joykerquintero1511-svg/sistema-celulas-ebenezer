// ============================================================================
// tests/sql-pglite.mjs — Validación de las migraciones 001–003 con PGlite
// ============================================================================
// Ejecuta las migraciones reales de supabase/migrations/ sobre una base
// PostgreSQL en memoria (PGlite 0.6.x) con stubs de auth.users, auth.uid() y
// los roles anon/authenticated. NO toca Supabase real ni datos de producción.
//
// Uso: node tests/sql-pglite.mjs   (o npm run sql)
// Si PGlite no está instalado, termina con aviso y código 0 (omitido).
// ============================================================================

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const MIGRACIONES = ['001_esquema_base.sql', '002_seguridad_sesiones.sql', '003_reportes_ampliados.sql'];

let PGlite;
let pgcrypto;
try {
  ({ PGlite } = await import('@electric-sql/pglite'));
  ({ pgcrypto } = await import('@electric-sql/pglite/contrib/pgcrypto'));
} catch (error) {
  console.log('[sql-pglite] OMITIDO: @electric-sql/pglite no está instalado. Ejecuta: npm install');
  process.exit(0);
}

const nuevaBase = () => new PGlite({ extensions: { pgcrypto } });

const leidas = MIGRACIONES.map((nombre) => ({
  nombre,
  sql: readFileSync(path.join(RAIZ, 'supabase', 'migrations', nombre), 'utf8'),
}));

let total = 0;
let ok = 0;
const fallos = [];

function check(nombre, condicion, detalle = '') {
  total += 1;
  if (condicion) {
    ok += 1;
    console.log(`  OK  ${nombre}`);
  } else {
    fallos.push(nombre + (detalle ? ` — ${detalle}` : ''));
    console.log(`FALLO ${nombre}${detalle ? ` — ${detalle}` : ''}`);
  }
}

function igual(nombre, real, esperado) {
  check(nombre, JSON.stringify(real) === JSON.stringify(esperado), `real=${JSON.stringify(real)} esperado=${JSON.stringify(esperado)}`);
}

async function debeFallar(db, sql, nombre, patron) {
  try {
    await db.exec(sql);
    check(nombre, false, 'no lanzó error');
  } catch (error) {
    const texto = String(error && error.message ? error.message : error);
    const coincide = patron ? patron.test(texto) : true;
    check(nombre, coincide, `mensaje=${texto.slice(0, 160)}`);
  }
}

async function comoRol(db, rol, fn) {
  await db.exec(`set role ${rol}`);
  try {
    return await fn();
  } finally {
    await db.exec('reset role');
  }
}

async function una(db, sql, params = []) {
  const res = await db.query(sql, params);
  return res.rows[0];
}

async function prepararEntorno(db) {
  await db.exec(`
    do $$ begin
      if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
      if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
    end $$;
    create schema if not exists auth;
    create table if not exists auth.users (id uuid primary key);
    create or replace function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
}

async function aplicar(db, lista) {
  for (const m of lista) {
    await db.exec(m.sql);
  }
}

// ----------------------------------------------------------------------------
// Escenario A: base NUEVA (sin tablas previas) → 001, 002, 003 y re-aplicación
// ----------------------------------------------------------------------------
const PIN_OK = '274913';
const PIN_NUEVO = '835179';
const adminUid = crypto.randomUUID();
const adminPerfilId = crypto.randomUUID();

console.log('\n=== Escenario A: base nueva + migraciones 001–003 ===');
{
  const db = nuevaBase();
  await prepararEntorno(db);
  await aplicar(db, leidas);

  const caps = (await una(db, 'select public.app_capacidades() as c')).c;
  igual('app_capacidades: modo seguro, schema_version 3, capacidades v3', {
    modo: caps.modo, schema_version: caps.schema_version, reportes_ampliados: caps.reportes_ampliados, red_sector: caps.red_sector, instalado: caps.instalado,
  }, { modo: 'seguro', schema_version: 3, reportes_ampliados: true, red_sector: true, instalado: false });

  const colId = await una(db, `select data_type, identity_generation, column_default from information_schema.columns
    where table_schema='public' and table_name='reportes_celulas' and column_name='id'`);
  check('reportes_celulas.id es bigint identity en base nueva', colId.data_type === 'bigint' && colId.identity_generation !== null, JSON.stringify(colId));

  const colLider = await una(db, `select data_type from information_schema.columns
    where table_schema='public' and table_name='reportes_celulas' and column_name='lider_id'`);
  check('reportes_celulas.lider_id es uuid', colLider.data_type === 'uuid');

  // Re-aplicación idempotente
  let reaplicado = true;
  try {
    await aplicar(db, leidas);
  } catch (error) {
    reaplicado = false;
    console.log('   error al re-aplicar:', error.message);
  }
  check('re-aplicar 001–003 es idempotente', reaplicado);

  // --- Datos de prueba (como propietario) ---
  const lider1 = crypto.randomUUID();
  const lider2 = crypto.randomUUID();
  const lider3 = crypto.randomUUID();
  await db.exec(`insert into auth.users (id) values ('${adminUid}')`);
  await db.exec(`
    insert into public.perfiles (id, nombre_completo, rol, nombre_celula, categoria_predeterminada, aprobado, telefono, red, sector, anfitrion) values
      ('${adminPerfilId}', 'Administración Prueba', 'admin', null, null, true, null, null, null, null),
      ('${lider1}', 'Líder Uno', 'lider_celula', 'Célula Alfa', 'Adultos', true, '+584121110001', 'Red Norte', 'Sector Este', 'Familia Pérez'),
      ('${lider2}', 'Líder Dos', 'lider_celula', null, 'Jóvenes', false, '+584121110002', null, null, null),
      ('${lider3}', 'Líder Tres', 'lider_celula', 'Célula Gamma', 'Niños', true, '+584121110003', null, null, null);
    update public.perfiles set auth_user_id = '${adminUid}' where id = '${adminPerfilId}';
    insert into public.app_credenciales (perfil_id, pin_hash, requiere_cambio)
      values ('${lider1}', crypt('${PIN_OK}', gen_salt('bf', 4)), true),
             ('${lider2}', crypt('${PIN_OK}', gen_salt('bf', 4)), true);
    update public.app_credenciales set requiere_cambio = false where perfil_id = '${lider1}';
  `);
  // Trigger de último admin: desactivar al único admin activo debe fallar con EB001
  await debeFallar(db, `update public.perfiles set aprobado = false where id = '${adminPerfilId}'`, 'trigger EB001 protege al último admin', /ULTIMO_ADMIN/);

  // --- Rol anon ---
  await comoRol(db, 'anon', async () => {
    const capsAnon = (await una(db, 'select public.app_capacidades() as c')).c;
    check('anon puede invocar app_capacidades', capsAnon.modo === 'seguro');
    await debeFallar(db, 'select * from public.perfiles', 'anon no puede leer perfiles', /permission denied/i);
    await debeFallar(db, 'select * from public.reportes_celulas', 'anon no puede leer reportes', /permission denied/i);
    await debeFallar(db, 'select * from public.app_credenciales', 'anon no puede leer credenciales', /permission denied/i);
    await debeFallar(db, `select public.app_admin_suspender_lider('${lider1}')`, 'anon no puede ejecutar RPC de administración', /permission denied/i);
    await debeFallar(db, `select public.app_pin_valido('2580')`, 'anon no puede ejecutar funciones internas', /permission denied/i);
  });

  // --- Login de líder (anon) ---
  let token = null;
  await comoRol(db, 'anon', async () => {
    let res = (await una(db, `select public.app_login_lider('+58 412-111-0001', '${PIN_OK}') as r`)).r;
    check('login líder con teléfono normalizado y PIN correcto', res.ok === true && typeof res.token === 'string' && res.token.length === 64, JSON.stringify(res));
    token = res.token;
    igual('login devuelve perfil público v3 sin pin_hash', {
      red: res.perfil.red, sector: res.perfil.sector, anfitrion: res.perfil.anfitrion, tieneHash: 'pin_hash' in res.perfil,
    }, { red: 'Red Norte', sector: 'Sector Este', anfitrion: 'Familia Pérez', tieneHash: false });

    res = (await una(db, `select public.app_login_lider('+584121110001', '000000') as r`)).r;
    check('PIN incorrecto → CREDENCIALES_INVALIDAS con intentos_restantes', res.ok === false && res.error === 'CREDENCIALES_INVALIDAS' && res.intentos_restantes === 4, JSON.stringify(res));
    for (let i = 0; i < 3; i += 1) {
      res = (await una(db, `select public.app_login_lider('+584121110001', '000000') as r`)).r;
    }
    check('4.º fallo aún no bloquea (intentos_restantes=1)', res.error === 'CREDENCIALES_INVALIDAS' && res.intentos_restantes === 1, JSON.stringify(res));
    res = (await una(db, `select public.app_login_lider('+584121110001', '000000') as r`)).r;
    check('5.º fallo → CUENTA_BLOQUEADA', res.ok === false && res.error === 'CUENTA_BLOQUEADA' && res.intentos_restantes === 0 && !!res.bloqueado_hasta, JSON.stringify(res));
    res = (await una(db, `select public.app_login_lider('+584121110001', '${PIN_OK}') as r`)).r;
    check('durante el bloqueo ni el PIN correcto entra', res.ok === false && res.error === 'CUENTA_BLOQUEADA', JSON.stringify(res));
    res = (await una(db, `select public.app_login_lider('+584121110003', '${PIN_OK}') as r`)).r;
    check('teléfono sin credencial → CREDENCIALES_INVALIDAS (no revela existencia)', res.ok === false && res.error === 'CREDENCIALES_INVALIDAS' && res.intentos_restantes === undefined, JSON.stringify(res));
    res = (await una(db, `select public.app_login_lider('+584121110002', '${PIN_OK}') as r`)).r;
    check('perfil pendiente con PIN correcto → PENDIENTE_APROBACION', res.ok === false && res.error === 'PENDIENTE_APROBACION', JSON.stringify(res));
  });
  {
    const ses = await una(db, 'select token_hash, revocada_en, expira_en > now() + interval \'11 hours\' as vigente from public.app_sesiones order by creada_en desc limit 1');
    check('sesión guarda solo hash SHA-256 (no el token) y dura ~12 h', ses.token_hash === crypto.createHash('sha256').update(token).digest('hex') && ses.token_hash !== token && ses.revocada_en === null && ses.vigente === true, JSON.stringify(ses));
  }
  // El bloqueo se simula expirado para continuar
  await db.exec(`update public.app_credenciales set bloqueado_hasta = now() - interval '1 minute' where perfil_id = '${lider1}'`);
  await comoRol(db, 'anon', async () => {
    const res = (await una(db, `select public.app_login_lider('+584121110001', '${PIN_OK}') as r`)).r;
    check('tras expirar el bloqueo, login correcto reinicia el contador', res.ok === true && typeof res.token === 'string', JSON.stringify(res).slice(0, 120));
    token = res.token;
  });
  if (!token) {
    // garantizar continuidad de la batería aunque el login previo falle
    await comoRol(db, 'anon', async () => {
      token = (await una(db, `select public.app_login_lider('+584121110001', '${PIN_OK}') as r`)).r.token;
    });
  }

  // --- Crear reportes (anon + token) ---
  let reporteId = null;
  await comoRol(db, 'anon', async () => {
    const crear = (fecha, extra = '') => una(db, `select public.app_reporte_crear(
      $1, $2::date, 'Adultos', 'Oración', 'Casa de Familia Pérez', 3, 4, 2, 1, 0,
      'Se oró por la familia', 2, 1, 125.50${extra}) as r`, [token, fecha]);
    let res = (await crear('2026-12-20')).r;
    check('crear reporte v3 con ubicación y campos ampliados', res.ok === true && typeof res.id === 'number', JSON.stringify(res));
    reporteId = res.id;

    res = (await crear('2026-12-20')).r;
    check('reporte duplicado (líder+fecha) → REPORTE_DUPLICADO', res.ok === false && res.error === 'REPORTE_DUPLICADO', JSON.stringify(res));
    res = (await crear('2999-01-01')).r;
    check('fecha futura → VALIDACION con campo fecha_reunion', res.ok === false && res.error === 'VALIDACION' && !!res.campos.fecha_reunion, JSON.stringify(res));
    res = (await una(db, `select public.app_reporte_crear($1, '2026-12-21'::date, 'Adultos', 'Oración', 'Casa', 0, 0, 0, 0, 0) as r`, [token])).r;
    check('total de asistentes 0 → VALIDACION con campo asistencia', res.ok === false && res.error === 'VALIDACION' && !!res.campos.asistencia, JSON.stringify(res));
    res = (await una(db, `select public.app_reporte_crear($1, '2026-12-21'::date, 'Adultos', 'Oración', '   ', 1, 0, 0, 0, 0) as r`, [token])).r;
    check('ubicación vacía → VALIDACION con campo ubicacion', res.ok === false && res.error === 'VALIDACION' && !!res.campos.ubicacion, JSON.stringify(res));
    res = (await una(db, `select public.app_reporte_crear($1, '2026-12-21'::date, 'Adultos', 'Oración', 'Casa', 1, 0, 0, 0, 0, null, 1, null, -1) as r`, [token])).r;
    check('ofrenda negativa → VALIDACION con campo ofrenda', res.ok === false && res.error === 'VALIDACION' && !!res.campos.ofrenda, JSON.stringify(res));
    res = (await una(db, `select public.app_reporte_crear('token-invalido', '2026-12-21'::date, 'Adultos', 'Oración', 'Casa', 1, 0, 0, 0, 0) as r`)).r;
    check('token inválido → SESION_INVALIDA', res.ok === false && res.error === 'SESION_INVALIDA', JSON.stringify(res));

    // Segundo reporte válido más antiguo para búsqueda y orden
    res = (await una(db, `select public.app_reporte_crear($1, '2026-11-15'::date, 'Jóvenes', 'Crecimiento', 'Parque Central', 0, 2, 5, 3, 0, 'Estudio de Hechos', null, null, null) as r`, [token])).r;
    check('segundo reporte con campos v3 nulos (no informado)', res.ok === true && typeof res.id === 'number', JSON.stringify(res));

    const mis = (await una(db, `select public.app_reportes_mis($1, 20, null) as r`, [token])).r;
    const primero = mis.reportes[0];
    check('app_reportes_mis devuelve 2 reportes ordenados y con claves v3', mis.ok === true && mis.reportes.length === 2 && mis.reportes[0].fecha_reunion === '2026-12-20' && 'visitantes' in primero && 'miembros_nuevos' in primero && 'ofrenda' in primero && 'red' in primero && 'sector' in primero, JSON.stringify(primero));
    const busq = (await una(db, `select public.app_reportes_mis($1, 20, 'parque') as r`, [token])).r;
    check('app_reportes_mis busca literal sin distinguir mayúsculas', busq.ok === true && busq.reportes.length === 1 && busq.reportes[0].ubicacion === 'Parque Central', JSON.stringify(busq.reportes));
    const busqFecha = (await una(db, `select public.app_reportes_mis($1, 20, '20/12/2026') as r`, [token])).r;
    check('app_reportes_mis busca por fecha DD/MM/YYYY', busqFecha.reportes.length === 1 && busqFecha.reportes[0].fecha_reunion === '2026-12-20');

    // Sesión: app_sesion_lider / cerrar sesión
    const sesion = (await una(db, `select public.app_sesion_lider($1) as r`, [token])).r;
    check('app_sesion_lider devuelve perfil vigente', sesion.ok === true && sesion.perfil.id === lider1, JSON.stringify(sesion).slice(0, 160));
  });
  {
    const fila = await una(db, 'select ubicacion, visitantes, miembros_nuevos, ofrenda, red, sector, total_x from (select *, (hombres+mujeres+jovenes+jovencitas+ninos) as total_x from public.reportes_celulas where id = $1) t', [reporteId]);
    igual('reporte persiste ubicación, v3 y copia red/sector del perfil', {
      ubicacion: fila.ubicacion, visitantes: fila.visitantes, miembros_nuevos: fila.miembros_nuevos, ofrenda: Number(fila.ofrenda), red: fila.red, sector: fila.sector, total: fila.total_x,
    }, { ubicacion: 'Casa de Familia Pérez', visitantes: 2, miembros_nuevos: 1, ofrenda: 125.5, red: 'Red Norte', sector: 'Sector Este', total: 10 });
  }

  // --- Cambio de PIN (anon + token) ---
  await comoRol(db, 'anon', async () => {
    let res = (await una(db, `select public.app_cambiar_pin($1, '111111', '${PIN_NUEVO}') as r`, [token])).r;
    check('cambiar PIN con actual incorrecto → CREDENCIALES_INVALIDAS', res.ok === false && res.error === 'CREDENCIALES_INVALIDAS' && res.intentos_restantes === 4, JSON.stringify(res));
    res = (await una(db, `select public.app_cambiar_pin($1, '${PIN_OK}', '1234') as r`, [token])).r;
    check('PIN nuevo trivial/secuencial → PIN_INVALIDO', res.ok === false && res.error === 'PIN_INVALIDO', JSON.stringify(res));
    res = (await una(db, `select public.app_cambiar_pin($1, '${PIN_OK}', '${PIN_OK}') as r`, [token])).r;
    check('PIN nuevo igual al actual → PIN_INVALIDO', res.ok === false && res.error === 'PIN_INVALIDO', JSON.stringify(res));
  });
  // Crear una segunda sesión activa para comprobar que se revoca al cambiar el PIN
  await db.exec(`insert into public.app_sesiones (perfil_id, token_hash, expira_en) values ('${lider1}', encode(digest('otra-sesion', 'sha256'), 'hex'), now() + interval '12 hours')`);
  await comoRol(db, 'anon', async () => {
    const res = (await una(db, `select public.app_cambiar_pin($1, '${PIN_OK}', '${PIN_NUEVO}') as r`, [token])).r;
    check('cambiar PIN válido → ok', res.ok === true, JSON.stringify(res));
  });
  {
    const ses = await una(db, 'select (select count(*) from public.app_sesiones where perfil_id = $1 and token_hash = encode(digest($2, \'sha256\'), \'hex\') and revocada_en is null) as actual, (select count(*) from public.app_sesiones where perfil_id = $1 and revocada_en is null) as activas', [lider1, token]);
    check('cambio de PIN conserva la sesión actual y revoca las demás', Number(ses.actual) === 1 && Number(ses.activas) === 1, JSON.stringify(ses));
  }
  await comoRol(db, 'anon', async () => {
    const loginViejo = (await una(db, `select public.app_login_lider('+584121110001', '${PIN_OK}') as r`)).r;
    check('el PIN anterior ya no sirve', loginViejo.ok === false && loginViejo.error === 'CREDENCIALES_INVALIDAS');
    const loginNuevo = (await una(db, `select public.app_login_lider('+584121110001', '${PIN_NUEVO}') as r`)).r;
    check('el PIN nuevo funciona y requiere_cambio quedó en false', loginNuevo.ok === true && loginNuevo.requiere_cambio === false, JSON.stringify(loginNuevo).slice(0, 140));
  });

  // --- RLS con authenticated ---
  await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
  await comoRol(db, 'authenticated', async () => {
    const p = await una(db, 'select count(*)::int as n from public.perfiles');
    const r = await una(db, 'select count(*)::int as n from public.reportes_celulas');
    check('authenticated sin perfil admin ve 0 perfiles y 0 reportes (RLS)', p.n === 0 && r.n === 0, `perfiles=${p.n} reportes=${r.n}`);
    const esAdmin = (await una(db, 'select public.app_es_admin() as a')).a;
    check('app_es_admin() = false sin perfil enlazado', esAdmin === false);
    await debeFallar(db, 'select * from public.app_credenciales', 'authenticated no puede leer credenciales', /permission denied/i);
  });

  const sesionesAntes = await una(db, `select count(*)::int as n from public.app_sesiones where perfil_id = '${lider1}' and revocada_en is null`);
  await db.exec(`select set_config('request.jwt.claim.sub', '${adminUid}', false)`);
  await comoRol(db, 'authenticated', async () => {
    const esAdmin = (await una(db, 'select public.app_es_admin() as a')).a;
    check('app_es_admin() = true para admin activo enlazado por auth_user_id', esAdmin === true);
    const p = await una(db, 'select count(*)::int as n from public.perfiles');
    const r = await una(db, 'select count(*)::int as n from public.reportes_celulas');
    check('admin autenticado ve todos los perfiles y reportes (RLS)', p.n === 4 && r.n === 2, `perfiles=${p.n} reportes=${r.n}`);

    // Edición de metadatos permitida por columnas
    await db.exec(`update public.perfiles set nombre_celula = 'Célula Beta', red = 'Red Sur' where id = '${lider2}'`);
    const editado = await una(db, `select nombre_celula, red from public.perfiles where id = '${lider2}'`);
    check('admin actualiza metadatos permitidos (nombre_celula, red)', editado.nombre_celula === 'Célula Beta' && editado.red === 'Red Sur', JSON.stringify(editado));
    await debeFallar(db, `update public.perfiles set auth_user_id = gen_random_uuid() where id = '${lider2}'`, 'GRANT por columnas impide cambiar auth_user_id', /permission denied/i);
    await debeFallar(db, `update public.perfiles set aprobado = true where id = '${lider2}'`, 'GRANT por columnas impide cambiar aprobado directamente', /permission denied/i);

    // Aprobar líder pendiente con PIN
    let res = (await una(db, `select public.app_admin_aprobar_lider('${lider2}', '${PIN_OK}') as r`)).r;
    check('app_admin_aprobar_lider como admin → ok', res.ok === true, JSON.stringify(res));
    const l2 = await una(db, `select aprobado, suspendido_en from public.perfiles where id = '${lider2}'`);
    check('líder aprobado y sin suspendido_en', l2.aprobado === true && l2.suspendido_en === null, JSON.stringify(l2));
    res = (await una(db, `select public.app_admin_aprobar_lider('${lider2}', '1234') as r`)).r;
    check('aprobar con PIN trivial → PIN_INVALIDO', res.ok === false && res.error === 'PIN_INVALIDO', JSON.stringify(res));
    res = (await una(db, `select public.app_admin_aprobar_lider('${adminPerfilId}', '${PIN_OK}') as r`)).r;
    check('no se puede aprobar con PIN a un perfil admin → NO_PERMITIDO', res.ok === false && res.error === 'NO_PERMITIDO', JSON.stringify(res));
    res = (await una(db, `select public.app_admin_aprobar_lider('${crypto.randomUUID()}', '${PIN_OK}') as r`)).r;
    check('aprobar perfil inexistente → NO_ENCONTRADO', res.ok === false && res.error === 'NO_ENCONTRADO', JSON.stringify(res));

    // Suspender: revoca sesiones
    res = (await una(db, `select public.app_admin_suspender_lider('${lider1}') as r`)).r;
    check('app_admin_suspender_lider como admin → ok', res.ok === true, JSON.stringify(res));
    res = (await una(db, `select public.app_admin_suspender_lider('${adminPerfilId}') as r`)).r;
    check('no se puede suspender a un admin → NO_PERMITIDO', res.ok === false && res.error === 'NO_PERMITIDO', JSON.stringify(res));

    // Restablecer PIN de líder suspendido
    res = (await una(db, `select public.app_admin_restablecer_pin('${lider1}', '${PIN_OK}') as r`)).r;
    check('app_admin_restablecer_pin como admin → ok', res.ok === true, JSON.stringify(res));
  });
  {
    const l1 = await una(db, `select aprobado, suspendido_en from public.perfiles where id = '${lider1}'`);
    const sesionesDespues = await una(db, `select count(*)::int as n from public.app_sesiones where perfil_id = '${lider1}' and revocada_en is null`);
    check('suspender fija suspendido_en y revoca las sesiones activas', l1.aprobado === false && l1.suspendido_en !== null && sesionesAntes.n > 0 && sesionesDespues.n === 0, JSON.stringify({ l1, antes: sesionesAntes.n, despues: sesionesDespues.n }));
    const cred = await una(db, `select requiere_cambio, pin_hash = crypt('${PIN_OK}', pin_hash) as coincide from public.app_credenciales where perfil_id = '${lider1}'`);
    check('restablecer PIN guarda bcrypt, requiere_cambio=true y sirve el nuevo PIN', cred.requiere_cambio === true && cred.coincide === true, JSON.stringify(cred));
  }

  // Reactivar al líder suspendido y comprobar que puede entrar con el PIN restablecido
  await db.exec(`select set_config('request.jwt.claim.sub', '${adminUid}', false)`);
  await comoRol(db, 'authenticated', async () => {
    const res = (await una(db, `select public.app_admin_aprobar_lider('${lider1}', '${PIN_NUEVO}') as r`)).r;
    check('reactivar líder suspendido con nuevo PIN → ok', res.ok === true, JSON.stringify(res));
  });
  await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
  let registroId = null;
  await comoRol(db, 'anon', async () => {
    const res = (await una(db, `select public.app_login_lider('+584121110001', '${PIN_NUEVO}') as r`)).r;
    check('líder reactivado inicia sesión (suspendido_en se limpió)', res.ok === true && res.requiere_cambio === true, JSON.stringify(res).slice(0, 140));
    // Cerrar sesión revoca el token (idempotente)
    await una(db, `select public.app_cerrar_sesion($1) as r`, [res.token]);
    await una(db, `select public.app_cerrar_sesion($1) as r`, [res.token]);
    const sesion = (await una(db, `select public.app_sesion_lider($1) as r`, [res.token])).r;
    check('app_cerrar_sesion revoca el token y es idempotente', sesion.ok === false && sesion.error === 'SESION_INVALIDA', JSON.stringify(sesion));

    // Registro público
    let reg = (await una(db, `select public.app_registro_lider('  Líder Nuevo  ', '+58 424-555-0001', 'Jóvenes') as r`)).r;
    check('app_registro_lider crea perfil pendiente', reg.ok === true && typeof reg.id === 'string' && reg.id.length === 36, JSON.stringify(reg));
    registroId = reg.id;
    reg = (await una(db, `select public.app_registro_lider('Otro', '+584245550001', 'Jóvenes') as r`)).r;
    check('registro con teléfono duplicado → TELEFONO_REGISTRADO', reg.ok === false && reg.error === 'TELEFONO_REGISTRADO', JSON.stringify(reg));
    reg = (await una(db, `select public.app_registro_lider('X', '+584245550002', 'Jóvenes') as r`)).r;
    check('registro con nombre demasiado corto → VALIDACION con campos', reg.ok === false && reg.error === 'VALIDACION' && !!reg.campos.nombre_completo, JSON.stringify(reg));
    reg = (await una(db, `select public.app_registro_lider('Nombre Válido', '12', 'Adultos') as r`)).r;
    check('registro con teléfono inválido → VALIDACION con campos', reg.ok === false && reg.error === 'VALIDACION' && !!reg.campos.telefono, JSON.stringify(reg));

  });
  {
    const nuevo = await una(db, `select nombre_completo, telefono, rol, aprobado, nombre_celula from public.perfiles where id = $1`, [registroId]);
    igual('perfil registrado: nombre con trim, teléfono normalizado, rol lider_celula, aprobado=false', { ...nuevo }, { nombre_completo: 'Líder Nuevo', telefono: '+584245550001', rol: 'lider_celula', aprobado: false, nombre_celula: null });
    const pinValido = await una(db, `select public.app_pin_valido('2580') as a, public.app_pin_valido('1234') as b, public.app_pin_valido('0000') as c, public.app_pin_valido('4321') as d, public.app_pin_valido('12345') as e, public.app_pin_valido('123456789') as f, public.app_pin_valido(null) as g`);
    igual('app_pin_valido: acepta 2580 y rechaza 1234/0000/4321/12345/9 dígitos/null', [pinValido.a, pinValido.b, pinValido.c, pinValido.d, pinValido.e, pinValido.f, pinValido.g], [true, false, false, false, false, false, false]);
  }

  // --- Líder suspendido: no puede crear reportes ni consultar historial ---
  await db.exec(`select set_config('request.jwt.claim.sub', '${adminUid}', false)`);
  await comoRol(db, 'authenticated', async () => {
    await una(db, `select public.app_admin_suspender_lider('${lider1}') as r`);
  });
  await db.exec(`select set_config('request.jwt.claim.sub', '', false)`);
  await comoRol(db, 'anon', async () => {
    const login = (await una(db, `select public.app_login_lider('+584121110001', '${PIN_NUEVO}') as r`)).r;
    check('líder suspendido no puede iniciar sesión (CUENTA_SUSPENDIDA)', login.ok === false && login.error === 'CUENTA_SUSPENDIDA', JSON.stringify(login));
  });

  await db.close();
}

// ----------------------------------------------------------------------------
// Escenario B: base PREEXISTENTE con reportes_celulas.id integer identity
// ----------------------------------------------------------------------------
console.log('\n=== Escenario B: base preexistente con id integer identity ===');
{
  const db = nuevaBase();
  await prepararEntorno(db);
  const legacyLider = crypto.randomUUID();
  await db.exec(`
    create table public.perfiles (
      id uuid primary key default gen_random_uuid(),
      nombre_completo text not null,
      rol text not null default 'lider_celula',
      nombre_celula text,
      categoria_predeterminada text,
      aprobado boolean not null default false,
      telefono text,
      created_at timestamptz not null default now()
    );
    create table public.reportes_celulas (
      id integer generated by default as identity primary key,
      lider_id uuid not null references public.perfiles (id),
      fecha_reunion date not null,
      categoria_celula text not null,
      tipo_celula text not null,
      hombres integer not null default 0,
      mujeres integer not null default 0,
      jovenes integer not null default 0,
      jovencitas integer not null default 0,
      ninos integer not null default 0,
      observaciones text,
      ubicacion text,
      created_at timestamptz not null default now()
    );
    insert into public.perfiles (id, nombre_completo, rol, nombre_celula, categoria_predeterminada, aprobado, telefono)
      values ('${legacyLider}', 'Líder Heredado', 'lider_celula', 'Célula Legado', 'Adultos', true, '+584149990001');
    insert into public.reportes_celulas (lider_id, fecha_reunion, categoria_celula, tipo_celula, hombres, mujeres, ninos, ubicacion)
      values ('${legacyLider}', '2026-06-01', 'Adultos', 'Oración', 2, 3, 1, 'Casa heredada');
  `);

  let aplicado = true;
  try {
    await aplicar(db, leidas);
    await aplicar(db, leidas);
  } catch (error) {
    aplicado = false;
    console.log('   error:', error.message);
  }
  check('001–003 se aplican dos veces sobre base preexistente', aplicado);

  const colId = await una(db, `select data_type, identity_generation from information_schema.columns
    where table_schema='public' and table_name='reportes_celulas' and column_name='id'`);
  check('reportes_celulas.id conserva integer e identity (no se cambia el tipo)', colId.data_type === 'integer' && colId.identity_generation !== null, JSON.stringify(colId));

  const heredado = await una(db, 'select id, ubicacion, visitantes, ofrenda from public.reportes_celulas order by id limit 1');
  check('la fila heredada permanece y las columnas v3 quedan null', heredado.id === 1 && heredado.ubicacion === 'Casa heredada' && heredado.visitantes === null && heredado.ofrenda === null, JSON.stringify(heredado));

  await db.exec(`insert into public.app_credenciales (perfil_id, pin_hash, requiere_cambio) values ('${legacyLider}', crypt('${PIN_OK}', gen_salt('bf', 4)), false)`);
  let res;
  await comoRol(db, 'anon', async () => {
    const login = (await una(db, `select public.app_login_lider('+584149990001', '${PIN_OK}') as r`)).r;
    check('login del líder heredado funciona tras migrar', login.ok === true, JSON.stringify(login).slice(0, 120));
    res = (await una(db, `select public.app_reporte_crear($1, '2026-12-01'::date, 'Adultos', 'Crecimiento', 'Casa nueva', 1, 1, 0, 0, 0) as r`, [login.token])).r;
  });
  check('app_reporte_crear inserta y devuelve id numérico 2 con PK integer', res && res.ok === true && res.id === 2 && typeof res.id === 'number', JSON.stringify(res));

  const caps = (await una(db, 'select public.app_capacidades() as c')).c;
  check('capacidades tras migrar base heredada: schema_version 3', caps.schema_version === 3 && caps.reportes_ampliados === true && caps.red_sector === true, JSON.stringify(caps));
  await db.close();
}

// ----------------------------------------------------------------------------
// Escenario C: solo 001 + 002 (modo seguro v2, sin campos ampliados)
// ----------------------------------------------------------------------------
console.log('\n=== Escenario C: solo 001 + 002 (sin migración 003) ===');
{
  const db = nuevaBase();
  await prepararEntorno(db);
  await aplicar(db, leidas.slice(0, 2));
  await aplicar(db, leidas.slice(0, 2));
  let aplicado = true;
  try {
    await aplicar(db, leidas.slice(0, 2));
  } catch (error) {
    aplicado = false;
    console.log('   error:', error.message);
  }
  check('001–002 se aplican de forma idempotente', aplicado);

  const caps = (await una(db, 'select public.app_capacidades() as c')).c;
  check('capacidades v2: schema_version 2, reportes_ampliados=false, red_sector=false', caps.modo === 'seguro' && caps.schema_version === 2 && caps.reportes_ampliados === false && caps.red_sector === false, JSON.stringify(caps));

  const lider = crypto.randomUUID();
  await db.exec(`
    insert into public.perfiles (id, nombre_completo, rol, nombre_celula, categoria_predeterminada, aprobado, telefono)
      values ('${lider}', 'Líder v2', 'lider_celula', 'Célula v2', 'Adultos', true, '+584141110009');
    insert into public.app_credenciales (perfil_id, pin_hash, requiere_cambio) values ('${lider}', crypt('${PIN_OK}', gen_salt('bf', 4)), false);
  `);
  await comoRol(db, 'anon', async () => {
    const login = (await una(db, `select public.app_login_lider('+584141110009', '${PIN_OK}') as r`)).r;
    check('login v2 funciona y el perfil no trae claves v3', login.ok === true && !('red' in login.perfil) && !('anfitrion' in login.perfil), JSON.stringify(login.perfil));
    let res = (await una(db, `select public.app_reporte_crear($1, '2026-12-10'::date, 'Adultos', 'Oración', 'Casa', 1, 0, 0, 0, 0) as r`, [login.token])).r;
    check('crear reporte base en v2 funciona', res.ok === true && typeof res.id === 'number', JSON.stringify(res));
    res = (await una(db, `select public.app_reporte_crear($1, '2026-12-11'::date, 'Adultos', 'Oración', 'Casa', 1, 0, 0, 0, 0, null, 3, null, null) as r`, [login.token])).r;
    check('campos v3 en v2 → CAMPO_NO_DISPONIBLE', res.ok === false && res.error === 'CAMPO_NO_DISPONIBLE', JSON.stringify(res));
    const mis = (await una(db, `select public.app_reportes_mis($1, 20, null) as r`, [login.token])).r;
    check('app_reportes_mis v2 no incluye claves v3', mis.ok === true && mis.reportes.length === 1 && !('visitantes' in mis.reportes[0]) && !('ofrenda' in mis.reportes[0]), JSON.stringify(mis.reportes[0]));
  });
  await db.close();
}

// ----------------------------------------------------------------------------
// Escenario D: semilla opcional de demostración (idempotente y protegida)
// ----------------------------------------------------------------------------
console.log('\n=== Escenario D: semilla_demo.sql (opcional) ===');
{
  const db = nuevaBase();
  await prepararEntorno(db);
  await aplicar(db, leidas);
  const semilla = readFileSync(path.join(RAIZ, 'supabase', 'semilla_demo.sql'), 'utf8');
  let aplicada = true;
  try {
    await db.exec(semilla);
    await db.exec(semilla);
  } catch (error) {
    aplicada = false;
    console.log('   error:', error.message);
  }
  check('semilla_demo.sql se ejecuta dos veces sin error (idempotente)', aplicada);
  const conteos = await una(db, `select
      (select count(*)::int from public.perfiles) as perfiles,
      (select count(*)::int from public.app_credenciales) as credenciales,
      (select count(*)::int from public.reportes_celulas) as reportes,
      (select count(*)::int from public.reportes_celulas where red is not null) as con_red`);
  check('semilla: 3 perfiles, 2 credenciales y 8 reportes sin duplicar (con red/sector copiados)', JSON.stringify(conteos) === JSON.stringify({ perfiles: 3, credenciales: 2, reportes: 8, con_red: 8 }), JSON.stringify(conteos));
  await comoRol(db, 'anon', async () => {
    const login = (await una(db, `select public.app_login_lider('+584140000001', '274913') as r`)).r;
    check('semilla: el líder de demostración inicia sesión con su PIN público', login.ok === true && login.requiere_cambio === false, JSON.stringify(login).slice(0, 120));
  });
  // Con datos reales presentes, la semilla se niega a ejecutarse.
  await db.exec(`insert into public.perfiles (nombre_completo, rol, aprobado, telefono) values ('Perfil Real', 'lider_celula', true, '+584129998888')`);
  await debeFallar(db, semilla, 'semilla: se niega a ejecutarse si la base ya tiene perfiles reales', /ya contiene perfiles/);
  await db.close();
}

console.log(`\n[sql-pglite] Resultado: ${ok}/${total} comprobaciones OK`);
if (fallos.length > 0) {
  console.log('Fallos:');
  for (const f of fallos) console.log(' - ' + f);
  process.exit(1);
}
