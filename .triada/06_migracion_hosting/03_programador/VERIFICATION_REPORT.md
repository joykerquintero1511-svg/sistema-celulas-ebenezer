# VERIFICATION_REPORT.md — Red Ebenezer · Migración a hosting cPanel (PHP 8 + MySQL/MariaDB)

- Fase: Programador (Handoff 3 de la migración). Fecha de ejecución: 2026-12-23 (America/Caracas).
- Alcance verificado: MOD-H01 … MOD-H12 de `.triada/06_migracion_hosting/01_planificador/MODULE_MATRIX_HOSTING.md`.
- Este informe recoge **solo resultados observados**. Lo no ejecutado se declara en §5.

## 1. Entorno de pruebas

| Componente | Valor observado |
|---|---|
| PHP | 8.3.38 (cli), NTS x64; extensiones `pdo_mysql`, `mbstring`, `openssl`, `json`, `session`, `curl`, `sqlite` |
| Base de datos | MariaDB 11.4.8 en `127.0.0.1:3307` (cliente `mysql.exe` de la misma distribución) |
| Node | v26.14.0; `playwright-core` del proyecto |
| Navegador | Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`), headless |
| SO | Windows |
| Bases desechables | `ebenezer_hosting_inst`, `ebenezer_hosting_inst_rest`, `ebenezer_hosting_api`, `ebenezer_hosting_ui` (se recrean en cada ejecución; nunca se usó `ebenezer_celulas` ni Supabase real) |
| Usuario de app en pruebas | `ebenezer_app` (permisos solo sobre las bases de prueba) |

Las pruebas nunca se ejecutaron contra el Supabase real ni contra la base del usuario; no se escribió `config/config.php` ni `config/instalar.lock` en la raíz del repositorio. Las pruebas de instalador/API/UI trabajan sobre copias temporales de `dist/hosting` en el directorio temporal del sistema.

## 2. Comandos ejecutados y resultados observados

| # | Comando | Resultado observado | Estado |
|---|---|---|---|
| 1 | `node scripts/empaquetar-hosting.mjs` | exit 0 · «Paquete PHP generado en dist/hosting (59 archivos, 1781595 bytes)» · «ZIP generado en dist/ebenezer-hosting.zip (59 archivos, 1025779 bytes)» | OK |
| 2 | `php -l` sobre `api/index.php`, `api/lib/*.php` (10), `instalar.php`, `instalar-inc/*.php` (9) | 20 archivos, 0 errores de sintaxis | OK |
| 3 | `php -l` sobre los 21 `.php` de `dist/hosting` (incluye `config/config.example.php`) | 0 errores | OK |
| 4 | `node --test tests/hosting/empaquetado.test.mjs` | `tests 9 · pass 9 · fail 0` | OK |
| 5 | `node tests/hosting/instalador-smoke.mjs` | Flujo JSON: **65/65** comprobaciones OK · Flujo REST (mock): **51/51** OK · exit 0 | OK |
| 6 | `node tests/hosting/api-smoke.mjs` | **142/142** comprobaciones OK · exit 0 | OK |
| 7 | `node tests/hosting/smoke-php.mjs` | **45/45** comprobaciones OK · exit 0 | OK |
| 8 | `npm test` (regresión Supabase del repo) | `tests 37 · pass 37 · fail 0` · exit 0 | OK |
| 9 | `node scripts/verificar.mjs` | Sintaxis OK · Pruebas unitarias OK · Validación SQL (PGlite) OK · Smoke headless **102/102** OK · exit 0 | OK |
| 10 | Extracción del ZIP con `tar -xf` a un directorio temporal y comparación SHA-256 archivo a archivo | 59 entradas = 59 archivos de `dist/hosting`, 0 diferencias (cubierto también por el test 04) | OK |
| 11 | `git status` / comprobaciones de artefactos | `dist/hosting/config/config.php` y `dist/hosting/config/instalar.lock` **no existen** tras las pruebas; no existe `config/` en la raíz del repo | OK |

Salida literal de los resúmenes (logs en `%TEMP%\eb_hosting_logs\`):

```
Paquete PHP generado en dist/hosting (59 archivos, 1781595 bytes).
ZIP generado en dist/ebenezer-hosting.zip (59 archivos, 1025779 bytes).
ℹ tests 9 | ℹ pass 9 | ℹ fail 0
Instalador · flujo JSON (fixture sintético): 65/65 comprobaciones OK, 0 fallos.
Instalador · flujo REST (mock Supabase, paginación 500): 51/51 comprobaciones OK, 0 fallos.
API PHP · contrato completo (acciones, permisos, rate limit, validaciones): 142/142 comprobaciones OK, 0 fallos.
UI en modo PHP (Playwright sobre dist/hosting): 45/45 comprobaciones OK, 0 fallos.
```

## 3. Qué comprobó cada suite

### 3.1 Empaquetado (`empaquetado.test.mjs`, 9/9)

- `transformarHtml`: elimina la línea de `vendor/supabase-js` y conserva `js/api.js` → `js/api-php.js` en orden; falla si la etiqueta falta, sobra, se desordena o falta `api-php.js`.
- El script termina con exit 0, publica `dist/hosting` y el ZIP y no deja `dist/.hosting-tmp`.
- Prohibidos ausentes en `dist/hosting`: `config/config.php`, `config/instalar.lock`, `vendor/supabase-js`, `node_modules`, `.git`, `.triada`, `tests`, `scripts`, `supabase`, `.env`, `package.json`, `package-lock.json`.
- Presentes los 36 archivos clave comprobados (páginas, `api/**`, `instalar.php`, `instalar-inc/**`, `sql/**`, `.htaccess`, `config.example.php`, `js/api-php.js`, `LEEME-HOSTING.md`, `vendor/chart.js`).
- 5 páginas sin `supabase-js`, con `api-php.js` después de `api.js` y sin el identificador del proyecto Supabase real.
- `js/supabase-config.js` del paquete con `BACKEND: 'php'`, `SUPABASE_ANON_KEY: ''`, sin `createClient`, distinto del archivo del repo.
- `validarSalida()` falla con directorio vacío, con `config/config.php` presente y con una config con el proyecto Supabase real.
- ZIP extraíble con `tar`: mismas rutas y mismos SHA-256 que `dist/hosting`; firma `PK\x03\x04`; reproducible (dos generaciones con bytes idénticos); `main()` idempotente.

### 3.2 Instalador (`instalador-smoke.mjs`)

Común a ambos flujos:

- SQL crudo: `sql/001_esquema.sql` aplicado dos veces y `sql/002_datos_iniciales.sql` dos veces sin error; 7 tablas; 7 claves de `config`; re-ejecutar 002 no pisa la moneda configurada.
- Paso 1: GET 200 con aviso de instalador público; CSRF de 64 hex; entorno OK (PHP, `pdo_mysql`, …); POST sin CSRF → error de sesión; salto al paso 3 → redirección al 1; moneda de más de 5 caracteres → error; paso válido → 303 al paso 2.
- Paso 2: GET formulario; contraseña de BD incorrecta → error genérico sin eco de la contraseña; conexión válida → 303 al paso 3.
- Paso 3: aplicar esquema → 303; 7 tablas, 2 migraciones con checksum SHA-256 visibles; re-aplicar (mismo checksum) → omite y no duplica.
- Paso 5: contraseñas distintas y contraseña corta → error; válido → 303 al paso 6.
- Paso 6: «Finalizar instalación» → 200 con «Instalación completada», verificación final sin fallos (`class="fallo"` ausente), sin contraseña ni hashes en el HTML.
- Archivos: `config/config.php` y `config/instalar.lock` existen; lock JSON con exactamente `version`, `instalado_en`, `app_version`, `schema_version`; `php -l config.php` OK; ejecutar `config.php` directamente no imprime nada; `ip_salt` de 64 hex; `inactividad_seg` 43200.
- BD: `instalado='1'`, `schema_version='3'`, `backend='php'`, moneda e inicio de semana guardados; auditoría `instalacion` y `importacion`.
- Segunda visita a `instalar.php` → 403 «Instalación bloqueada» con la fecha del lock; POST al instalador bloqueado → 403 sin regenerar PIN.
- Lock borrado con `config.php` presente → 403 «instalación incompleta».
- API tras instalar: `capacidades` OK (`modo seguro`, `schema_version 3`, flags, moneda, CSRF 64 hex), cabeceras JSON/no-store/nosnip y sin CORS; `login_admin` con el correo/contraseña del paso 5; `login_lider` con los PIN mostrados → `ok` y `requiere_cambio=true`.

Flujo JSON (65/65):

- Fixture con 4 perfiles/3 reportes: perfiles 4 leídos / 4 insertados; reportes 3 leídos / 2 insertados / 1 duplicado / 0 inválidos / 0 avisos.
- Reimportar el mismo JSON: perfiles 0 insertados / 4 duplicados; reportes 0 insertados / 3 duplicados.
- UUID de perfiles preservados; teléfonos normalizados (`+58 412-000-0001` → `+584120000001`); reportes con id nuevo (no 901/902/903); ofrenda `125.50` y `created_at` original conservados; el reporte sin columnas v3 copia `red/sector` del perfil (`Red Norte`/`Sector 1`) y deja visitantes/miembros/ofrenda en NULL.
- El perfil `admin` importado sin email queda enlazado con el correo del paso 5 (mismo UUID, correo en minúsculas, `aprobado=1`); contraseña en `credenciales` como hash bcrypt (`$2y$…`, `requiere_cambio=0`), sin texto plano.
- 2 PIN mostrados (6 dígitos, no repetidos, no secuenciales) para los 2 líderes activos; `requiere_cambio=1`; el líder pendiente no recibe PIN.

Flujo REST con `mock-supabase.mjs` (51/51):

- URL `http://127.0.0.1:9999` y host ajeno a `supabase.co` → rechazadas sin ninguna petición de red al mock.
- Clave `rechazada` → 401 del mock → mensaje «Supabase rechazó la lectura (¿migraciones seguras aplicadas?). Usa la exportación JSON…»; la clave no aparece en la respuesta y no se insertan datos.
- Importación real vía mock: perfiles 504 leídos / 504 insertados; reportes 503 leídos / 502 insertados / 1 duplicado; peticiones observadas: `perfiles` con `offset=0` y `offset=500`, `reportes_celulas` con `offset=0` y `offset=500`, todas con `limit=500`.
- Reimportar: todo omitido por duplicado (504 y 503), nada nuevo en BD.
- Admin enlazado al perfil admin del fixture (el más antiguo sin email), no a un perfil de relleno; 2 PIN para los líderes del fixture.

### 3.3 API PHP (`api-smoke.mjs`, 142/142)

- **Núcleo**: `capacidades` (200, `modo:'seguro'`, `schema_version:3`, flags, moneda, inicio de semana, zona horaria, CSRF 64 hex, no rota token); cabeceras `Content-Type` JSON, `Cache-Control: no-store`, `nosniff`, sin CORS; acción desconocida → 404 `NO_ENCONTRADO` «Recurso no encontrado.»; método incorrecto (GET sobre POST, POST sobre GET, OPTIONS) → 405 `NO_PERMITIDO`; POST sin CSRF → 403; `Origin` ajeno → 403 y `Origin` propio → pasa; `Content-Type` no JSON, JSON que no es objeto y JSON roto → 400 `VALIDACION` «Solicitud inválida.»; `api/lib/db.php` y `api/lib/config.php` directos → 404 con cuerpo vacío; `config/config.php` directo no imprime nada.
- **Registro**: cuerpo vacío → `VALIDACION` con 3 campos y mensajes; alta válida → UUID v4 y perfil pendiente sin credencial; teléfono repetido normalizado → `TELEFONO_REGISTRADO`; sin CSRF → 403 y no consume intento; `intentos_registro` guarda SHA-256 (64 hex) de IP|sal.
- **Login admin**: correo inexistente y fallos → `AUTH_INVALIDA` con `intentos_restantes` 4,3,2,1; 5.º → `CUENTA_BLOQUEADA` con `bloqueado_hasta` ISO y contador a 0 en BD; contraseña correcta durante el bloqueo → `CUENTA_BLOQUEADA`; formato inválido → `VALIDACION` `admin-email`/`admin-password`; login correcto (correo en mayúsculas) → ok, perfil, `expira_en`, CSRF rotado; el perfil público no expone `sesion_version`, hashes ni contadores; `sesion` con y sin tipo; tipo inválido → `VALIDACION`.
- **Login líder**: sin credencial → `CREDENCIALES_INVALIDAS` (intentos 4); formato → `VALIDACION`; aprobar con PIN secuencial/repetido → `PIN_INVALIDO`; aprobar válido → perfil activo, `sesion_version+1`, PIN con `requiere_cambio=1`; objetivo admin → `NO_PERMITIDO`; inexistente → `NO_ENCONTRADO`; PIN incorrecto ×4 → `intentos_restantes` 4,3,2,1 y 5.º → `CUENTA_BLOQUEADA` (con PIN correcto incluido); perfil pendiente con PIN correcto → `PENDIENTE_APROBACION`; suspendido con PIN correcto → `CUENTA_SUSPENDIDA`; con PIN incorrecto → `CREDENCIALES_INVALIDAS`; reactivar con PIN nuevo → ok y el anterior deja de valer.
- **Reportes del líder**: 17 casos inválidos → `VALIDACION` con el campo y mensaje esperados (fecha vacía/inexistente/futura/antigua, categoría, tipo, ubicación vacía y > 200, observaciones > 1000, segmento negativo y > 10000, asistencia 0, visitantes > 100000, miembros negativos, ofrenda con 3 decimales / no numérica / fuera de rango); ningún reporte se insertó con datos inválidos; alta válida con ofrenda `"125,5"` → `125.50` en BD y `125.5` en JSON, `observaciones` con trim, `red`/`sector` del perfil aunque el cliente envíe otros, `created_at` UTC; duplicado → `REPORTE_DUPLICADO`; no informado queda NULL y el 0 informado se conserva; `mis_reportes` ordenado, forma exacta, búsqueda literal (texto, mayúsculas/acentos, `DD/MM/YYYY`, `%`, `_`, intento de inyección) y `limite` acotado (1, 0→20, 1000→100); `reportes` (admin) con todos los campos v3.
- **Permisos**: slot líder en `perfiles`, `reportes`, `admin_suspender`, `perfil_actualizar` → 403 `NO_AUTORIZADO` sin efectos; admin sin slot líder en `mis_reportes` → `SESION_INVALIDA`; anónimo en `reporte_crear`/`mis_reportes` → `SESION_INVALIDA`.
- **Cambiar PIN**: actual incorrecto → `CREDENCIALES_INVALIDAS` e `intentos_restantes`; nuevo secuencial → `PIN_INVALIDO` sin consumir intento; nuevo igual al actual → `PIN_INVALIDO` con mensaje contextual; éxito → `requiere_cambio=0`, intentos 0, `sesion_version+1`; la sesión actual sigue válida, la segunda sesión del mismo perfil queda revocada (también para crear reportes); el PIN anterior deja de funcionar.
- **Administración**: `perfil_actualizar` sin cambios → `VALIDACION` con `campos` objeto vacío (`{}`); nombre corto, teléfono inválido, rol inválido, longitudes máximas, claves desconocidas, id vacío/inexistente y teléfono duplicado con los mensajes esperados; claves `email`/`aprobado`/`suspendido_en`/`sesion_version`/`id` ignoradas por lista blanca; nombre con `<script>` guardado literal (escape en la UI); cambio de rol `lider_red` ↔ `lider_celula`; degradar al último administrador activo (con el segundo admin desactivado por SQL en la prueba) → `ULTIMO_ADMIN`; `admin_aprobar`/`suspender`/`restablecer_pin` sobre admin o sobre sí mismo → `NO_PERMITIDO`; restablecer PIN → ok, revoca la sesión activa del líder, PIN anterior inválido y nuevo con `requiere_cambio=true`; suspender → `aprobado=0`, `suspendido_en`, `sesion_version+1`, PIN conservado y la siguiente petición del líder → `SESION_INVALIDA`; reactivar → ok.
- **Auditoría**: filas para `perfil_actualizar`, `admin_aprobar`, `admin_suspender`, `admin_restablecer_pin`; detalles sin PIN/contraseñas/hashes; `perfil_actualizar` registra solo nombres de campo; actor y rol del slot admin.
- **Logout**: `tipo=lider` cierra solo ese slot y la siguiente petición → `SESION_INVALIDA`; `tipo=admin` devuelve `csrf_token` vigente; tras cerrar admin, `perfiles` → 403; repetido → ok; tipo inválido → `VALIDACION`; sin tipo destruye la sesión y elimina la cookie; idempotente en otro cliente.
- **Rate limit de registro**: intentos 7..30 permitidos; intento 31 → HTTP 429 `DEMASIADAS_SOLICITUDES`; cuerpo válido también 429; 32 filas contadas en la ventana (30 permitidos + 2 rechazados).

### 3.4 Interfaz real en modo PHP (`smoke-php.mjs`, 45/45)

- **Modo Supabase**: cargando `js/api.js` + `js/api-php.js` sin `BACKEND`, `EbenezerAPI.__backend === undefined`, no se añaden claves PHP y no se emite ningún evento.
- **index.html (admin)**: «Modo seguro», sin banner de compatibilidad; panel admin con correo/contraseña; contraseña incorrecta → mensaje del catálogo; login correcto → `admin.html`.
- **admin.html**: saludo, 4 perfiles listados, píldora «Modo seguro · v3.0.0», campos ampliados activos, «Restablecer PIN» habilitado, KPIs reales (ofrenda `Bs 125,50`, visitantes 3, miembros nuevos 1, 2 células), detalle con 18 columnas; editar perfil persiste en MySQL y muestra toast; restablecer PIN → toast; aprobar con PIN (PIN trivial rechazado en el diálogo) persiste; suspender persiste.
- **reportes.html**: aviso de campos oculto, red/sector habilitados, detalle con 18 columnas y ofrenda en la tabla por período, KPI `Bs 125,50`; exportación CSV (`ebenezer_informe_mes_*.csv`) y Excel (`ebenezer_informe_mes_*.xls`) descargadas.
- **index.html (líder)**: PIN incorrecto → mensaje del catálogo + «Intentos restantes: 4»; PIN correcto → `lider.html?pin=1`.
- **lider.html**: banner y sección de cambio de PIN visibles; historial con 13 columnas y ofrenda `Bs 125,50`; fecha por defecto = hoy en America/Caracas; alta de reporte con campos v3 → fila en MySQL con `50.25`, snapshot red/sector, fecha de hoy; historial pasa a 3 filas; cambio de PIN (trivial rechazado en cliente; éxito → banner oculto, URL limpia, `requiere_cambio=0` en BD).
- **registro.html**: nota de solicitud pendiente con PIN; alta pública → `index.html?registrado=1`, perfil pendiente en BD, alerta de solicitud enviada y URL limpia.
- **Revocación**: el admin suspende al líder; al recargar, la página del líder redirige a `index` con la alerta «Sesión expirada» y el parámetro se limpia; el líder no puede volver a entrar (mensaje de cuenta suspendida).
- Sin errores de consola no controlados en ninguna página (se ignoran el aviso esperado de `frame-ancestors` en `<meta>` y un 404 de recurso).

### 3.5 Regresión de la app Supabase del repositorio

- `npm test` → 37/37 (fechas, reportes-core, exportación, errores).
- `node scripts/verificar.mjs` → sintaxis (`node --check` sobre `js/**`, `scripts/**.mjs`, `tests/**` incluidos los nuevos), unitarias, PGlite y smoke headless con Supabase simulado **102/102**. El smoke de Supabase sigue pasando con `api-php.js` cargado en las páginas (no interfiere).

## 4. Incidencias detectadas y corregidas durante la verificación

1. `sql/002_datos_iniciales.sql` se había escrito con BOM UTF-8 y el primer `--` no se reconocía como comentario al partir por sentencias → se eliminó el BOM del archivo y `ejecutar_sql()` ahora descarta un BOM inicial por si se editara de nuevo.
2. `VALIDACION` con `campos` vacío se serializaba como `[]` en JSON → `responder_error()` convierte un `campos` vacío en objeto (`{}`), como exige el contrato.
3. `logout` con un solo `tipo` no devolvía `csrf_token` cuando no quedaba ningún slot → ahora devuelve el token vigente siempre que la sesión PHP siga viva tras cerrar el slot.
4. En el empaquetador, los atributos externos del ZIP (`0o100644 << 16`) desbordaban a entero con signo en JS → se corrigió a `0o100644 * 65536`.
5. Ajustes menores de las propias pruebas (expectativas de conteo/orden y cliente con sesión destruida) sin cambios de comportamiento del sistema.

## 5. Limitaciones y lo no ejecutado

- **`php -S` no aplica `.htaccess` ni CSP**: localmente se verificaron la guardia PHP de `api/lib/*`, la ausencia de salida de `config.php` y las cabeceras de la API; las reglas de denegación de `config/`, `sql/`, `instalar-inc/`, `api/lib/` y la CSP del `.htaccess` raíz **no** se probaron en un Apache/LiteSpeed real.
- **No se desplegó en el cPanel del usuario**: no se subió el ZIP ni se ejecutó el instalador contra su base; las credenciales de su cPanel/BD no se usaron ni se pidieron.
- **Importación**: se probó con el fixture sintético y con `mock-supabase.mjs` (paginación 500 en 500 y 401 con clave rechazada); **no** contra el Supabase real ni contra una exportación real. El gancho `EBENEZER_IMPORT_TEST_URL` (solo `cli-server`) no se ejecuta en producción.
- **MariaDB 11.4.8**, no MySQL 5.7 real; el DDL evita JSON, funciones de ventana y CHECK con subconsultas.
- **Solo Chrome headless** en 1280×900; no se repitieron las comprobaciones de reduced-motion ni 360 px en modo PHP (sí en el smoke Supabase).
- **Bloqueo temporal de cuentas**: el desbloqueo tras 15 min no se esperó en tiempo real; se verificó la lógica de bloqueo y el mensaje, y el reinicio de contadores por SQL en los casos que lo requerían.
- **Sesiones PHP**: el manejador nativo de archivos del hosting no se probó en cPanel; no hay tabla de sesiones.
- **Correo/notificaciones, recuperación de contraseña admin por autoservicio, edición/borrado de reportes**: fuera de alcance según el Blueprint.

## 6. Conclusión

Todos los criterios de «terminado» verificables en local se cumplen: los archivos existen con los nombres canónicos, `php -l` está limpio, `dist/hosting` y `dist/ebenezer-hosting.zip` se generan y validan, las suites de instalador/API/UI pasan contra PHP 8.3 + MariaDB 11.4 y la app Supabase del repositorio sigue intacta (37/37 + 102/102). Queda pendiente lo que solo puede probarse en el hosting real (Apache/LiteSpeed, `.htaccess`/CSP, HTTPS, MySQL del proveedor y ejecución del instalador por el usuario), declarado en §5.
