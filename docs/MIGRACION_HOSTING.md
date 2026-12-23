# Migración de Red Ebenezer a hosting cPanel (PHP 8 + MySQL/MariaDB)

Documento para desarrolladores y mantenedores. Explica cómo está construida la
versión PHP del sistema, cómo se empaqueta, cómo se prueba en local y cómo se
mantiene. Las instrucciones para el dueño del hosting están en
[`hosting/LEEME-HOSTING.md`](../hosting/LEEME-HOSTING.md) (viaja dentro del paquete como `LEEME-HOSTING.md`).

- Handoff de planificación: `.triada/06_migracion_hosting/01_planificador/` (`BLUEPRINT_HOSTING.md`, `MYSQL_SCHEMA.sql`, `API_CONTRACT_HOSTING.yaml`, `MODULE_MATRIX_HOSTING.md`).
- Brief: `.triada/06_migracion_hosting/BRIEF.md`.
- Informe de verificación: `.triada/06_migracion_hosting/03_programador/VERIFICATION_REPORT.md`.

---

## 1. Arquitectura

```
Navegador (HTML/CSS/JS actual, sin build step)
   │  window.EbenezerAPI  (js/api-php.js, solo con EBENEZER_CONFIG.BACKEND === 'php')
   │  fetch JSON same-origin + cookie de sesión PHP + X-CSRF-Token
   ▼
api/index.php  (front controller: ?accion=…, tabla $rutas, try/catch)
   ├─ api/lib/http.php           ApiException, responder(), leer_json(), catálogo de mensajes
   ├─ api/lib/config.php         config/config.php → cfg('db.host'), cfg_sesion()…
   ├─ api/lib/db.php             PDO MySQL (preparadas nativas, UTC), db_transaccion()
   ├─ api/lib/validacion.php     PIN, teléfono, email, UUID v4, fechas, ofrenda (centavos enteros)
   ├─ api/lib/sesion.php         cookie segura, CSRF, slots líder/admin, perfil_publico/reporte_publico
   ├─ api/lib/auditoria.php      auditar() best-effort (sin secretos)
   ├─ api/lib/autenticacion.php  capacidades, login_lider, login_admin, sesion, logout, registro, cambiar_pin
   ├─ api/lib/perfiles.php       perfiles, perfil_actualizar, admin_aprobar/suspender/restablecer_pin
   └─ api/lib/reportes.php       reporte_crear, mis_reportes, reportes
   ▼
MySQL / MariaDB (7 tablas: perfiles, credenciales, reportes_celulas, config, migraciones, intentos_registro, auditoria)
```

- **La app Supabase no se tocó**: `js/api.js`, controladores, CSS e imágenes son
  los mismos. `js/api-php.js` se carga después de `js/api.js` en las 5 páginas y
  retorna sin hacer nada si `EBENEZER_CONFIG.BACKEND !== 'php'`.
- En el paquete, `js/supabase-config.js` es la versión PHP (`BACKEND:'php'`,
  `API_BASE:'api/index.php'`, sin claves de Supabase) y las páginas ya no cargan
  `vendor/supabase-js`.
- Sin CORS: la API solo responde al mismo origen. El frontend no conoce
  credenciales de base de datos.

### Archivos del backend

| Archivo | Responsabilidad |
|---|---|
| `api/index.php` | Único punto de entrada HTTP de `api/`. Define `EBENEZER_API`, carga librerías, valida config/instalación, inicia sesión, despacha y convierte excepciones en JSON. |
| `api/lib/http.php` | `ApiException`, `api_error()`, `responder()`, `responder_error()`, `mensaje_catalogo()` (copia literal de `js/errores.js`), `leer_json()` (Content-Type JSON, ≤ 64 KB, objeto), `exigir_metodo()`. |
| `api/lib/config.php` | `config_cargada()`, `cfg()`, `cfg_db()`, `cfg_sesion()`, `cfg_seguridad()`. Config ausente → 503 `CONFIG_INCOMPLETA`. |
| `api/lib/db.php` | `db()`, `db_transaccion()`, `db_ahora()`, `db_es_duplicado()`. |
| `api/lib/validacion.php` | `pin_valido()`, `normalizar_telefono()`, `telefono_valido()`, `email_valido()`, `uuid_valido()`, `uuid_v4()`, `fecha_iso_valida()`, `hoy_caracas()`, `a_entero()`, `a_texto_limpio()`, `ofrenda_a_decimal()`. |
| `api/lib/sesion.php` | `sesion_iniciar()`, `csrf_token()`, `csrf_rotar()`, `csrf_exigir()`, `origen_permitido()`, `sesion_slot()`, `sesion_guardar()`, `sesion_cerrar()`, `perfil_publico()`, `reporte_publico()`, `iso_utc()`, `es_admin_sesion()`. |
| `api/lib/autenticacion.php` | `accion_capacidades()`, `accion_login_lider()`, `accion_login_admin()`, `accion_sesion()`, `accion_logout()`, `accion_registro()`, `accion_cambiar_pin()` + helpers `ip_hash()`, `registrar_intento_registro()`, `restantes_registro()`. |
| `api/lib/perfiles.php` | `accion_perfiles()`, `accion_perfil_actualizar()`, `accion_admin_aprobar()`, `accion_admin_suspender()`, `accion_admin_restablecer_pin()` + `bloquear_admins()`, `perfil_por_id()`, `exigir_admin()`, `contar_otros_admins()`. |
| `api/lib/reportes.php` | `accion_reporte_crear()`, `accion_mis_reportes()`, `accion_reportes()`, `validar_reporte()`, `buscar_reportes_lider()`. |
| `api/lib/auditoria.php` | `auditar()`. |

Cada archivo de `api/lib/` empieza con la guardia
`if (!defined('EBENEZER_API')) { http_response_code(404); exit; }`, de modo que
un acceso directo por HTTP (si `.htaccess` no se aplicara) no ejecuta nada.

### Mapa acción → handler → tabla

| Acción | Método | Handler | Slot | Tablas |
|---|---|---|---|---|
| `capacidades` | GET | `accion_capacidades` | anónimo | `config` |
| `login_lider` | POST | `accion_login_lider` | anónimo | `perfiles`, `credenciales (pin)` |
| `login_admin` | POST | `accion_login_admin` | anónimo | `perfiles`, `credenciales (password)` |
| `sesion` | GET | `accion_sesion` | opcional | `perfiles`, `credenciales` |
| `logout` | POST | `accion_logout` | opcional | — |
| `registro` | POST | `accion_registro` | anónimo | `intentos_registro`, `perfiles` |
| `reporte_crear` | POST | `accion_reporte_crear` | líder | `reportes_celulas` |
| `mis_reportes` | GET | `accion_mis_reportes` | líder | `reportes_celulas` |
| `cambiar_pin` | POST | `accion_cambiar_pin` | líder | `credenciales`, `perfiles` |
| `perfiles` | GET | `accion_perfiles` | admin | `perfiles` |
| `reportes` | GET | `accion_reportes` | admin | `reportes_celulas` |
| `perfil_actualizar` | POST | `accion_perfil_actualizar` | admin | `perfiles`, `auditoria` |
| `admin_aprobar` | POST | `accion_admin_aprobar` | admin | `perfiles`, `credenciales`, `auditoria` |
| `admin_suspender` | POST | `accion_admin_suspender` | admin | `perfiles`, `auditoria` |
| `admin_restablecer_pin` | POST | `accion_admin_restablecer_pin` | admin | `perfiles`, `credenciales`, `auditoria` |

Contrato exacto de campos, errores HTTP y mensajes: `API_CONTRACT_HOSTING.yaml`.
Esquema: `sql/001_esquema.sql` (copia literal de `MYSQL_SCHEMA.sql`) y
`sql/002_datos_iniciales.sql` (filas base de `config`).

### Decisiones de implementación relevantes

- **Sesión y revocación**: dos slots en `$_SESSION['auth']` (`lider` y `admin`);
  cada petición valida perfil activo, rol, credencial y `perfiles.sesion_version`.
  Suspender, aprobar, restablecer/cambiar PIN y degradar a un administrador
  incrementan `sesion_version`, revocando las demás sesiones en la siguiente petición.
- **Rate limit**: 5 fallos / 15 min por credencial (`credenciales.intentos_fallidos`
  y `bloqueado_hasta`, con `SELECT … FOR UPDATE`); registro público 30 / 10 min por
  IP con `intentos_registro` (SHA-256 de `IP|ip_salt`). Los contadores se confirman
  en la transacción **antes** de lanzar el error de negocio, para que un
  `api_error` no revierta el incremento.
- **Orden de bloqueo**: siempre conjunto de administradores activos
  (`ORDER BY id FOR UPDATE`) y después la fila objetivo; evita deadlocks.
- **CSRF**: token de sesión de 32 bytes; el adaptador lo envía en `X-CSRF-Token`.
  Si un POST responde 403 `NO_AUTORIZADO`, el adaptador pide `capacidades`, guarda
  el token nuevo y reintenta una sola vez. Se comprueba `Origin` si viene.
- **Dinero**: la ofrenda se valida y convierte con enteros (centavos) y se guarda
  como `DECIMAL(12,2)`; se devuelve como número JSON o `null`.
- **Fechas**: `DATETIME` en UTC (`SET time_zone='+00:00'` en cada conexión); «hoy»
  se calcula en `America/Caracas`. `fecha_reunion` es `YYYY-MM-DD`.
- **Mensajes por campo de reportes**: se usan los de `js/lider.js`
  (`Selecciona la categoría de la célula.`, `Selecciona el tipo de célula.`), que
  son los que ve el usuario; el resto coincide con `validation.mensajes_campos`
  del contrato.
- **Instalador**: estado en sesión (`inst_paso`, no se puede saltar de paso),
  CSRF propio, `instalar.php` bloqueado por `config/instalar.lock` o
  `config/config.php` (403). El esquema es idempotente por checksum SHA-256 en
  `migraciones`. `config/config.php` se escribe antes de generar PIN; si la
  transacción final falla se retira `config.php` para permitir reintentar.
- **Importación**: conserva UUID de perfiles (omite duplicados por id y conflictos
  de teléfono/email), no conserva ids de reportes, copia `red/sector` del perfil
  cuando faltan y resume solo contadores. La URL REST se restringe a
  `https://<proyecto>.supabase.co` (sin puerto, ruta ni query) para evitar SSRF.
- **Gancho de pruebas REST**: `importacion_base_http()` redirige la lectura al mock
  local **solo** cuando `PHP_SAPI === 'cli-server'` y existe la variable de entorno
  `EBENEZER_IMPORT_TEST_URL` con forma `http://127.0.0.1:<puerto>`. En
  Apache/LiteSpeed/PHP-FPM esa rama no se ejecuta nunca.

---

## 2. Empaquetado

```bash
node scripts/empaquetar-hosting.mjs      # o: npm run empaquetar:hosting
```

Genera:

- `dist/hosting/` — árbol listo para subir por cPanel (sin `config/config.php` ni lock; se crean en el hosting).
- `dist/ebenezer-hosting.zip` — el mismo árbol en un ZIP (deflate + CRC-32 propios, sin dependencias npm, reproducible).

Cómo funciona (`scripts/empaquetar-hosting.mjs`):

1. `leerListaBlanca()` enumera los orígenes por lista blanca (páginas, `css/`, `img/`, `js/` salvo `supabase-config.js`, `vendor/chart.js/`, `vendor/fonts/`, `api/**/*.php`, `sql/001-002`, `instalar.php`, `instalar-inc/**/*.php`, `.htaccess` de `hosting/`, `hosting/config.example.php`, `hosting/LEEME-HOSTING.md`).
2. Construye en `dist/.hosting-tmp` y aplica `transformarHtml()` a las 5 páginas: quita la línea de `vendor/supabase-js` (debe aparecer exactamente una vez) y exige `js/api.js` y luego `js/api-php.js`.
3. `validarSalida()` comprueba: todo lo esperado presente; nada prohibido (`config/config.php`, `config/instalar.lock`, `vendor/supabase-js`, `node_modules`, `.git`, `.triada`, `tests`, `scripts`, `supabase`, `.env`, `package*.json`); páginas sin `supabase-js` y con el orden correcto; `js/supabase-config.js` con `BACKEND: 'php'` y `SUPABASE_ANON_KEY: ''`; ninguna cadena del proyecto/clave reales (`hbrgshprbmkunxowvrjz`, `sb_publishable_`, `service_role`).
4. Solo si la validación pasa, renombra el temporal a `dist/hosting` y crea el ZIP con entradas ordenadas y fecha fija. Si algo falla, sale con código ≠ 0 sin dejar un `dist/hosting` parcial.

El paquete no contiene `node_modules`, `.git`, `.triada`, `tests`, `scripts`, `supabase`, `package.json`, `vendor/supabase-js`, `config/config.php` ni `config/instalar.lock`.

---

## 3. Pruebas en local

Herramientas usadas en el entorno de desarrollo (rutas configurables por variables de entorno en `tests/hosting/helpers.mjs`):

| Variable | Valor por defecto | Uso |
|---|---|---|
| `EB_PHP` | `C:\Users\Usuario\AppData\Local\Temp\eb_migracion\php\php.exe` | PHP 8.3+ |
| `EB_MYSQL` | `…\mariadb\mariadb-11.4.8-winx64\bin\mysql.exe` | Cliente MariaDB (crear bases de prueba) |
| `EB_DB_HOST` / `EB_DB_PORT` | `127.0.0.1` / `3307` | Servidor MariaDB local |
| `EB_DB_ROOT_USER` / `EB_DB_ROOT_PASS` | `root` / `rootpass` | Solo para crear/borrar bases desechables |
| `EB_DB_USER` / `EB_DB_PASS` | `ebenezer_app` / `EbTest_2026!` | Usuario de la app en las bases de prueba |
| `EB_CHROME` | `C:\Program Files\Google\Chrome\Application\chrome.exe` | Navegador para Playwright |

Las pruebas solo usan bases **desechables** cuyos nombres empiezan por
`ebenezer_hosting_` (`_inst`, `_inst_rest`, `_api`, `_ui`), que se recrean en
cada ejecución. Nunca tocan `ebenezer_celulas` ni Supabase.

```bash
# 0) Empaquetar (obligatorio antes de las pruebas de hosting)
node scripts/empaquetar-hosting.mjs

# 1) Lint de todos los PHP del repo
for f in api/index.php api/lib/*.php instalar.php instalar-inc/*.php; do php -l "$f"; done

# 2) Pruebas del empaquetador (node:test)
node --test tests/hosting/empaquetado.test.mjs        # o: npm run test:hosting

# 3) Instalador real por HTTP (flujo JSON + flujo REST contra mock-supabase.mjs)
node tests/hosting/instalador-smoke.mjs

# 4) API PHP completa contra MariaDB
node tests/hosting/api-smoke.mjs

# 5) Interfaz real en modo PHP con Playwright
node tests/hosting/smoke-php.mjs

# 6) Regresión de la app Supabase del repo (no debe verse afectada)
npm test
node scripts/verificar.mjs
```

Notas:

- `php -S` **no aplica `.htaccess`**: en local se comprueba la guardia PHP
  (`api/lib/db.php` responde 404 vacío), que `config/config.php` ejecutado
  directamente no imprime nada y las cabeceras de la API. Las reglas de
  denegación de `config/`, `sql/` e `instalar-inc/` y la CSP deben validarse en
  Apache/cPanel real.
- `instalador-smoke` copia `dist/hosting` a un directorio temporal y sirve esa
  copia; así `dist/hosting` queda limpio para el test de empaquetado.
- `mock-supabase.mjs` sirve 504 perfiles y 503 reportes sintéticos paginados de
  500 en 500; con `anon_key = 'rechazada'` responde 401.
- El entorno de pruebas usa MariaDB 11.4.8; MySQL 5.7 no se probó realmente
  (el DDL evita JSON, funciones de ventana y `CHECK` con subconsultas).

---

## 4. Actualizar el paquete en producción sin reinstalar

1. Generar el paquete nuevo (`npm run empaquetar:hosting`).
2. En el hosting, subir y descomprimir el ZIP nuevo en una carpeta temporal.
3. Copiar los archivos de la aplicación sobre la carpeta existente **sin tocar**
   `config/config.php` ni `config/instalar.lock`.
4. Si cambió el esquema, revisar las notas de la versión: el instalador aplica los
   SQL cuyo checksum cambió; para cambios manuales, ejecutar el SQL en phpMyAdmin.
5. Si se cambió `js/supabase-config.js` o las páginas, recordar subir también los
   HTML y `js/` nuevos.

---

## 5. Riesgos y limitaciones conocidas

| Riesgo | Mitigación / estado |
|---|---|
| `.htaccess` no aplicado (Nginx / AllowOverride None) | Guardias PHP en `api/lib/`, `instalar-inc/` y `config.php` sin salida; `sql/` no tiene secretos; documentado para borrar `sql/` al terminar. Validar en el cPanel real. |
| Instalador público antes del lock | Aviso visible y recomendación de ejecutarlo de inmediato; tras finalizar, borrar `instalar.php`, `instalar-inc/` y `sql/`. |
| Importación REST rechazada (401/403) si Supabase ya aplicó migraciones seguras | Mensaje claro y alternativa JSON; se prueba con mock, no contra el Supabase real. |
| PIN recién generados si falla la escritura del lock | Los PIN se muestran igualmente y se indica crear `config/instalar.lock` a mano. |
| `reportes` devuelve todos los reportes | Índices y gzip del hosting; si creciera mucho, replantear paginación en servidor (fuera de alcance). |
| Sin cambio de contraseña de administración en la UI | Procedimiento de recuperación en `LEEME-HOSTING.md` §9 (borrar lock + config.php y re-ejecutar el instalador). |
| Un `lider_red` importado sin contraseña no accede al panel | Solo el administrador enlazado/creado por el instalador tiene contraseña; documentado. |
| Zona horaria del servidor MySQL distinta de UTC | `SET time_zone='+00:00'` en cada conexión. |

---

## 6. Mantenimiento rápido

- **Nuevo campo/acción**: actualizar primero el contrato y el Blueprint
  (`.triada/06_migracion_hosting/01_planificador/`), registrar el ADR en
  `.triada/CHANGE_NOTES.md`, y después tocar `api/lib/*`, `js/api-php.js`, SQL y
  pruebas.
- **Mensajes de error**: el catálogo del servidor (`api/lib/http.php`) es copia
  literal de `MENSAJES` de `js/errores.js`; si se añade un código, actualizar
  ambos.
- **Nuevo archivo del paquete**: añadirlo a `leerListaBlanca()` y, si es una
  carpeta interna, a `PROHIBIDOS`/denegaciones.
