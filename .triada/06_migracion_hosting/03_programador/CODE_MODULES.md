# CODE_MODULES.md — Red Ebenezer · Migración a hosting cPanel (PHP 8 + MySQL/MariaDB)

- Fase: Programador (Handoff 3 de la migración). Fecha: 2026-12-23.
- Insumos: `.triada/06_migracion_hosting/BRIEF.md`, `01_planificador/{BLUEPRINT_HOSTING.md, MYSQL_SCHEMA.sql, API_CONTRACT_HOSTING.yaml, MODULE_MATRIX_HOSTING.md}`.
- Alcance implementado: MOD-H01 … MOD-H12 del `MODULE_MATRIX_HOSTING.md`.
- Informe de pruebas: `VERIFICATION_REPORT.md`. Desviaciones: `DEVIATION_LOG.md`.

## 1. Archivos nuevos y modificados

### 1.1 Backend PHP (nuevo, `[N]`)

| Archivo | Módulo | Contenido |
|---|---|---|
| `api/index.php` | H02 | Front controller JSON: define `EBENEZER_API`, `display_errors=0`, UTC, manejador de errores → `ErrorException`, manejador de excepciones, `$rutas` (15 acciones → [método, handler]), comprobación de config/instalado, `sesion_iniciar()`, despacho, `request_id` para `error_log`, 404/405/500. |
| `api/lib/http.php` | H02 | `ApiException`, `api_error()`, `responder()`, `responder_error()` (fuerza `campos: {}` como objeto JSON), `mensaje_catalogo()`, `leer_json()`, `exigir_metodo()`. Guardia `EBENEZER_API`. |
| `api/lib/config.php` | H02 | `config_cargada()`, `cfg()`, `cfg_db()`, `cfg_sesion()`, `cfg_seguridad()`. Config ausente → 503 `CONFIG_INCOMPLETA`. |
| `api/lib/db.php` | H02 | `db()`, `db_transaccion()`, `db_ahora()`, `db_es_duplicado()`; DSN MySQL, `EMULATE_PREPARES=false`, `SET time_zone='+00:00'`. |
| `api/lib/validacion.php` | H02 | `pin_valido()`, `normalizar_telefono()`, `telefono_valido()`, `email_valido()`, `uuid_valido()`, `uuid_v4()`, `fecha_iso_valida()`, `hoy_caracas()`, `a_entero()`, `a_texto_limpio()`, `ofrenda_a_decimal()`. |
| `api/lib/sesion.php` | H03 | `sesion_iniciar()`, `peticion_https()`, `csrf_token()`, `csrf_rotar()`, `origen_peticion()`, `origen_permitido()`, `csrf_exigir()`, `sesion_borrar_slot()`, `sesion_slot()`, `sesion_guardar()`, `sesion_cerrar()`, `iso_utc()`, `perfil_publico()`, `reporte_publico()`, `es_admin_sesion()`. |
| `api/lib/autenticacion.php` | H03/H04 | `accion_capacidades()`, `accion_login_lider()`, `accion_login_admin()`, `accion_sesion()`, `accion_logout()`, `accion_registro()`, `accion_cambiar_pin()`, `ip_hash()`, `registrar_intento_registro()`, `restantes_registro()`, `credencial_registrar_fallo()`, `credencial_bloqueada()`, `credencial_lanzar_fallo()`; constante `EB_HASH_DUMMY`. |
| `api/lib/perfiles.php` | H06 | `exigir_admin()`, `bloquear_admins()`, `perfil_por_id()`, `contar_otros_admins()`, `guardar_pin_inicial()`, `accion_perfiles()`, `accion_perfil_actualizar()`, `accion_admin_aprobar()`, `accion_admin_suspender()`, `accion_admin_restablecer_pin()`. |
| `api/lib/reportes.php` | H05/H06 | `validar_reporte()`, `reporte_insertar()`, `buscar_reportes_lider()`, `accion_reporte_crear()`, `accion_mis_reportes()`, `accion_reportes()`. |
| `api/lib/auditoria.php` | H06 | `auditar()`. |

### 1.2 SQL (nuevo `[N]`)

| Archivo | Módulo | Contenido |
|---|---|---|
| `sql/001_esquema.sql` | H01 | Copia literal (SHA-256 `e5a0617a…789d39`) de `MYSQL_SCHEMA.sql`: 7 tablas, constraints, índices, FKs e `INSERT IGNORE` de `config`. |
| `sql/002_datos_iniciales.sql` | H01 | Solo el bloque `INSERT IGNORE INTO config …` (7 claves base). Idempotente. |

### 1.3 Instalador web (nuevo `[N]`)

| Archivo | Módulo | Contenido |
|---|---|---|
| `instalar.php` | H08 | Bloqueo por lock/config (403), sesión del instalador, transiciones de paso (`$_SESSION['inst_paso']`), despacho 1–6, captura genérica de errores. |
| `instalar-inc/bootstrap.php` | H08 | `EB_VERSION`, `EB_SCHEMA_VERSION`, `InstaladorError`, `inst_raiz/config_dir/sql_dir/config_path/lock_path`, `instalador_bloqueado()`, `inst_sesion_iniciar()`, `inst_csrf_token/exigir()`, `e()`, `redirigir_paso()`, `inst_paso_actual/marcar_paso()`, `inst_db()`, utilidades (UUID, email, teléfono, fechas UTC, escritura atómica, página de bloqueo). |
| `instalar-inc/entorno.php` | H08 | `comprobar_entorno()`, `inst_entorno_ok()`, `guardar_preferencias()`, `paso_entorno()`. |
| `instalar-inc/conexion.php` | H08 | `inst_validar_datos_bd()`, `version_soportada()`, `probar_conexion()`, `paso_bd()`. |
| `instalar-inc/esquema.php` | H08 | `ejecutar_sql()`, `aplicar_esquema()` (checksums SHA-256 en `migraciones`), `inst_estado_esquema()`, `paso_esquema()`. |
| `instalar-inc/importacion.php` | H09 | `validar_url_supabase()`, `importacion_base_http()`, `inst_http_get()`, `leer_supabase_rest()`, `leer_json_importado()`, `importar_datos()`, `inst_auditar_importacion()`, `paso_importacion()`. |
| `instalar-inc/administrador.php` | H08 | `crear_o_enlazar_admin()`, `paso_admin()`. |
| `instalar-inc/pins.php` | H08 | `inst_pin_valido()`, `generar_pin()`, `generar_pins_iniciales()`, `hay_pins_pendientes()`. |
| `instalar-inc/configuracion.php` | H08 | `escribir_config_php()`, `escribir_lock()`, `actualizar_config()`, `finalizar_instalacion()`, `paso_finalizar()`. |
| `instalar-inc/vista.php` | H08 | `inst_cabecera()`, `inst_pie()`, `inst_alertas()`, `inst_aviso()`, `inst_tabla_pins()`, `inst_lista_checks()`; CSS propio embebido, sin `<script>` ni `on*`. |

### 1.4 Frontend

| Archivo | Módulo | Cambio |
|---|---|---|
| `js/api-php.js` `[N]` | H07 | Adaptador `window.EbenezerAPI` para PHP (IIFE que retorna si `BACKEND !== 'php'`): `CLAVES` (7 claves), 23 métodos/utilitarios con la misma firma que `js/api.js` (`__backend`, `detectarModo`, `getModo`, `getCapacidades`, `loginLider`, `loginAdmin`, `sesionActual`, `cerrarSesion`, `registrarLider`, `crearReporte`, `listarMisReportes`, `cambiarPin`, `listarPerfiles`, `listarReportes`, `actualizarPerfil`, `aprobarLider`, `suspenderLider`, `restablecerPin`, `on`, `emitir`, `haySesionGuardada`, `getPerfilAdminMemoria`, `normalizarTelefono`, `telefonoValido`), CSRF en `sessionStorage` + cabecera `X-CSRF-Token`, reintento único tras 403, eventos `ebenezer:*`, pistas de sesión por pestaña. |
| `index.html`, `registro.html`, `lider.html`, `admin.html`, `reportes.html` `[M]` | H07 | Único cambio: línea `<script src="js/api-php.js"></script>` justo después de `<script src="js/api.js"></script>` (verificado por el empaquetador; en modo Supabase no se activa). |
| `.gitignore` `[M]` | H11 | `dist/`, `config/config.php`, `config/instalar.lock`. |
| `package.json` `[M]` | H11 | Scripts `empaquetar:hosting` y `test:hosting`. |

No se modificaron `js/api.js`, `js/auth.js`, `js/ui.js`, `js/fechas.js`, `js/lider.js`, `js/admin.js`, `js/reportes.js`, `js/reportes-core.js`, `js/informe-ui.js`, `js/exportacion.js`, `js/errores.js`, `js/supabase-config.js` del repo, ni CSS, imágenes o logo.

### 1.5 Hosting, empaquetado y documentación (nuevo `[N]`)

| Archivo | Módulo | Contenido |
|---|---|---|
| `hosting/.htaccess` | H10 | Literal de §10.1 del Blueprint: `Options -Indexes`, cabeceras de seguridad + CSP, bloqueo de archivos ocultos, `RewriteRule` `[F]` para `config|sql|instalar-inc|api/lib`. |
| `hosting/htaccess/api.htaccess` | H10 | `Options -Indexes`, `Cache-Control: no-store`, `nosniff`, `Referrer-Policy: no-referrer`. |
| `hosting/htaccess/{config,sql,instalar-inc,api-lib}.htaccess` | H10 | `Require all denied` (con variante Apache 2.2). |
| `hosting/js/supabase-config.js` | H10 | Config pública en modo PHP: `BACKEND: 'php'`, `API_BASE: 'api/index.php'`, claves Supabase vacías, `supabaseClient = null`, sin `createClient`. |
| `hosting/config.example.php` | H10 | Documentación sin secretos de las claves de `config/config.php`; ejecutarlo no imprime nada. |
| `hosting/LEEME-HOSTING.md` | H12 | Guía para el dueño del hosting (subida, BD, instalador, PIN, verificación, seguridad, actualización, recuperación de admin, problemas). |
| `scripts/empaquetar-hosting.mjs` | H11 | `leerListaBlanca()`, `transformarHtml()`, `copiar()`, `validarSalida()`, `crearZip()`, `main()`; ZIP propio con deflate + CRC-32; construcción en `dist/.hosting-tmp` y publicación atómica; código ≠ 0 sin `dist/hosting` parcial. |
| `docs/MIGRACION_HOSTING.md` | H12 | Guía del desarrollador: arquitectura, mapa acción→handler→tabla, empaquetado, pruebas locales, actualización, riesgos. |

### 1.6 Pruebas (nuevo `[N]`, no se empaquetan)

| Archivo | Contenido |
|---|---|
| `tests/hosting/helpers.mjs` | Rutas de PHP/MySQL/Chrome, creación/borrado de bases desechables, copia temporal de `dist/hosting`, servidor `php -S`, `ClienteHttp` con cookie jar + CSRF, runner de checks, fechas de Caracas. |
| `tests/hosting/mock-supabase.mjs` | REST falso: 504 perfiles y 503 reportes sintéticos paginados de 500 en 500; 401 con clave `rechazada`. |
| `tests/hosting/fixtures/supabase-export.json` | Fixture sintético: 4 perfiles (admin sin email, 2 líderes activos, 1 pendiente) y 3 reportes (1 sin columnas v3, 1 fecha duplicada). Sin datos personales reales. |
| `tests/hosting/setup-api.php` | Prepara una copia temporal de `dist/hosting` con esquema, 2 administradores y `config.php` (solo pruebas; nunca escribe el `config/` del repo). |
| `tests/hosting/instalador-smoke.mjs` | Recorrido HTTP real del instalador: flujo JSON (fixture) y flujo REST (mock). |
| `tests/hosting/api-smoke.mjs` | Contrato completo de la API contra MariaDB. |
| `tests/hosting/smoke-php.mjs` | Smoke Playwright de la UI en modo PHP + comprobación de inactividad de `api-php.js` en modo Supabase. |
| `tests/hosting/empaquetado.test.mjs` | `node:test` del empaquetador, árbol, ZIP y validaciones. |

### 1.7 Artefactos generados (ignorados por git)

- `dist/hosting/` — 59 archivos, 1.781.595 bytes (sin `config/config.php` ni lock).
- `dist/ebenezer-hosting.zip` — 59 archivos, 1.025.779 bytes, SHA-256 `97c8c641518c1e6a47591fdb9304a92401990fdcd5e71250a47dbf6826bda1a3`.

### 1.8 Documentación de coordinación

- `.triada/CHANGE_NOTES.md` → `CN-007 · ADR de migración a hosting cPanel (PHP 8 + MySQL/MariaDB)`.
- `.triada/06_migracion_hosting/03_programador/{CODE_MODULES.md, VERIFICATION_REPORT.md, DEVIATION_LOG.md}` (este directorio).
- No se tocaron `.triada/00`–`05` ni `01_planificador`.

## 2. Mapa de acciones de la API

| Acción | Método | Handler (archivo) | Permiso |
|---|---|---|---|
| `capacidades` | GET | `accion_capacidades` (`autenticacion.php`) | anónimo |
| `login_lider` | POST | `accion_login_lider` (`autenticacion.php`) | anónimo |
| `login_admin` | POST | `accion_login_admin` (`autenticacion.php`) | anónimo |
| `sesion` | GET | `accion_sesion` (`autenticacion.php`) | anónimo (idempotente) |
| `logout` | POST | `accion_logout` (`autenticacion.php`) | anónimo |
| `registro` | POST | `accion_registro` (`autenticacion.php`) | anónimo (rate limit por IP) |
| `reporte_crear` | POST | `accion_reporte_crear` (`reportes.php`) | slot líder |
| `mis_reportes` | GET | `accion_mis_reportes` (`reportes.php`) | slot líder |
| `cambiar_pin` | POST | `accion_cambiar_pin` (`autenticacion.php`) | slot líder |
| `perfiles` | GET | `accion_perfiles` (`perfiles.php`) | slot admin |
| `reportes` | GET | `accion_reportes` (`reportes.php`) | slot admin |
| `perfil_actualizar` | POST | `accion_perfil_actualizar` (`perfiles.php`) | slot admin |
| `admin_aprobar` | POST | `accion_admin_aprobar` (`perfiles.php`) | slot admin |
| `admin_suspender` | POST | `accion_admin_suspender` (`perfiles.php`) | slot admin |
| `admin_restablecer_pin` | POST | `accion_admin_restablecer_pin` (`perfiles.php`) | slot admin |

## 3. Comandos relevantes

```bash
# Empaquetar (genera dist/hosting y dist/ebenezer-hosting.zip)
node scripts/empaquetar-hosting.mjs            # npm run empaquetar:hosting

# Lint PHP (repo y paquete)
php -l api/index.php; php -l api/lib/*.php; php -l instalar.php; php -l instalar-inc/*.php

# Pruebas de hosting (requieren dist/hosting recién empaquetado y PHP + MariaDB locales)
node --test tests/hosting/empaquetado.test.mjs # npm run test:hosting
node tests/hosting/instalador-smoke.mjs
node tests/hosting/api-smoke.mjs
node tests/hosting/smoke-php.mjs

# Regresión de la app Supabase del repositorio
npm test
node scripts/verificar.mjs

# Servir el paquete en local (tras instalarlo en una copia, nunca en dist/hosting)
php -S 127.0.0.1:8090 -t dist/hosting
```

Rutas de las herramientas locales y variables de entorno: `docs/MIGRACION_HOSTING.md` §3 y `tests/hosting/helpers.mjs`.
