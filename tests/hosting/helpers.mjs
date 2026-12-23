/* ============================================================================
 * tests/hosting/helpers.mjs — Utilidades compartidas por las pruebas de hosting
 * ----------------------------------------------------------------------------
 * - Localiza PHP, MySQL y Chrome (variables de entorno o rutas locales).
 * - Crea/borra bases de datos DESECHABLES (nunca toca ebenezer_celulas).
 * - Copia dist/hosting a un directorio temporal y levanta `php -S` allí.
 * - Cliente HTTP con cookie jar y token CSRF para la API PHP.
 * - Runner de comprobaciones con resumen y código de salida.
 * ========================================================================== */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const RAIZ = path.resolve(__dirname, '..', '..');

export const ENV = {
  PHP: process.env.EB_PHP || 'C:\\Users\\Usuario\\AppData\\Local\\Temp\\eb_migracion\\php\\php.exe',
  MYSQL: process.env.EB_MYSQL || 'C:\\Users\\Usuario\\AppData\\Local\\Temp\\eb_migracion\\mariadb\\mariadb-11.4.8-winx64\\bin\\mysql.exe',
  DB_HOST: process.env.EB_DB_HOST || '127.0.0.1',
  DB_PORT: process.env.EB_DB_PORT || '3307',
  DB_ROOT_USER: process.env.EB_DB_ROOT_USER || 'root',
  DB_ROOT_PASS: process.env.EB_DB_ROOT_PASS || 'rootpass',
  DB_USER: process.env.EB_DB_USER || 'ebenezer_app',
  DB_PASS: process.env.EB_DB_PASS || 'EbTest_2026!',
  CHROME: process.env.EB_CHROME || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
};

export const BASE_INSTALADOR = 'ebenezer_hosting_inst';
export const BASE_INSTALADOR_REST = 'ebenezer_hosting_inst_rest';
export const BASE_API = 'ebenezer_hosting_api';

/** Ejecuta un comando y devuelve {status, stdout, stderr}. */
export function ejecutar(comando, args, opciones = {}) {
  const r = spawnSync(comando, args, {
    encoding: 'utf8',
    timeout: opciones.timeout || 120000,
    env: Object.assign({}, process.env, opciones.env || {}),
    cwd: opciones.cwd || RAIZ
  });
  return { status: r.status, stdout: r.stdout || '', stderr: r.stderr || '', error: r.error };
}

/** Ejecuta SQL con el cliente mysql (root). Devuelve {status, stdout, stderr}. */
export function mysql(consulta, base = null, opciones = {}) {
  const args = ['-h', ENV.DB_HOST, '-P', ENV.DB_PORT, '-u', opciones.usuario || ENV.DB_ROOT_USER, '--default-character-set=utf8mb4', '--batch', '--raw', '--skip-column-names'];
  if (base) {
    args.push(base);
  }
  args.push('-e', consulta);
  const pass = opciones.password !== undefined ? opciones.password : (opciones.usuario ? ENV.DB_PASS : ENV.DB_ROOT_PASS);
  return ejecutar(ENV.MYSQL, args, { env: { MYSQL_PWD: pass } });
}

/** Borra y recrea una base DESECHABLE y concede permisos al usuario de la app. */
export function reiniciarBase(nombre) {
  if (!/^ebenezer_hosting_[a-z_]+$/.test(nombre)) {
    throw new Error(`Nombre de base de pruebas no permitido: ${nombre}`);
  }
  const sql = [
    `DROP DATABASE IF EXISTS \`${nombre}\`;`,
    `CREATE DATABASE \`${nombre}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`,
    `GRANT ALL PRIVILEGES ON \`${nombre}\`.* TO '${ENV.DB_USER}'@'127.0.0.1';`,
    `GRANT ALL PRIVILEGES ON \`${nombre}\`.* TO '${ENV.DB_USER}'@'localhost';`,
    'FLUSH PRIVILEGES;'
  ].join(' ');
  const r = mysql(sql);
  if (r.status !== 0) {
    throw new Error(`No se pudo preparar la base ${nombre}: ${r.stderr}`);
  }
}

/** Borra una base de pruebas propia. */
export function borrarBase(nombre) {
  if (!/^ebenezer_hosting_[a-z_]+$/.test(nombre)) {
    throw new Error(`Nombre de base de pruebas no permitido: ${nombre}`);
  }
  mysql(`DROP DATABASE IF EXISTS \`${nombre}\`;`);
}

/** Consulta que devuelve filas como arrays de strings. */
export function consultar(sql, base) {
  const r = mysql(sql, base);
  if (r.status !== 0) {
    throw new Error(`Consulta fallida: ${r.stderr}`);
  }
  return r.stdout.split(/\r?\n/).filter((l) => l !== '').map((l) => l.split('\t'));
}

/** Crea una copia desechable de dist/hosting en el directorio temporal del sistema. */
export function crearCopiaPaquete(prefijo) {
  const origen = path.join(RAIZ, 'dist', 'hosting');
  if (!fs.existsSync(path.join(origen, 'instalar.php'))) {
    throw new Error('No existe dist/hosting. Ejecuta primero: node scripts/empaquetar-hosting.mjs');
  }
  const destino = fs.mkdtempSync(path.join(os.tmpdir(), `eb-${prefijo}-`));
  fs.cpSync(origen, destino, { recursive: true });
  return destino;
}

/** Borra un directorio temporal de pruebas. */
export function borrarDirectorio(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch (error) { /* sin permisos o ya borrado */ }
}

/** Espera ms milisegundos. */
export function esperar(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Puerto local libre (se comprueba que no esté ocupado). */
export function puertoLibre(puerto) {
  return new Promise((resolve) => {
    import('node:net').then(({ createServer }) => {
      const s = createServer();
      s.once('error', () => resolve(false));
      s.once('listening', () => s.close(() => resolve(true)));
      s.listen(puerto, '127.0.0.1');
    });
  });
}

/** Busca un puerto libre a partir de uno sugerido. */
export async function buscarPuerto(sugerido) {
  for (let p = sugerido; p < sugerido + 30; p += 1) {
    if (await puertoLibre(p)) {
      return p;
    }
  }
  throw new Error('No hay puertos libres para el servidor de pruebas.');
}

/**
 * Levanta `php -S` sobre docroot. Devuelve {url, proceso, logs(), detener()}.
 */
export async function iniciarServidorPhp(docroot, puerto, envExtra = {}) {
  const salida = [];
  const proceso = spawn(ENV.PHP, ['-d', 'display_errors=0', '-d', 'log_errors=1', '-S', `127.0.0.1:${puerto}`, '-t', docroot], {
    env: Object.assign({}, process.env, envExtra),
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true
  });
  proceso.stdout.on('data', (d) => salida.push(String(d)));
  proceso.stderr.on('data', (d) => salida.push(String(d)));
  const url = `http://127.0.0.1:${puerto}`;
  const limite = Date.now() + 15000;
  let listo = false;
  while (Date.now() < limite) {
    try {
      const r = await fetch(`${url}/index.html`);
      if (r.status < 500) { listo = true; break; }
    } catch (error) { /* aún arrancando */ }
    await esperar(100);
  }
  if (!listo) {
    proceso.kill();
    throw new Error(`El servidor PHP no arrancó en ${url}. Salida:\n${salida.join('')}`);
  }
  return {
    url,
    proceso,
    logs: () => salida.join(''),
    detener: () => {
      if (proceso.exitCode !== null) { return; }
      if (process.platform === 'win32') {
        spawnSync('taskkill', ['/pid', String(proceso.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        proceso.kill('SIGTERM');
      }
    }
  };
}

/**
 * Cliente HTTP con cookie jar y CSRF para la API PHP / instalador.
 * No sigue redirecciones: las devuelve tal cual para poder comprobarlas.
 */
export class ClienteHttp {
  constructor(base) {
    this.base = base.replace(/\/$/, '');
    this.cookies = new Map();
    this.csrf = '';
  }

  /** Cookie header actual. */
  cookieHeader() {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  }

  /** Guarda las cookies de una respuesta. */
  guardarCookies(respuesta) {
    const lista = typeof respuesta.headers.getSetCookie === 'function' ? respuesta.headers.getSetCookie() : [];
    for (const linea of lista) {
      const par = linea.split(';')[0];
      const i = par.indexOf('=');
      if (i > 0) {
        const nombre = par.slice(0, i).trim();
        const valor = par.slice(i + 1).trim();
        if (valor === '' || /expires=Thu, 01 Jan 1970/i.test(linea) || /Max-Age=0/i.test(linea)) {
          this.cookies.delete(nombre);
        } else {
          this.cookies.set(nombre, valor);
        }
      }
    }
  }

  /** Petición genérica. Devuelve {status, headers, texto, json, location}. */
  async pedir(ruta, opciones = {}) {
    const metodo = opciones.metodo || 'GET';
    const headers = Object.assign({}, opciones.headers || {});
    const cookie = this.cookieHeader();
    if (cookie) { headers.Cookie = cookie; }
    let body = opciones.body;
    if (opciones.json !== undefined) {
      headers['Content-Type'] = 'application/json';
      headers.Accept = 'application/json';
      body = JSON.stringify(opciones.json);
    }
    if (opciones.csrf && this.csrf) {
      headers['X-CSRF-Token'] = this.csrf;
    }
    const respuesta = await fetch(this.base + ruta, { method: metodo, headers, body, redirect: 'manual' });
    this.guardarCookies(respuesta);
    const texto = await respuesta.text();
    let json = null;
    try { json = JSON.parse(texto); } catch (error) { /* no es JSON */ }
    if (json && typeof json.csrf_token === 'string' && json.csrf_token) {
      this.csrf = json.csrf_token;
    }
    return { status: respuesta.status, headers: respuesta.headers, texto, json, location: respuesta.headers.get('location') || '' };
  }

  /** Llama a la API PHP: accion + parámetros. */
  async api(accion, opciones = {}) {
    const params = new URLSearchParams();
    params.set('accion', accion);
    if (opciones.parametros) {
      for (const [k, v] of Object.entries(opciones.parametros)) {
        if (v !== undefined && v !== null) { params.set(k, String(v)); }
      }
    }
    const metodo = opciones.metodo || (opciones.json !== undefined || opciones.body !== undefined ? 'POST' : 'GET');
    const r = await this.pedir(`/api/index.php?${params.toString()}`, {
      metodo,
      json: opciones.json,
      body: opciones.body,
      csrf: metodo === 'POST' && opciones.csrf !== false,
      headers: opciones.headers
    });
    return r;
  }

  /** Pide capacidades para obtener cookie de sesión y token CSRF. */
  async iniciar() {
    const r = await this.api('capacidades');
    return r;
  }
}

/** Crea un formato de fecha YYYY-MM-DD en America/Caracas. */
export function hoyCaracas(desplazamientoDias = 0) {
  const partes = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const [y, m, d] = partes.split('-').map(Number);
  const fecha = new Date(Date.UTC(y, m - 1, d + desplazamientoDias));
  return fecha.toISOString().slice(0, 10);
}

/** Runner de comprobaciones con resumen final y código de salida. */
export function crearRunner(titulo) {
  const fallos = [];
  let total = 0;
  console.log(`\n=== ${titulo} ===`);
  return {
    check(nombre, condicion, detalle = '') {
      total += 1;
      if (condicion) {
        console.log(`  OK   ${nombre}`);
      } else {
        fallos.push({ nombre, detalle });
        console.log(`  FALLO ${nombre}${detalle ? ` — ${detalle}` : ''}`);
      }
      return !!condicion;
    },
    resumen() {
      console.log(`\n${titulo}: ${total - fallos.length}/${total} comprobaciones OK, ${fallos.length} fallos.`);
      if (fallos.length > 0) {
        for (const f of fallos) {
          console.log(`  - ${f.nombre}${f.detalle ? `: ${f.detalle}` : ''}`);
        }
      }
      return fallos.length === 0;
    }
  };
}

/** Extrae el valor de un hidden input de un formulario HTML. */
export function campoOculto(html, nombre) {
  const re = new RegExp(`name="${nombre}"[^>]*value="([^"]*)"`);
  const m = re.exec(html);
  return m ? m[1] : '';
}
