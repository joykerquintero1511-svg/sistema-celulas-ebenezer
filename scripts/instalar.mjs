#!/usr/bin/env node
/* ============================================================================
 * scripts/instalar.mjs — Instalador CLI de Red Ebenezer v3
 * ----------------------------------------------------------------------------
 * Uso: npm run instalar [-- --forzar] [--ayuda] [--no-interactivo]
 *
 * - Verifica entorno y permisos, lee la configuración (consola o EBENEZER_*),
 *   prueba la conexión, ejecuta el preflight de datos, aplica las migraciones
 *   001–003 de forma idempotente y transaccional (checksums en app_migraciones),
 *   crea/enlaza el administrador en Supabase Auth (service role), genera PINs
 *   iniciales para líderes activos sin credencial y los imprime SOLO por consola,
 *   escribe js/supabase-config.js (sin secretos) y finalmente instalar.lock.json.
 *
 * Códigos de salida: 0 = éxito · 1 = error · 2 = abortado (lock o preflight).
 * Secretos: solo en memoria; nunca se escriben en archivos ni en logs.
 * ========================================================================== */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import readline from 'node:readline';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');

const APP_VERSION = '3.0.0';
const MIGRACIONES = ['001_esquema_base.sql', '002_seguridad_sesiones.sql', '003_reportes_ampliados.sql'];
const RUTA_LOCK = path.join(RAIZ, 'instalar.lock.json');
const RUTA_CONFIG = path.join(RAIZ, 'js', 'supabase-config.js');
const RUTA_MIGRACIONES = path.join(RAIZ, 'supabase', 'migrations');

const AYUDA = `
Red Ebenezer · Instalador v${APP_VERSION}
==========================================

Uso:
  npm run instalar -- [opciones]
  node scripts/instalar.mjs [opciones]

Opciones:
  --ayuda            Muestra esta ayuda y termina.
  --forzar           Ignora el lock existente (instalar.lock.json) y re-ejecuta.
  --no-interactivo   No pregunta por consola: exige variables de entorno EBENEZER_*.

Variables de entorno (modo no interactivo o valores por defecto):
  EBENEZER_SUPABASE_URL        URL del proyecto, p. ej. https://<ref>.supabase.co
  EBENEZER_ANON_KEY            Clave publicable (anon). Nunca la service role.
  EBENEZER_DATABASE_URL        Cadena de conexión Postgres (recomendado sslmode=require).
  EBENEZER_SERVICE_ROLE_KEY    Service role (solo se usa en memoria para la Admin API).
  EBENEZER_ADMIN_EMAIL         Correo del administrador (Supabase Auth).
  EBENEZER_ADMIN_PASSWORD      Contraseña del administrador (mínimo 8 caracteres).
  EBENEZER_ADMIN_NOMBRE        Nombre completo del administrador.
  EBENEZER_MONEDA              Símbolo de moneda (opcional, por defecto Bs).
  EBENEZER_INICIO_SEMANA       lunes | domingo (opcional, por defecto lunes).
  EBENEZER_LEGACY_ADMIN_KEY    Clave administrativa legada (opcional). Vacía desactiva
                               el acceso admin en modo compatibilidad. Si no se define,
                               se conserva el hash ADMIN_COMPAT_HASH de la configuración actual.

Qué hace:
  1. Verifica Node >= 18, archivos de migración, permisos de escritura y la dependencia pg.
  2. Si existe instalar.lock.json y no se pasa --forzar, aborta con código 2 sin tocar nada.
  3. Prueba la conexión, comprueba auth.users, roles anon/authenticated, pgcrypto y tipos
     (perfiles.id y reportes_celulas.lider_id uuid; reportes_celulas.id entero).
  4. Preflight de datos: teléfonos duplicados y roles inválidos abortan (código 2).
  5. Aplica 001_esquema_base.sql, 002_seguridad_sesiones.sql y 003_reportes_ampliados.sql
     (idempotentes; checksums SHA-256 en app_migraciones).
  6. Crea o actualiza el administrador en Supabase Auth y lo enlaza en perfiles.
  7. Genera PINs iniciales de 6 dígitos para líderes aprobados sin credencial (bcrypt) y
     los imprime SOLO por consola. No se escriben en disco.
  8. Escribe js/supabase-config.js (solo datos públicos) y app_config.instalado = true.
  9. Verifica app_capacidades() (modo seguro, schema_version 3, instalado true) y escribe
     instalar.lock.json (sin secretos).

AVISO IMPORTANTE:
  Al aplicar 002_seguridad_sesiones.sql se revoca el acceso anónimo (anon) a las tablas:
  el frontend antiguo deja de funcionar. Publica el frontend v3 en la misma ventana.
  El modo compatibilidad (sin migraciones) NO es seguro: es solo un puente temporal.
`;

/* ----------------------------------------------------------------------------
 * Utilidades
 * -------------------------------------------------------------------------- */
class AbortarInstalacion extends Error {
  constructor(mensaje, codigo = 2) { super(mensaje); this.codigo = codigo; }
}

const log = (texto = '') => process.stdout.write(texto + '\n');
const paso = (n, texto) => log(`\n[${n}/11] ${texto}`);
const aviso = (texto) => log(`  ! ${texto}`);

function sha256(texto) { return crypto.createHash('sha256').update(texto).digest('hex'); }
function sha256Archivo(ruta) { return sha256(fs.readFileSync(ruta)); }

function escribirAtomico(ruta, contenido) {
  const temporal = `${ruta}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(temporal, contenido, { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(temporal, ruta);
}

function enmascararTelefono(telefono) {
  const t = String(telefono || '');
  if (t.length <= 4) { return '****'; }
  return t.slice(0, 3) + '*'.repeat(Math.max(1, t.length - 5)) + t.slice(-2);
}

function leerArgs(argv) {
  return {
    ayuda: argv.includes('--ayuda') || argv.includes('-h') || argv.includes('--help'),
    forzar: argv.includes('--forzar'),
    noInteractivo: argv.includes('--no-interactivo')
  };
}

function leerConfigActual() {
  try {
    const texto = fs.readFileSync(RUTA_CONFIG, 'utf8');
    const url = /SUPABASE_URL:\s*'([^']*)'/.exec(texto);
    const anon = /SUPABASE_ANON_KEY:\s*'([^']*)'/.exec(texto);
    const hash = /ADMIN_COMPAT_HASH:\s*'([^']*)'/.exec(texto);
    const moneda = /MONEDA:\s*'([^']*)'/.exec(texto);
    const inicio = /INICIO_SEMANA:\s*'([^']*)'/.exec(texto);
    return {
      SUPABASE_URL: url ? url[1] : '',
      SUPABASE_ANON_KEY: anon ? anon[1] : '',
      ADMIN_COMPAT_HASH: hash ? hash[1] : '',
      MONEDA: moneda ? moneda[1] : 'Bs',
      INICIO_SEMANA: inicio ? inicio[1] : 'lunes'
    };
  } catch { return { SUPABASE_URL: '', SUPABASE_ANON_KEY: '', ADMIN_COMPAT_HASH: '', MONEDA: 'Bs', INICIO_SEMANA: 'lunes' }; }
}

function esUrlSupabase(valor) {
  try {
    const url = new URL(valor);
    return url.protocol === 'https:' && /^[a-z0-9-]+\.supabase\.co$/i.test(url.hostname);
  } catch { return false; }
}

function esEmail(valor) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(valor || '').trim()); }

function refProyecto(url) {
  try { return new URL(url).hostname.split('.')[0]; } catch { return 'proyecto'; }
}

/* ----------------------------------------------------------------------------
 * 1. Entorno
 * -------------------------------------------------------------------------- */
function verificarEntorno() {
  const mayoria = Number(process.versions.node.split('.')[0]);
  if (!(mayoria >= 18)) { throw new AbortarInstalacion(`Se requiere Node >= 18 (actual: ${process.versions.node}).`, 2); }
  for (const nombre of MIGRACIONES) {
    const ruta = path.join(RUTA_MIGRACIONES, nombre);
    if (!fs.existsSync(ruta)) { throw new AbortarInstalacion(`Falta el archivo de migración: ${path.relative(RAIZ, ruta)}`, 2); }
  }
  try {
    fs.accessSync(RUTA_CONFIG, fs.constants.W_OK);
  } catch {
    throw new AbortarInstalacion(`js/supabase-config.js no existe o no es escribible: ${RUTA_CONFIG}`, 2);
  }
  let pg;
  try {
    pg = require('pg');
  } catch {
    throw new AbortarInstalacion('No se encontró la dependencia "pg". Ejecuta primero: npm install', 2);
  }
  return pg;
}

/* ----------------------------------------------------------------------------
 * 2. Lock
 * -------------------------------------------------------------------------- */
function verificarLock(forzar) {
  if (!fs.existsSync(RUTA_LOCK)) { return null; }
  let lock = null;
  try { lock = JSON.parse(fs.readFileSync(RUTA_LOCK, 'utf8').replace(/^\uFEFF/, '')); } catch { lock = null; }
  if (!forzar) {
    const fecha = lock && lock.fecha ? lock.fecha : 'desconocida';
    throw new AbortarInstalacion(
      `Ya existe instalar.lock.json (fecha: ${fecha}). No se modificó nada.\n` +
      '  Si realmente deseas reinstalar o actualizar, vuelve a ejecutar con --forzar.', 2);
  }
  aviso('instalar.lock.json existe y se ignorará porque se pasó --forzar.');
  return lock;
}

/* ----------------------------------------------------------------------------
 * 3. Configuración (consola o entorno)
 * -------------------------------------------------------------------------- */
function preguntaOculta(rl, texto) {
  return new Promise((resolve) => {
    const original = rl._writeToOutput;
    rl._writeToOutput = function (cadena) {
      if (cadena.includes('\n') || cadena.includes('\r')) { rl.output.write('\n'); }
      else { rl.output.write('*'); }
    };
    rl.question(texto, (respuesta) => { rl._writeToOutput = original; resolve(respuesta); });
  });
}

async function recogerConfiguracion(opciones) {
  const env = process.env;
  const actual = leerConfigActual();
  const interactivo = !opciones.noInteractivo && process.stdin.isTTY && process.stdout.isTTY;
  let rl = null;
  if (interactivo) { rl = readline.createInterface({ input: process.stdin, output: process.stdout }); }

  const pedir = async (etiqueta, variable, defecto = '', oculto = false) => {
    const valorEnv = env[variable];
    if (valorEnv !== undefined) { return String(valorEnv); }
    if (!interactivo) { throw new AbortarInstalacion(`Modo no interactivo: falta la variable de entorno ${variable} (${etiqueta}).`, 2); }
    const texto = defecto ? `${etiqueta} [${defecto}]: ` : `${etiqueta}: `;
    const respuesta = oculto ? await preguntaOculta(rl, texto) : await rl.question(texto);
    return respuesta === '' || respuesta === undefined ? defecto : String(respuesta);
  };

  try {
    if (interactivo) {
      log('\nConfiguración del proyecto Supabase (Enter acepta el valor sugerido).');
      log('Los secretos no se muestran al escribir.');
    }
    const cfg = {};
    cfg.SUPABASE_URL = (await pedir('URL del proyecto Supabase (https://<ref>.supabase.co)', 'EBENEZER_SUPABASE_URL', actual.SUPABASE_URL || '')).trim().replace(/\/+$/, '');
    cfg.SUPABASE_ANON_KEY = (await pedir('Clave publicable (anon key)', 'EBENEZER_ANON_KEY', actual.SUPABASE_ANON_KEY || '', true)).trim();
    cfg.DATABASE_URL = (await pedir('Cadena de conexión Postgres (DATABASE_URL)', 'EBENEZER_DATABASE_URL', '', true)).trim();
    cfg.SERVICE_ROLE_KEY = (await pedir('Service role key (solo para la Admin API de Auth)', 'EBENEZER_SERVICE_ROLE_KEY', '', true)).trim();
    cfg.ADMIN_EMAIL = (await pedir('Correo del administrador', 'EBENEZER_ADMIN_EMAIL', '')).trim().toLowerCase();
    cfg.ADMIN_PASSWORD = await pedir('Contraseña del administrador (mínimo 8)', 'EBENEZER_ADMIN_PASSWORD', '', true);
    if (interactivo && env.EBENEZER_ADMIN_PASSWORD === undefined) {
      const repetida = await preguntaOculta(rl, 'Repite la contraseña del administrador: ');
      if (repetida !== cfg.ADMIN_PASSWORD) { throw new AbortarInstalacion('Las contraseñas del administrador no coinciden.', 2); }
    }
    cfg.ADMIN_NOMBRE = (await pedir('Nombre completo del administrador', 'EBENEZER_ADMIN_NOMBRE', 'Administración Red Ebenezer')).trim();
    cfg.MONEDA = (await pedir('Símbolo de moneda', 'EBENEZER_MONEDA', actual.MONEDA || 'Bs')).trim();
    cfg.INICIO_SEMANA = (await pedir('Inicio de semana (lunes | domingo)', 'EBENEZER_INICIO_SEMANA', actual.INICIO_SEMANA || 'lunes')).trim().toLowerCase();
    if (env.EBENEZER_LEGACY_ADMIN_KEY !== undefined) {
      const clave = String(env.EBENEZER_LEGACY_ADMIN_KEY);
      cfg.ADMIN_COMPAT_HASH = clave === '' ? '' : sha256(clave);
    } else if (interactivo) {
      const clave = await preguntaOculta(rl, 'Clave administrativa legada para el modo compatibilidad (vacío = desactivar; Enter sin escribir conserva el hash actual): ');
      if (clave === '') { cfg.ADMIN_COMPAT_HASH = actual.ADMIN_COMPAT_HASH || ''; }
      else { cfg.ADMIN_COMPAT_HASH = sha256(clave); }
      if (clave === '' && (actual.ADMIN_COMPAT_HASH || '')) { aviso('No se escribió clave nueva: se conserva el hash legado actual. Para desactivarlo, ejecuta con EBENEZER_LEGACY_ADMIN_KEY vacía.'); }
    } else {
      cfg.ADMIN_COMPAT_HASH = actual.ADMIN_COMPAT_HASH || '';
    }
    return cfg;
  } finally {
    if (rl) { rl.close(); }
  }
}

function validarConfiguracion(cfg) {
  const errores = [];
  if (!esUrlSupabase(cfg.SUPABASE_URL)) { errores.push('EBENEZER_SUPABASE_URL debe ser https://<ref>.supabase.co'); }
  if (!cfg.SUPABASE_ANON_KEY) { errores.push('EBENEZER_ANON_KEY es obligatoria'); }
  if (String(cfg.SUPABASE_ANON_KEY).startsWith('sb_secret_') || String(cfg.SUPABASE_ANON_KEY).length > 400) { errores.push('EBENEZER_ANON_KEY no parece una clave publicable'); }
  if (!/^postgres(ql)?:\/\//.test(cfg.DATABASE_URL || '')) { errores.push('EBENEZER_DATABASE_URL debe empezar por postgres:// o postgresql://'); }
  if (!cfg.SERVICE_ROLE_KEY) { errores.push('EBENEZER_SERVICE_ROLE_KEY es obligatoria'); }
  if (!esEmail(cfg.ADMIN_EMAIL)) { errores.push('EBENEZER_ADMIN_EMAIL no es un correo válido'); }
  if (String(cfg.ADMIN_PASSWORD || '').length < 8) { errores.push('EBENEZER_ADMIN_PASSWORD debe tener al menos 8 caracteres'); }
  if (String(cfg.ADMIN_NOMBRE || '').length < 3 || String(cfg.ADMIN_NOMBRE || '').length > 120) { errores.push('EBENEZER_ADMIN_NOMBRE debe tener entre 3 y 120 caracteres'); }
  if (!/^.{1,5}$/.test(cfg.MONEDA || '')) { errores.push('EBENEZER_MONEDA debe tener entre 1 y 5 caracteres'); }
  if (!['lunes', 'domingo'].includes(cfg.INICIO_SEMANA)) { errores.push('EBENEZER_INICIO_SEMANA debe ser lunes o domingo'); }
  if (cfg.ADMIN_COMPAT_HASH && !/^[0-9a-f]{64}$/.test(cfg.ADMIN_COMPAT_HASH)) { errores.push('ADMIN_COMPAT_HASH debe ser un SHA-256 hexadecimal de 64 caracteres'); }
  if (errores.length > 0) { throw new AbortarInstalacion('Configuración inválida:\n  - ' + errores.join('\n  - '), 2); }
}

/* ----------------------------------------------------------------------------
 * 4-5. Conexión y preflight
 * -------------------------------------------------------------------------- */
function opcionesSsl(databaseUrl) {
  if (/sslmode=disable/i.test(databaseUrl)) { return false; }
  return { rejectUnauthorized: false };
}

async function probarConexion(pg, cfg) {
  const client = new pg.Client({ connectionString: cfg.DATABASE_URL, ssl: opcionesSsl(cfg.DATABASE_URL), connectionTimeoutMillis: 20000 });
  try {
    await client.connect();
  } catch (error) {
    throw new AbortarInstalacion(`No se pudo conectar a la base de datos: ${error.message}`, 1);
  }
  try {
    const version = await client.query('select version() as v, current_database() as db');
    log(`  Conectado a "${version.rows[0].db}" · ${String(version.rows[0].v).split(' ').slice(0, 2).join(' ')}`);

    const extension = await client.query("select 1 from pg_available_extensions where name = 'pgcrypto'");
    if (extension.rowCount === 0) { throw new AbortarInstalacion('La extensión pgcrypto no está disponible en el servidor.', 2); }

    const auth = await client.query("select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users'");
    if (auth.rowCount === 0) { throw new AbortarInstalacion('No existe auth.users (¿es este un proyecto Supabase?).', 2); }

    const roles = await client.query("select rolname from pg_roles where rolname in ('anon', 'authenticated')");
    const nombres = roles.rows.map((r) => r.rolname);
    if (!nombres.includes('anon') || !nombres.includes('authenticated')) { throw new AbortarInstalacion('Faltan los roles anon y/o authenticated en la base de datos.', 2); }

    const tablas = await client.query("select table_name from information_schema.tables where table_schema = 'public' and table_name in ('perfiles', 'reportes_celulas')");
    const existentes = tablas.rows.map((r) => r.table_name);
    if (existentes.includes('perfiles')) {
      const col = await client.query("select data_type from information_schema.columns where table_schema = 'public' and table_name = 'perfiles' and column_name = 'id'");
      if (!col.rowCount || col.rows[0].data_type !== 'uuid') { throw new AbortarInstalacion(`perfiles.id debe ser uuid (tipo actual: ${col.rowCount ? col.rows[0].data_type : 'no existe'}).`, 2); }
      const base = ['id', 'nombre_completo', 'rol', 'nombre_celula', 'categoria_predeterminada', 'aprobado', 'telefono', 'created_at'];
      const cols = await client.query("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'perfiles'");
      const set = new Set(cols.rows.map((r) => r.column_name));
      const faltan = base.filter((c) => !set.has(c));
      if (faltan.length > 0) { throw new AbortarInstalacion(`Faltan columnas base en perfiles: ${faltan.join(', ')}`, 2); }
    }
    if (existentes.includes('reportes_celulas')) {
      const cols = await client.query("select column_name, data_type from information_schema.columns where table_schema = 'public' and table_name = 'reportes_celulas'");
      const mapa = Object.fromEntries(cols.rows.map((r) => [r.column_name, r.data_type]));
      const base = ['id', 'lider_id', 'fecha_reunion', 'categoria_celula', 'tipo_celula', 'hombres', 'mujeres', 'jovenes', 'jovencitas', 'ninos', 'observaciones', 'ubicacion', 'created_at'];
      const faltan = base.filter((c) => !mapa[c]);
      if (faltan.length > 0) { throw new AbortarInstalacion(`Faltan columnas base en reportes_celulas: ${faltan.join(', ')}`, 2); }
      if (mapa.lider_id !== 'uuid') { throw new AbortarInstalacion(`reportes_celulas.lider_id debe ser uuid (tipo actual: ${mapa.lider_id}).`, 2); }
      if (!['smallint', 'integer', 'bigint'].includes(mapa.id)) { throw new AbortarInstalacion(`reportes_celulas.id debe ser entero (smallint/integer/bigint); tipo actual: ${mapa.id}.`, 2); }
      log(`  Tipos verificados: perfiles.id uuid · reportes_celulas.lider_id uuid · reportes_celulas.id ${mapa.id} (entero, se conserva)`);
    } else {
      log('  Tablas base ausentes: 001 las creará (reportes_celulas.id bigint identity).');
    }
    return client;
  } catch (error) {
    await client.end().catch(() => {});
    throw error;
  }
}

async function preflightDatos(client) {
  const tablas = await client.query("select table_name from information_schema.tables where table_schema = 'public' and table_name in ('perfiles', 'reportes_celulas')");
  const nombres = tablas.rows.map((r) => r.table_name);
  if (!nombres.includes('perfiles')) { log('  Sin perfiles previos: preflight de datos omitido.'); return; }

  const duplicados = await client.query(
    "select telefono, count(*)::int as n, (array_agg(id order by created_at))[1] as id, (array_agg(nombre_completo order by created_at))[1] as nombre " +
    'from public.perfiles where telefono is not null group by telefono having count(*) > 1 order by telefono');
  if (duplicados.rowCount > 0) {
    const lineas = duplicados.rows.map((r) => `  - ${r.id} · ${r.nombre} · ${enmascararTelefono(r.telefono)} (${r.n} perfiles)`);
    throw new AbortarInstalacion('Hay teléfonos duplicados en perfiles; corrige los datos antes de instalar (no se modificó nada):\n' + lineas.join('\n'), 2);
  }

  const roles = await client.query("select id, nombre_completo, rol from public.perfiles where rol is null or rol not in ('admin', 'lider_red', 'lider_celula') order by created_at");
  if (roles.rowCount > 0) {
    const lineas = roles.rows.map((r) => `  - ${r.id} · ${r.nombre_completo} · rol="${r.rol}"`);
    throw new AbortarInstalacion('Hay perfiles con un rol inválido; corrige los datos antes de instalar (no se modificó nada):\n' + lineas.join('\n'), 2);
  }

  if (nombres.includes('reportes_celulas')) {
    const categorias = await client.query("select count(*)::int as n from public.reportes_celulas where categoria_celula is null or categoria_celula not in ('Adultos', 'Jóvenes', 'Niños')");
    const tipos = await client.query("select count(*)::int as n from public.reportes_celulas where tipo_celula is null or tipo_celula not in ('Oración', 'Crecimiento', 'Discipulado')");
    if (categorias.rows[0].n > 0) { aviso(`Hay ${categorias.rows[0].n} reportes con categoría fuera del enum (los CHECK son NOT VALID: no bloquean la instalación).`); }
    if (tipos.rows[0].n > 0) { aviso(`Hay ${tipos.rows[0].n} reportes con tipo fuera del enum (los CHECK son NOT VALID: no bloquean la instalación).`); }
  }
  log('  Preflight de datos correcto (sin teléfonos duplicados ni roles inválidos).');
}

/* ----------------------------------------------------------------------------
 * 6. Migraciones
 * -------------------------------------------------------------------------- */
async function existeTablaMigraciones(client) {
  const r = await client.query("select 1 from information_schema.tables where table_schema = 'public' and table_name = 'app_migraciones'");
  return r.rowCount > 0;
}

async function aplicarMigraciones(client) {
  const aplicadas = [];
  for (const nombre of MIGRACIONES) {
    const ruta = path.join(RUTA_MIGRACIONES, nombre);
    const sql = fs.readFileSync(ruta, 'utf8');
    const checksum = sha256(sql);
    let previa = null;
    if (await existeTablaMigraciones(client)) {
      const r = await client.query('select checksum from public.app_migraciones where nombre = $1', [nombre]);
      if (r.rowCount > 0) { previa = r.rows[0].checksum; }
    }
    if (previa === checksum) {
      log(`  = ${nombre} ya aplicada con el mismo checksum; se omite.`);
      aplicadas.push({ nombre, checksum, ejecutada: false });
      continue;
    }
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query(
        'insert into public.app_migraciones (nombre, checksum, aplicada_en) values ($1, $2, now()) ' +
        'on conflict (nombre) do update set checksum = excluded.checksum, aplicada_en = now()', [nombre, checksum]);
      await client.query('COMMIT');
      log(`  + ${nombre} aplicada (SHA-256 ${checksum.slice(0, 12)}…).`);
      aplicadas.push({ nombre, checksum, ejecutada: true });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw new AbortarInstalacion(`Error al aplicar ${nombre}: ${error.message}\n  Se revirtió el archivo completo; no se escribió el lock.`, 1);
    }
  }
  return aplicadas;
}

/* ----------------------------------------------------------------------------
 * 7. Administrador (Supabase Auth + perfiles)
 * -------------------------------------------------------------------------- */
async function adminApi(cfg, metodo, ruta, cuerpo) {
  const url = cfg.SUPABASE_URL.replace(/\/+$/, '') + '/auth/v1' + ruta;
  let respuesta;
  try {
    respuesta = await fetch(url, {
      method: metodo,
      headers: { apikey: cfg.SERVICE_ROLE_KEY, Authorization: `Bearer ${cfg.SERVICE_ROLE_KEY}`, 'Content-Type': 'application/json' },
      body: cuerpo ? JSON.stringify(cuerpo) : undefined
    });
  } catch (error) {
    throw new AbortarInstalacion(`No se pudo contactar la Admin API de Supabase Auth: ${error.message}`, 1);
  }
  const texto = await respuesta.text();
  let datos = null;
  try { datos = texto ? JSON.parse(texto) : null; } catch { datos = null; }
  if (!respuesta.ok) {
    const detalle = datos && (datos.msg || datos.message || datos.error_description || datos.error) ? (datos.msg || datos.message || datos.error_description || datos.error) : `HTTP ${respuesta.status}`;
    throw new AbortarInstalacion(`La Admin API de Auth respondió con error (${respuesta.status}): ${detalle}`, 1);
  }
  return datos;
}

async function asegurarAdmin(client, cfg) {
  const busqueda = await client.query('select id from auth.users where lower(email) = lower($1) limit 1', [cfg.ADMIN_EMAIL]);
  let adminId;
  if (busqueda.rowCount === 0) {
    const creado = await adminApi(cfg, 'POST', '/admin/users', {
      email: cfg.ADMIN_EMAIL, password: cfg.ADMIN_PASSWORD, email_confirm: true, user_metadata: { nombre_completo: cfg.ADMIN_NOMBRE }
    });
    adminId = creado && (creado.id || (creado.user && creado.user.id));
    if (!adminId) { throw new AbortarInstalacion('La Admin API no devolvió el id del usuario creado.', 1); }
    log(`  Usuario de Auth creado para ${cfg.ADMIN_EMAIL}.`);
  } else {
    adminId = busqueda.rows[0].id;
    await adminApi(cfg, 'PUT', `/admin/users/${adminId}`, {
      password: cfg.ADMIN_PASSWORD, email_confirm: true, user_metadata: { nombre_completo: cfg.ADMIN_NOMBRE }
    });
    log(`  El usuario de Auth ya existía para ${cfg.ADMIN_EMAIL}; se restableció su contraseña.`);
  }

  await client.query('BEGIN');
  try {
    const porAuth = await client.query('select id from public.perfiles where auth_user_id = $1 limit 1', [adminId]);
    let perfilId;
    if (porAuth.rowCount > 0) {
      perfilId = porAuth.rows[0].id;
      await client.query(
        "update public.perfiles set rol = 'admin', aprobado = true, suspendido_en = null, " +
        "nombre_completo = case when nombre_completo is null or btrim(nombre_completo) = '' then $2 else nombre_completo end where id = $1",
        [perfilId, cfg.ADMIN_NOMBRE]);
      log('  Perfil de administrador existente actualizado y enlazado por auth_user_id.');
    } else {
      const candidato = await client.query(
        "select id from public.perfiles where rol = 'admin' and auth_user_id is null order by created_at asc, id asc limit 1 for update");
      if (candidato.rowCount > 0) {
        perfilId = candidato.rows[0].id;
        await client.query(
          "update public.perfiles set auth_user_id = $2, rol = 'admin', aprobado = true, suspendido_en = null, " +
          "nombre_completo = case when nombre_completo is null or btrim(nombre_completo) = '' then $3 else nombre_completo end where id = $1",
          [perfilId, adminId, cfg.ADMIN_NOMBRE]);
        log('  Perfil admin sin enlace tomado y enlazado a la cuenta de Auth.');
      } else {
        const insertado = await client.query(
          "insert into public.perfiles (nombre_completo, rol, aprobado, auth_user_id) values ($1, 'admin', true, $2) returning id",
          [cfg.ADMIN_NOMBRE, adminId]);
        perfilId = insertado.rows[0].id;
        log('  Perfil de administrador creado y enlazado.');
      }
    }
    await client.query('COMMIT');
    return perfilId;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw new AbortarInstalacion(`No se pudo enlazar el perfil de administrador: ${error.message}`, 1);
  }
}

/* ----------------------------------------------------------------------------
 * 8. PINs iniciales
 * -------------------------------------------------------------------------- */
function pinAleatorioValido(client) {
  // Genera un PIN de 6 dígitos con crypto.randomInt y comprueba la regla del contrato:
  // 4–8 dígitos, sin dígitos repetidos ni secuencias ascendentes/descendentes.
  for (let intento = 0; intento < 1000; intento += 1) {
    const pin = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
    if (esPinValido(pin)) { return pin; }
  }
  throw new Error('No se pudo generar un PIN válido');
}

function esPinValido(pin) {
  if (!/^[0-9]{4,8}$/.test(pin)) { return false; }
  let asc = true; let desc = true; let igual = true;
  for (let i = 1; i < pin.length; i += 1) {
    const a = pin.charCodeAt(i); const p = pin.charCodeAt(i - 1);
    if (a !== p + 1) { asc = false; }
    if (a !== p - 1) { desc = false; }
    if (a !== p) { igual = false; }
  }
  return !(asc || desc || igual);
}

async function generarPinsIniciales(client) {
  const pendientes = await client.query(
    "select p.id, p.nombre_completo, p.telefono from public.perfiles p " +
    "left join public.app_credenciales c on c.perfil_id = p.id " +
    "where p.rol in ('lider_celula', 'lider_red') and p.aprobado = true and c.perfil_id is null " +
    'order by p.nombre_completo');
  const generados = [];
  for (const fila of pendientes.rows) {
    const pin = pinAleatorioValido(client);
    await client.query(
      "insert into public.app_credenciales (perfil_id, pin_hash, requiere_cambio, intentos_fallidos, bloqueado_hasta) " +
      "values ($1, crypt($2, gen_salt('bf', 10)), true, 0, null) on conflict (perfil_id) do nothing",
      [fila.id, pin]);
    generados.push({ nombre: fila.nombre_completo, telefono: fila.telefono || '(sin teléfono)', pin });
  }
  return generados;
}

/* ----------------------------------------------------------------------------
 * 9. Configuración pública
 * -------------------------------------------------------------------------- */
function contenidoConfigPublica(cfg) {
  return `/* ============================================================================
 * js/supabase-config.js — Configuración pública de Red Ebenezer (v${APP_VERSION})
 * ----------------------------------------------------------------------------
 * Lo reescribe scripts/instalar.mjs. Solo contiene datos PÚBLICOS:
 *   - SUPABASE_URL / SUPABASE_ANON_KEY (clave publicable; nunca service role)
 *   - MONEDA, INICIO_SEMANA, APP_VERSION
 *   - ADMIN_COMPAT_HASH: SHA-256 de la clave administrativa legada (solo modo
 *     compatibilidad; cadena vacía desactiva el acceso admin legado)
 * NUNCA debe contener service role, DATABASE_URL, contraseñas ni la clave
 * legada en claro.
 * ========================================================================== */
(function () {
  'use strict';
  var config = {
    SUPABASE_URL: '${cfg.SUPABASE_URL}',
    SUPABASE_ANON_KEY: '${cfg.SUPABASE_ANON_KEY}',
    MONEDA: '${cfg.MONEDA}',
    INICIO_SEMANA: '${cfg.INICIO_SEMANA}',
    ADMIN_COMPAT_HASH: '${cfg.ADMIN_COMPAT_HASH || ''}',
    APP_VERSION: '${APP_VERSION}'
  };
  if (typeof Object.freeze === 'function') { Object.freeze(config); }
  window.EBENEZER_CONFIG = config;
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    window.supabaseClient = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
  } else {
    window.supabaseClient = null;
  }
})();
`;
}

function escribirConfigPublica(cfg) {
  const contenido = contenidoConfigPublica(cfg);
  // Defensa: el archivo público no debe contener secretos.
  for (const [nombre, valor] of [['service role', cfg.SERVICE_ROLE_KEY], ['DATABASE_URL', cfg.DATABASE_URL], ['contraseña admin', cfg.ADMIN_PASSWORD]]) {
    if (valor && contenido.includes(valor)) { throw new AbortarInstalacion(`Se abortó la escritura de la configuración: contenía un secreto (${nombre}).`, 1); }
  }
  escribirAtomico(RUTA_CONFIG, contenido);
}

/* ----------------------------------------------------------------------------
 * 10-11. Marca de instalación, verificación final y lock
 * -------------------------------------------------------------------------- */
async function marcarInstalado(client, cfg) {
  const puesta = async (clave, valor) => {
    await client.query(
      "insert into public.app_config (clave, valor, actualizado_en) values ($1, to_jsonb($2::text), now()) " +
      'on conflict (clave) do update set valor = to_jsonb($2::text), actualizado_en = now()', [clave, valor]);
  };
  await client.query('BEGIN');
  try {
    await puesta('moneda', cfg.MONEDA);
    await puesta('inicio_semana', cfg.INICIO_SEMANA);
    await puesta('app_version', APP_VERSION);
    await puesta('instalado_en', new Date().toISOString());
    await puesta('instalado', 'true');
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw new AbortarInstalacion(`No se pudo marcar app_config.instalado: ${error.message}`, 1);
  }
}

async function verificarFinal(client) {
  const caps = await client.query('select public.app_capacidades() as c');
  const c = caps.rows[0].c || {};
  const problemas = [];
  if (c.modo !== 'seguro') { problemas.push(`modo=${c.modo}`); }
  if (Number(c.schema_version) !== 3) { problemas.push(`schema_version=${c.schema_version}`); }
  if (c.instalado !== true) { problemas.push(`instalado=${c.instalado}`); }
  if (c.reportes_ampliados !== true || c.red_sector !== true) { problemas.push('capacidades v3 incompletas'); }
  if (problemas.length > 0) { throw new AbortarInstalacion(`La verificación final falló: ${problemas.join(', ')}. No se escribió el lock.`, 1); }
  const credenciales = await client.query('select count(*)::int as n from public.app_credenciales');
  return { capacidades: c, credenciales: credenciales.rows[0].n };
}

function escribirLock(cfg, migraciones, capacidades) {
  const lock = {
    version: 1,
    fecha: new Date().toISOString(),
    proyecto_ref: refProyecto(cfg.SUPABASE_URL),
    schema_version: Number(capacidades.schema_version),
    migraciones: migraciones.map((m) => ({ nombre: m.nombre, checksum: m.checksum })),
    app_version: APP_VERSION,
    node_version: process.versions.node
  };
  const texto = JSON.stringify(lock, null, 2) + '\n';
  for (const secreto of [cfg.SERVICE_ROLE_KEY, cfg.DATABASE_URL, cfg.ADMIN_PASSWORD]) {
    if (secreto && texto.includes(secreto)) { throw new AbortarInstalacion('Se abortó el lock: contenía un secreto.', 1); }
  }
  escribirAtomico(RUTA_LOCK, texto);
}

/* ----------------------------------------------------------------------------
 * Flujo principal
 * -------------------------------------------------------------------------- */
async function main() {
  const opciones = leerArgs(process.argv.slice(2));
  if (opciones.ayuda) { log(AYUDA.trim()); return 0; }

  log('Red Ebenezer · Instalador v' + APP_VERSION + ' — ' + new Date().toISOString());
  log('AVISO: aplicar 002 revoca el acceso anon a las tablas. Publica el frontend v3 en la misma ventana.');

  paso(1, 'Verificación del entorno');
  const pg = verificarEntorno();
  log(`  Node ${process.versions.node} · migraciones presentes · js/supabase-config.js escribible · pg disponible.`);

  paso(2, 'Bloqueo de instalación (instalar.lock.json)');
  verificarLock(opciones.forzar);
  log('  Sin lock previo (o ignorado con --forzar).');

  paso(3, 'Configuración');
  const cfg = await recogerConfiguracion(opciones);
  validarConfiguracion(cfg);
  log(`  Proyecto: ${refProyecto(cfg.SUPABASE_URL)} · admin: ${cfg.ADMIN_EMAIL} · moneda: ${cfg.MONEDA} · inicio de semana: ${cfg.INICIO_SEMANA}`);

  paso(4, 'Prueba de conexión y verificación de tipos');
  const client = await probarConexion(pg, cfg);

  let codigo = 0;
  try {
    paso(5, 'Preflight de datos');
    await preflightDatos(client);

    paso(6, 'Migraciones (idempotentes, una transacción por archivo)');
    const migraciones = await aplicarMigraciones(client);

    paso(7, 'Administrador de Supabase Auth y perfil enlazado');
    await asegurarAdmin(client, cfg);

    paso(8, 'PINs iniciales para líderes aprobados sin credencial');
    const pins = await generarPinsIniciales(client);
    log(pins.length > 0 ? `  ${pins.length} PIN(s) inicial(es) generado(s); se mostrarán solo por consola al final.` : '  No había líderes activos sin credencial: no se generaron PINs.');

    paso(9, 'Configuración pública (js/supabase-config.js)');
    escribirConfigPublica(cfg);
    log('  Escrito de forma atómica. Solo datos públicos (sin service role ni DATABASE_URL).');

    paso(10, 'Marca de instalación y verificación final');
    await marcarInstalado(client, cfg);
    const verificacion = await verificarFinal(client);
    log(`  app_capacidades(): modo=${verificacion.capacidades.modo}, schema_version=${verificacion.capacidades.schema_version}, instalado=${verificacion.capacidades.instalado}, reportes_ampliados=${verificacion.capacidades.reportes_ampliados}, red_sector=${verificacion.capacidades.red_sector}`);
    log(`  Credenciales en app_credenciales: ${verificacion.credenciales}`);

    paso(11, 'Lock de instalación');
    escribirLock(cfg, migraciones, verificacion.capacidades);
    log('  instalar.lock.json escrito (sin secretos).');

    log('\n================ RESUMEN DE INSTALACIÓN ================');
    log(`Proyecto:            ${refProyecto(cfg.SUPABASE_URL)}`);
    log(`Administrador:       ${cfg.ADMIN_EMAIL} (perfil enlazado por auth_user_id)`);
    log(`Esquema:             versión ${verificacion.capacidades.schema_version} · modo ${verificacion.capacidades.modo}`);
    log(`Migraciones:         ${migraciones.filter((m) => m.ejecutada).length} aplicada(s), ${migraciones.filter((m) => !m.ejecutada).length} ya estaban al día`);
    log(`PINs nuevos:         ${pins.length}`);
    log('Configuración:       js/supabase-config.js actualizado');
    if (pins.length > 0) {
      log('\n---------------- PINs INICIALES (solo por consola) ----------------');
      log('Guárdalos ahora: no se escriben en disco ni se pueden recuperar después.');
      log('Entrégalos por un canal privado; el líder deberá cambiarlos al ingresar.');
      log('');
      log('  ' + 'LÍDER'.padEnd(34) + 'TELÉFONO'.padEnd(18) + 'PIN');
      log('  ' + '-'.repeat(62));
      for (const p of pins) { log('  ' + String(p.nombre).slice(0, 32).padEnd(34) + String(p.telefono).padEnd(18) + String(p.pin)); }
      log('-------------------------------------------------------------------');
    }
    log('\nAVISO: 002 revoca el acceso anon a las tablas. Publica el frontend v3 AHORA, en la misma ventana.');
    log('El modo compatibilidad (sin migraciones) no es seguro: es solo un puente temporal.');
    log('Instalación completada.');
  } catch (error) {
    if (error instanceof AbortarInstalacion) { codigo = error.codigo; }
    else { codigo = 1; }
    throw error;
  } finally {
    await client.end().catch(() => {});
  }
  return codigo;
}

main()
  .then((codigo) => { process.exitCode = codigo || 0; })
  .catch((error) => {
    if (error instanceof AbortarInstalacion) {
      process.stderr.write(`\n[instalador] ${error.message}\n`);
      process.exitCode = error.codigo;
    } else {
      process.stderr.write(`\n[instalador] Error inesperado: ${error && error.message ? error.message : error}\n`);
      process.exitCode = 1;
    }
  });
