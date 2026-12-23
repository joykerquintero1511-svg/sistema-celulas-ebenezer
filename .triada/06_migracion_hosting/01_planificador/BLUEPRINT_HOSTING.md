# BLUEPRINT_HOSTING.md — Red Ebenezer · Migración a hosting cPanel (PHP 8 + MySQL/MariaDB)

- **Fase**: Planificador (Handoff 1 de la migración de stack).
- **Fecha**: 2026-12-23 (America/Caracas).
- **Raíz**: `C:\Users\Usuario\OneDrive\Desktop\Sistemas\sistemas-celulas-ebenezer`.
- **Insumos**: `.triada/06_migracion_hosting/BRIEF.md`; `.triada/01_planificador/{SYSTEM_BLUEPRINT.md, DB_SCHEMA.sql, API_CONTRACT.yaml}`; código real `js/{api,auth,errores,ui,lider,admin,reportes,reportes-core,informe-ui}.js` y las 5 páginas HTML; `docs/INTEGRACION_SUPABASE.md`, `README.md`.
- **Compañeros de handoff**: `MYSQL_SCHEMA.sql`, `API_CONTRACT_HOSTING.yaml`, `MODULE_MATRIX_HOSTING.md` (mismo directorio).
- **Estado**: listo para revisión del orquestador. No se editó código de la aplicación ni se tocó Supabase.

---

## 1. Contexto, alcance y fuera de alcance

### 1.1 Situación de partida (hecho comprobado en el repo)

- Red Ebenezer v3.1 es una app estática (5 páginas HTML + JS clásico, sin build step). Toda la persistencia pasa por `window.EbenezerAPI` (`js/api.js`), que habla con Supabase (PostgREST + Supabase Auth) en modo `seguro` o `compatibilidad`.
- Controladores que consumen la API: `js/auth.js` (acceso, registro, sesión), `js/lider.js` (reportes e historial, cambio de PIN), `js/admin.js` (perfiles, aprobar/suspender/restablecer PIN, informe), `js/reportes.js` (informe y exportaciones). Ninguno llama a Supabase directamente; todos usan `global.EbenezerAPI`.
- El proyecto Supabase real tiene 4 perfiles y 3 reportes (dato del brief); las migraciones 002/003 no están aplicadas, por lo que la clave publicable aún permite lectura REST de `perfiles` y `reportes_celulas`.
- `js/errores.js` es el catálogo estable de códigos y mensajes. Los controladores comparan `res.error` contra esos códigos y muestran `res.mensaje || EbenezerErrores.mensajeDe(codigo)`; por eso el servidor envía `mensaje` (del catálogo, o contextual en `PIN_INVALIDO`/`NO_PERMITIDO`) y el adaptador lo propaga.
- Las 5 páginas no tienen scripts, estilos ni manejadores inline (verificado), por lo que admiten una CSP `script-src 'self'`.

### 1.2 Objetivo

Entregar un **paquete PHP 8 + MySQL/MariaDB desplegable por cPanel File Manager** (`dist/hosting/` + ZIP) que:

1. Sirva la misma interfaz (sin rediseño visual ni cambios de comportamiento perceptible) contra un backend PHP propio.
2. Sustituya Supabase por MySQL/MariaDB con un esquema equivalente al contrato v3 (`schema_version = 3`, reportes ampliados, red/sector).
3. Incluya un instalador web idempotente (`instalar.php`) que configura la BD, aplica el esquema, crea/enlaza el administrador, importa opcionalmente los datos de Supabase (REST de solo lectura o JSON), genera PIN iniciales y bloquea la instalación.
4. Mantenga intacta la app Supabase del repositorio.

### 1.3 Fuera de alcance

- Rediseño de UI, cambios al motor de reportes (`reportes-core.js`, `informe-ui.js`, `exportacion.js`) o a las exportaciones.
- Despliegue real en el cPanel del usuario, SSH/Composer/Node en el hosting, acceso a la BD real del usuario.
- Migraciones o escrituras en Supabase (la importación es solo lectura).
- Altas/bajas de administradores desde la UI, cambio de contraseña de administración desde la UI, recuperación de PIN por correo, notificaciones, API para terceros, CORS.
- Endurecimiento del servidor más allá de `.htaccess` (WAF, ModSecurity, HSTS, etc.).

### 1.4 Supuestos y decisiones (las acordadas en el brief se respetan; las nuevas van marcadas)

- **S-01** El hosting es Apache/LiteSpeed con `.htaccess` habilitado y PHP 8.1+ con `pdo_mysql`, `mbstring`, `openssl`, `json`, `session` (estándar en cPanel). El paquete se instala en la raíz de un dominio/subdominio o carpeta (`https://dominio/ebenezer/`).
- **S-02** El dueño del hosting ejecutará `instalar.php` inmediatamente tras subir el paquete; el instalador es público hasta crear el lock (el brief lo acepta y exige advertencia).
- **S-03** No hay cron ni workers; la limpieza de sesiones PHP y de `intentos_registro` es oportunista.
- **S-04** La importación REST solo puede leer si Supabase sigue en modo compatibilidad (anon key con acceso). Si las migraciones seguras ya se aplicaron, la anon key recibirá 401/403: el instalador lo explica y ofrece la vía JSON.
- **D-01** `credenciales` tiene PK compuesta `(perfil_id, tipo)` en lugar de `perfil_id` sola (propuesta base del brief): un `lider_red` puede necesitar contraseña (panel) **y** PIN (reportar). Sin esto no se puede cumplir «el mismo perfil puede tener credencial PIN» del contrato v3.
- **D-02** No hay tabla de sesiones: se usan sesiones nativas PHP (archivos). La revocación inmediata (suspensión, cambio/restablecimiento de PIN, degradación de rol) se resuelve con `perfiles.sesion_version`: se incrementa y las sesiones con versión anterior dejan de valer en la siguiente petición.
- **D-03** Una sesión PHP puede guardar dos «slots» de identidad (`lider` y `admin`) para conservar la semántica de `sesionActual()` (sin argumento prefiere admin; `cerrarSesion('lider')` cierra solo líder) y permitir que un admin con PIN también reporte en el mismo navegador.
- **D-04** Fechas/hora: `DATETIME` en UTC; la API devuelve ISO-8601 UTC (`YYYY-MM-DDTHH:MM:SS+00:00`) en `created_at`, `updated_at`, `suspendido_en`, `bloqueado_hasta`, `expira_en`, `instalado_en`. `fecha_reunion` es `YYYY-MM-DD`. «Hoy» se calcula en `America/Caracas`.
- **D-05** Dinero: `DECIMAL(12,2)`; la API valida y redondea con aritmética de centavos enteros (sin `float`) y devuelve `ofrenda` como número JSON (paridad con PostgREST) o `null`.
- **D-06** El instalador se bloquea si existe `config/instalar.lock` **o** `config/config.php`. El lock se escribe al final; `config.php` antes de generar PIN, para no perder PIN si falla la escritura de la configuración.
- **D-07** El paquete sustituye `js/supabase-config.js` por una versión `BACKEND:'php'` (sin Supabase) y elimina de las 5 páginas la etiqueta `<script src="vendor/supabase-js/supabase.min.js">`. `js/api-php.js` se añade en el repo a las 5 páginas (inocuo en modo Supabase).
- **D-08** Un fallo de CSRF responde `NO_AUTORIZADO` (HTTP 403). El adaptador refresca `capacidades` y reintenta una vez la petición mutante; si persiste, muestra el error. No se inventan códigos fuera de `js/errores.js`.
- **D-09** `perfil_actualizar` no permite editar `email`, `aprobado`, `suspendido_en` ni `sesion_version`; el `email` solo lo escribe el instalador (enlace de administración). Es coherente con `CAMPOS_EDITABLES` de `js/api.js`.
- **D-10** La importación REST exige `https://` y host `*.supabase.co` (anti-SSRF). Alternativa: archivo JSON con la misma forma que devuelve PostgREST. No se preservan ids de reportes; sí UUID de perfiles. `red`/`sector` ausentes (v2) se copian del perfil del líder; si no, quedan `NULL`.
- **D-11** El login de administración usa el mismo rate limit de cuenta que el de líder (5 fallos / 15 min) sobre la credencial `password`. Supabase Auth lo gestionaba por su cuenta; el backend propio necesita su propia política.
- **D-12** `ubicacion` es `NULL` en BD (para importar reportes heredados) pero obligatoria (1..200) en la API al crear.
- **D-13** Sin dependencias Composer: solo PHP estándar (`PDO`, `password_hash`, `random_bytes`, `random_int`, `json_encode`, `mb_*`, cURL si existe con alternativa `file_get_contents`).
- **D-14** El paquete incluye `hosting/js/supabase-config.js` estático con `BACKEND:'php'`; la moneda y el inicio de semana efectivos vienen de `config` vía `capacidades`.

---

## 2. Requisitos y criterios de aceptación

### 2.1 Funcionales

| ID | Requisito | Criterio de aceptación verificable |
|---|---|---|
| RF-H-01 | API PHP única `api/index.php?accion=...` que devuelve JSON con `ok:true/false` | Todas las acciones del contrato responden JSON válido; `Content-Type: application/json`; sin HTML ni warnings en el cuerpo |
| RF-H-02 | `capacidades` informa modo PHP y v3 | Responde `modo:'seguro'`, `schema_version:3`, `reportes_ampliados:true`, `red_sector:true`, `moneda`, `inicio_semana`, `instalado:true`, `csrf_token` |
| RF-H-03 | Login de líder con teléfono + PIN (4–8 dígitos, no repetido ni secuencial) | Login correcto crea sesión; PIN inválido → `CREDENCIALES_INVALIDAS` con `intentos_restantes`; 5.º fallo → `CUENTA_BLOQUEADA` 15 min; perfil pendiente/suspendido no entra |
| RF-H-04 | Login de administración con email + contraseña | Credencial correcta + perfil `admin`/`lider_red` activo → sesión; si no → `AUTH_INVALIDA` / `SIN_PERFIL_ADMIN`; bloqueo 5/15 min |
| RF-H-05 | Registro público de líder pendiente | Crea perfil `lider_celula`, `aprobado=0`, sin credencial; duplicado → `TELEFONO_REGISTRADO`; >30 intentos/10 min por IP → `DEMASIADAS_SOLICITUDES` |
| RF-H-06 | Sesión consultable y cierre | `sesion?tipo=lider|admin` devuelve perfil y `requiere_cambio`; `logout` cierra el/los slots y es idempotente |
| RF-H-07 | Reportes del líder: crear, historial con búsqueda, sin editar/borrar | `reporte_crear` valida, inserta y devuelve id entero; duplicado (líder+fecha) → `REPORTE_DUPLICADO`; `mis_reportes` ordena por fecha y `created_at` descendente |
| RF-H-08 | Cambio de PIN propio | Exige PIN actual; PIN nuevo válido y distinto; invalida las demás sesiones del perfil; `requiere_cambio` pasa a `false` |
| RF-H-09 | Administración de perfiles | Listar, editar metadatos, aprobar (con PIN), suspender, restablecer PIN; protecciones de último admin, admin objetivo y auto-suspensión |
| RF-H-10 | Listado de reportes para el panel | `reportes` (admin) devuelve todos los reportes con los campos v3 para el motor existente |
| RF-H-11 | Instalador web por pasos, idempotente y bloqueable | Pasos 1–6; re-ejecutar la aplicación del esquema no duplica ni falla; tras finalizar, `instalar.php` queda bloqueado |
| RF-H-12 | Importación opcional desde Supabase o JSON | Preserva UUID de perfiles; no preserva id de reportes; omite duplicados e inválidos con contadores; no deja datos personales en la salida |
| RF-H-13 | Paquete `dist/hosting` + ZIP sin secretos ni desarrollo | El ZIP contiene solo la lista blanca de la §6.6; no contiene `node_modules`, `.git`, `.triada`, `tests`, `scripts`, `supabase`, `config/config.php`, `instalar.lock` ni `vendor/supabase-js` |
| RF-H-14 | La app Supabase sigue funcionando | En el repo, `EBENEZER_CONFIG.BACKEND` no es `'php'`; `api-php.js` no sustituye `window.EbenezerAPI` ni emite eventos; `npm test` sigue pasando |
| RF-H-15 | Interfaz reutilizada sin cambios visuales | Login líder/admin, registro, panel del líder, administración, informe y exportaciones funcionan contra la API PHP con los mismos controladores |

### 2.2 No funcionales

| ID | Requisito | Criterio de aceptación |
|---|---|---|
| RNF-H-01 | Seguridad de credenciales | `password_hash`/`password_verify` (bcrypt por defecto); nunca se devuelve ni registra PIN, contraseña, hash o token |
| RNF-H-02 | SQL seguro | 100 % PDO con consultas preparadas; `ATTR_EMULATE_PREPARES=false`; `LIMIT` solo con enteros validados; sin concatenación de datos del usuario |
| RNF-H-03 | Sesión y CSRF | Cookie `HttpOnly`, `SameSite=Lax`, `Secure` en HTTPS, `session.use_strict_mode=1`, regeneración de ID al login, inactividad 12 h, token CSRF por sesión en toda mutación |
| RNF-H-04 | Salida y errores | `json_encode` con `JSON_UNESCAPED_UNICODE`; errores con código del catálogo; sin trazas, rutas ni SQL en la respuesta; `display_errors=0` |
| RNF-H-05 | Compatibilidad | PHP 8.1/8.2/8.3; MySQL 5.7+/MariaDB 10.4+; sin Composer, Node ni SSH en el hosting |
| RNF-H-06 | Rendimiento razonable | `perfiles`/`reportes` en una consulta; índices de la §4; sin N+1; respuesta del panel con cientos de reportes < 1 s en hosting compartido (objetivo) |
| RNF-H-07 | Protección de configuración | `config/` denegado por `.htaccess` y además `config.php` no emite salida si se ejecuta directamente; `sql/`, `instalar-inc/`, `api/lib/` denegados y con guardia PHP |
| RNF-H-08 | Observabilidad | Errores internos a `error_log` con id de petición; sin PII, tokens, PIN ni contraseñas; auditoría de acciones admin |
| RNF-H-09 | Accesibilidad | Sin cambios: la UI existente conserva sus estados, etiquetas y `aria-*`; el adaptador emite los mismos eventos |
| RNF-H-10 | Mantenibilidad | Separación `api/index.php` (router) / `api/lib/*` (config, db, http, sesión, validación, auth, perfiles, reportes, auditoría); funciones con nombres canónicos de la §6.4 |

---

## 3. Actores, roles y permisos

Roles: `admin`, `lider_red`, `lider_celula`; anónimo. `admin` y `lider_red` son «roles de administración» (acceso a `perfiles`, `reportes`, acciones `admin_*` y `perfil_actualizar`); cualquier perfil activo con credencial `pin` puede iniciar sesión de líder y reportar.

| Acción / acción API | Anónimo | `lider_celula` (slot líder) | `admin`/`lider_red` (slot admin) | Comprobación en servidor |
|---|---|---|---|---|
| `capacidades`, `registro`, `login_lider`, `login_admin` | ✓ | — | — | CSRF de sesión anónima; rate limits |
| `sesion`, `logout` | ✓ (responde no sesión / ok) | ✓ | ✓ | Valida slots |
| `reporte_crear`, `mis_reportes`, `cambiar_pin` | — | ✓ | ✓ solo si además tiene credencial `pin` y slot líder | Slot `lider` válido + perfil aprobado + no suspendido + `sesion_version` |
| `cambiar_pin` | — | ✓ | — | Exige credencial `pin`; no aplica a contraseña de admin |
| `perfiles`, `reportes`, `perfil_actualizar`, `admin_aprobar`, `admin_suspender`, `admin_restablecer_pin` | — | — | ✓ | Slot `admin` válido + rol en (`admin`,`lider_red`) + perfil activo |
| Editar `email`, `aprobado`, `suspendido_en`, `sesion_version`, `id` vía `perfil_actualizar` | — | — | — | Claves ignoradas por lista blanca `CAMPOS_EDITABLES` |
| `admin_aprobar`/`admin_suspender`/`admin_restablecer_pin` sobre perfil `rol='admin'` o sobre sí mismo | — | — | — | `NO_PERMITIDO` |
| Degradar al último administrador activo | — | — | — | `ULTIMO_ADMIN` (transacción con bloqueo) |
| Aprobar/suspender un `lider_red` | — | — | ✓ | Permitido (no es `admin`); no toca su contraseña |
| Ver reportes/perfiles ajenos desde el slot líder | — | — | — | `mis_reportes` filtra por `lider_id` de la sesión |

La UI oculta controles, pero **todas** las filas se comprueban en el servidor (no hay RLS; el backend es la única puerta).

---

## 4. Modelo de datos MySQL y MER

DDL canónico: `MYSQL_SCHEMA.sql` (idéntico a `sql/001_esquema.sql` + `sql/002_datos_iniciales.sql` del paquete). Motor InnoDB, `utf8mb4/utf8mb4_unicode_ci`.

```mermaid
erDiagram
    PERFILES ||--o{ CREDENCIALES : "perfil_id (pin | password)"
    PERFILES ||--o{ REPORTES_CELULAS : "lider_id"
    PERFILES ||--o{ AUDITORIA : "actor_id"
    PERFILES {
        char36 id PK "UUID preservado de Supabase"
        varchar nombre_completo
        enum rol "admin|lider_red|lider_celula"
        varchar email UK "solo admin; lo escribe el instalador"
        varchar telefono UK "normalizado; NULL permitido"
        varchar nombre_celula
        enum categoria_predeterminada "Adultos|Jovenes|Ninos|NULL"
        varchar red "v3"
        varchar sector "v3"
        varchar anfitrion "v3"
        tinyint aprobado
        datetime suspendido_en
        int sesion_version "revocacion de sesiones"
        datetime created_at
        datetime updated_at
    }
    CREDENCIALES {
        char36 perfil_id PK,FK
        enum tipo PK "pin|password"
        varchar hash "password_hash()"
        tinyint requiere_cambio "1 en PIN inicial/restablecido"
        smallint intentos_fallidos
        datetime bloqueado_hasta
        datetime actualizado_en
    }
    REPORTES_CELULAS {
        bigint id PK "AUTO_INCREMENT, no se preserva al importar"
        char36 lider_id FK
        date fecha_reunion "UK con lider_id"
        enum categoria_celula
        enum tipo_celula
        varchar ubicacion "NULL en BD, obligatoria en API"
        smallint hombres
        smallint mujeres
        smallint jovenes
        smallint jovencitas
        smallint ninos
        varchar observaciones
        int visitantes "NULL = no informado"
        int miembros_nuevos "NULL = no informado"
        decimal ofrenda "DECIMAL(12,2) NULL"
        varchar red "instantanea del perfil"
        varchar sector "instantanea del perfil"
        datetime created_at
    }
    CONFIG {
        varchar clave PK "schema_version, app_version, backend, instalado, instalado_en, moneda, inicio_semana, zona_horaria"
        varchar valor
        datetime actualizado_en
    }
    MIGRACIONES {
        varchar nombre PK "001_esquema | 002_datos_iniciales"
        char64 checksum
        datetime aplicada_en
    }
    INTENTOS_REGISTRO {
        bigint id PK
        char64 ip_hash "sha256(ip|salt)"
        datetime creado_en
    }
    AUDITORIA {
        bigint id PK
        char36 actor_id FK
        varchar accion
        varchar entidad
        varchar entidad_id
        varchar detalle "JSON sin secretos ni PII"
        datetime creado_en
    }
```

Reglas de integridad:

- **`perfiles.id`**: UUID en minúsculas (`^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$`) generado con `random_bytes(16)` + versión 4 en PHP para altas nuevas; los importados conservan su UUID. Sin `DEFAULT` en BD para no depender de `UUID()` (MySQL 5.7 no lo tiene).
- **`perfiles.email` / `telefono`**: `UNIQUE` permiten múltiples `NULL`. `telefono` se guarda normalizado (`^\+?[0-9]{7,15}$`); `email` en minúsculas.
- **`perfiles.suspendido_en`**: lo gestiona solo el backend: al suspender `aprobado=0, suspendido_en=UTC_TIMESTAMP()`; al aprobar `aprobado=1, suspendido_en=NULL`; `sesion_version = sesion_version + 1` en suspender, aprobar, restablecer PIN, cambiar PIN y al salir un perfil del conjunto de administración.
- **`reportes_celulas`**: `UNIQUE (lider_id, fecha_reunion)`; FK `ON DELETE RESTRICT` (no se pierde historia; no hay DELETE en la API); `red/sector` son instantánea del perfil en el momento de crear; `ubicacion` nullable solo por importación; `ofrenda` `NULL` = no informado, `0.00` = informado en cero.
- **`credenciales`**: `ON DELETE CASCADE`; un perfil puede tener 0..2 filas (una `pin`, una `password`). `hash` con `password_hash($secreto, PASSWORD_DEFAULT)`; nunca se actualiza sin `actualizado_en`.
- **`config`**: sin claves secretas (los secretos viven en `config/config.php`). `instalado` = `'0'` hasta el paso final del instalador.
- **Borrado**: no se expone en la API. Si se borra un perfil por SQL, los reportes lo impiden (`RESTRICT`); `credenciales` y `auditoria.actor_id` caen con `CASCADE`/`SET NULL`.
- **Migraciones**: sin triggers ni procedimientos; la lógica (último admin, suspensión, revocación) vive en transacciones PHP.

---

## 5. Estados y reglas de negocio

### 5.1 Perfil

| Transición | Disparador (API) | Efectos en BD |
|---|---|---|
| (alta) → **pendiente** | `registro`, o importación | `rol='lider_celula'`, `aprobado=0`, `suspendido_en=NULL`; sin credencial |
| pendiente → **activo** | `admin_aprobar(id, pin)` | upsert `credenciales(perfil, pin)` con `requiere_cambio=1`, intentos a 0; `aprobado=1`, `suspendido_en=NULL`, `sesion_version+1` |
| activo → **suspendido** | `admin_suspender(id)` | `aprobado=0`, `suspendido_en=ahora UTC`, `sesion_version+1` (invalida sesiones en la siguiente petición); conserva PIN |
| suspendido → **activo** | `admin_aprobar(id, pin)` | nuevo PIN (`requiere_cambio=1`), `aprobado=1`, `suspendido_en=NULL`, `sesion_version+1` |
| activo → activo | `perfil_actualizar` | metadatos; si cambia `rol` y deja de ser administración, `sesion_version+1`; si es el último admin activo → `ULTIMO_ADMIN` |
| PIN restablecido | `admin_restablecer_pin(id, pin)` | upsert PIN (`requiere_cambio=1`, intentos a 0), `sesion_version+1` |
| PIN cambiado | `cambiar_pin` | hash nuevo, `requiere_cambio=0`, intentos a 0, `sesion_version+1`; el slot actual se actualiza a la nueva versión |

Reglas: `admin` es objetivo prohibido de aprobar/suspender/restablecer PIN (`NO_PERMITIDO`); un admin no puede ejecutar esas acciones sobre sí mismo (`NO_PERMITIDO`); `lider_red` sí es objetivo válido. «Último administrador activo» = perfiles con `rol IN ('admin','lider_red')`, `aprobado=1`, `suspendido_en IS NULL`.

### 5.2 PIN y contraseña

- PIN: `^[0-9]{4,8}$`; se rechazan todos-iguales y secuencias ascendentes o descendentes (mismo algoritmo que `app_pin_valido` de `DB_SCHEMA.sql`). `pin_valido()` en `api/lib/validacion.php`.
- Contraseña de administración: mínimo 8 caracteres, máximo 200; sin reglas de composición adicionales (se recomienda frase larga). El instalador pide confirmación.
- Hash: `password_hash($valor, PASSWORD_DEFAULT)`; verificación con `password_verify`. El hash del PIN nunca se compara en SQL.
- PIN generado por el instalador: 6 dígitos, `random_int`, que cumpla `pin_valido`; se muestra una sola vez y no se guarda en disco.

### 5.3 Sesión

- Cookie de sesión PHP: nombre `EBENEZERSESSID` (configurable en `config.php`), sin `Max-Age` (sesión de navegador), `path=/`, `HttpOnly`, `Secure` si la petición es HTTPS, `SameSite=Lax`. `session.use_strict_mode=1`, `session.use_only_cookies=1`, `session.use_trans_sid=0`.
- `$_SESSION['auth']['lider']` / `$_SESSION['auth']['admin']`: `{perfil_id, sesion_version, expira_en (epoch), requiere_cambio}`. `expira_en` se renueva a `ahora + 12 h` en cada petición autenticada válida (inactividad 12 h).
- Validación en cada petición: el slot existe, no venció, el perfil existe y está activo para ese tipo (líder: `aprobado=1` y `suspendido_en IS NULL` y credencial `pin` existente; admin: rol de administración, `aprobado=1`, `suspendido_en IS NULL`), `sesion_version` coincide. Si no → se borra el slot y la acción responde `SESION_INVALIDA` (las acciones admin responden `NO_AUTORIZADO` HTTP 403 si no hay slot admin; ver contrato).
- Login correcto: `session_regenerate_id(true)`, rotación de token CSRF, escritura del slot sin tocar el otro.
- `logout`: con `tipo` borra ese slot; sin `tipo` borra ambos, destruye la sesión y regenera ID. Idempotente.
- Sesión de líder expirada en una acción de datos → `SESION_INVALIDA`; el adaptador emite `ebenezer:sesion-expirada` con `origen:'lider'`. Acciones admin sin slot admin → `NO_AUTORIZADO` (el adaptador lo devuelve; las páginas admin ya han validado al cargar).

### 5.4 Rate limits

| Ámbito | Regla | Almacenamiento | Respuesta |
|---|---|---|---|
| Login líder (por perfil con PIN) | 5 fallos → bloqueo 15 min, contador a 0; al expirar, se reinicia; login correcto reinicia | `credenciales` (`pin`), `SELECT … FOR UPDATE` en transacción | `CREDENCIALES_INVALIDAS` + `intentos_restantes` (1..4); `CUENTA_BLOQUEADA` + `bloqueado_hasta` + `intentos_restantes:0` |
| Login admin (por perfil con contraseña) | Igual, sobre `credenciales` (`password`) | Igual | `AUTH_INVALIDA` + `intentos_restantes`; `CUENTA_BLOQUEADA` |
| Cambiar PIN (PIN actual incorrecto) | Igual que login líder, misma credencial `pin` | Igual | `CREDENCIALES_INVALIDAS` (el adaptador muestra «PIN actual incorrecto.») / `CUENTA_BLOQUEADA` |
| Registro público | 30 intentos / 10 min por IP; ventana deslizante; limpieza > 24 h | `intentos_registro` con `sha256(ip + '|' + ip_salt)` | `DEMASIADAS_SOLICITUDES` (HTTP 429) |

IP = `$_SERVER['REMOTE_ADDR']` (nunca `X-Forwarded-For`). Cada intento de registro se cuenta antes de validar (también los inválidos).

### 5.5 Reportes y dinero

- Creación: mismas reglas y **mismos mensajes por campo** que el cliente (`js/lider.js` / `api.js`): fecha válida `YYYY-MM-DD`, `>= 2020-01-01`, `<= hoy Caracas`; categoría y tipo en enum; `ubicacion` 1..200; `observaciones` ≤ 1000 (vacía → `NULL`); 5 segmentos enteros 0..10000 (ausente/`null`/`''` → 0); suma ≥ 1 (clave `asistencia`); `visitantes`/`miembros_nuevos` `NULL` o 0..100000; `ofrenda` `NULL` o 0..999999999.99 con hasta 2 decimales. Cualquier error → `VALIDACION` con `campos` (mapa campo→mensaje).
- `ofrenda`: el cliente envía texto decimal (`"125.50"`, `"125,5"`); el servidor parsea con regex `^\d{1,9}([.,]\d{1,2})?$`, convierte a centavos enteros, limita a `99999999999` y guarda `DECIMAL(12,2)`; `sprintf('%d.%02d', intdiv($c,100), $c%100)`.
- Duplicado: índice único; el backend no hace `SELECT` previo, captura el error 1062 y responde `REPORTE_DUPLICADO`.
- `mis_reportes`: `limite` acotado 1..100 (defecto 20); `busqueda` literal (sin comodines) sin distinguir mayúsculas/acentos en `ubicacion`, `observaciones`, `categoria_celula`, `tipo_celula`, fecha ISO y fecha `DD/MM/YYYY`; orden `fecha_reunion DESC, created_at DESC, id DESC`. Se usa `LOCATE(:q, campo) > 0` (sin `%`/`_`) y `fecha_reunion = :fecha_iso` cuando la búsqueda tiene forma `d/m/aaaa`.
- `reportes` (admin): todos los reportes, mismo orden; el motor de informe filtra/pagina en cliente (sin cambios).
- No hay edición ni borrado de reportes.

---

## 6. Arquitectura y árbol de archivos exacto

### 6.1 Stack

- Hosting: cPanel compartido (Spaceship), PHP 8.1+ (probar con 8.3), MySQL 5.7+/MariaDB 10.4+, Apache/LiteSpeed con `.htaccess`. Sin SSH, Composer ni Node en el hosting.
- Backend: PHP puro, PDO MySQL, sesiones nativas, `password_hash`, JSON. Sin frameworks ni dependencias.
- Frontend: el actual (HTML/CSS/JS clásico) + `js/api-php.js`. Sin build step.

### 6.2 Árbol en el repositorio (archivos nuevos `[N]` y modificados `[M]`)

```
sistemas-celulas-ebenezer/
├─ index.html [M]                 + <script src="js/api-php.js"></script> tras js/api.js
├─ registro.html [M]              idem
├─ lider.html [M]                 idem
├─ admin.html [M]                 idem
├─ reportes.html [M]              idem
├─ .gitignore [M]                 + dist/, config/config.php, config/instalar.lock
├─ package.json [M]               + "empaquetar:hosting": "node scripts/empaquetar-hosting.mjs"
├─ api/                           [N] backend público (solo index.php es alcanzable por HTTP)
│  ├─ index.php                   front controller: bootstrap, despacho ?accion=, try/catch
│  └─ lib/
│     ├─ config.php               carga config/config.php; cfg(), cfg_db(), cfg_sesion(), cfg_seguridad()
│     ├─ db.php                   db(): PDO; db_transaccion(); db_ahora(); db_es_duplicado()
│     ├─ http.php                 ApiException, api_error(), responder(), leer_json(), exigir_metodo(), mensaje_catalogo()
│     ├─ validacion.php           pin_valido, normalizar_telefono, telefono_valido, fecha_iso_valida, hoy_caracas, ofrenda_a_decimal, a_entero, uuid_v4
│     ├─ sesion.php               sesion_iniciar, csrf_token, csrf_rotar, csrf_exigir, sesion_slot, sesion_guardar, sesion_cerrar, perfil_publico, reporte_publico, iso_utc
│     ├─ autenticacion.php        accion_capacidades, accion_login_lider, accion_login_admin, accion_sesion, accion_logout, accion_registro, accion_cambiar_pin
│     ├─ perfiles.php             accion_perfiles, accion_perfil_actualizar, accion_admin_aprobar, accion_admin_suspender, accion_admin_restablecer_pin
│     ├─ reportes.php             accion_reporte_crear, accion_mis_reportes, accion_reportes
│     └─ auditoria.php            auditar()
├─ sql/                           [N]
│  ├─ 001_esquema.sql             = MYSQL_SCHEMA.sql (DDL + INSERT IGNORE de config al final)
│  └─ 002_datos_iniciales.sql     solo los INSERT IGNORE de config (idempotente)
├─ instalar.php                   [N] asistente web (pasos 1–6)
├─ instalar-inc/                  [N]
│  ├─ bootstrap.php               constantes EB_VERSION/EB_SCHEMA_VERSION, sesión del instalador, CSRF, lock/config, escape e()
│  ├─ entorno.php                 comprobaciones de PHP, extensiones, permisos, archivos y HTTPS
│  ├─ conexion.php                formulario BD, prueba PDO, versión de servidor; guarda credenciales en $_SESSION['inst_db']
│  ├─ esquema.php                 ejecuta 001/002 por sentencias, registra checksums en migraciones, resumen
│  ├─ importacion.php             REST Supabase (paginado) o JSON → validación → inserción transaccional; resumen sin PII
│  ├─ administrador.php           crea/enlaza admin y guarda credencial password
│  ├─ pins.php                    genera PIN para líderes activos sin credencial; devuelve la lista en memoria
│  ├─ configuracion.php           escribe config/config.php atómico, actualiza config, escribe instalar.lock
│  └─ vista.php                   layout del wizard, cabecera, pasos, tablas y avisos escapados
├─ js/
│  └─ api-php.js                  [N] adaptador PHP de window.EbenezerAPI (solo activo con BACKEND==='php')
├─ hosting/                       [N] fuentes solo-hosting que consume el empaquetador
│  ├─ .htaccess                   → dist/.htaccess
│  ├─ js/supabase-config.js       → dist/js/supabase-config.js (BACKEND:'php', sin Supabase)
│  ├─ config.example.php          → dist/config/config.example.php (sin secretos)
│  ├─ LEEME-HOSTING.md            → dist/LEEME-HOSTING.md
│  └─ htaccess/{api,config,sql,instalar-inc,api-lib}.htaccess → dist/<carpeta>/.htaccess
├─ scripts/empaquetar-hosting.mjs [N] genera dist/hosting/ y dist/ebenezer-hosting.zip
├─ docs/MIGRACION_HOSTING.md      [N] guía del desarrollador (cómo empaquetar, probar, mantener)
├─ tests/hosting/                 [N] pruebas (no entran al paquete)
│  ├─ empaquetado.test.mjs        node --test sobre dist/hosting y el ZIP
│  ├─ instalador-smoke.mjs        recorre el wizard por HTTP contra MariaDB local
│  ├─ api-smoke.mjs               pruebas de todas las acciones (fetch)
│  ├─ smoke-php.mjs               Playwright sobre dist/hosting en modo PHP
│  ├─ mock-supabase.mjs           servidor REST falso con paginación
│  └─ fixtures/supabase-export.json  datos sintéticos (sin PII real)
└─ .triada/06_migracion_hosting/01_planificador/*.md|sql|yaml (este handoff; no se empaqueta)
```

No se crean `api/src/`, `vendor/` PHP ni `composer.json`. Los archivos `js/api.js`, `js/auth.js`, `js/lider.js`, `js/admin.js`, `js/reportes.js`, `js/errores.js`, `js/reportes-core.js`, `js/informe-ui.js`, `js/exportacion.js`, `js/ui.js`, `js/fechas.js`, CSS e imágenes **no se modifican**.

### 6.3 Árbol del paquete `dist/hosting/` (ZIP sin carpeta raíz)

```
dist/hosting/
├─ .htaccess                      cabeceras de seguridad + CSP + denegaciones
├─ LEEME-HOSTING.md
├─ index.html  registro.html  lider.html  admin.html  reportes.html   (sin etiqueta supabase-js)
├─ api/
│  ├─ .htaccess                   Options -Indexes + Cache-Control no-store
│  ├─ index.php
│  └─ lib/  (*.php de §6.2)  + .htaccess (deny)
├─ config/
│  ├─ .htaccess                   deny
│  └─ config.example.php          documentación de claves (sin secretos)
│     (config/config.php y config/instalar.lock los crea el instalador en el hosting)
├─ css/**  img/**  vendor/chart.js/**  vendor/fonts/**
├─ js/**  (todos los JS del repo, con js/supabase-config.js en modo PHP; incluye api-php.js)
├─ sql/001_esquema.sql  sql/002_datos_iniciales.sql  sql/.htaccess (deny)
├─ instalar.php
└─ instalar-inc/*.php  + .htaccess (deny)
```

`dist/ebenezer-hosting.zip` contiene exactamente los archivos de `dist/hosting/` con rutas relativas a su raíz (el usuario sube el ZIP a la carpeta destino y lo descomprime allí).

### 6.4 Responsabilidades de los archivos PHP

- **`api/index.php`**: define `EBENEZER_API` antes de cargar `lib/http.php` (todos los archivos de `api/lib/` empiezan con `if (!defined('EBENEZER_API')) { http_response_code(404); exit; }`), fija `display_errors=0`, zona horaria UTC, manejador de errores que convierte warnings en `ErrorException` y registra; carga `config`, `db`, `validacion`, `sesion`, `auditoria`, `autenticacion`, `perfiles`, `reportes`; construye la tabla `$rutas = ['capacidades' => ['GET', 'accion_capacidades'], …]`; si la acción no existe → 404 `NO_ENCONTRADO`; método incorrecto → 405 `NO_PERMITIDO`; ejecuta; si el handler devuelve array, responde `200` con `json_encode`; captura `ApiException` → `responder_error()`; captura `Throwable` → log con `request_id` y `500 ERROR_DESCONOCIDO`. Sin salida antes del JSON (sin BOM, sin espacios).
- **`api/lib/http.php`**: `api_error(string $codigo, array $extra = [], int $http = 200, ?string $mensaje = null): never` lanza `ApiException`; `responder(array $datos, int $http = 200): never` fija `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` y hace `echo json_encode($datos, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)`; `responder_error()` construye `{ok:false, error, mensaje, …extra}` con el mensaje del catálogo (`mensaje_catalogo()`, copia literal de `js/errores.js`) salvo `$mensaje` explícito; `leer_json()` exige `Content-Type: application/json` (si no, 400 `VALIDACION`), tamaño máximo 64 KB y JSON de objeto; `exigir_metodo()`.
- **`api/lib/config.php`**: `config_cargada()` (existe y devuelve array), `cfg(string $ruta, $defecto = null)` con notación `'db.host'`, `cfg_db()`, `cfg_sesion()`, `cfg_seguridad()`; si no hay config o no es válida → `api_error('CONFIG_INCOMPLETA', [], 503)`.
- **`api/lib/db.php`**: `db()` crea el PDO una vez por petición con el DSN de la §7; `db_transaccion(callable $fn)` hace `beginTransaction`/`commit`/`rollBack` y propaga; `db_ahora()` = `gmdate('Y-m-d H:i:s')`; `db_es_duplicado(PDOException $e)` = SQLSTATE 23000 y `errorInfo[1] === 1062`.
- **`api/lib/sesion.php`**: `sesion_iniciar()` (solo una vez; parámetros de cookie de §5.3; `session_name(cfg('sesion.nombre'))`), `csrf_token()` (genera si falta), `csrf_rotar()`, `csrf_exigir()` (cabecera `X-CSRF-Token` o campo `csrf_token`; `hash_equals`; si falla → `api_error('NO_AUTORIZADO', [], 403)`; si hay cabecera `Origin`, debe coincidir con el origen de la petición, si no `NO_AUTORIZADO`), `sesion_slot(string $tipo)`, `sesion_guardar(string $tipo, array $perfil, bool $requiere_cambio)`, `sesion_cerrar(?string $tipo)`, `perfil_publico(array $fila)` y `reporte_publico(array $fila)` (serializadores de la §4 del contrato), `iso_utc(?string $datetime)`.
- **`api/lib/autenticacion.php`**, **`perfiles.php`**, **`reportes.php`**: handlers `accion_*` (uno por acción del contrato), con transacciones y bloqueos de la §9.
- **`api/lib/auditoria.php`**: `auditar(string $accion, ?string $entidad = null, ?string $entidadId = null, array $detalle = [])` inserta en `auditoria` con `actor_id`/`actor_rol` del slot activo, `ip_hash` y `detalle` JSON truncado a 1000; nunca lanza si falla (se registra en `error_log`).

### 6.5 Cambios en el frontend

1. Las 5 páginas: insertar exactamente `<script src="js/api-php.js"></script>` en la línea siguiente a `<script src="js/api.js"></script>` (antes de `auth.js` y del controlador de la página).
2. `js/api-php.js` (nuevo, ~450–550 líneas): ver `API_CONTRACT_HOSTING.yaml → adapter_api_php`. Solo actúa si `window.EBENEZER_CONFIG && EBENEZER_CONFIG.BACKEND === 'php'`; en cualquier otro caso retorna sin tocar `window.EbenezerAPI`. Expone `EbenezerAPI.__backend = 'php'` (solo informativo para pruebas).
3. `hosting/js/supabase-config.js` (paquete): `{ BACKEND:'php', API_BASE:'api/index.php', SUPABASE_URL:'', SUPABASE_ANON_KEY:'', ADMIN_COMPAT_HASH:'', MONEDA:'Bs', INICIO_SEMANA:'lunes', APP_VERSION:'3.0.0' }`, congelado, y `window.supabaseClient = null`; no llama a `createClient`.
4. Nada más cambia en la UI. Los eventos (`ebenezer:sesion-expirada`, `ebenezer:datos-actualizados`, `ebenezer:pin-requiere-cambio`, `ebenezer:modo-detectado`) se emiten igual (bus interno `on/emitir` + `CustomEvent` en `window`).

---

## 7. `config/config.php`, conexión PDO y manejo de errores

### 7.1 Contenido exacto de `config/config.php` (lo genera el instalador)

```php
<?php
// config/config.php — generado por instalar.php el {instalado_en}. NO EDITAR A MANO.
// Contiene secretos: no versionar ni copiar al repositorio.
return [
    'app' => [
        'version'      => '3.0.0',
        'zona_horaria' => 'America/Caracas',
        'depurar'      => false,          // true solo en local: loguea detalle, NUNCA lo muestra
    ],
    'db' => [
        'host'     => 'localhost',        // tal como lo escribió el usuario (localhost | 127.0.0.1 | host remoto)
        'puerto'   => 3306,               // entero 1..65535
        'nombre'   => 'usuario_ebenezer',
        'usuario'  => 'usuario_ebenezer',
        'password' => '…',                // secreto
        'charset'  => 'utf8mb4',
    ],
    'sesion' => [
        'nombre'          => 'EBENEZERSESSID',
        'inactividad_seg' => 43200,       // 12 h
    ],
    'seguridad' => [
        'ip_salt' => '…',                 // 64 hex (32 bytes aleatorios) generado por el instalador
    ],
    'instalado_en' => '2026-12-23T18:00:00+00:00',
];
```

Escritura atómica: `tempnam(config/, '.cfg')` → `file_put_contents` → `chmod 0640` → `rename(config/config.php)`. Si existe `config.php` antes de empezar, el instalador no arranca (D-06). `hosting/config.example.php` es la copia sin secretos que viaja en el paquete.

### 7.2 Conexión PDO (`api/lib/db.php`)

```php
$c = cfg_db();
$dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=%s',
    $c['host'], (int) $c['puerto'], $c['nombre'], $c['charset'] ?? 'utf8mb4');
$pdo = new PDO($dsn, $c['usuario'], $c['password'], [
    PDO::ATTR_ERRMODE            => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    PDO::ATTR_EMULATE_PREPARES   => false,
    PDO::ATTR_STRINGIFY_FETCHES  => false,
    PDO::ATTR_TIMEOUT            => 5,
]);
$pdo->exec("SET time_zone = '+00:00'");
```

- Las consultas usan marcadores nombrados/posicionales; `LIMIT` se inserta como entero ya validado (`(int)`), nunca como texto del usuario.
- El instalador prueba la conexión con el mismo DSN y `SELECT VERSION()`; acepta MariaDB ≥ 10.4 o MySQL ≥ 5.7 y comprueba que la base existe y el usuario tiene permisos de creación (aplicando el esquema).
- `config.php` ausente/inválido → `CONFIG_INCOMPLETA` (HTTP 503) en cualquier acción. `config.instalado='0'` → igual.
- Error de conexión/consulta no controlado → se registra (`error_log`, sin contraseña ni DSN completo) y se responde `500 {ok:false,error:'ERROR_DESCONOCIDO',mensaje:<catálogo>}`. Nunca se muestra el mensaje del driver.

### 7.3 Reglas de error

- Códigos y mensajes: los de `js/errores.js` (copia literal en `mensaje_catalogo()`); el contrato fija HTTP por código. Código desconocido en el servidor → `ERROR_DESCONOCIDO` 500.
- Formato de error: `{ok:false, error, mensaje, campos?}` + extras (`intentos_restantes`, `bloqueado_hasta`). Los campos de `VALIDACION` usan los mismos nombres que espera la UI (`telefono`, `pin`, `fecha_reunion`, `categoria_celula`, `tipo_celula`, `ubicacion`, `observaciones`, `hombres`…`ninos`, `asistencia`, `visitantes`, `miembros_nuevos`, `ofrenda`, `nombre_completo`, `categoria_predeterminada`, `admin-email`, `admin-password`, `nombre_celula`, `rol`, `red`, `sector`, `anfitrion`).
- HTTP: 200 negocio; 400 JSON inválido; 401/403 autorización/CSRF; 404 acción inexistente; 405 método; 429 rate limit de registro; 500 inesperado; 503 no instalado.
- Log: `error_log('[ebenezer]['.request_id.'] '.$mensaje)` sin datos personales; `depurar=false` por defecto.

---

## 8. Sesión, CSRF y API (resumen; contrato exacto en `API_CONTRACT_HOSTING.yaml`)

- Base: `api/index.php?accion=<accion>`; GET para lecturas, POST JSON para mutaciones. Misma origen; sin cabeceras CORS; `OPTIONS` → 405.
- Acciones: `capacidades`, `login_lider`, `login_admin`, `sesion`, `logout`, `registro`, `reporte_crear`, `mis_reportes`, `cambiar_pin`, `perfiles`, `perfil_actualizar`, `admin_aprobar`, `admin_suspender`, `admin_restablecer_pin`, `reportes`.
- CSRF: `GET capacidades` crea la sesión si falta y devuelve `csrf_token` (32 bytes hex); también lo devuelven `sesion` y los logins (tras rotar). Toda acción POST exige `X-CSRF-Token` válido (`hash_equals`) y, si hay `Origin`, mismo origen. Fallo → `NO_AUTORIZADO` 403.
- El adaptador guarda el token en memoria + `sessionStorage['ebenezer_php_csrf']`; jamás en cookies legibles por JS. Ante `NO_AUTORIZADO` en POST: `GET capacidades`, actualiza token y reintenta una vez.
- El adaptador conserva la caché de modo de `api.js` (`sessionStorage['ebenezer_modo']`, 5 min) y las claves de sesión locales `ebenezer_php_lider` / `ebenezer_php_admin` (solo indican «hubo sesión en esta pestaña»; no contienen secretos).
- Respuestas de sesión: `{ok:true, tipo, perfil, requiere_cambio, expira_en, csrf_token}`; `capacidades` añade `ok:true` (el adaptador lo ignora) y `zona_horaria`.

---

## 9. Flujos críticos

### 9.1 Instalador (`instalar.php`)

Precondición en cada petición (`instalar-inc/bootstrap.php`): si existe `config/instalar.lock` → HTTP 403, página «Instalación bloqueada» (fecha/versión del lock, enlace a `index.html`), sin más lógica. Si no hay lock pero sí `config/config.php` → HTTP 403, página «Instalación incompleta: elimina config/config.php para reintentar», sin más lógica. Sesión del instalador con nombre `EBENEZERINSTALL`, cookie `HttpOnly`/`SameSite=Lax`/`Secure` si HTTPS, `use_strict_mode=1`; CSRF propio en todos los POST; salida siempre escapada con `htmlspecialchars(..., ENT_QUOTES, 'UTF-8')`; `Cache-Control: no-store`.

| Paso | Pantalla / acción | Validaciones y efectos |
|---|---|---|
| 1 | Entorno y preferencias | PHP ≥ 8.1; extensiones `pdo_mysql`, `mbstring`, `openssl`, `json`, `session`; `config/` escribible; `sql/001_esquema.sql`, `sql/002_datos_iniciales.sql`, `api/index.php`, `instalar-inc/*` legibles; aviso si no es HTTPS; `moneda` (1–5 caracteres, defecto `Bs`), `inicio_semana` (`lunes`/`domingo`). Guarda `$_SESSION['inst_prefs']`. |
| 2 | Base de datos | `host` (no vacío), `puerto` (1..65535, defecto 3306), `nombre`, `usuario`, `password` (puede ir vacía). Prueba PDO real y `SELECT VERSION()` (MariaDB ≥ 10.4 / MySQL ≥ 5.7). Guarda `$_SESSION['inst_db']` (solo en la sesión del servidor; nunca en HTML, URL ni log). Error → mensaje genérico + detalle técnico sin contraseña. |
| 3 | Esquema | Lee `sql/001_esquema.sql` y `sql/002_datos_iniciales.sql`, calcula SHA-256, ejecuta por sentencias (`;` a fin de línea, ignorando comentarios `--`). Si `migraciones` ya tiene el mismo `nombre` y `checksum`, omite; si no, ejecuta (DDL idempotente) y hace `INSERT … ON DUPLICATE KEY UPDATE`. Muestra tablas creadas y checksums. Un error → mensaje sin credenciales; se puede reintentar. |
| 4 | Importación opcional | «No importar» / «Supabase REST» (`url`, `anon_key`) / «Archivo JSON» (`.json`, ≤ 5 MB). Ver §9.8. Muestra solo contadores (perfiles leídos/insertados/omitidos; reportes leídos/insertados/omitidos/duplicados). Se puede omitir o repetir sin duplicar. |
| 5 | Administrador | `nombre_completo` (3..120), `email` (formato; minúsculas), `password` (≥ 8) + confirmación. Transacción: buscar por email → si existe con rol de administración, actualizar y fijar contraseña; si el email pertenece a un `lider_celula` → error; si no, enlazar el perfil `rol='admin'` más antiguo con `email IS NULL` (el admin importado) o crear uno nuevo con UUID v4; `aprobado=1`, `suspendido_en=NULL`, `sesion_version+1`; upsert `credenciales(perfil,'password')` con `requiere_cambio=0`. Guarda `$_SESSION['inst_admin_id']`. |
| 6 | PIN y finalizar | Botón «Finalizar instalación»: (a) escribe `config/config.php` atómico (con `instalado_en`, `ip_salt` generado una vez y conservado si ya existía en sesión); (b) transacción: `config.instalado='1'`, `instalado_en`, `moneda`, `inicio_semana`, `schema_version='3'`, `app_version='3.0.0'`, `zona_horaria`; genera PIN (6 dígitos, `pin_valido`) para cada perfil `rol IN ('lider_celula','lider_red')`, `aprobado=1`, `suspendido_en IS NULL`, sin credencial `pin`; inserta `credenciales(perfil,'pin',hash,requiere_cambio=1)`; commit; (c) escribe `config/instalar.lock` atómico `{version:1, instalado_en, app_version:'3.0.0', schema_version:3}`; (d) limpia `$_SESSION['inst_db']`, `inst_prefs`, `inst_admin_id` y destruye la sesión del instalador; (e) responde SIN redirección con la tabla de PIN (`nombre_completo`, `telefono`, `pin`) y aviso de mostrarlos una sola vez, enlaces a `index.html`, y resumen de verificación (conexión + `config.instalado='1'` + `schema_version=3` leídos con una conexión nueva desde `config.php`; no se hace round-trip HTTP). `Cache-Control: no-store`. Si falla el lock tras generar PIN: se muestran igualmente los PIN y la instrucción de crear `config/instalar.lock` manualmente. Si falla la transacción: no hay PIN nuevos; el admin borra `config/config.php` y reintenta. |

Re-ejecución: con lock, bloqueado. Tras borrar manualmente `config/instalar.lock` **y** `config/config.php`, el asistente vuelve a estar disponible sobre la misma BD: el esquema es idempotente, la importación salta duplicados, el admin existente con el mismo email actualiza su contraseña, y los líderes que ya tienen PIN no reciben uno nuevo. Este es también el procedimiento de recuperación de la contraseña de administración.

### 9.2 Login de líder

`POST login_lider {telefono, pin}`. Validación de formato (teléfono normalizado; PIN `^[0-9]{4,8}$`) → `VALIDACION` con `campos`. Transacción: perfil por `telefono` → si no existe, verificación dummy y `CREDENCIALES_INVALIDAS`; `SELECT … FROM credenciales WHERE perfil_id=? AND tipo='pin' FOR UPDATE` (si no hay, `CREDENCIALES_INVALIDAS`); bloqueo vigente → `CUENTA_BLOQUEADA`; bloqueo vencido → reinicia contador; `password_verify`:
- falso → incrementa; al 5.º, `bloqueado_hasta = ahora + 15 min`, contador 0 → `CUENTA_BLOQUEADA`; si no, `CREDENCIALES_INVALIDAS` + `intentos_restantes = 5 - n`.
- verdadero → contador a 0; si `aprobado=0`: `suspendido_en IS NOT NULL` → `CUENTA_SUSPENDIDA`, si no `PENDIENTE_APROBACION`; si activo → guarda slot `lider`, `session_regenerate_id(true)`, rotación CSRF, commit; responde `{ok:true, perfil, requiere_cambio, expira_en, csrf_token}`. Emite `ebenezer:pin-requiere-cambio` en el adaptador si `requiere_cambio`.

### 9.3 Login de administración

`POST login_admin {email, password}`. Formato → `VALIDACION` con `admin-email`/`admin-password`. Transacción: perfil por `email`; credencial `password` `FOR UPDATE`; misma política de bloqueo; `password_verify`; si el perfil no es de administración o no está activo → `SIN_PERFIL_ADMIN` (sin crear slot); si ok → slot `admin`, regeneración de ID, rotación CSRF; `{ok:true, perfil, expira_en, csrf_token}`.

### 9.4 Sesión y logout

`GET sesion[?tipo=lider|admin]` valida el slot pedido (o admin y luego líder) y refresca `expira_en`; si es válido devuelve `{ok:true, tipo, perfil, requiere_cambio, expira_en, csrf_token}`; si no `{ok:false, error:'SESION_INVALIDA', csrf_token}` HTTP 200 (el token viaja también en el fallo para resincronizar el adaptador). `POST logout {tipo?}` cierra el slot o todos y responde `{ok:true}` siempre (con `csrf_token` si queda sesión viva). El adaptador limpia sus pistas locales y `perfilAdminMemoria` cuando corresponde.

### 9.5 Registro público

`POST registro {nombre_completo, telefono, categoria_predeterminada}`. CSRF; rate limit por IP (30/10 min) antes de validar; validación (nombre 3..120, teléfono, categoría) → `VALIDACION`; transacción: si `telefono` ya existe → `TELEFONO_REGISTRADO`; inserta perfil `id=uuid_v4()`, `rol='lider_celula'`, `aprobado=0`, `nombre_celula=NULL`; `{ok:true, id}`.

### 9.6 Reportes

`POST reporte_crear`: slot líder válido (si no `SESION_INVALIDA`); perfil activo (si no `CUENTA_NO_ACTIVA`); validaciones de §5.5; `INSERT` con `lider_id` de la sesión, `red/sector` del perfil, `created_at` UTC; 1062 → `REPORTE_DUPLICADO`; respuesta `{ok:true, id}` (entero). `GET mis_reportes`: slot líder; consulta de §5.5. `GET reportes`: slot admin; todos los reportes.

### 9.7 Administración

Todas en transacción y con auditoría (`perfil_actualizar`, `admin_aprobar`, `admin_suspender`, `admin_restablecer_pin`). Orden de bloqueo para evitar deadlocks: primero el conjunto de administradores activos (`SELECT id FROM perfiles WHERE rol IN ('admin','lider_red') AND aprobado=1 AND suspendido_en IS NULL ORDER BY id FOR UPDATE`), luego la fila objetivo (`SELECT … WHERE id=? FOR UPDATE`). Si el objetivo no existe → `NO_ENCONTRADO`. `perfil_actualizar`: lista blanca de campos, validaciones de `js/api.js` (mismos mensajes), `ULTIMO_ADMIN` si se degrada al último admin activo, `sesion_version+1` si un admin activo deja de serlo; duplicado de teléfono → `VALIDACION` con `campos.telefono`. `admin_aprobar`/`admin_suspender`/`admin_restablecer_pin`: objetivo `rol='admin'` o igual al actor → `NO_PERMITIDO`; PIN inválido → `PIN_INVALIDO` con mensaje; efectos de §5.1.

### 9.8 Importación (instalador, paso 4)

**REST (solo lectura)**: URL base `https://<proyecto>.supabase.co` (validar `https` y host que termine en `.supabase.co`; sin IPs, puertos raros ni redirecciones); cabeceras `apikey` y `Authorization: Bearer <anon>`; `Accept: application/json`; timeout 20 s; sin escrituras. Peticiones: `GET /rest/v1/perfiles?select=*&order=id.asc&limit=500&offset=N` y `GET /rest/v1/reportes_celulas?select=*&order=id.asc&limit=500&offset=N`, avanzando `offset += 500` mientras la página tenga 500 filas (máximo 50 páginas por tabla; si se alcanza, avisar). 401/403 → mensaje «Supabase rechazó la lectura (¿migraciones seguras aplicadas?); usa la exportación JSON». Cualquier otro fallo de red/HTTP → error de importación, sin escribir, y el asistente permite omitir o reintentar. El texto de la anon key no se registra ni se muestra.

**JSON**: archivo `{ "perfiles": [ … ], "reportes_celulas": [ … ] }` (misma forma que PostgREST; tamaño ≤ 5 MB; `json_decode` con `JSON_THROW_ON_ERROR`; si faltan claves → error).

**Perfiles** (transacción; orden por `created_at`/id): requeridos `id` (UUID válido) y `nombre_completo` no vacío; `rol` ∈ enum (si no, omitido); `categoria_predeterminada` inválida → `NULL` + aviso; `telefono` normalizado (inválido → `NULL` + aviso); `email` (si existe en el origen, minúsculas); `red/sector/anfitrion/nombre_celula` ausentes → `NULL`; `aprobado` booleano; `suspendido_en` ISO → UTC (si `aprobado=1`, se fuerza `NULL`); `created_at` ISO → UTC (si falta, ahora); `sesion_version=1`. Duplicados: si el `id` ya existe → se omite (ya importado); si no existe pero el `telefono` o `email` ya están en otro perfil → se omite y se cuenta como conflicto (se informa solo el número, nunca el valor). Nada se actualiza en perfiles existentes.

**Reportes** (después de los perfiles): requeridos `lider_id` existente en `perfiles`, `fecha_reunion` `YYYY-MM-DD` válida, `categoria_celula` y `tipo_celula` en enum, y los 5 conteos enteros 0..10000; si algo falla → omitido. `ubicacion`/`observaciones`/`red`/`sector` se recortan a 200/1000/100/100 caracteres; `visitantes`/`miembros_nuevos` inválidos → `NULL` + aviso; `ofrenda` inválida o fuera de rango → `NULL` + aviso (válida se redondea half-up a 2 decimales); `red`/`sector` ausentes o `NULL` → se copian del perfil del líder; `created_at` se preserva si es válido. `id` del origen se ignora (nuevo autoincremento). Si ya existe `(lider_id, fecha_reunion)` → omitido como duplicado. Todo dentro de una transacción; un error de BD hace rollback completo y el resumen no se muestra como exitoso.

**Resumen** (solo contadores): `{perfiles:{leidos, insertados, omitidos_duplicado, omitidos_conflicto, omitidos_invalidos}, reportes:{leidos, insertados, omitidos_duplicado, omitidos_invalidos, avisos}}`; se registra en `auditoria` con `accion='importacion'` y el resumen como detalle.

### 9.9 Empaquetado (`scripts/empaquetar-hosting.mjs`)

Responsabilidad única: construir `dist/hosting/` desde cero (borrar y recrear) y el ZIP. Lista blanca de origen → destino:

| Origen | Destino | Tratamiento |
|---|---|---|
| `{index,registro,lider,admin,reportes}.html` | igual | Texto: eliminar la línea `<script src="vendor/supabase-js/supabase.min.js"></script>` (debe aparecer exactamente 1 vez; si no, abortar). Verificar que `js/api.js` y `js/api-php.js` se cargan en ese orden |
| `css/**`, `img/**` | igual | Copia binaria |
| `js/**` (todos los `.js` del repo) | `js/**` | Copia; `js/supabase-config.js` **no** se copia del repo |
| `hosting/js/supabase-config.js` | `js/supabase-config.js` | Copia (modo PHP) |
| `vendor/chart.js/**`, `vendor/fonts/**` | igual | Copia; `vendor/supabase-js/**` excluido |
| `api/**` | `api/**` | Copia recursiva de `.php` |
| `sql/001_esquema.sql`, `sql/002_datos_iniciales.sql` | `sql/` | Copia |
| `instalar.php`, `instalar-inc/**` | igual | Copia de `.php` |
| `hosting/.htaccess` | `.htaccess` | Copia |
| `hosting/htaccess/{api,config,sql,instalar-inc,api-lib}.htaccess` | `api/.htaccess`, `config/.htaccess`, `sql/.htaccess`, `instalar-inc/.htaccess`, `api/lib/.htaccess` | Renombrado según tabla |
| `hosting/config.example.php` | `config/config.example.php` | Copia |
| `hosting/LEEME-HOSTING.md` | `LEEME-HOSTING.md` | Copia |

Comprobaciones obligatorias antes de escribir el ZIP (si alguna falla, salida ≠ 0 y `dist/hosting` no se publica): existen todos los orígenes; las 5 páginas no contienen `supabase-js` tras el tratamiento y sí `js/api-php.js`; `dist/hosting/config/config.php`, `config/instalar.lock`, `vendor/supabase-js`, `node_modules`, `.git`, `.triada`, `tests`, `scripts`, `supabase`, `.env` no existen en el destino; `dist/hosting/js/supabase-config.js` contiene `BACKEND: 'php'`; no hay cadenas `SUPABASE_ANON_KEY` con valor real (la del paquete es `''`). El ZIP (`dist/ebenezer-hosting.zip`) se genera sin dependencias: implementación propia de ZIP con `zlib.deflateRawSync` + CRC-32 (entradas con rutas relativas y `/`), orden alfabético determinista; se excluye a sí mismo. Salida por consola: número de archivos, tamaño y rutas. El script no se copia al paquete.

---

## 10. Seguridad del hosting compartido

### 10.1 `.htaccess` (fuentes en `hosting/`, destinos en `dist/hosting/`)

`dist/.htaccess` (raíz del paquete):

```apache
Options -Indexes
DirectoryIndex index.html index.php

<IfModule mod_headers.c>
    Header always set X-Content-Type-Options "nosniff"
    Header always set X-Frame-Options "SAMEORIGIN"
    Header always set Referrer-Policy "strict-origin-when-cross-origin"
    Header always set Permissions-Policy "camera=(), microphone=(), geolocation=()"
    Header always set Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'"
    Header unset X-Powered-By
</IfModule>

<FilesMatch "^\.">
    <IfModule mod_authz_core.c>
        Require all denied
    </IfModule>
    <IfModule !mod_authz_core.c>
        Order allow,deny
        Deny from all
    </IfModule>
</FilesMatch>

<IfModule mod_rewrite.c>
    RewriteEngine On
    RewriteRule ^(config|sql|instalar-inc|api/lib)(/|$) - [F,L]
</IfModule>
```

`config/.htaccess`, `sql/.htaccess`, `instalar-inc/.htaccess`, `api/lib/.htaccess`: bloque `Require all denied` (con la variante `Order allow,deny / Deny from all` para Apache 2.2) dentro de `<IfModule mod_authz_core.c>` / `<IfModule !mod_authz_core.c>`. `api/.htaccess`: `Options -Indexes` + `Cache-Control: no-store` + `X-Content-Type-Options: nosniff` + `Referrer-Policy: no-referrer`.

Defensa en profundidad en PHP (por si `.htaccess` no se aplica): todos los archivos de `api/lib/` e `instalar-inc/` empiezan con `if (!defined('EBENEZER_API') && !defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }`; `config/config.php` solo devuelve un array (ejecutarlo directamente no imprime nada); los `.sql` y el lock no contienen secretos. `config/config.php` nunca se versiona (`.gitignore`). El lock (`config/instalar.lock`) es JSON sin secretos.

Si el hosting no aplica `.htaccess` (AllowOverride None) o usa Nginx, el paquete no puede garantizar la denegación de `sql/` e `instalar-inc/`; debe comprobarse en el cPanel (pedir `https://dominio/config/config.php` → 403/404 y sin contenido). Queda registrado como riesgo R-05.

### 10.2 Instalador

- Bloqueo por lock o por `config.php` existente, en la primera línea lógica.
- CSRF propio en todos los POST; escape de toda salida; `Cache-Control: no-store`; sin mensajes de error del driver; sin contraseñas/keys en HTML, URL, sesión serializada en disco más allá de la sesión PHP del servidor, logs o lock.
- La CSP de la raíz también se aplica al instalador: sus páginas no usan `<script>` inline ni atributos `on*=`; un bloque `<style>` propio sí está permitido (`style-src 'unsafe-inline'`). No se añade CSS nuevo al paquete.
- Mientras no haya lock, el instalador es público: la página de bienvenida lo advierte y recomienda ejecutarlo de inmediato y, tras finalizar, borrar `instalar.php`, `instalar-inc/`, `sql/` (opcional; el lock ya bloquea y `.htaccess` deniega el resto).
- El instalador no crea ni modifica usuarios/BD del hosting; usa la BD y el usuario que el usuario creó en cPanel.

### 10.3 API

- Sin CORS; `Origin` comprobado en POST; CSRF por sesión; cookie `SameSite=Lax`.
- Sesiones nativas en el `save_path` del hosting (archivos 0600 del usuario de la cuenta). No se guardan tokens en BD.
- Enumeración de usuarios: login líder y admin devuelven el mismo error genérico para teléfono/email inexistente y credencial incorrecta; el estado pendiente/suspendido solo se revela con PIN/contraseña correctos.
- Sin `display_errors`; el manejador de errores convierte warnings en excepciones para no emitir HTML dentro del JSON.

---

## 11. Estrategia de pruebas locales

Herramientas locales (las prepara el orquestador): PHP 8.3 portable, MariaDB 11.4 portable, Node ≥ 18, Playwright (`playwright-core` ya está en `devDependencies`; usar un Chrome/Edge instalado) y `curl`. Todo se ejecuta contra `dist/hosting` y una BD local desechable; **nunca** contra Supabase real ni contra la BD del usuario.

1. **Lint**: `php -l` sobre todos los `.php` de `api/`, `instalar-inc/`, `instalar.php` (y sobre `dist/hosting`). Opcional: repetir con PHP 8.1 si está disponible.
2. **Empaquetado**: `node scripts/empaquetar-hosting.mjs`; comprobar árbol, ausencia de prohibidos, HTML sin `supabase-js`, `config.php` ausente, `unzip -l`/`tar -tf` del ZIP y extracción a un directorio temporal con comparación de hashes.
3. **Esquema**: crear BD `ebenezer_test`; aplicar `sql/001` + `sql/002` dos veces (idempotencia); verificar tablas, FKs y filas de `config`; insertar un reporte duplicado y comprobar el error 1062.
4. **Instalador por HTTP** (`php -S 127.0.0.1:8080 -t dist/hosting`): recorrer pasos 1–6 con `fetch`/`curl` manteniendo cookie y CSRF; casos: extensión/permisos OK; BD inválida → error sin contraseña; esquema aplicado; importación con fixture JSON y con `mock-supabase.mjs` (paginación de 500 en 500, campos v3 ausentes, duplicados, perfil admin sin email); admin creado; PIN mostrados una vez; `config.php` y lock creados; segunda visita a `instalar.php` → 403 bloqueado; repetición del paso con lock → bloqueado.
5. **API** (`api-smoke.mjs`): todas las acciones y códigos del contrato, incluyendo: capacidades con `schema_version:3` y flags; login líder incorrecto ×5 → bloqueo; login admin; `sesion` de ambos tipos y sin tipo; registro + duplicado + rate limit (31.º intento); `reporte_crear` con cada validación, duplicado, `ofrenda` `"125,5"` → `125.50`, snapshot de red/sector; `mis_reportes` con búsqueda y fecha `DD/MM/YYYY`; `cambiar_pin` (actual incorrecto, nuevo inválido, éxito, otra sesión invalidada); `perfiles`; `perfil_actualizar` (validaciones, último admin, cambio de rol); `admin_aprobar`/`suspender`/`restablecer_pin` (PIN inválido, objetivo admin, auto-suspensión, revocación de sesión); `logout`; POST sin CSRF → 403 `NO_AUTORIZADO`; `Origin` ajeno → 403; acción inexistente → 404; método incorrecto → 405; acceso directo a `api/lib/db.php` en Apache (en `php -S` no hay `.htaccess`: verificar la guardia con `php -r` o petición directa que debe devolver 404 vacío).
6. **UI (Playwright, modo PHP)**: login líder (primer ingreso con `requiere_cambio` → aviso de cambio de PIN), crear reporte, historial, cambiar PIN; login admin, panel, aprobar con PIN, suspender, restablecer PIN, editar perfil; `reportes.html` (KPIs, gráficos, alertas, exportar CSV/XLS); sin banner de compatibilidad; sin errores de consola; redirección a `index.html?sesion=expirada` al revocar la sesión.
7. **Modo Supabase intacto**: `npm test` (pruebas puras) y comprobación estática de que en el repo `window.EBENEZER_CONFIG.BACKEND` no existe y que, servida la página con `scripts/servir.mjs`, `window.EbenezerAPI.__backend` es `undefined` (el adaptador no tomó el control).
8. **Limitación declarada**: `php -S` ignora `.htaccess`; las reglas de denegación y CSP deben validarse en el cPanel/Apache real (o en un Apache local con `AllowOverride All`). Las pruebas locales verifican la guardia PHP y que `config.php` no emite salida.

Los comandos y resultados observados se registran en `VERIFICATION_REPORT.md` de la fase de Programador; lo no ejecutado se declara.

---

## 12. Orden de implementación y riesgos

Orden (detalle y criterios de aceptación en `MODULE_MATRIX_HOSTING.md`):

1. MOD-H01 Esquema `sql/001` + `sql/002` (base de todo).
2. MOD-H02 Núcleo API (`api/index.php`, `http.php`, `config.php`, `db.php`, `validacion.php`) + `capacidades`.
3. MOD-H03 Sesión/CSRF y autenticación (login líder/admin, sesión, logout) + rate limit.
4. MOD-H04 Registro público.
5. MOD-H05 Reportes del líder; MOD-H06 Administración (perfiles, reportes, auditoría).
6. MOD-H07 Adaptador `js/api-php.js` y carga en las 5 páginas.
7. MOD-H08 Instalador (entorno, conexión, esquema, administrador, PIN, configuración/lock) y MOD-H09 importación.
8. MOD-H10 `.htaccess` y `hosting/js/supabase-config.js` + `config.example.php`.
9. MOD-H11 Empaquetador y `LEEME-HOSTING.md` + `docs/MIGRACION_HOSTING.md`.
10. MOD-H12 Pruebas locales, smoke UI, verificación y `.triada/CHANGE_NOTES.md`.

Riesgos concretos y mitigación:

| ID | Riesgo | Impacto | Mitigación |
|---|---|---|---|
| R-01 | Supabase con migraciones seguras aplicadas: la anon key no lee tablas | Importación REST falla | Mensaje claro del instalador + vía JSON; probar con fixture; no bloquear la instalación |
| R-02 | Datos heredados fuera de dominio (enum inválido, conteos > 10000, nombres cortos) | Inserción fallida o pérdida silenciosa | Validación previa en PHP, omisión con contadores, sin CHECK de longitud mínima; transacción con rollback ante error de BD |
| R-03 | Dos sesiones de navegador con el mismo perfil y cambio de PIN | Otra sesión sigue viva | `sesion_version` en cada petición; el slot actual se actualiza en la misma transacción |
| R-04 | Condiciones de carrera: dos suspensiones/degrades de admin o doble reporte | Se queda sin admin o reporte duplicado | Bloqueo `FOR UPDATE` del conjunto de admins y del objetivo; índice único `(lider_id, fecha_reunion)` |
| R-05 | `.htaccess` no aplicado (Nginx/AllowOverride None) | `sql/`, `instalar-inc/`, `api/lib/` accesibles; `config.php` ejecuta sin salida | Guardias PHP en todos esos archivos; lock sin secretos; verificación en cPanel documentada en LEEME; no hay secretos en `.sql` |
| R-06 | `instalar.php` público antes del lock | Alguien ajeno completa la instalación | Aviso visible; ejecutar de inmediato; tras finalizar borrar `instalar.php` e `instalar-inc/`; el lock bloquea |
| R-07 | Pérdida de PIN recién generados si falla la escritura de config/lock | Líderes sin PIN conocido | Orden de la §9.1 (config antes de PIN; mostrar PIN aunque falle el lock); recuperación con «Restablecer PIN» |
| R-08 | Volumen de reportes: `reportes` devuelve todo | Respuesta lenta/grande en hosting compartido | Índices; gzip del hosting; si supera ~5.000 reportes, replantear paginación en servidor (fuera de alcance; registrado) |
| R-09 | Zona horaria del servidor MySQL distinta de UTC | Fechas/horas desplazadas | `SET time_zone='+00:00'` en cada conexión; PHP en UTC; «hoy» en America/Caracas; `DATETIME` sin `TIMESTAMP` |
| R-10 | Sin cambio de contraseña de admin desde la UI | Recuperación manual | Procedimiento documentado: borrar lock + config.php y re-ejecutar el instalador con el mismo email (idempotente) |
| R-11 | `php -S` no prueba `.htaccess`/CSP | Falsa confianza | Declarar la limitación; validar en Apache/cPanel real; CSP conservadora con `style-src 'unsafe-inline'` |
| R-12 | Cookies/sesiones en `save_path` compartido del hosting | Lectura de sesiones por otra cuenta (raro en cPanel) | Nombre de sesión propio; valorar `session.save_path` privado en `php.ini`/MultiPHP INI si el hosting lo permite (no obligatorio) |
| R-13 | Un `lider_red` importado sin contraseña no puede entrar al panel | Función admin incompleta para ese perfil | Documentado; el instalador solo enlaza `rol='admin'`; si se necesita, promover/crear admin por instalador o pedir extensión (fuera de alcance) |

---

## 13. Trazabilidad, pendientes y bloqueos

- **Cobertura**: RF-H-01…RF-H-15 → módulos MOD-H01…MOD-H12 en `MODULE_MATRIX_HOSTING.md`; cada acción de la API tiene endpoint y tabla en `API_CONTRACT_HOSTING.yaml`; cada tabla del contrato existe en `MYSQL_SCHEMA.sql`.
- **Bloqueos**: ninguno.
- **Pendientes para fases siguientes**: implementación (Programador), documentación `LEEME-HOSTING.md` / `docs/MIGRACION_HOSTING.md`, pruebas locales reales y registro en `.triada/CHANGE_NOTES.md` (ADR de migración de hosting). El Diseñador no participa (no hay cambios de UI); si el Programador propone algún cambio visual, debe abrir ADR y volver al Diseñador.
- **Desviaciones respecto al BRIEF** (todas justificadas en §1.4): D-01 PK de `credenciales`, D-02 `sesion_version` en lugar de tabla de sesiones, D-03 dos slots, D-06 bloqueo también por `config.php`, D-08 CSRF como `NO_AUTORIZADO`, D-11 rate limit admin, D-12 `ubicacion` nullable en BD.
