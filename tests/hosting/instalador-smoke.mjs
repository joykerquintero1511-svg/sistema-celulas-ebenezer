#!/usr/bin/env node
/* ============================================================================
 * tests/hosting/instalador-smoke.mjs — Recorrido real del instalador web por HTTP
 * ----------------------------------------------------------------------------
 * Usa una copia desechable de dist/hosting y bases MariaDB desechables
 * (ebenezer_hosting_inst y ebenezer_hosting_inst_rest). Nunca toca
 * ebenezer_celulas ni Supabase real.
 *
 * Flujo A (JSON): pasos 1–6 con importación del fixture sintético, reimportación
 *   idempotente, admin enlazado al perfil admin sin email, PIN válidos, bloqueo.
 * Flujo B (REST): pasos 1–6 contra mock-supabase.mjs (paginación 500 en 500,
 *   URL inválida, clave rechazada 401).
 *
 * Requisitos: node scripts/empaquetar-hosting.mjs ejecutado antes; PHP y MariaDB
 * locales (rutas en tests/hosting/helpers.mjs o variables EB_PHP / EB_MYSQL…).
 * Uso: node tests/hosting/instalador-smoke.mjs
 * ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import {
  RAIZ, ENV, BASE_INSTALADOR, BASE_INSTALADOR_REST, mysql, consultar, reiniciarBase,
  crearCopiaPaquete, borrarDirectorio, iniciarServidorPhp, buscarPuerto, ClienteHttp,
  crearRunner, campoOculto, ejecutar
} from './helpers.mjs';
import { iniciarMockSupabase, FIXTURE } from './mock-supabase.mjs';

/** Extrae las filas de la tabla de PIN de la página final: [{nombre, telefono, pin}]. */
function leerPines(html) {
  const filas = [];
  const re = /<tr><td>([^<]*)<\/td><td>([^<]*)<\/td><td class="pin">([0-9]{6})<\/td><\/tr>/g;
  for (const m of html.matchAll(re)) {
    filas.push({ nombre: m[1], telefono: m[2], pin: m[3] });
  }
  return filas;
}

/** PIN válido: 4..8 dígitos, ni repetido ni secuencial. */
function pinValido(pin) {
  if (!/^[0-9]{4,8}$/.test(pin)) { return false; }
  let asc = true; let desc = true; let igual = true;
  for (let i = 1; i < pin.length; i += 1) {
    const a = pin.charCodeAt(i); const p = pin.charCodeAt(i - 1);
    if (a !== p + 1) { asc = false; }
    if (a !== p - 1) { desc = false; }
    if (a !== p) { igual = false; }
  }
  return !(igual || asc || desc);
}

/** Envía un formulario HTML (urlencoded) con la cookie del cliente. */
function enviarFormulario(cliente, ruta, campos) {
  const body = new URLSearchParams(campos).toString();
  return cliente.pedir(ruta, { metodo: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
}

/** Celdas <td> de la fila cuya primera celda es $etiqueta. */
function celdasFila(html, etiqueta) {
  const re = new RegExp(`<tr><td>${etiqueta}</td>((?:<td>[^<]*</td>)+)</tr>`);
  const m = re.exec(html);
  if (!m) { return null; }
  return Array.from(m[1].matchAll(/<td>([^<]*)<\/td>/g)).map((x) => x[1]);
}

/** Aplica un archivo SQL con el cliente mysql (para probar la idempotencia cruda). */
function mysqlArchivo(base, archivo) {
  const sql = fs.readFileSync(path.join(RAIZ, archivo), 'utf8');
  return mysql(sql, base);
}

/** Datos de conexión de la app para el formulario del paso 2. */
function conexion(base, password = ENV.DB_PASS) {
  return { host: ENV.DB_HOST, puerto: ENV.DB_PORT, nombre: base, usuario: ENV.DB_USER, password };
}

/** Recorre los pasos 1–3 comunes a ambos flujos. Devuelve {csrf}. */
async function pasosComunes(runner, cliente, base, docroot) {
  // Idempotencia cruda del SQL: 001 dos veces, 002 dos veces (sobre base limpia).
  const antes = mysqlArchivo(base, 'sql/001_esquema.sql');
  const antes2 = mysqlArchivo(base, 'sql/001_esquema.sql');
  const seed1 = mysqlArchivo(base, 'sql/002_datos_iniciales.sql');
  const seed2 = mysqlArchivo(base, 'sql/002_datos_iniciales.sql');
  runner.check('SQL 001 aplicado dos veces seguidas sin error', antes.status === 0 && antes2.status === 0, `${antes.stderr} ${antes2.stderr}`);
  runner.check('SQL 002 aplicado dos veces seguidas sin error', seed1.status === 0 && seed2.status === 0, `${seed1.stderr} ${seed2.stderr}`);
  const tablas = consultar('SHOW TABLES', base).map((f) => f[0]);
  runner.check('SQL crea exactamente las 7 tablas esperadas', tablas.length === 7 && ['perfiles', 'credenciales', 'reportes_celulas', 'config', 'migraciones', 'intentos_registro', 'auditoria'].every((t) => tablas.includes(t)), tablas.join(','));
  const config = consultar('SELECT clave, valor FROM config ORDER BY clave', base);
  runner.check('config tiene las 7 claves base', config.length === 7 && config.some(([k, v]) => k === 'instalado' && v === '0') && config.some(([k, v]) => k === 'moneda' && v === 'Bs'), JSON.stringify(config));
  // Un INSERT IGNORE posterior no pisa la moneda configurada.
  mysql("UPDATE config SET valor = 'USD' WHERE clave = 'moneda';", base);
  mysqlArchivo(base, 'sql/002_datos_iniciales.sql');
  const moneda = consultar("SELECT valor FROM config WHERE clave = 'moneda'", base)[0][0];
  runner.check('re-ejecutar 002 no pisa la moneda ya configurada', moneda === 'USD', moneda);
  mysql("UPDATE config SET valor = 'Bs' WHERE clave = 'moneda';", base);

  // ---- Paso 1 ----
  let r = await cliente.pedir('/instalar.php');
  runner.check('GET instalar.php → 200, paso 1 y aviso de instalador público', r.status === 200 && r.texto.includes('Paso 1 · Entorno y preferencias') && r.texto.includes('Instalador público'));
  const csrf = campoOculto(r.texto, 'csrf_token');
  runner.check('el formulario incluye token CSRF de 64 hex', /^[0-9a-f]{64}$/.test(csrf));
  runner.check('la comprobación de entorno muestra PHP y extensiones OK', r.texto.includes('PHP 8.1 o superior') && r.texto.includes('Extensión pdo_mysql') && !r.texto.includes('class="fallo"'));
  runner.check('el instalador envía cabeceras no-store y nosniff', (r.headers.get('cache-control') || '').includes('no-store') && r.headers.get('x-content-type-options') === 'nosniff');

  r = await enviarFormulario(cliente, '/instalar.php?paso=1', { moneda: 'Bs', inicio_semana: 'lunes' });
  runner.check('POST sin CSRF → no avanza y muestra error de sesión', r.status === 200 && r.location === '' && r.texto.includes('La sesión del instalador expiró'));

  r = await cliente.pedir('/instalar.php?paso=3');
  runner.check('no se puede saltar al paso 3 sin completar el 1 (redirige al siguiente paso permitido)', r.status === 303 && /paso=1$/.test(r.location), `status=${r.status} location=${r.location}`);

  r = await enviarFormulario(cliente, '/instalar.php?paso=1', { csrf_token: csrf, moneda: 'DemasiadoLarga', inicio_semana: 'lunes' });
  runner.check('moneda de más de 5 caracteres → error y no avanza', r.status === 200 && r.location === '' && r.texto.includes('La moneda debe tener entre 1 y 5 caracteres'));

  r = await enviarFormulario(cliente, '/instalar.php?paso=1', { csrf_token: csrf, moneda: 'Bs', inicio_semana: 'lunes' });
  runner.check('paso 1 válido → redirige (303) al paso 2', r.status === 303 && /paso=2$/.test(r.location), `status=${r.status} location=${r.location}`);

  // ---- Paso 2 ----
  r = await cliente.pedir('/instalar.php?paso=2');
  runner.check('GET paso 2 muestra el formulario de base de datos', r.status === 200 && r.texto.includes('Base de datos MySQL/MariaDB') && r.texto.includes('name="password"'));

  const mala = conexion(base, 'ClaveIncorrecta_Sintetica_999');
  r = await enviarFormulario(cliente, '/instalar.php?paso=2', Object.assign({ csrf_token: csrf }, mala));
  runner.check('contraseña de BD incorrecta → error seguro sin eco de la contraseña', r.status === 200 && r.location === '' && r.texto.includes('No se pudo conectar con la base de datos') && !r.texto.includes('ClaveIncorrecta_Sintetica_999'));

  r = await enviarFormulario(cliente, '/instalar.php?paso=2', Object.assign({ csrf_token: csrf }, conexion(base)));
  runner.check('conexión válida → redirige (303) al paso 3', r.status === 303 && /paso=3$/.test(r.location), `status=${r.status} location=${r.location} ${r.texto.slice(0, 200)}`);

  // ---- Paso 3 ----
  r = await cliente.pedir('/instalar.php?paso=3');
  runner.check('GET paso 3 muestra el botón «Aplicar esquema»', r.status === 200 && r.texto.includes('Aplicar esquema'));
  r = await enviarFormulario(cliente, '/instalar.php?paso=3', { csrf_token: csrf });
  runner.check('aplicar esquema → redirige al paso 3 con resultado', r.status === 303 && /paso=3$/.test(r.location), `status=${r.status}`);
  r = await cliente.pedir('/instalar.php?paso=3');
  const migraciones = consultar('SELECT nombre, checksum FROM migraciones ORDER BY nombre', base);
  runner.check('esquema aplicado: 7 tablas y 2 migraciones con checksum SHA-256', consultar('SHOW TABLES', base).length === 7 && migraciones.length === 2 && migraciones.every(([, c]) => /^[0-9a-f]{64}$/.test(c)) && r.texto.includes('El esquema está aplicado'));
  runner.check('el paso 3 muestra los checksums en pantalla', migraciones.every(([, c]) => r.texto.includes(c)));
  r = await enviarFormulario(cliente, '/instalar.php?paso=3', { csrf_token: csrf });
  runner.check('re-aplicar el esquema (mismo checksum) → omite y no duplica', r.status === 303 && consultar('SELECT COUNT(*) FROM migraciones', base)[0][0] === '2' && consultar('SELECT COUNT(*) FROM config', base)[0][0] === '7');
  return { csrf };
}

/** Verifica la instalación final (archivos, BD y API) tras pulsar «Finalizar». */
async function verificarInstalacion(runner, cliente, srv, docroot, base, opciones = {}) {
  const lockPath = path.join(docroot, 'config', 'instalar.lock');
  const configPath = path.join(docroot, 'config', 'config.php');
  runner.check('config/config.php y config/instalar.lock existen en el hosting', fs.existsSync(configPath) && fs.existsSync(lockPath));
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  runner.check('el lock es JSON sin secretos con version/instalado_en/app_version/schema_version', lock.version === 1 && lock.app_version === '3.0.0' && lock.schema_version === 3 && typeof lock.instalado_en === 'string' && Object.keys(lock).length === 4, JSON.stringify(lock));
  const lint = ejecutar(ENV.PHP, ['-l', configPath]);
  runner.check('config/config.php pasa php -l', lint.status === 0, lint.stdout + lint.stderr);
  const directo = ejecutar(ENV.PHP, [configPath]);
  runner.check('config/config.php ejecutado directamente no imprime nada', directo.status === 0 && directo.stdout === '' && directo.stderr === '', JSON.stringify(directo.stdout));
  const textoConfig = fs.readFileSync(configPath, 'utf8');
  runner.check('config.php contiene db, sesion, seguridad.ip_salt (64 hex) e instalado_en', /'db' =>/.test(textoConfig) && /'ip_salt' => '[0-9a-f]{64}'/.test(textoConfig) && /'instalado_en' =>/.test(textoConfig) && /'inactividad_seg' => 43200/.test(textoConfig));

  const filas = Object.fromEntries(consultar('SELECT clave, valor FROM config', base));
  runner.check("config.instalado = '1' y schema_version = 3", filas.instalado === '1' && filas.schema_version === '3' && filas.backend === 'php', JSON.stringify(filas));
  runner.check('moneda e inicio_semana guardados desde las preferencias', filas.moneda === 'Bs' && filas.inicio_semana === 'lunes' && typeof filas.instalado_en === 'string' && filas.instalado_en !== '');
  runner.check('auditoría de instalación registrada', Number(consultar("SELECT COUNT(*) FROM auditoria WHERE accion = 'instalacion'", base)[0][0]) >= 1);

  // Segunda visita: instalador bloqueado, sin nueva generación de PIN.
  const pinesAntes = consultar("SELECT COUNT(*) FROM credenciales WHERE tipo = 'pin'", base)[0][0];
  let r = await cliente.pedir('/instalar.php');
  runner.check('segunda visita a instalar.php → 403 «Instalación bloqueada»', r.status === 403 && r.texto.includes('Instalación bloqueada') && r.texto.includes(lock.instalado_en));
  r = await enviarFormulario(cliente, '/instalar.php?paso=6', { csrf_token: 'x' });
  runner.check('POST al instalador bloqueado → 403 sin efectos', r.status === 403 && consultar("SELECT COUNT(*) FROM credenciales WHERE tipo = 'pin'", base)[0][0] === pinesAntes);

  // Sin lock pero con config.php: bloqueo 'config' (instalación incompleta).
  const lockContenido = fs.readFileSync(lockPath);
  fs.unlinkSync(lockPath);
  r = await cliente.pedir('/instalar.php');
  runner.check('config.php sin lock → 403 «instalación incompleta»', r.status === 403 && r.texto.includes('instalación está incompleta'));
  fs.writeFileSync(lockPath, lockContenido);

  // API operativa con la configuración generada.
  const api = new ClienteHttp(srv.url);
  r = await api.iniciar();
  runner.check('GET capacidades → 200 modo seguro, schema_version 3, flags y csrf', r.status === 200 && r.json && r.json.ok === true && r.json.modo === 'seguro' && r.json.schema_version === 3 && r.json.reportes_ampliados === true && r.json.red_sector === true && r.json.instalado === true && r.json.moneda === 'Bs' && r.json.inicio_semana === 'lunes' && /^[0-9a-f]{64}$/.test(r.json.csrf_token || ''));
  runner.check('capacidades envía Content-Type JSON, Cache-Control no-store y nosniff', (r.headers.get('content-type') || '').startsWith('application/json') && (r.headers.get('cache-control') || '').includes('no-store') && r.headers.get('x-content-type-options') === 'nosniff');
  runner.check('sin cabeceras CORS', r.headers.get('access-control-allow-origin') === null);

  if (opciones.admin) {
    r = await api.api('login_admin', { json: { email: opciones.admin.email, password: opciones.admin.password } });
    runner.check('login_admin con el correo/contraseña del paso 5 → ok', r.json && r.json.ok === true && r.json.perfil && r.json.perfil.rol === 'admin', JSON.stringify(r.json));
  }
  if (opciones.pines && opciones.pines.length > 0) {
    for (const pin of opciones.pines.slice(0, 2)) {
      const otro = new ClienteHttp(srv.url);
      await otro.iniciar();
      r = await otro.api('login_lider', { json: { telefono: pin.telefono, pin: pin.pin } });
      runner.check(`login_lider con el PIN generado para ${pin.nombre} → ok y requiere_cambio`, r.json && r.json.ok === true && r.json.requiere_cambio === true && r.json.perfil && r.json.perfil.telefono === pin.telefono, JSON.stringify(r.json));
    }
  }
}

/** Flujo A: importación desde archivo JSON (fixture sintético). */
async function flujoJson() {
  const base = BASE_INSTALADOR;
  const runner = crearRunner('Instalador · flujo JSON (fixture sintético)');
  reiniciarBase(base);
  const docroot = crearCopiaPaquete('inst');
  const puerto = await buscarPuerto(8091);
  const srv = await iniciarServidorPhp(docroot, puerto);
  const cliente = new ClienteHttp(srv.url);
  let ok = false;
  try {
    const { csrf } = await pasosComunes(runner, cliente, base, docroot);
    let r = await cliente.pedir('/instalar.php?paso=4');
    runner.check('GET paso 4 muestra las tres opciones de importación', r.status === 200 && r.texto.includes('No importar') && r.texto.includes('Archivo JSON') && r.texto.includes('Supabase REST'));

    // Subida del fixture JSON.
    const subir = async () => {
      const fd = new FormData();
      fd.set('csrf_token', csrf);
      fd.set('modo', 'json');
      fd.set('archivo', new Blob([fs.readFileSync(FIXTURE)], { type: 'application/json' }), 'supabase-export.json');
      const respuesta = await fetch(`${srv.url}/instalar.php?paso=4`, { method: 'POST', body: fd, headers: { Cookie: cliente.cookieHeader() }, redirect: 'manual' });
      return { status: respuesta.status, location: respuesta.headers.get('location') || '', texto: await respuesta.text() };
    };
    r = await subir();
    runner.check('subir el JSON del fixture → redirige al resumen', r.status === 303 && /paso=4$/.test(r.location), `status=${r.status} ${r.texto.slice(0, 200)}`);
    r = await cliente.pedir('/instalar.php?paso=4');
    let perfilesFila = celdasFila(r.texto, 'Perfiles');
    let reportesFila = celdasFila(r.texto, 'Reportes');
    runner.check('resumen de perfiles: 4 leídos, 4 insertados, 0 duplicados/conflictos/inválidos', JSON.stringify(perfilesFila) === JSON.stringify(['4', '4', '0', '0', '0', '—']), JSON.stringify(perfilesFila));
    runner.check('resumen de reportes: 3 leídos, 2 insertados, 1 duplicado, 0 inválidos, 0 avisos', JSON.stringify(reportesFila) === JSON.stringify(['3', '2', '1', '—', '0', '0']), JSON.stringify(reportesFila));
    runner.check('la página de resumen ofrece «Continuar al administrador»', r.texto.includes('Continuar al administrador'));

    r = await subir();
    r = await cliente.pedir('/instalar.php?paso=4');
    perfilesFila = celdasFila(r.texto, 'Perfiles');
    reportesFila = celdasFila(r.texto, 'Reportes');
    runner.check('reimportar el mismo JSON no duplica: perfiles 0 insertados / 4 duplicados', JSON.stringify(perfilesFila) === JSON.stringify(['4', '0', '4', '0', '0', '—']), JSON.stringify(perfilesFila));
    runner.check('reimportar el mismo JSON no duplica: reportes 0 insertados / 3 duplicados', JSON.stringify(reportesFila) === JSON.stringify(['3', '0', '3', '—', '0', '0']), JSON.stringify(reportesFila));

    const ids = consultar('SELECT id, rol, aprobado, telefono, red, sector FROM perfiles ORDER BY id', base);
    runner.check('UUID de perfiles preservados (4 perfiles)', ids.length === 4 && ids[0][0] === '11111111-1111-4111-8111-111111111111' && ids[3][0] === '44444444-4444-4444-8444-444444444444', JSON.stringify(ids.map((f) => f[0])));
    runner.check('teléfonos normalizados y estado aprobado importado', ids[1][3] === '+584120000001' && ids[1][2] === '1' && ids[3][2] === '0' && ids[1][4] === 'Red Norte');
    const rep = consultar("SELECT fecha_reunion, ubicacion, red, sector, visitantes, miembros_nuevos, ofrenda, created_at FROM reportes_celulas ORDER BY fecha_reunion", base);
    runner.check('2 reportes insertados con id nuevo (no 901/902/903)', rep.length === 2 && consultar('SELECT MIN(id) FROM reportes_celulas', base)[0][0] !== '901');
    runner.check('reporte v3 conserva ofrenda 125.50 y created_at original', rep[0][6] === '125.50' && rep[0][7] === '2024-05-05 23:30:00', JSON.stringify(rep[0]));
    runner.check('reporte sin columnas v3 copia red/sector del perfil del líder y deja v3 en NULL', rep[1][2] === 'Red Norte' && rep[1][3] === 'Sector 1' && rep[1][4] === 'NULL' && rep[1][5] === 'NULL' && rep[1][6] === 'NULL', JSON.stringify(rep[1]));
    runner.check('auditoría de importación registrada (2 intentos, sin PII)', Number(consultar("SELECT COUNT(*) FROM auditoria WHERE accion = 'importacion'", base)[0][0]) === 2 && consultar("SELECT detalle FROM auditoria WHERE accion = 'importacion' LIMIT 1", base)[0][0].includes('insertados'));

    // ---- Paso 5 ----
    r = await cliente.pedir('/instalar.php?paso=5');
    runner.check('GET paso 5 muestra el formulario del administrador', r.status === 200 && r.texto.includes('Administrador del sistema'));
    const admin = { nombre_completo: 'Administradora Sintética', email: 'Admin@Ejemplo.test', password: 'ClaveAdmin_2026!' };
    r = await enviarFormulario(cliente, '/instalar.php?paso=5', { csrf_token: csrf, nombre_completo: admin.nombre_completo, email: admin.email, password: admin.password, password_confirmar: 'OtraCosa_2026' });
    runner.check('contraseñas distintas → error y no avanza', r.status === 200 && r.location === '' && r.texto.includes('no coinciden'));
    r = await enviarFormulario(cliente, '/instalar.php?paso=5', { csrf_token: csrf, nombre_completo: admin.nombre_completo, email: admin.email, password: 'corta', password_confirmar: 'corta' });
    runner.check('contraseña de menos de 8 caracteres → error', r.status === 200 && r.texto.includes('al menos 8 caracteres'));
    r = await enviarFormulario(cliente, '/instalar.php?paso=5', { csrf_token: csrf, nombre_completo: admin.nombre_completo, email: admin.email, password: admin.password, password_confirmar: admin.password });
    runner.check('administrador válido → redirige al paso 6', r.status === 303 && /paso=6$/.test(r.location), `status=${r.status} ${r.texto.slice(0, 200)}`);
    const perfilAdmin = consultar("SELECT id, nombre_completo, email, rol, aprobado, suspendido_en FROM perfiles WHERE id = '11111111-1111-4111-8111-111111111111'", base)[0];
    runner.check('el administrador importado sin email queda enlazado (mismo UUID, correo en minúsculas)', perfilAdmin[1] === admin.nombre_completo && perfilAdmin[2] === 'admin@ejemplo.test' && perfilAdmin[3] === 'admin' && perfilAdmin[4] === '1' && perfilAdmin[5] === 'NULL', JSON.stringify(perfilAdmin));
    const hashAdmin = consultar("SELECT hash, requiere_cambio FROM credenciales WHERE perfil_id = '11111111-1111-4111-8111-111111111111' AND tipo = 'password'", base)[0];
    runner.check('contraseña de administración guardada con password_hash (bcrypt)', hashAdmin && /^\$2y\$/.test(hashAdmin[0]) && hashAdmin[1] === '0' && !hashAdmin[0].includes(admin.password));

    // ---- Paso 6 ----
    r = await cliente.pedir('/instalar.php?paso=6');
    runner.check('GET paso 6 avisa de los PIN pendientes y muestra el botón «Finalizar instalación»', r.status === 200 && r.texto.includes('Finalizar instalación') && r.texto.includes('admin@ejemplo.test'));
    r = await enviarFormulario(cliente, '/instalar.php?paso=6', { csrf_token: csrf });
    runner.check('finalizar → 200 «Instalación completada» con verificación sin fallos', r.status === 200 && r.texto.includes('Instalación completada') && !r.texto.includes('class="fallo"') && r.texto.includes('Verificación final'), r.texto.slice(0, 300));
    runner.check('la página final no contiene la contraseña del admin ni hashes', !r.texto.includes(admin.password) && !r.texto.includes('$2y$'));
    const pines = leerPines(r.texto);
    runner.check('se muestran 2 PIN (líderes activos sin PIN: lider_celula y lider_red)', pines.length === 2, `pines=${pines.length}`);
    runner.check('todos los PIN tienen 6 dígitos y son válidos (sin repeticiones ni secuencias)', pines.length === 2 && pines.every((p) => /^[0-9]{6}$/.test(p.pin) && pinValido(p.pin)), pines.map((p) => p.pin).join(','));
    runner.check('la tabla de PIN identifica a cada líder con su teléfono', pines.some((p) => p.telefono === '+584120000001') && pines.some((p) => p.telefono === '584120000002'));
    const credPins = consultar("SELECT p.telefono, c.requiere_cambio FROM credenciales c JOIN perfiles p ON p.id = c.perfil_id WHERE c.tipo = 'pin' ORDER BY p.telefono", base);
    runner.check('credenciales PIN creadas con requiere_cambio=1 solo para los 2 líderes activos', credPins.length === 2 && credPins.every((f) => f[1] === '1') && credPins[0][0] === '+584120000001' && credPins[1][0] === '584120000002', JSON.stringify(credPins));
    runner.check('el líder pendiente no recibe PIN', consultar("SELECT COUNT(*) FROM credenciales WHERE perfil_id = '44444444-4444-4444-8444-444444444444'", base)[0][0] === '0');

    const datosLogin = [
      { nombre: 'Líder Activo Uno', telefono: '+584120000001', pin: pines.find((p) => p.telefono === '+584120000001').pin },
      { nombre: 'Líder Activo Dos', telefono: '584120000002', pin: pines.find((p) => p.telefono === '584120000002').pin }
    ];
    await verificarInstalacion(runner, cliente, srv, docroot, base, { admin: { email: 'admin@ejemplo.test', password: admin.password }, pines: datosLogin });
    ok = runner.resumen();
  } catch (error) {
    console.error('ERROR inesperado en el flujo JSON:', error);
    ok = false;
  } finally {
    srv.detener();
    borrarDirectorio(docroot);
  }
  return ok;
}

/** Flujo B: importación REST contra mock-supabase.mjs (paginación 500 en 500). */
async function flujoRest() {
  const base = BASE_INSTALADOR_REST;
  const runner = crearRunner('Instalador · flujo REST (mock Supabase, paginación 500)');
  reiniciarBase(base);
  const mock = await iniciarMockSupabase(0);
  const docroot = crearCopiaPaquete('instrest');
  const puerto = await buscarPuerto(8121);
  const srv = await iniciarServidorPhp(docroot, puerto, { EBENEZER_IMPORT_TEST_URL: mock.url });
  const cliente = new ClienteHttp(srv.url);
  let ok = false;
  try {
    const { csrf } = await pasosComunes(runner, cliente, base, docroot);

    // URL inválida (anti-SSRF): no debe contactar al mock.
    let r = await enviarFormulario(cliente, '/instalar.php?paso=4', { csrf_token: csrf, modo: 'rest', url: 'http://127.0.0.1:9999', anon_key: 'clave-sintetica' });
    runner.check('URL REST http/localhost → rechazada sin peticiones de red', r.status === 200 && r.texto.includes('La URL de Supabase no es válida') && mock.peticiones.length === 0);
    r = await enviarFormulario(cliente, '/instalar.php?paso=4', { csrf_token: csrf, modo: 'rest', url: 'https://otro-sitio.ejemplo.test', anon_key: 'clave-sintetica' });
    runner.check('URL REST con host ajeno a supabase.co → rechazada', r.status === 200 && r.texto.includes('La URL de Supabase no es válida') && mock.peticiones.length === 0);

    // Clave rechazada → 401 del mock → mensaje claro, sin escribir datos.
    r = await enviarFormulario(cliente, '/instalar.php?paso=4', { csrf_token: csrf, modo: 'rest', url: 'https://prueba.supabase.co', anon_key: 'rechazada' });
    runner.check('clave anon rechazada (401) → mensaje «Supabase rechazó la lectura» y sugiere JSON', r.status === 200 && r.texto.includes('Supabase rechazó la lectura') && r.texto.includes('exportación JSON') && !r.texto.includes('value="rechazada"') && !r.texto.includes('JWT verification failed'));
    runner.check('la clave anon no se imprime ni se filtra en la respuesta', !r.texto.includes('clave-sintetica') && consultar('SELECT COUNT(*) FROM perfiles', base)[0][0] === '0');
    mock.peticiones.length = 0;

    // Importación real desde el mock (paginación 500 en 500).
    r = await enviarFormulario(cliente, '/instalar.php?paso=4', { csrf_token: csrf, modo: 'rest', url: 'https://prueba.supabase.co/', anon_key: 'clave-sintetica' });
    runner.check('importación REST válida → redirige al resumen', r.status === 303 && /paso=4$/.test(r.location), `status=${r.status} ${r.texto.slice(0, 300)}`);
    r = await cliente.pedir('/instalar.php?paso=4');
    const perfilesFila = celdasFila(r.texto, 'Perfiles');
    const reportesFila = celdasFila(r.texto, 'Reportes');
    runner.check('REST perfiles: 504 leídos (2 páginas de 500), 504 insertados', JSON.stringify(perfilesFila) === JSON.stringify(['504', '504', '0', '0', '0', '—']), JSON.stringify(perfilesFila));
    runner.check('REST reportes: 503 leídos (2 páginas), 502 insertados, 1 duplicado', JSON.stringify(reportesFila) === JSON.stringify(['503', '502', '1', '—', '0', '0']), JSON.stringify(reportesFila));
    const pedidos = mock.peticiones.map((p) => `${p.ruta}?offset=${p.consulta.offset}&limit=${p.consulta.limit}`);
    runner.check('paginación: perfiles offset 0 y 500; reportes offset 0 y 500 (limit 500)', pedidos.filter((x) => x.startsWith('/rest/v1/perfiles')).length === 2 && pedidos.filter((x) => x.startsWith('/rest/v1/reportes_celulas')).length === 2 && pedidos.every((x) => x.endsWith('&limit=500')), pedidos.join(' | '));
    runner.check('BASE de datos: 504 perfiles y 502 reportes tras la importación', consultar('SELECT COUNT(*) FROM perfiles', base)[0][0] === '504' && consultar('SELECT COUNT(*) FROM reportes_celulas', base)[0][0] === '502');

    // Reimportación REST: todo duplicado, nada nuevo.
    r = await enviarFormulario(cliente, '/instalar.php?paso=4', { csrf_token: csrf, modo: 'rest', url: 'https://prueba.supabase.co', anon_key: 'clave-sintetica' });
    r = await cliente.pedir('/instalar.php?paso=4');
    runner.check('reimportar por REST no duplica (perfiles y reportes omitidos)', JSON.stringify(celdasFila(r.texto, 'Perfiles')) === JSON.stringify(['504', '0', '504', '0', '0', '—']) && JSON.stringify(celdasFila(r.texto, 'Reportes')) === JSON.stringify(['503', '0', '503', '—', '0', '0']), `${JSON.stringify(celdasFila(r.texto, 'Perfiles'))} / ${JSON.stringify(celdasFila(r.texto, 'Reportes'))}`);

    // Paso 5: el administrador enlazado debe ser el admin del fixture (el más antiguo sin email), no un relleno.
    const admin = { nombre_completo: 'Administradora REST', email: 'admin.rest@ejemplo.test', password: 'ClaveRest_2026!' };
    r = await enviarFormulario(cliente, '/instalar.php?paso=5', { csrf_token: csrf, nombre_completo: admin.nombre_completo, email: admin.email, password: admin.password, password_confirmar: admin.password });
    runner.check('paso 5 (REST) → redirige al paso 6', r.status === 303 && /paso=6$/.test(r.location));
    runner.check('se enlaza el perfil admin del fixture (más antiguo sin email)', consultar("SELECT email FROM perfiles WHERE id = '11111111-1111-4111-8111-111111111111'", base)[0][0] === 'admin.rest@ejemplo.test' && consultar("SELECT COUNT(*) FROM perfiles WHERE rol = 'admin'", base)[0][0] === '1');

    r = await cliente.pedir('/instalar.php?paso=6');
    r = await enviarFormulario(cliente, '/instalar.php?paso=6', { csrf_token: csrf });
    const pines = leerPines(r.texto);
    runner.check('finalizar (REST) → 200, verificación sin fallos y 2 PIN', r.status === 200 && r.texto.includes('Instalación completada') && !r.texto.includes('class="fallo"') && pines.length === 2 && pines.every((p) => pinValido(p.pin)), `pines=${pines.length}`);
    // En el flujo REST los perfiles del fixture son los primeros por id ('1'..'4' < 'f').
    const datosLogin = [
      { nombre: 'Líder Activo Uno', telefono: '+584120000001', pin: pines.find((p) => p.telefono === '+584120000001').pin },
      { nombre: 'Líder Activo Dos', telefono: '584120000002', pin: pines.find((p) => p.telefono === '584120000002').pin }
    ];
    await verificarInstalacion(runner, cliente, srv, docroot, base, { admin: { email: 'admin.rest@ejemplo.test', password: admin.password }, pines: datosLogin });
    ok = runner.resumen();
  } catch (error) {
    console.error('ERROR inesperado en el flujo REST:', error);
    ok = false;
  } finally {
    srv.detener();
    await mock.cerrar();
    borrarDirectorio(docroot);
  }
  return ok;
}

const okJson = await flujoJson();
const okRest = await flujoRest();
process.exit(okJson && okRest ? 0 : 1);
