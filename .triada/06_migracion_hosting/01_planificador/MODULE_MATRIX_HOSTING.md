# MODULE_MATRIX_HOSTING.md — Red Ebenezer · Migración a hosting cPanel (PHP 8 + MySQL)

- **Fase**: Planificador (Handoff 1 de la migración). Fecha: 2026-12-23.
- **Compañeros**: `BLUEPRINT_HOSTING.md` (diseño y flujos), `API_CONTRACT_HOSTING.yaml` (contrato exacto), `MYSQL_SCHEMA.sql` (DDL).
- **Uso por el Programador**: este archivo fija **qué archivos crear/modificar, con qué nombres de funciones y endpoints, en qué orden y con qué criterios de aceptación**. Los nombres son canónicos; cualquier cambio exige ADR en `.triada/CHANGE_NOTES.md`.

## 1. Reglas de la fase de implementación

1. No se modifican `js/api.js`, `js/auth.js`, `js/ui.js`, `js/fechas.js`, `js/lider.js`, `js/admin.js`, `js/reportes.js`, `js/reportes-core.js`, `js/informe-ui.js`, `js/exportacion.js`, `js/errores.js`, CSS, imágenes ni `js/supabase-config.js` del repo.
2. Únicos cambios en frontend: crear `js/api-php.js` e insertar `<script src="js/api-php.js"></script>` tras `js/api.js` en las 5 páginas.
3. PHP puro (sin Composer). Las consultas son PDO preparadas; los `LIMIT` se insertan como enteros validados. Los timestamps se manejan en UTC y se serializan ISO-8601 UTC.
4. Ningún endpoint devuelve `sesion_version`, hashes, PIN, contraseñas ni trazas. Los logs no contienen PII ni secretos.
5. Los mensajes de error y los nombres de `campos` son los de `js/errores.js` y `validation.mensajes_campos` del contrato.
6. El Programador prueba en `dist/hosting` (nunca escribe `config/config.php` dentro del repo) y registra resultados observados en `.triada/03_programador/VERIFICATION_REPORT.md` (o el informe de la fase de hosting que indique el orquestador). Las desviaciones van a `DEVIATION_LOG.md`.

## 2. Matriz de módulos

| Módulo | Responsabilidad | Requisitos | Depende de | Endpoints / pantallas | Roles | Criterio de aceptación (resumen) |
|---|---|---|---|---|---|---|
| **MOD-H01** Esquema MySQL y datos iniciales | DDL idempotente de las 7 tablas, constraints, índices, FKs y filas base de `config` | RF-H-02, RF-H-11, RNF-H-05 | — | `sql/001_esquema.sql`, `sql/002_datos_iniciales.sql`; lo aplica el instalador | — | Aplicar 001+002 dos veces sobre BD limpia no falla ni duplica; existen todas las tablas/índices/FKs; `config` tiene las 7 claves base del seed (`instalado_en` la añade el instalador); el 2.º `INSERT IGNORE` no pisa `moneda` |
| **MOD-H02** Núcleo de la API PHP | Front controller, routing, JSON, catálogo de errores, config, PDO, validadores; `capacidades` | RF-H-01, RF-H-02, RNF-H-02/04/05 | MOD-H01 | `api/index.php`, `api/lib/{http,config,db,validacion}.php`; `GET capacidades` | anónimo | `php -l` limpio; `capacidades` responde el JSON exacto con `schema_version:3` y flags `true`; config ausente → 503 `CONFIG_INCOMPLETA`; acción desconocida → 404; método incorrecto → 405; sin warnings en el cuerpo |
| **MOD-H03** Sesión, CSRF y autenticación | Cookie/sesión PHP, dos slots, CSRF, rate limit, login líder/admin, `sesion`, `logout`, `cambiar_pin` | RF-H-02, RF-H-03, RF-H-04, RF-H-06, RF-H-08, RNF-H-01/03 | MOD-H02 | `api/lib/{sesion,autenticacion}.php`; `login_lider`, `login_admin`, `sesion`, `logout`, `cambiar_pin` | anónimo, líder, admin | Login correcto crea slot y rota ID+CSRF; 5 fallos → `CUENTA_BLOQUEADA` con `bloqueado_hasta`; PIN correcto con perfil pendiente/suspendido → código correspondiente; POST sin CSRF → 403; `cambiar_pin` invalida otra sesión del mismo perfil |
| **MOD-H04** Registro público | Alta de perfil pendiente y rate limit por IP | RF-H-05 | MOD-H03 | `accion_registro` en `autenticacion.php`; `intentos_registro` | anónimo | Alta correcta devuelve `{ok:true,id}` y el perfil queda `aprobado=0` sin credencial; teléfono repetido → `TELEFONO_REGISTRADO`; intento 31 en 10 min → 429 `DEMASIADAS_SOLICITUDES` |
| **MOD-H05** Reportes del líder | Alta validada con snapshot red/sector y duplicado; historial con búsqueda | RF-H-07, RNF-H-02 | MOD-H03 | `api/lib/reportes.php` (`accion_reporte_crear`, `accion_mis_reportes`) | líder | Cada validación devuelve `VALIDACION` con el campo y mensaje esperados; duplicado → `REPORTE_DUPLICADO`; `ofrenda "125,5"` se guarda `125.50` y se devuelve `125.5`; `mis_reportes` ordena y busca como el contrato |
| **MOD-H06** Administración y auditoría | Listado/edición de perfiles, aprobar/suspender/restablecer PIN, listado de reportes, auditoría | RF-H-09, RF-H-10, RNF-H-08 | MOD-H03, MOD-H05 | `api/lib/{perfiles,auditoria}.php`, `accion_reportes` en `reportes.php`; `perfiles`, `reportes`, `perfil_actualizar`, `admin_aprobar`, `admin_suspender`, `admin_restablecer_pin` | admin, lider_red | Slot líder en acción admin → 403 `NO_AUTORIZADO`; degradar al último admin → `ULTIMO_ADMIN`; objetivo `admin`/self → `NO_PERMITIDO`; suspender revoca la sesión del líder en la siguiente petición; cada mutación deja fila en `auditoria` sin secretos |
| **MOD-H07** Adaptador `js/api-php.js` y carga en páginas | Interfaz intercambiable con `EbenezerAPI`: fetch JSON, CSRF, eventos, pistas de sesión, caché de modo | RF-H-14, RF-H-15, RNF-H-09 | Contrato (MOD-H02…H06) | `js/api-php.js`; 5 HTML | todos | En modo PHP, `window.EbenezerAPI.__backend === 'php'` y la UI funciona sin cambios; en modo Supabase (`BACKEND` ausente) `__backend === undefined`, no se emite nada y `npm test` pasa; métodos y formas de retorno según `adapter_api_php.metodos` |
| **MOD-H08** Instalador web | Wizard 1–6, bloqueo por lock/config, conexión, esquema, admin, PIN, `config.php` atómico, lock | RF-H-11, RNF-H-01/07 | MOD-H01, MOD-H02 | `instalar.php`, `instalar-inc/{bootstrap,entorno,conexion,esquema,administrador,pins,configuracion,vista}.php` | visitante antes del lock | Recorrido completo por HTTP crea `config/config.php` y `config/instalar.lock`; segunda visita → 403 bloqueado; HTML sin contraseñas; PIN visibles una sola vez y válidos; admin puede iniciar sesión con la contraseña elegida |
| **MOD-H09** Importación Supabase/JSON | Lectura REST paginada o JSON, validación, dedupe, inserción transaccional y resumen | RF-H-12 | MOD-H08, MOD-H01 | `instalar-inc/importacion.php`; paso 4 | visitante antes del lock | Fixture con 4 perfiles/3 reportes (uno con campos v3 ausentes, uno duplicado, un admin sin email): UUID preservados, reportes con id nuevo, duplicados omitidos y contados, admin enlazado en paso 5; REST con `mock-supabase.mjs` pagina de 500 en 500 |
| **MOD-H10** Configuración de hosting y endurecimiento | `.htaccess` raíz y de subcarpetas, config PHP-mode, ejemplo de config | RF-H-13, RNF-H-07 | MOD-H02, MOD-H07, MOD-H08 | `hosting/.htaccess`, `hosting/htaccess/*.htaccess`, `hosting/js/supabase-config.js`, `hosting/config.example.php` | — | El paquete lleva los `.htaccess` en su destino; `js/supabase-config.js` del paquete tiene `BACKEND:'php'` y no llama a `createClient`; `config.php` ejecutado directamente no imprime nada |
| **MOD-H11** Empaquetado | Construir `dist/hosting/` por lista blanca, transformar HTML, validar y crear ZIP sin dependencias | RF-H-13 | MOD-H01…H10 | `scripts/empaquetar-hosting.mjs`, `package.json`, `.gitignore` | — | `node scripts/empaquetar-hosting.mjs` termina con código 0; árbol y ZIP coinciden; prohibidos ausentes; HTML sin `supabase-js` y con `api-php.js`; ZIP extraíble |
| **MOD-H12** Documentación y verificación | `LEEME-HOSTING.md`, `docs/MIGRACION_HOSTING.md`, pruebas locales, smoke PHP, ADR de migración | RF-H-15, RNF-H-06/08 | Todos | `hosting/LEEME-HOSTING.md`, `docs/MIGRACION_HOSTING.md`, `tests/hosting/*`, `.triada/CHANGE_NOTES.md` | — | Documento con pasos exactos de subida/instalación/verificación/recuperación; pruebas ejecutadas y registradas con comandos y resultados; lo no ejecutado declarado |

## 3. Archivos exactos y funciones por módulo

### MOD-H01 · SQL

- `sql/001_esquema.sql`: copia literal de `MYSQL_SCHEMA.sql` (incluye el `INSERT IGNORE` final). `sql/002_datos_iniciales.sql`: solo el bloque `INSERT IGNORE INTO config …`.
- Sin `DELIMITER`, triggers ni `DROP`. Las sentencias se separan por `;` a fin de línea (el instalador las parte así).

### MOD-H02 · Núcleo (`api/index.php`, `api/lib/http.php`, `config.php`, `db.php`, `validacion.php`)

| Archivo | Símbolos obligatorios |
|---|---|
| `api/index.php` | `EBENEZER_API`; `$rutas` (acción → `[método, handler]`); `display_errors=0`; `date_default_timezone_set('UTC')`; `set_error_handler` → `ErrorException`; `set_exception_handler`; dispatch; catch `ApiException` y `Throwable`; `request_id` para logs |
| `api/lib/http.php` | `class ApiException`; `api_error(string $codigo, array $extra = [], int $http = 200, ?string $mensaje = null): never`; `responder(array $datos, int $http = 200): never`; `responder_error(ApiException $e): never`; `mensaje_catalogo(string $codigo): string`; `leer_json(): array`; `exigir_metodo(string $metodo): void` |
| `api/lib/config.php` | `config_cargada(): bool`; `cfg(string $ruta, $defecto = null)`; `cfg_db(): array`; `cfg_sesion(): array`; `cfg_seguridad(): array` |
| `api/lib/db.php` | `db(): PDO`; `db_transaccion(callable $fn)`; `db_ahora(): string`; `db_es_duplicado(PDOException $e): bool` |
| `api/lib/validacion.php` | `pin_valido(string $pin): bool`; `normalizar_telefono(string $tel): string`; `telefono_valido(string $tel): bool`; `email_valido(string $email): bool`; `uuid_valido(string $id): bool`; `uuid_v4(): string`; `fecha_iso_valida(string $fecha): bool`; `hoy_caracas(): string`; `a_entero($valor, ?int $defecto = 0): ?int`; `a_texto_limpio($valor, int $max): ?string`; `ofrenda_a_decimal($valor, ?string &$error = null): ?string` |

Notas: `mensaje_catalogo()` replica literalmente `MENSAJES` de `js/errores.js`. `api/index.php` define `EBENEZER_API` **antes** de cargar `api/lib/*`; todos los archivos de `api/lib/` (incluido `http.php`) inician con `if (!defined('EBENEZER_API')) { http_response_code(404); exit; }`. `http.php` no depende de `config.php`.

### MOD-H03 · Sesión y autenticación (`api/lib/sesion.php`, `autenticacion.php`)

| Archivo | Símbolos obligatorios |
|---|---|
| `api/lib/sesion.php` | `sesion_iniciar(): void`; `csrf_token(): string`; `csrf_rotar(): string`; `csrf_exigir(): void`; `origen_permitido(): bool`; `sesion_slot(string $tipo): ?array`; `sesion_guardar(string $tipo, array $perfil, bool $requiere_cambio = false): void`; `sesion_cerrar(?string $tipo = null): void`; `perfil_publico(array $fila): array`; `reporte_publico(array $fila): array`; `iso_utc(?string $datetime): ?string`; `es_admin_sesion(): bool` |
| `api/lib/autenticacion.php` | `accion_capacidades(): array`; `accion_login_lider(): array`; `accion_login_admin(): array`; `accion_sesion(): array`; `accion_logout(): array`; `accion_registro(): array`; `accion_cambiar_pin(): array` |

Reglas de implementación:

- `sesion_slot($tipo)`: si no hay slot → `null`; si `expira_en <= time()` → borra slot y `null`; consulta perfil + (para `lider`) credencial `pin`; comprueba estado, rol (para `admin`) y `sesion_version`; si falla borra el slot; si pasa renueva `expira_en = time() + inactividad_seg` y `requiere_cambio` (líder) y devuelve el perfil.
- `csrf_exigir()`: solo para POST; lee `$_SERVER['HTTP_X_CSRF_TOKEN']` o `$_POST['csrf_token']`; `hash_equals`; `origen_permitido()` si hay `Origin`; fallo → `api_error('NO_AUTORIZADO', [], 403)`.
- `accion_login_lider/admin`: transacción con `FOR UPDATE` sobre la credencial; bloqueo y contadores de §5.4 del Blueprint; `session_regenerate_id(true)` antes de guardar el slot; `csrf_rotar()`; respuesta con `csrf_token`.
- `accion_cambiar_pin`: exige slot líder; valida `pin_nuevo` (formato/trivial/distinto) antes de contar el intento; `FOR UPDATE` de la credencial; bloqueo; `password_verify` del actual; actualiza hash, `requiere_cambio=0`, contadores; `sesion_version = sesion_version + 1`; actualiza el slot actual (`sesion_version` y `requiere_cambio=false`) en la misma petición.

### MOD-H04 · Registro

- `accion_registro()` en `autenticacion.php`: `csrf_exigir()`; `registrar_intento_registro()` (inserta fila y cuenta en ventana; >30 → `api_error('DEMASIADAS_SOLICITUDES', [], 429)`; limpia filas >24 h); validación; transacción: `SELECT id FROM perfiles WHERE telefono=? LIMIT 1 FOR UPDATE` → si existe `TELEFONO_REGISTRADO`; `INSERT` con `uuid_v4()`; devuelve `['id' => $id]`; captura 1062 → `TELEFONO_REGISTRADO`.
- Helpers en `autenticacion.php`: `ip_hash(): string`, `registrar_intento_registro(): void`, `restantes_registro(): int`.

### MOD-H05 · Reportes del líder

- `api/lib/reportes.php`: `accion_reporte_crear(): array`; `accion_mis_reportes(): array`; `accion_reportes(): array`; helpers `validar_reporte(array $d): array` (devuelve `[$datos, $campos]`), `buscar_reportes_lider(string $liderId, int $limite, string $busqueda): array`.
- `accion_reporte_crear`: `csrf_exigir()`; `sesion_slot('lider')` o `api_error('SESION_INVALIDA')`; si el perfil no está activo → `CUENTA_NO_ACTIVA`; validar; `INSERT` con `red`/`sector` del perfil; 1062 → `REPORTE_DUPLICADO`; `['id' => (int) $pdo->lastInsertId()]`.
- `accion_mis_reportes`: `sesion_slot('lider')`; `limite = max(1, min(100, (int) ($_GET['limite'] ?? 20) ?: 20))`; `busqueda = mb_substr(trim((string) ($_GET['busqueda'] ?? '')), 0, 100)`; consulta con `LOCATE` y, si la búsqueda tiene forma `d/m/aaaa`, `OR fecha_reunion = :fecha_iso`; devuelve `['reportes' => array_map('reporte_publico', $filas)]`.
- `accion_reportes`: `csrf` no; `sesion_slot('admin')` o `api_error('NO_AUTORIZADO', [], 403)`; SELECT de todos los reportes ordenados; `['reportes' => …]`.

### MOD-H06 · Administración (`api/lib/perfiles.php`, `auditoria.php`, `reportes.php`)

| Archivo | Símbolos obligatorios |
|---|---|
| `api/lib/perfiles.php` | `accion_perfiles(): array`; `accion_perfil_actualizar(): array`; `accion_admin_aprobar(): array`; `accion_admin_suspender(): array`; `accion_admin_restablecer_pin(): array`; helpers `bloquear_admins(PDO $pdo): array`, `perfil_por_id(PDO $pdo, string $id, bool $bloquear = false): ?array`, `exigir_admin(): array`, `contar_otros_admins(PDO $pdo, string $exceptoId): int` |
| `api/lib/auditoria.php` | `auditar(string $accion, ?string $entidad = null, ?string $entidadId = null, array $detalle = []): void` |

Reglas: orden de bloqueo «conjunto de admins activos → objetivo»; `exigir_admin()` devuelve el perfil del slot admin o `api_error('NO_AUTORIZADO', [], 403)`. `accion_perfil_actualizar` valida contra la lista blanca y los mensajes de `js/api.js`; claves desconocidas se ignoran; `cambios` vacío → `VALIDACION` con `campos: {}`; duplicado de teléfono (1062) → `VALIDACION` `campos.telefono`. `auditar()` nunca lanza; si falla, `error_log`.

### MOD-H07 · Adaptador

- `js/api-php.js`: IIFE `(function (root) { 'use strict'; if (!root.EBENEZER_CONFIG || root.EBENEZER_CONFIG.BACKEND !== 'php') { return; } … root.EbenezerAPI = api; })(window);`
- Implementa exactamente `adapter_api_php.metodos` del contrato. Funciones internas sugeridas: `config()`, `errores()`, `peticion(accion, opciones)`, `guardarModo`, `leerModo`, `asegurarModo`, `marcarPista(tipo, valor)`, `csrfGuardar`, `csrfLeer`, `emitir`, `on`, `mapearRespuesta`.
- `peticion()`: construye la URL con `encodeURIComponent`; en POST envía `JSON.stringify(cuerpo)`; si la respuesta no es JSON → lanza/retorna error interno `ERROR_RED`; guarda `csrf_token` si viene; en POST con `NO_AUTORIZADO` refresca `capacidades` y reintenta una vez.
- Las validaciones locales de `loginLider`, `loginAdmin` y `registrarLider` deben producir los mismos `campos` que `api.js`: `{telefono}`, `{pin}`, `{'admin-email'}` / `{'admin-password'}`, `{nombre_completo, telefono, categoria_predeterminada}`.
- Las 5 páginas: inserción literal de `<script src="js/api-php.js"></script>` después de `<script src="js/api.js"></script>`.

### MOD-H08 / MOD-H09 · Instalador e importación

- `instalar.php`: incluye `instalar-inc/bootstrap.php`, determina el paso (`?paso=1..6`, por defecto 1), valida transiciones (no se puede saltar al paso N sin completar los anteriores; el estado vive en `$_SESSION['inst_paso']`), despacha a las funciones de cada `instalar-inc/*.php` y pinta con `vista.php`.
- `instalar-inc/bootstrap.php`: `EBENEZER_INSTALADOR`, `EB_VERSION='3.0.0'`, `EB_SCHEMA_VERSION=3`, `instalador_bloqueado(): ?string` (`'lock'` | `'config'` | `null`), `inst_sesion_iniciar()`, `inst_csrf_token()`, `inst_csrf_exigir()`, `e($texto): string`, `redirigir_paso(int $paso): never`, `inst_db(): PDO` (desde `$_SESSION['inst_db']`), `inst_config_dir(): string`, `inst_sql_dir(): string`.
- `entorno.php`: `comprobar_entorno(): array` (lista `[requisito, ok, detalle]`), `paso_entorno(): void`, `guardar_preferencias(): void`.
- `conexion.php`: `probar_conexion(array $datos): array` (lanza `InstaladorError` con mensaje seguro), `paso_bd(): void`, `version_soportada(string $version): bool`.
- `esquema.php`: `ejecutar_sql(PDO $pdo, string $archivo): int`, `aplicar_esquema(PDO $pdo): array` (incluye checksums y registro en `migraciones`).
- `importacion.php`: `leer_supabase_rest(string $url, string $anon): array` (pagina 500; devuelve `['perfiles' => [], 'reportes_celulas' => []]`), `leer_json_importado(array $archivo): array`, `importar_datos(PDO $pdo, array $datos): array` (resumen de `entities.resumen_importacion`), `paso_importacion(): void`, `validar_url_supabase(string $url): bool`.
- `administrador.php`: `crear_o_enlazar_admin(PDO $pdo, string $nombre, string $email, string $password): string` (id del perfil), `paso_admin(): void`.
- `pins.php`: `generar_pin(): string`, `generar_pins_iniciales(PDO $pdo): array` (lista `['nombre_completo', 'telefono', 'pin']`), `hay_pins_pendientes(PDO $pdo): bool`.
- `configuracion.php`: `escribir_config_php(array $datos): void`, `escribir_lock(): void`, `finalizar_instalacion(): array` (devuelve `['pins' => [...], 'verificacion' => [...]]`), `actualizar_config(PDO $pdo, array $valores): void`.
- `vista.php`: `inst_cabecera(int $paso, string $titulo)`, `inst_pie()`, `inst_alertas(array $errores)`, `inst_tabla_pins(array $pins)`. Las páginas del wizard no usan `<script>` inline ni atributos `on*=` (la CSP de la raíz aplica también a `instalar.php`); un bloque `<style>` propio sí está permitido porque la CSP incluye `style-src 'unsafe-inline'`. No se añade ningún CSS nuevo al paquete.
- Excepción propia `InstaladorError` (en `bootstrap.php`) con mensaje seguro; el wizard la captura y muestra sin trazas.

### MOD-H10 · Hosting

- Copiar literalmente los `.htaccess` de la §10.1 del Blueprint en `hosting/.htaccess` y `hosting/htaccess/*.htaccess`; `hosting/js/supabase-config.js` y `hosting/config.example.php` según §6.5 y §7.1 del Blueprint.

### MOD-H11 · Empaquetador

- `scripts/empaquetar-hosting.mjs`: ESM; funciones `leerListaBlanca()`, `copiar()`, `transformarHtml(texto, archivo)`, `validarSalida(dir)`, `crearZip(dir, destino)`, `main()`. Sin dependencias npm (usar `node:fs`, `node:path`, `node:zlib`, `node:crypto`). ZIP con compresión `deflate` (`deflateRawSync`) y CRC-32 propio; entradas ordenadas.
- `package.json`: script `"empaquetar:hosting": "node scripts/empaquetar-hosting.mjs"`; `.gitignore`: `dist/`, `config/config.php`, `config/instalar.lock`.
- Si falta un origen, una página no contiene exactamente una vez la etiqueta de `vendor/supabase-js`, o falta `js/api-php.js`, el script aborta con mensaje y código ≠ 0 **sin** dejar un `dist/hosting` parcial (construir en `dist/.hosting-tmp` y renombrar al final).

### MOD-H12 · Documentación y pruebas

- `hosting/LEEME-HOSTING.md`: requisitos del hosting, subida del ZIP, descompresión, creación de BD/usuario en cPanel, apertura de `instalar.php`, pasos, qué hacer con los PIN, verificación (`index.html`, login), seguridad posterior (borrar `instalar.php`/`instalar-inc/`/`sql/` si se desea, HTTPS, respaldo de BD), recuperación de contraseña de admin, solución de problemas (403, 500, CONFIG_INCOMPLETA, importación REST rechazada).
- `docs/MIGRACION_HOSTING.md`: arquitectura, mapa de acciones/archivos, cómo empaquetar (`npm run empaquetar:hosting`), cómo probar en local (PHP + MariaDB + Playwright), cómo actualizar el paquete sin reinstalar (subir archivos nuevos, **no** subir `config/` ni `instalar.lock`), riesgos y decisiones.
- `tests/hosting/`: ver §4.

## 4. Orden de implementación y pruebas por etapa

| Orden | Módulos | Prueba mínima al cerrar la etapa | Evidencia esperada |
|---|---|---|---|
| 1 | MOD-H01 | Aplicar 001+002 dos veces en MariaDB local | Salida de `SHOW TABLES`, `SHOW CREATE TABLE`, doble ejecución sin error |
| 2 | MOD-H02 | `php -l`; `GET capacidades` con `php -S` sobre una copia de prueba con config local | JSON de capacidades; 404/405; 503 sin config |
| 3 | MOD-H03 + H04 | `api-smoke.mjs`: login, bloqueo, sesión, logout, cambio de PIN, registro y rate limit | Salida de la prueba con códigos esperados |
| 4 | MOD-H05 + H06 | `api-smoke.mjs`: reportes (validaciones, duplicado, ofrenda), admin (permisos, último admin, suspensión revoca sesión) | Salida de la prueba + filas en `auditoria` |
| 5 | MOD-H07 | `smoke-php.mjs`: páginas en modo PHP; comprobación de modo Supabase intacto | Capturas/asserción de login líder/admin, reporte, panel, informe |
| 6 | MOD-H08 | `instalador-smoke.mjs` con fixture JSON | `config.php` y lock; PIN válidos; admin verificado; bloqueo en segunda visita |
| 7 | MOD-H09 | `instalador-smoke.mjs` contra `mock-supabase.mjs` (paginación 500) + reimportación | Resumen con contadores; UUID preservados; sin duplicados |
| 8 | MOD-H10 + H11 | `node scripts/empaquetar-hosting.mjs`; `empaquetado.test.mjs`; `unzip -l` | Árbol y ZIP sin prohibidos; HTML transformado |
| 9 | MOD-H12 | Suite completa + `npm test` (repo Supabase) + `php -l` en `dist/hosting` | `VERIFICATION_REPORT.md` con comandos y resultados; `CHANGE_NOTES.md` actualizado |

Dependencias (grafo): `H01 → H02 → H03 → H04 → H05 → H06 → H08 → H09 → H10 → H11 → H12`; `H07` depende del contrato de H02–H06 y puede implementarse en paralelo tras H06. `H10` depende de H02 (know-how de rutas), H07 y H08 (nombres de archivos). `H11` depende de todo lo anterior. H12 al final.

## 5. Pruebas locales: comandos y alcance

Los binarios portables los prepara el orquestador; los comandos exactos se registran en `VERIFICATION_REPORT.md`. Referencia:

```text
# Lint
php -l api/index.php  (y cada api/lib/*.php, instalar.php, instalar-inc/*.php)

# Empaquetado
node scripts/empaquetar-hosting.mjs
node --test tests/hosting/empaquetado.test.mjs

# BD local (usar la BD desechable de pruebas, nunca la del usuario)
mysql -h 127.0.0.1 -P <puerto> -u root -e "CREATE DATABASE ebenezer_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mysql ... ebenezer_test < dist/hosting/sql/001_esquema.sql   (dos veces)
mysql ... ebenezer_test < dist/hosting/sql/002_datos_iniciales.sql

# Servidor local del paquete
php -S 127.0.0.1:8080 -t dist/hosting

# Instalador + API + UI (Node >= 18 y Playwright con Chrome/Edge instalado)
node tests/hosting/instalador-smoke.mjs
node tests/hosting/api-smoke.mjs
node tests/hosting/smoke-php.mjs

# Regresión de la app Supabase del repo
npm test
```

Casos obligatorios de la suite (ampliables): los de `BLUEPRINT_HOSTING.md §11`. La suite usa el fixture `tests/hosting/fixtures/supabase-export.json` (datos sintéticos: 4 perfiles —admin sin email, 2 líderes activos, 1 pendiente— y 3 reportes, uno sin columnas v3 y uno con una fecha repetida para el mismo líder) y nunca datos personales reales. `mock-supabase.mjs` sirve `perfiles` (500 + 3 filas) y `reportes_celulas` en dos páginas para probar la paginación, y devuelve 401 con una clave marcada como `rechazada`.

**Limitaciones que deben declararse en el informe**: `php -S` no aplica `.htaccess` ni CSP (probar la guardia PHP y la ausencia de salida de `config.php`; validar Apache/cPanel aparte); no se prueba MySQL 5.7 real si solo hay MariaDB 11.4 local; no se despliega en el cPanel del usuario; la importación se prueba con fixture/mock, no contra el Supabase real.

## 6. Definición de «terminado»

1. Todos los archivos de §6.2 del Blueprint existen con los nombres y símbolos de este documento; `php -l` limpio.
2. `node scripts/empaquetar-hosting.mjs` genera `dist/hosting/` y `dist/ebenezer-hosting.zip`; la validación de salida pasa.
3. `instalador-smoke` + `api-smoke` + `smoke-php` pasan contra PHP + MariaDB locales, con evidencia registrada (comandos y resultados observados; lo no ejecutado, declarado).
4. La app Supabase del repo sigue intacta: `npm test` pasa y `js/supabase-config.js` del repo no cambió.
5. `docs/MIGRACION_HOSTING.md`, `hosting/LEEME-HOSTING.md` y `.triada/CHANGE_NOTES.md` (ADR de migración de hosting) actualizados.
6. No se tocó Supabase real ni la BD del usuario; no se escribió `config/config.php` en el repositorio.
