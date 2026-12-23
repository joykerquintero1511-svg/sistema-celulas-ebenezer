# SYSTEM_BLUEPRINT — Red Ebenezer · Sistema de Control de Células (v3)

- Handoff 1 (AGENTE 1 PLANIFICADOR) · Fecha: 2026-12-23 (America/Caracas)
- Raíz: `C:\Users\Usuario\OneDrive\Desktop\Sistemas\sistemas-celulas-ebenezer`
- Insumo: `.triada/00_brief/BRIEF.md` + inspección directa del repositorio
- Artefactos hermanos: `DB_SCHEMA.sql`, `MODULE_MATRIX.md`, `API_CONTRACT.yaml`
- Estado de este documento: **plano de referencia**. No se ha editado código de la aplicación ni se ha escrito en la base remota.

---

## 1. Resumen ejecutivo

La aplicación actual es un frontend estático (4 páginas HTML + 5 scripts JS + 2 hojas CSS) que lee y escribe directamente en Supabase con la clave publicable (`anon`). Funciona, pero no tiene modelo de seguridad real: la clave administrativa está en claro, la sesión del líder es un UUID de perfil en `localStorage`, las tablas están expuestas a `anon` sin RLS y los datos de base de datos se inyectan con `innerHTML` sin escapar.

La refactorización propone:

1. **Doble modo de operación** con detección automática: *compatibilidad* (esquema actual, sin migraciones; solo puente temporal, explícitamente inseguro y advertido en UI) y *seguro* (migraciones 002/003 aplicadas; Supabase Auth para administración, teléfono + PIN + token para líderes, RLS y RPC `security definer`).
2. **Módulos JS puros y testeables** para fechas, cálculo de reportes, exportación y errores, sin build step.
3. **Motor de reportes** (`reportes.html`) con períodos, comparativos contra la ventana anterior de igual duración, series, desgloses, alertas de inactividad y exportación CSV/Excel/PDF.
4. **Instalador CLI** (`scripts/instalar.mjs`) idempotente, con lock, que aplica migraciones y crea el administrador de Supabase Auth y los PIN iniciales.
5. **Endurecimiento del frontend**: CSP, eliminación de `innerHTML` con datos no confiables, sin manejadores/estilos inline, recursos vendorizados, accesibilidad y `prefers-reduced-motion`.

El objetivo de negocio no cambia: que los líderes de célula de la Red Ebenezer reporten semanalmente su reunión (asistencia por segmento, ubicación, observaciones y, con la migración 003, visitantes, miembros nuevos y ofrenda) y que la administración de red consulte, gestione líderes y exporte informes fiables.

---

## 2. Contexto, alcance y fuera de alcance

### 2.1 Alcance de esta iteración

| Área | Incluido |
|---|---|
| Acceso y registro | `index.html`, `registro.html`; login de líder (teléfono + PIN en modo seguro; teléfono en compatibilidad); login de administración (Supabase Auth en seguro; clave legada hasheada en compatibilidad); avisos de modo y de sesión |
| Panel del líder | `lider.html`: reporte con `ubicacion` persistida; campos opcionales `visitantes`, `miembros_nuevos`, `ofrenda` si `reportes_ampliados`; historial con búsqueda, estado vacío y carga; cambio de PIN |
| Panel administrativo | `admin.html`: gestión de líderes (búsqueda, filtros, edición de metadatos, aprobar/asignar PIN, suspender, restablecer PIN), KPIs, gráficos, detalle, exportación; enlace a `reportes.html` |
| Motor de reportes | `reportes.html` + `js/reportes-core.js` + `js/fechas.js` + `js/exportacion.js`: semana/mes/año/personalizado, fecha de referencia, inicio de semana configurable, filtros, comparativos, series, desgloses, alertas, CSV/Excel/PDF |
| Seguridad de datos | Migraciones `001`, `002`, `003` idempotentes; RLS; RPC; PIN bcrypt; sesiones 12 h; rate limit 5/15 min |
| Instalador | `scripts/instalar.mjs`, `npm run instalar`, lock local, configuración pública, administrador inicial, PINs iniciales |
| Recursos | Vendorización de Supabase JS y Chart.js en `vendor/` con versión fija y licencia |
| Calidad | Pruebas unitarias puras, smoke en Chrome headless, verificación SQL con PGlite (si viable), `node --check` |
| Documentación | `README.md`, `docs/INSTALACION.md`, `docs/OPERACION.md` |

### 2.2 Fuera de alcance (explícito)

- Módulo nominal de **miembros** (lista de personas) y de **anfitriones** como entidad separada: el anfitrión es metadato textual del perfil (`perfiles.anfitrion`) y la ubicación es texto del reporte. Se documentan como pendientes.
- Módulo financiero completo (ingresos/egresos, impuestos, conversión de moneda, arqueos): solo se registra y agrega `ofrenda` por reporte.
- Edición o eliminación de reportes (son append-only). No hay flujo de corrección; un error se documenta con la administración (fuera de la app).
- Notificaciones por correo/SMS/WhatsApp, recuperación de contraseña admin por autoservicio, 2FA.
- Backend propio, build step, framework SPA, cambio de proveedor o de motor.
- Traslado a hosting propio (se mantiene Supabase).
- Migración de los datos actuales a otra estructura (solo columnas aditivas).
- Aplicación de las migraciones a producción en esta iteración (no hay credenciales de propietario).

### 2.3 Supuestos confirmados del brief (S1–S8)

Se respetan S1–S8 del brief. Supuestos operativos adicionales decididos aquí (ver §15):

- El `id` de `perfiles` es `uuid` (los UUID de perfil circulan como sesión en el código actual) y `reportes_celulas.lider_id` es `uuid`, FK de `perfiles.id`. **`reportes_celulas.id` es un entero** (evidencia de consulta real: `GET /rest/v1/reportes_celulas?select=id&limit=1` devuelve `{"id": 4}`): en instalaciones nuevas se define como `bigint generated by default as identity`, y en la base existente se respeta su tipo real entero (`smallint`/`integer`/`bigint`) sin alterarlo. El instalador verifica que `perfiles.id` y `reportes_celulas.lider_id` sean `uuid` y que `reportes_celulas.id` sea de un tipo entero; aborta solo si alguna de esas condiciones falla (ADR-21).
- El proyecto Supabase permite crear la extensión `pgcrypto` y las funciones en el esquema `public` (comportamiento estándar del proyecto).
- El despliegue del frontend y la aplicación de las migraciones ocurren en la misma ventana: al aplicar 002, el acceso `anon` a las tablas se revoca y el frontend antiguo deja de funcionar.
- El proyecto Supabase tiene deshabilitado el registro público de Supabase Auth (solo el instalador crea cuentas admin con service role).
- La clave administrativa legada vigente es la que está en `js/auth.js:5`; no se reproduce en claro en ningún artefacto. Su hash SHA-256 es `8a8818a6545b141faf62cd5f57e80c800c26faa7b9dea7f27def9972957413f3`.

---

## 3. Diagnóstico priorizado (evidencia en el repo)

Leyenda: **C** crítico, **A** alto, **M** medio, **B** bajo. Las líneas corresponden a los archivos tal como se inspeccionaron el 2026-12-23.

### 3.1 Críticos

| ID | Hallazgo | Evidencia |
|---|---|---|
| C-01 | **RLS inexistente en `perfiles` y `reportes_celulas`**: con la clave publicable (visible en el JS) cualquiera puede leer teléfonos, perfiles y todos los reportes, e insertar/actualizar filas. | Brief §3 (consulta real); `js/supabase-config.js:2-5`; lectura directa en `js/auth.js:59-63` y `js/admin.js:20-24` y `js/admin.js:94-98` |
| C-02 | **Clave administrativa en claro y sesión falsificable**: `ADMIN_PASS` constante en el JS; el acceso admin depende de `localStorage['ebenezer_admin_auth'] === 'true'`, editable desde consola. | `js/auth.js:3-5`, `js/auth.js:40-43`, `js/auth.js:87-105`, `js/auth.js:183-186` |
| C-03 | **Suplantación de líderes**: el login consiste en buscar el perfil por teléfono y guardar su UUID; cualquiera que conozca el teléfono accede, y el UUID en `localStorage` se puede copiar. | `js/auth.js:59-81`, `js/auth.js:207-225` |
| C-04 | **XSS almacenado**: nombres, teléfonos, células, ubicaciones, observaciones y errores de BD se insertan con `innerHTML`/plantillas sin escapar. | `js/admin.js:35-75` (nombre/teléfono), `js/admin.js:137-149`, `js/admin.js:352-362`, `js/admin.js:385-399`, `js/admin.js:412-439`; `js/lider.js:127-149`; `js/auth.js:152`; `js/lider.js:100`; `js/admin.js:85` |

### 3.2 Altos

| ID | Hallazgo | Evidencia |
|---|---|---|
| A-01 | **`ubicacion` se captura pero no se guarda**: el campo es obligatorio en el formulario y el INSERT no lo incluye. | `lider.html:59-62` vs `js/lider.js:78-89` |
| A-02 | **Historial del líder desalineado**: la tabla declara 10 columnas (incluye Ubicación) y el JS pinta 9 celdas; los `colspan` de carga/error/vacío dicen 9. En móvil la tarjeta queda descuadrada. | `lider.html:137-152` vs `js/lider.js:127-149` |
| A-03 | **Recursos CDN sin versión fija ni integridad**: Supabase JS `@2` y Chart.js sin pin; riesgo de ruptura y de cadena de suministro. | `index.html:92`, `registro.html:70`, `lider.html:160`, `admin.html:277-278` |
| A-04 | **Fechas dependientes de la zona del dispositivo**: la semana se calcula con `new Date(…T00:00:00)` local + `toISOString()`; en dispositivos con desfase UTC+ devuelve el día anterior y no usa America/Caracas. | `js/utils.js:20-32`; `js/admin.js:110-116` (fecha local del dispositivo) |
| A-05 | **Errores de base de datos mostrados al usuario** (`error.message`): filtra detalles internos y facilita enumeración. | `js/auth.js:152`, `js/lider.js:100`, `js/admin.js:85` |
| A-06 | **Administrador sin perfil devuelve `id: null`** y un perfil fabricado; los reportes que envíe en ese estado fallan por `lider_id` nulo. | `js/auth.js:94-104`, `js/auth.js:188-205` |
| A-07 | **Sesión local sin caducidad ni revalidación**: `localStorage` no expira; `verificarSesion` no comprueba aprobación temporal ni rol de forma consistente (admin sin `aprobado`). | `js/auth.js:45-48`, `js/auth.js:163-176`, `js/auth.js:207-225` |
| A-08 | **Sin validación de servidor ni control de duplicados**: solo hay comprobaciones de cliente; dos envíos simultáneos del mismo líder/fecha se aceptan y cualquiera con la anon key puede insertar. | `js/lider.js:63-72`; `js/auth.js:118-121`; sin RPC ni constraints en el esquema actual |

### 3.3 Medios

| ID | Hallazgo | Evidencia |
|---|---|---|
| M-01 | **Sin paginación ni búsqueda**: el admin carga todos los perfiles y todos los reportes; el líder está limitado a 20 sin buscar. | `js/admin.js:19-24`, `js/admin.js:94-108`; `js/lider.js:120-125` |
| M-02 | **Comparativos limitados**: solo compara semana/mes/año en el bloque de impresión; no hay período anterior de igual duración ni variación. | `js/admin.js:334-401` |
| M-03 | **Accesibilidad**: `auth-msg` sin `aria-live`; labels de contadores sin `for`; botón de acceso admin sin `aria-expanded`/`aria-controls`; tablas sin `caption`/`scope`; canvas sin alternativa textual; foco no gestionado al mostrar el panel admin. | `index.html:56`, `index.html:75`; `lider.html:69-71` y ss.; `admin.html:174-185` |
| M-04 | **Inconsistencia de marca**: «Maybel» en firmas y «Mayvel» en encabezado. | `admin.html:33` vs `admin.html:267` |
| M-05 | **Estilos y manejadores inline** que impiden una CSP estricta y mezclan presentación con lógica. | `index.html:8-45`, `index.html:75`, `lider.html:72-110`, `admin.html:21-22`, `admin.html:62-63` |
| M-06 | **Estados de carga/error/vacío inconsistentes** y con `colspan` divergentes; no hay skeletons ni reintento. | `lider.html:150-155`, `js/lider.js:127-135`; `admin.html:56-59`, `js/admin.js:100-104` |
| M-07 | **Cierre de sesión solo local** (no revoca nada en servidor porque no hay sesión de servidor). | `js/auth.js:228-232` |
| M-08 | **`verificarSesion` mezcla autorización y navegación**; devuelve `null` tras redirigir y las páginas no distinguen "sin sesión" de "error de red". | `js/auth.js:178-226` |
| M-09 | **Sin entorno de pruebas ni verificación**: no hay tests, migraciones, instalador ni documentación. | `README.md` vacío; ausencia de `tests/`, `supabase/`, `scripts/`, `package.json` |

### 3.4 Bajos

| ID | Hallazgo | Evidencia |
|---|---|---|
| B-01 | README vacío; sin guía de operación. | `README.md` (0 bytes) |
| B-02 | Estilos de login duplicados en dos páginas. | `index.html:8-45`, `registro.html:8-28` |
| B-03 | Colores de gráficos fijados en JS sin usar los tokens CSS. | `js/admin.js:292`, `js/admin.js:319` |
| B-04 | `console.error(error)` con objetos de error de Supabase (pueden incluir detalles). | `js/lider.js:99`, `js/admin.js:101` |

---

## 4. Requisitos y criterios de aceptación

### 4.1 Requisitos funcionales

| ID | Requisito |
|---|---|
| RF-001 | La app detecta el modo de operación: si la RPC `app_capacidades()` responde, opera en **modo seguro**; si no existe, en **modo compatibilidad** con aviso visible. |
| RF-002 | En modo seguro, el líder inicia sesión con teléfono + PIN (4–8 dígitos) y recibe un token de sesión de 12 h; el token se guarda solo en `sessionStorage`. |
| RF-003 | En modo seguro, la administración inicia sesión con email + contraseña de Supabase Auth; solo accede si su perfil está enlazado (`perfiles.auth_user_id`), tiene rol `admin` o `lider_red` y está activo. |
| RF-004 | En modo compatibilidad, el líder accede con teléfono y la administración con la clave legada comparada contra su hash SHA-256; la UI muestra un aviso de modo temporal y no presenta el acceso como seguro. |
| RF-005 | Una persona puede solicitar registro como líder (nombre, teléfono, categoría). En modo seguro se crea un perfil pendiente con aprobado = false y se rechazan duplicados; en compatibilidad se replica el alta directa. |
| RF-006 | El líder envía un reporte de célula con fecha, categoría, tipo, ubicación (persistida), asistencia por 5 segmentos y observaciones; en esquema v3 añade visitantes, miembros nuevos y ofrenda (opcionales). Se rechaza fecha futura, total de asistentes 0, valores fuera de rango y duplicado líder+fecha. |
| RF-007 | El líder consulta su historial con búsqueda, orden por fecha descendente, estado vacío y de error; muestra ubicación y las columnas correctas. |
| RF-008 | El líder puede cambiar su PIN en modo seguro (PIN actual + nuevo + confirmación) y se le solicita el cambio si `requiere_cambio` es true. |
| RF-009 | La administración gestiona líderes: búsqueda y filtros (estado, rol, red, sector, categoría), edición de metadatos, aprobación con asignación de PIN, suspensión, reactivación y restablecimiento de PIN (en modo seguro). |
| RF-010 | El panel administrativo muestra KPIs, gráficos y detalle de reportes usando el mismo motor que `reportes.html`, con exportación. |
| RF-011 | El motor de reportes resuelve períodos semana / mes / año / personalizado con fecha de referencia e inicio de semana lunes (por defecto) o domingo, y compara contra la ventana anterior de igual duración. |
| RF-012 | El motor de reportes filtra por red, sector, célula, líder, categoría, tipo y texto; calcula KPIs (células, asistentes, promedio, visitantes, miembros nuevos, ofrenda, líderes activos, líderes inactivos), series, desgloses por líder/célula/categoría/tipo y alertas de inactividad. |
| RF-013 | El motor exporta CSV (UTF-8 BOM, `;`), Excel SpreadsheetML `.xls` de varias hojas y PDF por impresión con membrete, y oculta o marca «No disponible en el esquema actual» los campos ausentes. |
| RF-014 | El instalador `npm run instalar` valida el entorno, pide credenciales, prueba la conexión, aplica migraciones idempotentes, crea/enlaza el administrador de Supabase Auth, genera PINs iniciales, escribe la configuración pública y el lock. Aborta si existe `instalar.lock.json` salvo `--forzar`. |
| RF-015 | Las migraciones `001`–`003` son idempotentes y aditivas: no borran datos ni columnas. |
| RF-016 | Toda operación de líder en modo seguro se ejecuta en RPC `security definer`; las tablas solo son accesibles por administración autenticada mediante RLS; los PIN se guardan con bcrypt; el token de sesión solo se guarda como hash SHA-256. |
| RF-017 | La documentación (`README.md`, `docs/INSTALACION.md`, `docs/OPERACION.md`) describe instalación, modos, operación de reportes y solución de problemas. |
| RF-018 | Los textos de marca usan «Mayvel Mora y Vanessa de Mora»; el logo y la paleta se conservan. |

### 4.2 Requisitos no funcionales

| ID | Requisito |
|---|---|
| RNF-001 | Sin build step ni backend propio; HTML/CSS/JS clásicos; Supabase JS y Chart.js servidos desde `vendor/` con versión fija y licencia; ninguna referencia a CDN en las páginas. |
| RNF-002 | Retrocompatibilidad: con el esquema actual (sin migraciones) todas las funciones de RF-001/004/005/006/007/010 siguen operando en modo compatibilidad. |
| RNF-003 | Ningún dato proveniente de BD, URL o entrada de usuario se inserta en HTML sin escapar; se prohíbe `innerHTML` con interpolación de datos no confiables. |
| RNF-004 | Cada página declara una CSP restrictiva por `<meta http-equiv="Content-Security-Policy">`: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self' https://*.supabase.co wss://*.supabase.co; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'`. |
| RNF-005 | Accesibilidad: labels asociados, `aria-live` en alertas, foco visible, navegación por teclado en todos los controles, `aria-expanded`/`aria-controls` en paneles plegables, tablas con `caption` y `scope`, mensajes de error asociados al campo (`aria-describedby`), contraste AA. |
| RNF-006 | Responsive real desde 320 px: tablas en tarjetas o scroll controlado, filtros apilables, sin desbordes horizontales de página. |
| RNF-007 | `prefers-reduced-motion: reduce` desactiva animaciones y transiciones no esenciales. |
| RNF-008 | Rendimiento: carga de datos con estados de carga; filtrado y agregación en cliente en una sola pasada; paginación de 25 filas en tablas; búsquedas con debounce de 250 ms; gráficos con `animation: false` si reduced-motion. |
| RNF-009 | Fechas y períodos se calculan en fecha local `YYYY-MM-DD` con zona de referencia America/Caracas para "hoy"; aritmética independiente de la zona del dispositivo. |
| RNF-010 | Sin secretos en el frontend ni en el lock: solo URL, anon key, moneda, inicio de semana, hash legado y versión. No se registran tokens, PIN ni credenciales en consola. |
| RNF-011 | Errores clasificados con códigos estables (`API_CONTRACT.yaml → errors`); el usuario ve un mensaje claro y se conserva el código para diagnóstico. |
| RNF-012 | Módulos puros (`fechas.js`, `reportes-core.js`, `exportacion.js`, `errores.js`) sin dependencias del DOM, exportables a Node (UMD: `window.EbenezerX` + `module.exports`) y cubiertos por pruebas. |
| RNF-013 | Mensajes, código y documentación en español claro. |

### 4.3 Criterios de aceptación verificables

| CA | Criterio |
|---|---|
| CA-001 | En una base sin migraciones, `index.html` muestra el aviso de modo compatibilidad y permite el acceso legado; `app_capacidades()` ausente no produce un error visible no controlado. |
| CA-002 | En una base migrada, el login de líder con PIN correcto crea una fila en `app_sesiones` con `token_hash` (64 hex), no guarda el token en claro en BD y devuelve un token que no aparece en `localStorage`. |
| CA-003 | 5 PIN incorrectos consecutivos bloquean 15 minutos (`CUENTA_BLOQUEADA`); un login correcto reinicia el contador. |
| CA-004 | Un usuario `anon` que intenta `GET /rest/v1/perfiles` o `GET /rest/v1/reportes_celulas` en modo seguro recibe 0 filas o error de permiso; un usuario authenticated sin perfil admin también. |
| CA-005 | `admin` autenticado ve todos los perfiles y reportes; `lider_red` también; un líder no ve filas ajenas por RLS. |
| CA-006 | Crear reporte con `ubicacion` la persiste; el historial muestra **10 columnas base** (Fecha, Ubicación, Categoría, Tipo, H, M, Jóv, Jovtas, Niños, Total) y **13** cuando `reportes_ampliados` está activo (se añaden Visitantes, Miembros nuevos y Ofrenda); los estados de carga/error/vacío usan un `colspan` dinámico igual al número real de columnas mostradas. |
| CA-007 | Un reporte con fecha futura, total 0, teléfono inválido o PIN trivial es rechazado con `VALIDACION`/`PIN_INVALIDO` y mensaje asociado al campo. |
| CA-008 | Un reporte duplicado (mismo líder y fecha) se rechaza con `REPORTE_DUPLICADO`; dos envíos simultáneos no crean dos filas. |
| CA-009 | El informe de un rango dado calcula el período anterior como los N días inmediatamente anteriores; los KPI de variación cumplen la regla de división por cero (§7.4). |
| CA-010 | La serie temporal de un período de 7 días tiene 7 buckets diarios; la de un año tiene 12 buckets mensuales; los buckets del período anterior se alinean por índice. |
| CA-011 | Los filtros de red/sector están deshabilitados y rotulados «Requiere migración 003» cuando `capacidades.red_sector = false`; los KPI de visitantes/miembros/ofrenda muestran «No disponible en el esquema actual». |
| CA-012 | CSV generado: empieza con BOM, usa `;`, CRLF, comillas solo cuando corresponde, ofrenda con coma decimal. Excel `.xls` abre con 6 hojas y escapa `& < > " '`. |
| CA-013 | `npm run instalar` con lock existente termina con código ≠ 0 sin escribir nada; con `--forzar` es idempotente y no duplica el administrador ni los PIN existentes. |
| CA-014 | `node --check` pasa en todos los scripts; las pruebas unitarias de fechas, reportes y exportación pasan; el smoke de Chrome headless carga `index.html` y `registro.html` sin errores de consola no controlados. |
| CA-015 | Las páginas no contienen `onclick=`, `oninput=`, `onchange=`, `style="..."`, `<style>` inline ni URLs `cdn.jsdelivr.net`; la CSP no reporta violaciones en el smoke. |

---

## 5. Actores, roles y permisos

### 5.1 Roles

| Rol | Descripción | Cómo se autentica (modo seguro) |
|---|---|---|
| `admin` | Administración general de la Red Ebenezer | Supabase Auth (email + contraseña), perfil con `auth_user_id` |
| `lider_red` | Liderazgo de red con acceso al panel administrativo y a reportes | Supabase Auth (email + contraseña), perfil con `auth_user_id` |
| `lider_celula` | Líder de célula | teléfono + PIN → token de sesión |
| Anónimo | Visitante | sin sesión |

`admin` y `lider_red` se tratan igual a efectos de permisos (`app_es_admin()`), tal como el código actual permitía `['admin','lider_red']` en el panel.

### 5.2 Matriz rol × acción

Leyenda: ✓ permitido; — denegado; (C) solo en modo compatibilidad; (S) solo en modo seguro; **SERVIDOR** indica la comprobación que manda cuando no es solo UI.

| Acción | Anónimo | `lider_celula` | `admin` / `lider_red` | Comprobación en servidor |
|---|---|---|---|---|
| Ver pantalla de acceso y registro | ✓ | ✓ | ✓ | — |
| Solicitar registro de líder | ✓ | — | — | RPC `app_registro_lider` (S) / INSERT anónimo (C) |
| Iniciar sesión de líder | ✓ | ✓ | ✓ (si tiene PIN) | RPC `app_login_lider` (S) / lectura por teléfono (C) |
| Iniciar sesión de administración | ✓ | — | ✓ | Supabase Auth + perfil activo con rol admin/lider_red (S) / hash legado (C) |
| Enviar reporte propio | — | ✓ | (C) si tiene perfil con id | RPC con token + perfil activo (S) / INSERT directo (C) |
| Ver historial propio | — | ✓ | (C) | RPC `app_reportes_mis` (S) / SELECT por `lider_id` (C) |
| Cambiar PIN propio | — | ✓ | — | RPC `app_cambiar_pin` (S) |
| Ver todos los perfiles | — | — | ✓ | RLS `perfiles_select_admin` (S) / SELECT anon (C) |
| Editar metadatos de perfil | — | — | ✓ | RLS + GRANT UPDATE por columnas (S) / UPDATE anon (C) |
| Aprobar / reactivar líder (asignando PIN) | — | — | ✓ | RPC `app_admin_aprobar_lider` (S) / PATCH `aprobado` (C, sin PIN) |
| Suspender líder | — | — | ✓ | RPC `app_admin_suspender_lider` (S) / PATCH `aprobado` (C) |
| Restablecer PIN | — | — | ✓ (S) | RPC `app_admin_restablecer_pin` (S); deshabilitado en C |
| Ver todos los reportes / exportar | — | — | ✓ | RLS `reportes_select_admin` (S) / SELECT anon (C) |
| Eliminar perfiles o reportes | — | — | — | Sin GRANT/DELETE ni RPC; no implementado |
| Leer `app_credenciales`, `app_sesiones`, `app_config`, `app_migraciones` | — | — | — | RLS sin políticas + REVOKE; solo RPC `security definer` |
| Cambiar `auth_user_id`, `suspendido_en` vía API | — | — | — | Sin GRANT UPDATE sobre esas columnas; triggers los gestionan |

Regla de oro: **lo que se oculta en la UI no es seguridad**; cada fila con ✓ tiene su control en RLS/GRANT/RPC según la última columna.

---

## 6. Modelo de datos y MER

### 6.1 Diagrama

```mermaid
erDiagram
    AUTH_USERS ||--o| PERFILES : "auth_user_id (admin/lider_red)"
    PERFILES ||--o{ REPORTES_CELULAS : "lider_id"
    PERFILES ||--o| APP_CREDENCIALES : "perfil_id (PIN bcrypt)"
    PERFILES ||--o{ APP_SESIONES : "perfil_id (token hash)"

    PERFILES {
        uuid id PK
        text nombre_completo
        text rol "admin | lider_red | lider_celula"
        text telefono UK "normalizado"
        text nombre_celula
        text categoria_predeterminada
        boolean aprobado
        timestamptz created_at
        uuid auth_user_id UK "v2 enlaza Auth"
        timestamptz suspendido_en "v2"
        text red "v3"
        text sector "v3"
        text anfitrion "v3"
    }
    REPORTES_CELULAS {
        bigint id PK "entero identity (base actual: integer/bigint)"
        uuid lider_id FK
        date fecha_reunion
        text categoria_celula
        text tipo_celula
        int hombres
        int mujeres
        int jovenes
        int jovencitas
        int ninos
        text observaciones
        text ubicacion
        timestamptz created_at
        int visitantes "v3 nullable"
        int miembros_nuevos "v3 nullable"
        numeric ofrenda "v3 nullable (12,2)"
        text red "v3 instantánea"
        text sector "v3 instantánea"
    }
    APP_CREDENCIALES {
        uuid perfil_id PK
        text pin_hash "bcrypt"
        boolean requiere_cambio
        int intentos_fallidos
        timestamptz bloqueado_hasta
        timestamptz creado_en
        timestamptz actualizado_en
    }
    APP_SESIONES {
        uuid id PK
        uuid perfil_id FK
        text token_hash UK "sha256 hex"
        timestamptz creada_en
        timestamptz expira_en
        timestamptz ultimo_uso_en
        timestamptz revocada_en
    }
    APP_CONFIG {
        text clave PK
        jsonb valor
        timestamptz actualizado_en
    }
    APP_MIGRACIONES {
        text nombre PK
        timestamptz aplicada_en
        text checksum
    }
```

`AUTH_USERS` es la tabla gestionada por Supabase Auth (`auth.users`); no se modifica su estructura, solo se referencia con FK `ON DELETE SET NULL`.

### 6.2 Entidades y reglas de integridad

**`perfiles`** (tabla existente; se conservan todas las columnas y nombres):

| Columna | Tipo | Nulo | Default | Regla |
|---|---|---|---|---|
| `id` | uuid | no | `gen_random_uuid()` | PK; se verifica que sea uuid en el instalador (si no, aborta) |
| `nombre_completo` | text | no | — | 3..120 tras `trim` (RPC/app; sin CHECK de longitud para no romper datos heredados) |
| `rol` | text | no | `lider_celula` | CHECK `in (admin, lider_red, lider_celula)` NOT VALID |
| `nombre_celula` | text | sí | — | ≤ 120 (validación de app) |
| `categoria_predeterminada` | text | sí | — | CHECK `Adultos | Jóvenes | Niños` o null, NOT VALID |
| `aprobado` | boolean | no | false | Estado; lo cambian las RPC de admin (seguro) o PATCH (compat) |
| `telefono` | text | sí | — | normalizado `^\+?[0-9]{7,15}$`; índice único parcial NOT NULL; CHECK NOT VALID |
| `created_at` | timestamptz | no | `now()` | Solo lectura |
| `auth_user_id` | uuid | sí | — | FK `auth.users(id)` ON DELETE SET NULL; índice único parcial; no editable por API |
| `suspendido_en` | timestamptz | sí | — | Lo mantiene el trigger `perfiles_antes_update`; no editable por API |
| `red`, `sector` | text | sí | — | 1..100; metadatos administrables (v3) |
| `anfitrion` | text | sí | — | 1..150; metadato administrable (v3) |

Borrado: no se expone DELETE. Si se eliminara un perfil por SQL, `reportes_celulas.lider_id` es FK sin `ON DELETE`, por lo que la BD lo impide mientras existan reportes (comportamiento deseado: no perder historia); `app_credenciales` y `app_sesiones` caen en cascada.

**`reportes_celulas`** (tabla existente; append-only):

| Columna | Tipo | Nulo | Default | Regla |
|---|---|---|---|---|
| `id` | bigint | no | `generated by default as identity` (solo en tabla nueva) | PK **entera**. En la base actual se respeta el tipo entero existente (`smallint`/`integer`/`bigint`); nunca uuid. El RPC devuelve este id como número JSON |
| `lider_id` | uuid | no | — | FK `perfiles(id)`; en modo seguro lo fija la RPC desde la sesión |
| `fecha_reunion` | date | no | — | `<= hoy Caracas`, `>= 2020-01-01`; único por líder (RPC + advisory lock) |
| `categoria_celula` | text | no | — | CHECK enums, NOT VALID |
| `tipo_celula` | text | no | — | CHECK enums, NOT VALID |
| `hombres`,`mujeres`,`jovenes`,`jovencitas`,`ninos` | integer | no | 0 | 0..10000; suma ≥ 1 al crear; CHECK NOT VALID |
| `observaciones` | text | sí | — | ≤ 1000; CHECK NOT VALID |
| `ubicacion` | text | sí (BD) | — | Obligatoria al crear (RPC/app), 1..200; CHECK ≤200 NOT VALID; se persiste |
| `created_at` | timestamptz | no | `now()` | Solo lectura |
| `visitantes` | integer | sí | — | 0..100000; null = no informado (v3) |
| `miembros_nuevos` | integer | sí | — | 0..100000; null = no informado (v3) |
| `ofrenda` | numeric(12,2) | sí | — | 0..999999999.99; null = no informado (v3) |
| `red`, `sector` | text | sí | — | Instantánea de `perfiles.red/sector` al crear (v3); 1..100 |

Índices: `(lider_id, fecha_reunion desc)`, `(fecha_reunion desc)`, `(red, sector, fecha_reunion desc)`.

Unicidad de reporte por líder+fecha: **no se impone con índice único** para no fallar sobre datos heredados desconocidos; se garantiza en la RPC con `pg_advisory_xact_lock(hash(lider_id|fecha))` + comprobación de existencia. En modo compatibilidad no hay garantía de servidor; el cliente advierte antes de enviar.

**`app_credenciales`**: 1:0..1 con `perfiles`. `pin_hash` bcrypt (`crypt(…, gen_salt('bf', 10))`), `requiere_cambio` true al crear/restablecer, `intentos_fallidos` y `bloqueado_hasta` para el rate limit. Sin acceso directo de clientes.

**`app_sesiones`**: N por perfil. `token_hash` = SHA-256 hex del token (64 hex); `expira_en` = creación + 12 h; `revocada_en` para logout/suspensión/restablecimiento; `ultimo_uso_en` informativo. Limpieza oportunista de sesiones vencidas > 7 días en cada login.

**`app_config`**: pares clave/valor JSON. Claves: `moneda` (`"Bs"`), `inicio_semana` (`"lunes"`), `schema_version` (2 → 3), `instalado` (false → true por el instalador), `app_version` (`"3.0.0"`). Se lee solo vía `app_capacidades()`.

**`app_migraciones`**: control del instalador (`nombre`, `aplicada_en`, `checksum` SHA-256 del archivo).

### 6.3 Esquema actual frente a v3 (aditivo)

| Migración | Añade | No toca |
|---|---|---|
| 001 | `pgcrypto`, `app_migraciones`, CHECK NOT VALID, índices; `create table if not exists` de las base | Columnas/datos existentes de `perfiles` y `reportes_celulas` |
| 002 | `perfiles.auth_user_id`, `perfiles.suspendido_en`; `app_credenciales`, `app_sesiones`, `app_config`; triggers; RLS; grants; RPC | Datos existentes; acceso anon pasa a estar prohibido (cambio intencional) |
| 003 | `reportes_celulas`: `visitantes`, `miembros_nuevos`, `ofrenda`, `red`, `sector`; `perfiles`: `red`, `sector`, `anfitrion`; `schema_version = 3`; reemplazo de RPC que devuelven/guardan los campos | Datos existentes (columnas nuevas quedan null) |

`reportes_celulas.id` no se toca en ninguna migración: la tabla existente conserva su tipo entero y su default/identity; `CREATE TABLE IF NOT EXISTS` solo define `bigint generated by default as identity` cuando la tabla no existe. `perfiles.id` y `reportes_celulas.lider_id` son uuid en ambos escenarios.

El DDL exacto, con nombres de constraints, funciones y grants, está en `DB_SCHEMA.sql`.

---

## 7. Estados, reglas de negocio y dinero

### 7.1 Perfil

Estados derivados (no hay columna `estado`):

```
                 aprobar (con PIN)
   [pendiente] ───────────────────▶ [activo]
   aprobado=false                   aprobado=true
   suspendido_en=null               suspendido_en=null
        ▲                                │
        │                                │ suspender
        │ (no hay transición a pendiente)▼
        │                           [suspendido]
        └──── no aplica ─────────── aprobado=false
                                    suspendido_en≠null
                                    ◀── reactivar (con PIN) ── [activo]
```

| Transición | Disparador | Efectos |
|---|---|---|
| (alta) → pendiente | registro (RPC o insert) | `aprobado=false`, `suspendido_en=null`, sin credencial |
| pendiente → activo | `app_admin_aprobar_lider(id, pin)` (S) / PATCH `aprobado=true` (C) | En S: upsert de credencial con PIN (requiere_cambio=true), `aprobado=true`, trigger limpia `suspendido_en`. En C: solo `aprobado=true` |
| activo → suspendido | `app_admin_suspender_lider(id)` (S) / PATCH `aprobado=false` (C) | `aprobado=false`; trigger fija `suspendido_en=now()` y revoca todas las sesiones |
| suspendido → activo | `app_admin_aprobar_lider(id, pin)` | Nuevo PIN; `suspendido_en=null`; sesiones anteriores siguen revocadas |
| activo → activo (cambio de metadatos) | PATCH de `nombre_completo`, `telefono`, `nombre_celula`, `categoria_predeterminada`, `rol`, `red`, `sector`, `anfitrion` | Trigger protege al último admin si se cambia `rol` |
| cualquier admin activo → inactivo/degradado | PATCH directo | Si es el último `admin`/`lider_red` activo: SQLSTATE `EB001` (`ULTIMO_ADMIN`) |

Reglas:
- No se puede aprobar/suspender/restablecer PIN a un perfil con rol `admin` por RPC (esas cuentas usan Supabase Auth).
- Un admin no puede suspender ni aprobar su propio perfil por RPC (`NO_PERMITIDO`).
- Los perfiles `lider_red` son administradores a efectos de panel; si además reportan, necesitan sesión de líder con PIN (el mismo perfil puede tener credencial).
- El instalador solo genera PINs iniciales para líderes **aprobados** sin credencial; los pendientes reciben PIN cuando el admin los aprueba.

### 7.2 Reporte

No tiene máquina de estados: es **append-only** (se crea y se lee; no se edita ni elimina). Estados de UI: cargando, vacío, error, éxito.

Reglas de creación (validadas en RPC en modo seguro; replicadas en cliente):
1. Sesión de líder válida y perfil activo (`SESION_INVALIDA`/`CUENTA_NO_ACTIVA`).
2. `fecha_reunion` en formato `YYYY-MM-DD`, no futura respecto a hoy en America/Caracas, no anterior a 2020-01-01.
3. `categoria_celula` ∈ {Adultos, Jóvenes, Niños}; `tipo_celula` ∈ {Oración, Crecimiento, Discipulado}.
4. `ubicacion` obligatoria, 1..200 caracteres tras `trim`; se persiste.
5. Cinco segmentos enteros 0..10000; suma ≥ 1.
6. `visitantes`, `miembros_nuevos` null o 0..100000; `ofrenda` null o 0..999999999.99.
7. Sin otro reporte del mismo líder en la misma fecha (`REPORTE_DUPLICADO`).
8. En v3, `red` y `sector` se copian del perfil en el momento de la creación y **no** se aceptan del cliente.
9. Si `schema_version = 2` y llega algún campo v3 no nulo → `CAMPO_NO_DISPONIBLE`.

### 7.3 Sesiones y PIN

- Token: 32 bytes aleatorios (`gen_random_bytes(32)`) en hex (64 caracteres); en BD solo SHA-256 hex; expira 12 h desde la creación; `sessionStorage` en el navegador.
- Estados de sesión: activa (revocada_en null, expira_en > now) / expirada / revocada (logout, suspensión, restablecimiento de PIN, cambio de PIN para las demás sesiones del perfil).
- PIN: 4..8 dígitos; se rechazan todos-iguales y secuencias ascendentes o descendentes; hash bcrypt con coste 10 y salt aleatorio; nunca se devuelve ni se registra.
- Rate limit: 5 fallos acumulados → `bloqueado_hasta = now() + 15 min`, contador a 0; un login correcto reinicia el contador; la comprobación se serializa con `SELECT … FOR UPDATE` sobre `app_credenciales`.
- Cambio de PIN: exige PIN actual (con el mismo rate limit), PIN nuevo válido y distinto; revoca las demás sesiones del perfil y conserva la actual.

### 7.4 Dinero

- Moneda por defecto **Bs**, configurable (`app_config.moneda` en seguro; `EBENEZER_CONFIG.MONEDA` en compatibilidad). Se muestra como `Bs 1.234,56` (símbolo de la config + número con 2 decimales, separador de miles `.` y decimal `,` según es-VE).
- Almacenamiento: `numeric(12,2)` en BD; rango 0..999999999.99; sin impuestos ni conversión.
- Redondeo **half-up** a 2 decimales: en BD `round(p_ofrenda, 2)` (PostgreSQL redondea alejándose de cero, equivalente para valores no negativos) y en el cliente `redondearMonto` sobre aritmética decimal (no binaria).
- Sumas y variaciones de ofrenda en el cliente se hacen en **centavos enteros** (`ofrenda_centavos`), para evitar errores de coma flotante; se convierten a texto decimal solo al mostrar/exportar.
- Un valor `null` significa "no informado" y suma 0; un `0` explícito significa "informado en cero". La disponibilidad del campo depende del esquema (`reportes_ampliados`), no de los datos.

### 7.5 Cálculo de períodos, variación y tendencia (motor de reportes)

Todas las fechas son cadenas `YYYY-MM-DD`. Aritmética con `Date.UTC(y, m-1, d)` + `n * 86400000` y lectura de componentes UTC; nunca `toISOString()` sobre medianoche local. "Hoy" se obtiene con `Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' })`.

**Semana** (`inicio_semana` = `lunes` por defecto o `domingo`):
- `diaSemana` con 0 = domingo … 6 = sábado (calculado con `getUTCDay`).
- Inicio para lunes: `offset = (diaSemana + 6) % 7`; para domingo: `offset = diaSemana`.
- Rango: `[inicio, inicio + 6 días]`.

**Mes**: `[YYYY-MM-01, último día del mes de la fecha de referencia]`.
**Año**: `[YYYY-01-01, YYYY-12-31]`.
**Personalizado**: `[desde, hasta]` con `desde <= hasta`, ambos válidos, duración ≤ 3660 días.

**Período anterior (ventana de igual duración, inmediatamente anterior)**:
```
duracion_dias = diferenciaDias(fin, inicio) + 1
fin_anterior  = sumarDias(inicio, -1)
inicio_anterior = sumarDias(fin_anterior, -(duracion_dias - 1))
```
Para semana equivale a la semana anterior; para un mes de 31 días es la ventana de 31 días que termina el día anterior al mes (p. ej. marzo → 29 de enero a 28 de febrero en año no bisiesto); para un año de 365 días es el año natural anterior; para un año bisiesto de 366 días empieza el 31 de diciembre del año anterior. Es la regla acordada ("igual duración"), no "mes calendario anterior".

**Variación porcentual y tendencia** para un KPI con `actual = A`, `anterior = B` (números finitos; para ofrenda, centavos):
```
delta = A - B
tendencia = delta > 0 ? 'sube' : delta < 0 ? 'baja' : 'igual'
si B > 0:  porcentaje = round1((A - B) / B * 100)
si B = 0 y A = 0: porcentaje = 0
si B = 0 y A > 0: porcentaje = null  (tendencia = 'nuevo'; la UI muestra "nuevo" o "sin base")
si A = 0 y B > 0: el caso anterior da -100 (tendencia 'baja')
```
`round1` = `Math.round(x * 10) / 10` sobre el valor sin redondear; la tendencia se decide por `delta`, no por el porcentaje redondeado. Para `promedio_asistentes` se comparan los promedios sin redondear (`asistentes / celulas`, 0 si no hay células) y se muestran con 2 decimales. `lideres_inactivos` es un conteo puntual: menor es mejor (la UI invierte el color de la tendencia); su "anterior" se evalúa a la fecha `fin_anterior`.

**KPIs** (objeto `KpiValor` = `{actual, anterior, delta, porcentaje, tendencia, disponible}`):
- `celulas`: número de reportes filtrados en el período.
- `asistentes`: suma de los 5 segmentos.
- `promedio_asistentes`: `asistentes / celulas` (0 si celulas = 0).
- `visitantes`, `miembros_nuevos`: suma `coalesce(0)`; `disponible = reportes_ampliados`.
- `ofrenda`: suma en centavos; `disponible = reportes_ampliados`.
- `lideres_activos`: líderes distintos con al menos un reporte filtrado en el período.
- `lideres_inactivos`: ver §7.6.
- `segmentos`: hombres, mujeres, jóvenes, jovencitas, niños, cada uno como `KpiValor` (sin `disponible`).

**Filtros** (sobre el conjunto de reportes y el catálogo de líderes):
- `red`, `sector`: igualdad exacta (solo si `capacidades.red_sector`).
- `celula`: `nombre_celula` exacto del líder; valor especial `__sin_celula__` = líderes sin `nombre_celula`.
- `lider_id`: igualdad. El catálogo del selector de líder incluye a todos los perfiles con al menos un reporte en los datos cargados, **aunque estén pendientes o suspendidos** (para no ocultar historia), además de los líderes activos. La lista de `lideres_inactivos` (§7.6) sigue limitada a líderes activos.
- `categoria`, `tipo`: igualdad por enum.
- `q`: búsqueda literal sin distinguir mayúsculas ni acentos en `nombre_completo` del líder, `nombre_celula`, `ubicacion`, `observaciones`, `red`, `sector`.
- Los filtros se aplican a los reportes y (para el catálogo de líderes) por los campos del perfil; `lideres_inactivos` usa el alcance de red/sector/célula/líder, sin categoría/tipo/q.

**Series temporales**:
- Granularidad: `dia` si `duracion_dias <= 62`; `mes` si `<= 730`; `anio` en otro caso.
- Buckets: `dia` = cada fecha del rango; `mes` = cada mes calendario intersectado (el primero empieza en `inicio`, el último termina en `fin`); `anio` = cada año intersectado.
- Cada bucket: `{inicio, fin, etiqueta, actual: MetricsBucket, anterior: MetricsBucket|null}`; `MetricsBucket = {celulas, asistentes, visitantes|null, miembros_nuevos|null, ofrenda_centavos|null}`.
- `etiqueta`: `dia` → `DD/MM`; `mes` → `MM/YYYY`; `anio` → `YYYY`.
- Los buckets del período anterior se generan con la misma granularidad sobre el rango anterior y se emparejan **por índice**; si el anterior tiene menos buckets, los sobrantes quedan `null`.
- Los reportes se asignan al bucket que contiene su `fecha_reunion`.

**Desgloses**: por líder (clave `lider_id`), por célula (`nombre_celula` o `__sin_celula__`), por categoría y por tipo. Cada fila: `celulas`, `asistentes`, `promedio` (2 decimales), `participacion_pct` = `asistentes / total_asistentes * 100` (1 decimal; 0 si total = 0) y, donde aplica, `visitantes`, `miembros_nuevos`, `ofrenda_centavos`. Orden: por líder por `asistentes` descendente y luego nombre; el resto por clave de enum; las categorías/tipos sin datos aparecen con ceros (excepto en el CSV de detalle).

Detalle: reportes filtrados ordenados por `fecha_reunion desc, created_at desc, id desc`, enriquecidos con `lider_nombre`, `nombre_celula` y `total_asistentes`. La UI pagina de 25 en 25 en cliente.

### 7.6 Inactividad

- Ventana fija: **30 días** terminando en `fin` del período evaluado (para el período anterior, en `fin_anterior`).
- Universo: perfiles con `rol = 'lider_celula'`, `aprobado = true`, `suspendido_en = null`, `created_at::date <= fin - 30 días` (un líder recién creado no es inactivo), filtrados por red/sector/célula/líder.
- Inactivo: no existe reporte suyo con `fecha_reunion` en `[fin - 29 días, fin]`. Se calcula sobre **todos** sus reportes (no solo los filtrados por categoría/tipo/q).
- Salida por líder: `id`, `nombre_completo`, `nombre_celula`, `telefono`, `red`, `sector`, `ultimo_reporte` (máximo `fecha_reunion <= fin` o null), `dias_sin_reporte` (diferencia en días entre `fin` y `ultimo_reporte`, o null).
- KPI `lideres_inactivos` = longitud de la lista; `alertas.dias_ventana = 30`.

### 7.7 Ocultación de campos no disponibles

| Capacidad | `false` (compatibilidad o 002) | `true` (003) |
|---|---|---|
| `reportes_ampliados` | En lider.html no se muestran visitantes/miembros nuevos/ofrenda; historial y detalle sin esas columnas; KPIs con `disponible=false` → texto «No disponible en el esquema actual»; CSV/Excel omiten las columnas | Campos visibles y opcionales; KPI con valores |
| `red_sector` | Filtros de red y sector deshabilitados con leyenda «Requiere migración 003»; columnas de red/sector ocultas; el admin no edita red/sector/anfitrión | Filtros activos; admin edita red/sector/anfitrión; reportes nuevos copian red/sector del perfil |

---

## 8. Arquitectura y carpetas

### 8.1 Stack

- **Frontend**: HTML5 + CSS3 + JavaScript clásico (scripts con espacio de nombres global `Ebenezer*`), sin bundler ni transpilación. Páginas servidas como archivos estáticos.
- **Datos/Auth**: Supabase (PostgREST, Supabase Auth, PostgreSQL + pgcrypto).
- **Recursos**: `vendor/supabase-js/supabase.min.js` (v2 fija) y `vendor/chart.js/chart.umd.min.js` (v4 fija), con sus licencias. `index.html`, `registro.html` y `lider.html` solo cargan Supabase JS; `admin.html` y `reportes.html` cargan además Chart.js.
- **Instalador**: Node ≥ 18 ESM (`scripts/instalar.mjs`), dependencia `pg`.
- **Pruebas**: `node:test` + `node:assert` (sin dependencias); PGlite como devDependency opcional para validar SQL.

### 8.2 Árbol objetivo (M = modificar, N = nuevo, P = preservar)

```
sistemas-celulas-ebenezer/
├─ index.html                         M  Acceso líder / administración; detección de modo; sin inline
├─ registro.html                      M  Solicitud de registro; sin inline
├─ lider.html                         M  Panel del líder: reporte, historial, cambio de PIN
├─ admin.html                         M  Gestión de líderes + resumen + enlace a reportes
├─ reportes.html                      N  Motor de reportes
├─ package.json                       N  scripts + pg (+ PGlite dev)
├─ package-lock.json                  N  generado por npm
├─ README.md                          M  Descripción, arranque, modos, estructura
├─ docs/
│  ├─ INSTALACION.md                  N  Instalador paso a paso, variables, lock, migraciones
│  └─ OPERACION.md                    N  Roles, operación de reportes, backup, solución de problemas
├─ css/
│  ├─ styles.css                      M  Tokens existentes + componentes, estados, responsive, motion
│  ├─ reportes.css                    N  Layout específico del motor de reportes
│  └─ print.css                       M  Impresión unificada (admin + reportes)
├─ js/
│  ├─ supabase-config.js              M  Generado por instalador: EBENEZER_CONFIG + supabaseClient
│  ├─ errores.js                      N  Códigos → mensajes, mapeo PostgREST/GoTrue
│  ├─ ui.js                           N  Escapado, alertas, skeletons, empty states, debounce, descargas
│  ├─ fechas.js                       N  Fechas/períodos puros (EbenezerFechas)
│  ├─ reportes-core.js                N  Filtros, KPIs, series, desgloses, inactividad (EbenezerReportes)
│  ├─ exportacion.js                  N  CSV, Excel XML, descarga (EbenezerExport)
│  ├─ api.js                          N  Capa de acceso/autenticación dual (EbenezerAPI)
│  ├─ auth.js                         M  Puente UI↔API: login/registro/sesión/redirecciones
│  ├─ lider.js                        M  Panel del líder
│  ├─ admin.js                        M  Panel administrativo (usa reportes-core/exportacion)
│  └─ reportes.js                     N  Controlador del motor de reportes
├─ img/
│  └─ logo-ebenezer.png               P  Sin cambios
├─ vendor/
│  ├─ supabase-js/supabase.min.js     N  Versión fija (v2.x)
│  ├─ supabase-js/LICENSE             N  Licencia MIT
│  ├─ chart.js/chart.umd.min.js       N  Versión fija (v4.x)
│  └─ chart.js/LICENSE.md             N  Licencia MIT
├─ supabase/
│  └─ migrations/
│     ├─ 001_esquema_base.sql         N
│     ├─ 002_seguridad_sesiones.sql   N
│     └─ 003_reportes_ampliados.sql   N
├─ scripts/
│  ├─ instalar.mjs                    N  Instalador CLI
│  └─ verificar.mjs                   N  node --check + tests + smoke
├─ tests/
│  ├─ fechas.test.cjs                 N
│  ├─ reportes-core.test.cjs          N
│  ├─ exportacion.test.cjs            N
│  ├─ errores.test.cjs                N
│  ├─ sql-pglite.mjs                  N  Validación SQL (dev, opcional)
│  └─ smoke.mjs                       N  Chrome headless sobre servidor estático local
├─ instalar.lock.json                 (lo crea el instalador; no se versiona con secretos)
└─ .triada/…                          Artefactos de la tríada (no es código de app)
```

Nota sobre `js/utils.js` (existente): se elimina; `calcularTotalAsistencia`, `formatearFecha` y el cálculo de semana pasan a `reportes-core.js`/`fechas.js`, y ninguna página debe seguir cargándolo. `js/auth.js` se conserva como orquestador de UI de la autenticación.

### 8.3 Dependencias entre scripts (orden de `<script>`)

```
vendor/supabase-js → js/supabase-config.js → js/errores.js → js/ui.js → js/fechas.js
→ [js/reportes-core.js → js/exportacion.js → vendor/chart.js (solo admin/reportes)]
→ js/api.js → js/auth.js → js/{lider|admin|reportes}.js
```

Cada módulo puro se expone como `window.EbenezerX` y también con `module.exports` si existe `module` (patrón UMD mínimo), para poder probarlo en Node sin duplicar lógica.

### 8.4 Nombres exactos de funciones exportables

| Módulo | API pública |
|---|---|
| `EbenezerErrores` (`errores.js`) | `MENSAJES` (mapa código→texto), `mensajeDe(codigo, porDefecto)`, `mapearError(error, contexto)` → `{codigo, mensaje, campos?}`, `esCodigo(codigo)` |
| `EbenezerUI` (`ui.js`) | `escaparHtml(valor)`, `crearElemento(etiqueta, atributos, hijos)`, `mostrarAlerta(elemento, {tipo, mensaje, codigo})`, `ocultarAlerta(elemento)`, `renderEstado(tbody, {tipo, mensaje, colspan})`, `renderSkeletonFilas(tbody, {filas, columnas})`, `debounce(fn, ms)`, `descargarBlob(nombre, blob)`, `formatearNumero(n, decimales)`, `formatearMoneda(centavos, moneda)`, `fechaLegible(iso)` |
| `EbenezerFechas` (`fechas.js`) | `esFechaISO`, `parseFechaISO`, `formatearFechaISO`, `hoyCaracas(ahora?)`, `sumarDias`, `diferenciaDias`, `diaSemana`, `inicioSemana`, `finSemana`, `finMes`, `resolverPeriodo({tipo, fechaReferencia, inicioSemana, desde, hasta})`, `periodoAnterior({inicio, fin})`, `etiquetaPeriodo(periodo)`, `validarRango(desde, hasta, maxDias)`, `generarBuckets(rango, granularidad)` |
| `EbenezerReportes` (`reportes-core.js`) | `CATEGORIAS`, `TIPOS`, `normalizarTexto`, `filtrarReportes(reportes, filtros)`, `calcularMetricas(reportes, disponibilidad)`, `calcularKpi(actual, anterior, disponible)`, `calcularVariacion(actual, anterior)`, `calcularSegmentos`, `agruparPor(reportes, campo, opciones)`, `construirSerieTemporal(reportesActual, reportesAnterior, periodo, disponibilidad)`, `calcularInactivos(lideres, reportes, {fin, dias})`, `redondearMonto(valor)`, `aCentavos(valor)`, `construirInforme({reportes, lideres, filtros, periodo, disponibilidad, moneda, modo, ahora})` |
| `EbenezerExport` (`exportacion.js`) | `generarCSV(columnas, filas, opciones)`, `descargarCSV(nombre, contenido)`, `generarExcelXML(hojas)`, `descargarExcel(nombre, xml)`, `nombreArchivo(prefijo, periodo, extension)`, `exportarDetalleCSV(informe)`, `exportarInformeExcel(informe)` |
| `EbenezerAPI` (`api.js`) | `detectarModo({forzar})`, `getModo()`, `getCapacidades()`, `loginLider(telefono, pin)`, `loginAdmin({email, password}|{clave})`, `sesionActual()`, `cerrarSesion()`, `registrarLider(datos)`, `crearReporte(datos)`, `listarMisReportes({limite, busqueda})`, `cambiarPin(pinActual, pinNuevo)`, `listarPerfiles()`, `actualizarPerfil(id, cambios)`, `aprobarLider(id, pin)`, `suspenderLider(id)`, `restablecerPin(id, pin)`, `listarReportes()`, `on(evento, manejador)`, `emitir(evento, detalle)` |
| `EbenezerAuth` (`auth.js`) | `inicializarAcceso()`, `inicializarRegistro()`, `requerirSesionLider({redirigir})`, `requerirSesionAdmin({redirigir})`, `cerrarSesion()`, `configurarBotonSalir()` |

Los detalles de parámetros y retornos están en `API_CONTRACT.yaml` (`api_js`, `informe`) y en `MODULE_MATRIX.md`.

### 8.5 Convenciones de código

- `'use strict'` y IIFE por archivo; sin variables globales sueltas salvo `EBENEZER_CONFIG`, `supabaseClient` y los `window.Ebenezer*`.
- Nombres de funciones, variables y comentarios en español; sin abreviatura críptica.
- DOM: construir con `document.createElement` + `textContent` o, si se usa plantilla HTML, pasar todo dato dinámico por `EbenezerUI.escaparHtml`. Prohibido `innerHTML` con datos de BD/URL sin escapar. Prohibidos manejadores inline (`onclick`, etc.) y atributos `style`.
- Un solo cliente Supabase (`supabaseClient`) creado en `supabase-config.js`; la configuración de `auth` (persistencia en `sessionStorage`) se aplica en `api.js` si el cliente lo permite, o se crea un segundo cliente `supabaseAuth` exclusivo para Auth con `{ auth: { persistSession: true, autoRefreshToken: true, storage: window.sessionStorage } }`. Decisión: **un cliente `supabaseAuth` dedicado en `api.js`** para no alterar el `supabaseClient` global que usan los módulos legacy/compatibilidad.
- HTML: un `<caption>` por tabla, `scope="col"` en `th`, `aria-live="polite"` en contenedores de alertas, `role="status"` en estados vacíos/carga.

---

## 9. Seguridad

### 9.1 Doble modo

| | Compatibilidad | Seguro |
|---|---|---|
| Detección | `app_capacidades()` no existe (PGRST202/42883) | `app_capacidades()` responde `modo: seguro` |
| Acceso admin | Clave legada comparada con SHA-256 en cliente; sesión local de 12 h | Supabase Auth email+contraseña; perfil enlazado activo |
| Acceso líder | Teléfono; sesión local con UUID | Teléfono + PIN; token; RPC |
| Datos | `anon` lee/escribe tablas | RLS + RPC `security definer`; `anon` sin acceso a tablas |
| Aviso UI | Visible y permanente: «Modo compatibilidad temporal: los datos no están protegidos. Aplica las migraciones con el instalador.» | Sin aviso de inseguridad; se muestra el modo en el pie |
| Garantía | Ninguna; es un puente | RLS, RPC, bcrypt, hash de token, rate limit |

Detección en `EbenezerAPI.detectarModo()`:
1. Cache en memoria/sessionStorage (`ebenezer_modo`, 5 min).
2. `supabaseClient.rpc('app_capacidades')`.
3. Si `data` es objeto con `modo === 'seguro'` → seguro con capacidades; si error con `code` PGRST202 o 42883 (o mensaje "Could not find the function") → compatibilidad con `capacidades = null`; cualquier otro error (red, 401) → **no** asumir compatibilidad: propagar `ERROR_RED` y mostrar reintento (evita que un fallo de red degrade la seguridad).
4. `ebenezer:modo-detectado` con el resultado.

### 9.2 Frontend

- **XSS**: todo dato dinámico se escapa con `escaparHtml` o se asigna con `textContent`. Las plantillas de filas se construyen con funciones que escapan cada interpolación. `observaciones` puede ser multilínea: se usa `white-space: pre-wrap` en CSS, nunca `<br>` sin escapar.
- **CSP** (RNF-004) en todas las páginas; requiere eliminar `<style>` inline y atributos `style`, y los `onclick`/`oninput`/`onchange` pasan a `addEventListener` / delegación con `data-*`.
- **URLs**: no se usa `innerHTML` con `location.search`; los parámetros (`registrado=1`, filtros del informe) se leen con `URLSearchParams` y se validan contra enums permitidos antes de aplicar.
- **Almacenamiento**: sesión de líder en `sessionStorage`; sesión admin de Supabase Auth en `sessionStorage`; nunca `localStorage` para credenciales. Se limpia al cerrar sesión y al detectar expiración.
- **Errores**: `EbenezerErrores.mapearError` traduce; nunca se muestra `error.message` de PostgREST/Postgres. `console.error` solo con código y contexto, sin tokens, PIN, teléfonos completos ni observaciones.
- **CSRF**: no aplica en el sentido clásico (no hay cookies de sesión propias; el token va en el cuerpo de la RPC y la sesión de Supabase Auth usa JWT en `sessionStorage`). El riesgo de XSS se cubre con escapado y CSP.
- **Compatibilidad**: el hash se compara con `crypto.subtle.digest('SHA-256', …)`; si `crypto.subtle` no está disponible (contexto no seguro, p. ej. `http://` fuera de localhost) el acceso admin legado se deshabilita con un mensaje claro. El login de líder compatibilidad no depende de `crypto.subtle`.
- **Redirecciones**: `index.html` no redirige automáticamente por flags falsificables en `localStorage`; solo tras validar sesión con `sesionActual()`.

### 9.3 Servidor

- RLS en todas las tablas; sin políticas para `anon`; `authenticated` solo lectura de `perfiles` (según políticas) y `reportes_celulas` (admin), y actualización de columnas concretas de `perfiles` (admin).
- Tablas sensibles (`app_credenciales`, `app_sesiones`, `app_config`, `app_migraciones`): `REVOKE ALL` de `anon` y `authenticated` + RLS sin políticas.
- RPC de líderes con token propio (`login`, `sesión`, `cambio de PIN`, `registro`, `crear reporte`, `mis reportes`) concedidas a `anon`/`authenticated`; las de administración solo a `authenticated` y comprueban `app_es_admin()`.
- Funciones con `SET search_path = public, extensions, pg_temp`; internas sin `EXECUTE` para clientes.
- Triggers `security definer` para `suspendido_en`, revocación de sesiones y protección del último administrador.
- El instalador (service role / conexión directa) es el único que crea cuentas Auth, enlaza `auth_user_id` y escribe `app_config.instalado`.

### 9.4 Modelo de amenazas resumido

| Amenaza | Mitigación |
|---|---|
| Robo de la anon key y lectura masiva | RLS + REVOKE; anon key no da acceso a tablas en modo seguro |
| Fuerza bruta de PIN | bcrypt coste 10 + rate limit 5/15 min + bloqueo serializado |
| Reutilización de token robado | token en `sessionStorage`, 12 h, revocación en logout/suspensión/cambio de PIN |
| XSS almacenado desde observaciones/nombres | escapado + CSP + sin `innerHTML` con datos |
| Elevación de privilegios por PATCH directo | GRANT UPDATE por columnas + triggers + RPC de estado |
| Suplantación de administrador | Supabase Auth + perfil activo enlazado a `auth.uid()` |
| Degradación silenciosa a compatibilidad por error de red | solo PGRST202/42883 se interpreta como compatibilidad |
| Fuga de secretos en logs/lock | sin secretos en `instalar.lock.json` ni en logs; service role solo en memoria del instalador |

---

## 10. Motor de reportes (pantalla y módulos)

### 10.1 Composición

- `js/fechas.js`: resolución de período y buckets (puro, sin DOM).
- `js/reportes-core.js`: filtros, KPIs, comparativos, series, desgloses, inactividad y `construirInforme`.
- `js/exportacion.js`: CSV, Excel XML y descarga.
- `js/reportes.js`: controlador de `reportes.html` (lee filtros de la URL, consulta `listarReportes`/`listarPerfiles`, construye el informe, pinta KPIs, gráficos Chart.js, tablas paginadas, alertas y exportaciones).
- `js/admin.js`: reutiliza el mismo `construirInforme` para el resumen del panel; no duplica cálculos.

### 10.2 Pantalla `reportes.html` (requisitos para el Diseñador)

Controles (todos con `label` asociado):
- Período (`periodo`): Semana / Mes / Año / Personalizado.
- Fecha de referencia (`fecha_referencia`): `input type="date"`, por defecto hoy Caracas; se oculta o deshabilita en personalizado.
- Desde / Hasta (`desde`, `hasta`): visibles solo en personalizado.
- Inicio de semana (`inicio_semana`): Lunes / Domingo (por defecto el de `capacidades.inicio_semana` o `EBENEZER_CONFIG.INICIO_SEMANA`).
- Red, Sector (deshabilitados si `!red_sector`), Célula, Líder, Categoría, Tipo, Búsqueda (`q`).
  - El selector de Líder incluye perfiles con historia aunque estén pendientes o suspendidos, además de los líderes activos (ver §7.5).
- Botones: Aplicar/Actualizar, Limpiar, Exportar CSV, Exportar Excel, Exportar PDF/Imprimir.

Secciones:
1. Cabecera con logo, título «Reporte de Células — Red Ebenezer», período en texto y generado en.
2. Aviso de modo compatibilidad (si aplica) y aviso de campos no disponibles.
3. KPIs (tarjetas con valor, comparativo vs período anterior y tendencia): células, asistentes, promedio, visitantes, miembros nuevos, ofrenda (con moneda), líderes activos, líderes inactivos. Cada tarjeta: `valor actual`, `anterior`, `variación` con flecha y `aria-label` textual («aumentó 12,5 % respecto al período anterior»); cuando `porcentaje` es null y tendencia `nuevo`, texto «nuevo»; cuando `disponible=false`, «No disponible en el esquema actual».
4. Gráficos: serie temporal (líneas/barras: asistentes y células por bucket; ofrenda si disponible), desglose por categoría (barras), por tipo (dona), distribución por segmento (barras). Todos con `animation: false` si `prefers-reduced-motion`, colores de tokens, y `aria-hidden` en canvas con tabla equivalente o `aria-label` descriptivo.
5. Alertas de inactividad: lista/tabla de líderes inactivos (nombre, célula, teléfono, último reporte, días sin reporte), con estado vacío «Sin líderes inactivos en la ventana de 30 días».
6. Tablas: por período (buckets actual vs anterior), por líder, por célula, por categoría, por tipo, y detalle paginado (25 filas) con búsqueda aplicada; estado vacío «No hay reportes para los filtros seleccionados».
7. Bloque de impresión (solo `@media print`): membrete, período, KPIs, gráficos como imagen, desgloses, alertas y firmas «Mayvel Mora y Vanessa de Mora» / «Pastor Principal».

Persistencia de filtros en la URL (opcional pero recomendada): `?periodo=mes&ref=2026-12-23&red=…`; se validan al leer.

### 10.3 Reglas de exportación

- CSV de detalle: columnas de `API_CONTRACT.yaml → exports.csv.columnas_detalle`, omitiendo las no disponibles; cabecera en la primera línea tras el BOM; ofrenda como `1234,50`; texto con `;`, `"` o salto de línea entre comillas dobles; el resto sin comillas; fin de línea `\r\n`.
- Excel XML: hojas `Resumen` (período, filtros, KPIs con actual/anterior/variación), `Por líder`, `Por célula`, `Por categoría`, `Por tipo`, `Detalle`; estilos mínimos (negrita en cabecera); celdas de texto escapadas; fechas como texto `DD/MM/YYYY`.
- PDF: `imprimirPDF()` prepara las imágenes de los gráficos con `toDataURL` y llama a `window.print()`. El bloque `.print-only` contiene todo lo necesario; los controles y la navegación se ocultan con `@media print`. Título de documento (`document.title`) se fija temporalmente a `Reports_Red_Ebenezer_<inicio>_<fin>` para el nombre sugerido por el navegador y se restaura en `afterprint`.
- En modo compatibilidad, `red`, `sector`, `visitantes`, `miembros_nuevos`, `ofrenda` no se exportan.

---

## 11. Flujos críticos

### F-01 · Detección de modo (todas las páginas)

- **Precondición**: `EBENEZER_CONFIG` válido y `vendor/supabase-js` cargado. Si no: mensaje `CONFIG_INCOMPLETA` y no se inicializa nada más.
- **Pasos**: `EbenezerAPI.detectarModo()` → RPC `app_capacidades` → guardar `{modo, capacidades}` (memoria y `sessionStorage` 5 min) → emitir `ebenezer:modo-detectado` → la página ajusta visibilidad (campos v3, filtros red/sector, formulario admin email vs clave, aviso de compatibilidad).
- **Errores**: PGRST202/42883 → compatibilidad; error de red/HTTP → estado de error con botón «Reintentar»; no se asume compatibilidad.
- **Efecto en datos**: ninguno.

### F-02 · Login de líder en modo seguro

- **Precondición**: modo seguro; formulario de teléfono + PIN.
- **Pasos**: normalizar teléfono (`ebenezer.js`/`api.js`) → `app_login_lider` → si `ok:true`: guardar `{token, expira_en, perfil, requiere_cambio}` en `sessionStorage` (`ebenezer_sesion_lider`), emitir `ebenezer:datos-actualizados`? no; redirigir a `lider.html` (y si `requiere_cambio`, `lider.html?pin=1`).
- **Validaciones**: PIN 4–8 dígitos en cliente; servidor verifica con bcrypt, estado, rate limit.
- **Respuestas**: `CREDENCIALES_INVALIDAS` (mostrar intentos restantes si vienen), `CUENTA_BLOQUEADA` (mostrar hora de desbloqueo), `PENDIENTE_APROBACION`, `CUENTA_SUSPENDIDA`.
- **Efectos**: fila en `app_sesiones`; contador de intentos en `app_credenciales`.

### F-03 · Login de administración en modo seguro

- **Precondición**: modo seguro; formulario email + contraseña.
- **Pasos**: `supabaseAuth.auth.signInWithPassword({email, password})` → si error → `AUTH_INVALIDA`. Con sesión: `GET perfiles?select=*&auth_user_id=eq.<uid>&limit=1` (RLS self). Si no hay fila, o `rol` no es admin/lider_red, o no está activo → `signOut()` y `SIN_PERFIL_ADMIN`. Si ok: guardar perfil admin en memoria, redirigir a `admin.html`.
- **En las páginas admin/reportes**: `requerirSesionAdmin()` valida `auth.getSession()` y el perfil; si falla → `ebenezer:sesion-expirada` y redirección a `index.html`.
- **Efectos**: sesión de Supabase Auth en `sessionStorage`; ninguna escritura en tablas.

### F-04 · Login en modo compatibilidad

- **Líder**: `GET perfiles?select=…&telefono=eq.<tel>&aprobado=eq.true&limit=1`; si no hay → mensaje genérico; si hay → `sessionStorage['ebenezer_compat_lider'] = {perfil_id, expira_en: now+12h}` → `lider.html`. Sin PIN.
- **Administración**: `SHA-256(clave)` con `crypto.subtle` comparado con `ADMIN_COMPAT_HASH` (si está vacío, deshabilitado); si coincide → `GET perfiles?rol=in.(admin,lider_red)&order=created_at.asc&limit=1`; guardar `{perfil_id|null, expira_en}` en `sessionStorage['ebenezer_compat_admin']` → `admin.html`. Si no hay perfil admin, `perfil_id=null`; en `admin.html` el botón de reportar se deshabilita con explicación (no se fabrica un perfil con id null para enviar).
- **Aviso**: banner «Modo compatibilidad temporal…» en todas las páginas; el logout limpia las claves y redirige.

### F-05 · Solicitud de registro

- **Seguro**: validar nombre (3–120), teléfono normalizado, categoría → RPC `app_registro_lider` → `ok` → redirigir a `index.html?registrado=1`; errores `VALIDACION` (marcar campos), `TELEFONO_REGISTRADO`, `DEMASIADAS_SOLICITUDES`.
- **Compat**: consultar duplicado por teléfono → `POST perfiles` con `rol=lider_celula`, `aprobado=false`, `nombre_celula=null` → redirigir.
- **Efecto**: perfil pendiente, sin credencial.

### F-06 · Crear reporte (panel del líder)

- **Precondición**: sesión de líder válida (seguro: token en `sessionStorage` y `app_sesion_lider` OK; compat: sesión local y relectura del perfil).
- **Formulario**: fecha (por defecto hoy Caracas; `max` = hoy), categoría (preseleccionada del perfil), tipo, ubicación, 5 contadores con botones ±, total calculado, observaciones; si `reportes_ampliados`: visitantes, miembros nuevos, ofrenda (vacío = null). Si `!red_sector` o `!reportes_ampliados`, los campos no se renderizan.
- **Validaciones cliente** (antes de enviar): los mismos límites del contrato; total ≥ 1; ofrenda con hasta 2 decimales (acepta coma o punto, normaliza a punto); PIN no aplica.
- **Envío seguro**: `rpc('app_reporte_crear', {p_token, p_fecha_reunion, p_categoria, p_tipo, p_ubicacion, p_hombres, …, p_observaciones, p_visitantes, p_miembros_nuevos, p_ofrenda})`; `p_ofrenda` como string decimal con 2 decimales o null.
- **Envío compat**: `POST reportes_celulas` con `lider_id` del perfil de sesión y sin columnas v3; antes, comprobar en cliente si ya existe un reporte del líder en esa fecha (`GET reportes_celulas?select=id&lider_id=eq.<id>&fecha_reunion=eq.<fecha>&limit=1`) y avisar; el servidor no lo impide.
- **Respuestas**: éxito → alerta con `role="status"`, limpiar contadores/observaciones y campos v3, conservar fecha/categoría/tipo/ubicación, recargar historial (`ebenezer:datos-actualizados`). Errores: `VALIDACION` (marcar campos), `REPORTE_DUPLICADO`, `SESION_INVALIDA` (limpiar sesión y redirigir), `CUENTA_NO_ACTIVA`, `ERROR_RED` (permitir reintento).
- **Efectos**: fila en `reportes_celulas` con `ubicacion` persistida; en v3 `red`/`sector` copiados del perfil.

### F-07 · Historial del líder y cambio de PIN

- **Historial**: seguro `app_reportes_mis(token, limite, busqueda)`; compat `GET reportes_celulas?select=*&lider_id=eq.<id>&order=fecha_reunion.desc,created_at.desc&limit=20` y búsqueda en cliente sobre esas filas. La tabla muestra Fecha, Ubicación, Categoría, Tipo, H, M, Jóv, Jovtas, Niños, Total y (si `reportes_ampliados`) Visitantes, Miembros nuevos, Ofrenda. Estado vacío «Aún no has enviado reportes»; error con reintento; `colspan` calculado por el número real de columnas.
- **Cambio de PIN** (seguro): secciones PIN actual, nuevo, confirmar; validación local (4–8 dígitos, iguales, distinto, coincidencia); `app_cambiar_pin`; éxito → limpiar formulario, actualizar `requiere_cambio=false` en la sesión local, ocultar el aviso; errores `PIN_INVALIDO`, `CREDENCIALES_INVALIDAS`, `CUENTA_BLOQUEADA`, `SESION_INVALIDA`. En este contexto, `CREDENCIALES_INVALIDAS` se muestra **contextualmente** como «PIN actual incorrecto.» (el catálogo general de `errors` conserva «Teléfono o PIN incorrectos.» para login). En compatibilidad la sección no se muestra (no hay PIN).
- **Aviso de sesión expirada (convención de UI)**: ante `SESION_INVALIDA`, expiración local o 401 de Supabase Auth, `EbenezerAPI` emite `ebenezer:sesion-expirada`; la página limpia `sessionStorage` y navega a `index.html?sesion=expirada`. `index.html` lee el parámetro con `URLSearchParams`, muestra «Tu sesión expiró. Inicia sesión nuevamente.» en el contenedor de alertas (`aria-live`), y acto seguido limpia la URL con `history.replaceState(null, '', location.pathname)` (sin recargar) para que un refresco no repita el aviso ni deje el parámetro a la vista. La misma limpieza aplica a `?registrado=1`. La convención es válida y no cambia el contrato de datos.

### F-08 · Gestión de líderes (admin)

- **Carga**: `listarPerfiles()` (seguro: RLS admin; compat: SELECT anon) → tabla con búsqueda (nombre, teléfono, célula), filtros (estado, rol, red/sector si disponible, categoría), badge de pendientes. La tabla se pagina de **25 en 25** en cliente (misma paginación que el detalle de reportes): se filtra/busca primero y se pagina después. Estados: carga (skeleton), vacío, error con reintento.
- **Editar metadatos**: formulario/modal con nombre, teléfono, célula, categoría, rol, y (si `red_sector`) red, sector, anfitrión → `actualizarPerfil(id, cambios)` (solo campos cambiados). Validaciones de cliente = contrato. Errores `ULTIMO_ADMIN`, `VALIDACION`, `NO_AUTORIZADO`.
- **Aprobar / reactivar (seguro)**: modal que pide PIN (4–8) y confirmación → `aprobarLider(id, pin)` → `app_admin_aprobar_lider`; refrescar. En compatibilidad: botón «Aprobar acceso» → PATCH `aprobado=true`.
- **Suspender**: confirmación → `suspenderLider(id)`; en compat PATCH `aprobado=false`. Un admin no se suspende a sí mismo; la UI oculta la acción sobre su propio perfil y sobre rol `admin`; el servidor lo impide igualmente.
- **Restablecer PIN** (solo seguro): modal con PIN nuevo y confirmación → `restablecerPin(id, pin)`; informar que las sesiones del líder se cerraron y que deberá cambiar el PIN al entrar. En compatibilidad el botón está deshabilitado con leyenda «Requiere modo seguro (migraciones aplicadas)».
- **Efectos**: cambios en `perfiles`, `app_credenciales`, `app_sesiones`; eventos `ebenezer:datos-actualizados`.

### F-09 · Informe y exportaciones

- **Precondición**: sesión admin (`admin.html` o `reportes.html`).
- **Pasos**: `listarReportes()` + `listarPerfiles()` en paralelo → `construirInforme` con los filtros → render de KPIs/gráficos/tablas → exportaciones a demanda.
- **Validaciones**: período personalizado (`desde <= hasta`, ≤ 3660 días) y fecha de referencia válida; si no, mensaje de campo y no se recalcula.
- **Errores**: datos vacíos → estado vacío con ceros y textos «Sin datos en el período»; error de carga → alerta con reintento.
- **Rendimiento**: una pasada por reporte para agregados; series y desgloses sobre el mismo conjunto filtrado; paginación 25 (también en la gestión de líderes, F-08); debounce de 250 ms en búsqueda.

### F-10 · Instalación (ver §12)

---

## 12. Instalador (`scripts/instalar.mjs`)

### 12.1 Interfaz

- Comando: `npm run instalar` → `node scripts/instalar.mjs`.
- Flags: `--forzar` (ignora el lock), `--ayuda`, `--no-interactivo` (solo variables de entorno; falla si falta una obligatoria).
- Variables de entorno para modo no interactivo: `EBENEZER_SUPABASE_URL`, `EBENEZER_ANON_KEY`, `EBENEZER_DATABASE_URL`, `EBENEZER_SERVICE_ROLE_KEY`, `EBENEZER_ADMIN_EMAIL`, `EBENEZER_ADMIN_PASSWORD`, `EBENEZER_ADMIN_NOMBRE`, `EBENEZER_MONEDA` (opcional, `Bs`), `EBENEZER_INICIO_SEMANA` (opcional, `lunes`), `EBENEZER_LEGACY_ADMIN_KEY` (opcional, vacío desactiva admin legado).
- Entradas interactivas: las mismas, con confirmación de contraseñas ocultas donde aplique; los secretos no se muestran al escribir.
- Salidas: mensajes de paso, resultado final, tabla de PIN iniciales **solo por consola** (no se escribe en disco ni en el lock), códigos de salida 0 = éxito, 1 = error, 2 = abortado por lock o preflight.

### 12.2 Pasos

1. **Entorno**: Node ≥ 18; comprobar existencia de `supabase/migrations/001_esquema_base.sql`, `002_seguridad_sesiones.sql`, `003_reportes_ampliados.sql`; `js/supabase-config.js` escribible (se prueba con acceso de escritura sin modificar contenido); `pg` importable (si no, mensaje `npm install`).
2. **Lock**: si `instalar.lock.json` existe y no se pasó `--forzar` → mensaje y salida 2 **antes de cualquier escritura o conexión**. Se informa la fecha del lock.
3. **Recoger/validar configuración**: URL `https://…supabase.co`, anon key, `DATABASE_URL` (`postgres://…`, se recomienda `sslmode=require`), service role, email válido, contraseña ≥ 8, nombre del admin, moneda (1–5 caracteres), inicio de semana en `{lunes, domingo}`.
4. **Probar conexión**: `pg.Client` con `ssl: { rejectUnauthorized: false }` (o el `sslmode` de la URL) → `select version(), current_database()`; comprobar `pgcrypto` disponible (`pg_available_extensions`), esquema `auth` y `auth.users`, roles `anon`/`authenticated`; comprobar que `perfiles.id` y `reportes_celulas.lider_id` sean `uuid` y que `reportes_celulas.id` sea de un tipo entero (`smallint`, `integer` o `bigint`); comprobar que existen las columnas base esperadas. No se exige uuid para `reportes_celulas.id` ni se aborta por que sea entero.
5. **Preflight de datos**: duplicados de `telefono` no nulos (abortar mostrando id + nombre + teléfono enmascarado); perfiles con `rol` fuera de los valores permitidos (abortar); valores de categoría/tipo en reportes fuera de enums (advertir; los CHECK son NOT VALID, no bloquean); credenciales/`auth_user_id` duplicados (imposible por índices, pero se comprueba).
6. **Migraciones**: por cada archivo en orden: calcular SHA-256; si `app_migraciones` tiene el mismo nombre y checksum, se puede omitir (idempotencia registrada); en cualquier caso, ejecutar dentro de `BEGIN … COMMIT` (o re-ejecutar si el checksum cambió) y registrar `INSERT … ON CONFLICT (nombre) DO UPDATE SET aplicada_en=now(), checksum=…`. Un error hace `ROLLBACK` del archivo, no escribe lock y termina con código 1. `001` crea `app_migraciones`; el registro de 001 se hace después de ejecutarlo.
7. **Administrador**: buscar en `auth.users` por email vía SQL. Si no existe, crear por `POST {SUPABASE_URL}/auth/v1/admin/users` con `apikey: service_role` y `Authorization: Bearer service_role`, cuerpo `{email, password, email_confirm: true, user_metadata: {nombre_completo}}`; si existe, actualizar la contraseña con `PUT /auth/v1/admin/users/{id}` (se informa que se restableció). Luego, en `perfiles`: si hay fila con ese `auth_user_id`, actualizarla (`rol='admin'`, `aprobado=true`, `suspendido_en=null`, `nombre_completo` si estaba vacío); si no, enlazar la fila `rol='admin'` más antigua con `auth_user_id IS NULL`; si no hay, insertar un perfil admin con `telefono=null`, `aprobado=true`, `auth_user_id`. Todo en una transacción.
8. **PINs iniciales**: para cada perfil `rol in ('lider_celula','lider_red')`, `aprobado=true`, sin fila en `app_credenciales`: generar PIN aleatorio de 6 dígitos (`crypto.randomInt`) que cumpla `app_pin_valido` (reintentar si no); insertar `crypt(pin, gen_salt('bf',10))`, `requiere_cambio=true`. Guardar la lista `{nombre, telefono, pin}` en memoria para imprimirla al final. No generar para pendientes ni para `admin`.
9. **Configuración pública**: escribir `js/supabase-config.js` con `EBENEZER_CONFIG` congelado (URL, anon key, moneda, inicio de semana, `ADMIN_COMPAT_HASH` = SHA-256(legacy key) o `''`, `APP_VERSION='3.0.0'`) y la creación de `supabaseClient`; nunca service role, `DATABASE_URL` ni contraseñas. El archivo se escribe de forma atómica (temporal + rename).
10. **Marca de instalación y lock**: `UPDATE app_config SET valor='true' WHERE clave='instalado'` (insertar si falta), `instalado_en = now` (ISO), `app_version`; `instalar.lock.json` con `{version: 1, fecha (ISO), proyecto_ref (subdominio), schema_version (desde app_config), migraciones: [{nombre, checksum}], app_version, node_version}`. Sin secretos ni credenciales. Escritura atómica.
11. **Verificación final**: invocar `select app_capacidades()` y comprobar `modo='seguro'`, `instalado=true`, `schema_version=3`; contar `app_credenciales` creadas; imprimir resumen y la tabla de PIN iniciales (si las hubo), con la indicación de entregarlos de forma privada.

### 12.3 Idempotencia y re-ejecución

- Volver a ejecutar con `--forzar` no duplica migraciones ni PINs (solo crea los que faltan), no duplica el admin (lo enlaza/actualiza) y reescribe la configuración pública y el lock.
- Si un paso falla tras aplicar migraciones, no se escribe lock; una nueva ejecución retoma sin daño.
- El lock no se escribe si falla la verificación final.

---

## 13. Plan de fases, dependencias y riesgos

### 13.1 Orden de construcción (el Programador lo respeta)

1. **Base de pruebas y utilidades puras**: `errores.js`, `ui.js`, `fechas.js` (+ tests de fechas).
2. **Núcleo de reportes y exportación**: `reportes-core.js`, `exportacion.js` (+ tests).
3. **Migraciones**: `001`, `002` (versión 002 de las RPC), `003` (+ validación PGlite si viable).
4. **Capa API y autenticación**: `api.js`, `auth.js`, `supabase-config.js` (formato nuevo), vendor.
5. **Páginas de acceso**: `index.html`, `registro.html` + CSP.
6. **Panel del líder**: `lider.html`, `lider.js`.
7. **Panel administrativo**: `admin.html`, `admin.js`.
8. **Motor de reportes**: `reportes.html`, `reportes.js`, `reportes.css`.
9. **Estilos e impresión**: `styles.css`, `print.css`. (Puede ejecutarse en paralelo con 6–8 una vez definidos los marcados del Diseñador.)
10. **Instalador**: `package.json`, `scripts/instalar.mjs`.
11. **Verificación**: tests, `smoke.mjs`, `scripts/verificar.mjs`, `sql-pglite.mjs`.
12. **Documentación**: README, docs.

Dependencias: 2 depende de 1; 4 depende de 1–3 (contrato); 5–8 dependen de 4; 9 depende de los marcados de 5–8; 10 depende de 3 y de la config de 4; 11 depende de 1–10; 12 depende de todo.

### 13.2 Riesgos técnicos (concretos)

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Aplicar 002 revoca el acceso anon: el frontend viejo (o una pestaña abierta) deja de funcionar | Usuarios sin acceso hasta desplegar el nuevo frontend | Aplicar migraciones y publicar el frontend en la misma ventana; el instalador imprime un aviso; el nuevo frontend detecta el modo al recargar |
| `perfiles.telefono` con duplicados en producción impide crear el índice único en 001 | Migración abortada | Preflight del instalador antes de 001; muestra los duplicados y no modifica nada |
| Datos heredados fuera de los enums, o `perfiles.id`/`reportes_celulas.lider_id` no uuid | CHECK/FK fallan | CHECK NOT VALID (solo nuevas filas); preflight de tipos y aborto claro solo para `perfiles.id`/`lider_id` no uuid. `reportes_celulas.id` entero (`smallint`/`integer`/`bigint`) es válido y no se altera |
| Supabase instala `pgcrypto` en `extensions` y no en `public` | `crypt`/`digest` no encontrados en funciones | `SET search_path = public, extensions, pg_temp` en todas las funciones; verificación en PGlite con ambos esquemas |
| Aislamiento de funciones `security definer` | Escalada si falta `search_path` o grants | search_path fijo, `REVOKE ALL` explícito, sin EXECUTE para internas |
| `auth.users` no existe en pruebas locales | No se puede validar SQL | Stub de `auth.users` y `auth.uid()` en PGlite; en Supabase existe |
| PGlite no soporta alguna característica (p. ej. `auth`/roles o triggers complejos) | Validación SQL parcial | Probar 001–003 con stubs; si algo no es viable, registrar exactamente qué no se pudo validar y revisar manualmente; no declarar validado lo no ejecutado |
| Vendors no disponibles sin red | La app no carga Supabase/Chart | Descargar en la fase de implementación y versionar; verificar tamaño mínimo y que `window.supabase`/`window.Chart` existan; documentar versiones y licencias |
| Regresión de compatibilidad | La app deja de funcionar sin migraciones | API con dos ramas explícitas; probar en ambos modos; nunca llamar a RPC sin `modo === 'seguro'` |
| Volumen de reportes en cliente | Lentitud si crecen mucho | Paginación, una pasada de agregación, debounce; documentar límite práctico (~5000 reportes) y evolución a RPC agregada |
| `crypto.subtle` no disponible en HTTP | Login admin legado imposible | Deshabilitar con mensaje claro; el modo seguro no depende de ello |
| PINs iniciales impresos en consola | Exposición en terminales registradas | Solo se imprimen una vez; `requiere_cambio=true`; el operador debe entregarlos por canal privado; no se escriben en archivos |
| Zona horaria del dispositivo distinta a Caracas | "Hoy" incorrecto en fechas | `hoyCaracas()` con `Intl` y zona fija; fechas siempre `YYYY-MM-DD`; pruebas con ahora inyectado |
| Doble envío / concurrencia | Reportes duplicados | Advisory lock + comprobación en RPC; en compatibilidad solo aviso cliente (documentado) |
| Suspensión con sesión activa | Acceso residual hasta 12 h | Trigger revoca sesiones y cada RPC comprueba perfil activo |

---

## 14. Plan de verificación

Lo ejecuta el Programador y lo revisa el Orquestador; solo se declara lo observado. Los comandos se registran en `.triada/03_programador/VERIFICATION_REPORT.md`.

### 14.1 Sintaxis

```bash
node --check js/errores.js
node --check js/ui.js
node --check js/fechas.js
node --check js/reportes-core.js
node --check js/exportacion.js
node --check js/api.js
node --check js/auth.js
node --check js/lider.js
node --check js/admin.js
node --check js/reportes.js
node --check js/supabase-config.js
node --check scripts/instalar.mjs
node --check scripts/verificar.mjs
node --check tests/smoke.mjs
```
`npm run verificar` automatiza el barrido (todos los `.js` de `js/` y `tests/` + los `.mjs` de `scripts/` y `tests/`), `npm test` y, si Chrome está disponible, `npm run smoke`.

### 14.2 Pruebas unitarias (node:test, sin red)

- `tests/fechas.test.cjs`:
  - `inicioSemana` lunes y domingo para fechas conocidas (incluido domingo→lunes anterior).
  - `resolverPeriodo` semana/mes/año/personalizado; febrero bisiesto y no bisiesto; cambio de año.
  - `periodoAnterior`: 7 días → 7 días; marzo (31 días) → 29/01–28/02 (no bisiesto); año bisiesto.
  - `sumarDias`/`diferenciaDias` a través de cambios de mes/año y sin depender de la zona local (el test se ejecuta con `TZ=UTC` y con `TZ=Asia/Tokyo` si el runner lo permite; si no, se documenta).
  - `validarRango` (desde > hasta, formato inválido, > 3660 días).
  - `hoyCaracas` con una fecha inyectada.
- `tests/reportes-core.test.cjs`:
  - `calcularVariacion`: B>0; B=0/A=0; B=0/A>0 (`nuevo`); A=0/B>0 (−100); signo y redondeo a 1 decimal.
  - KPIs con datos de ejemplo: células, asistentes, promedio (0 sin células), líderes activos, segmentos, ofrenda en centavos.
  - Filtros: red/sector/célula/`__sin_celula__`/líder/categoría/tipo/q con acentos y mayúsculas.
  - Series: 7 días → 7 buckets `dia`; 365 días → 12 buckets `mes`; 3 años → buckets `anio`; alineación por índice con `anterior`; período anterior con menos buckets → null.
  - Desgloses: participación (total 0 → 0), orden, categorías sin datos.
  - `calcularInactivos`: ventana de 30 días, exclusión de perfiles nuevos, `ultimo_reporte` y `dias_sin_reporte`, alcance por red/sector.
  - `disponibilidad` false → KPIs `disponible:false` y valores null; campos ausentes no rompen.
  - `redondearMonto`/`aCentavos`: `0.005 → 0.01`, `1.005 → 1.01` (half-up decimal, no binario), `125.5 → 12550`.
  - `construirInforme` completo con fixture: estructura y claves exactas del contrato.
- `tests/exportacion.test.cjs`:
  - CSV: BOM al inicio, `;`, CRLF, comillas con `;`, `"` duplicadas y saltos de línea; ofrenda `1234,50`; columnas omitidas según disponibilidad.
  - Excel XML: documento bien formado (comprobación de etiquetas XML y escapes `& < > " '`), 6 hojas, nombre de archivo.
- `tests/errores.test.cjs`: mapeo de códigos y de errores PostgREST (`42501`, `EB001`, `PGRST202`), y que `mensajeDe` nunca devuelva el mensaje crudo.

### 14.3 Validación SQL con PGlite (si viable)

`tests/sql-pglite.mjs` (devDependency `@electric-sql/pglite`):
1. Crear roles `anon` y `authenticated` (sin login), esquema `auth` con `users(id uuid primary key)` y `auth.uid()` que devuelva un UUID fijado por variable de sesión/setting, y `search_path` con `extensions` si PGlite lo requiere; instalar `pgcrypto` (PGlite la incluye).
2. Ejecutar 001, 002 y 003 en orden; volver a ejecutar los tres para comprobar idempotencia. Verificar que en una base nueva `reportes_celulas.id` es `bigint` identity y que `app_reporte_crear` devuelve el `id` como número entero (no como cadena UUID); en una base simulada con `reportes_celulas.id integer`/`bigint` preexistente, la migración no cambia el tipo.
3. Insertar fixtures: admin enlazado + líder aprobado + líder pendiente + credenciales con `crypt`.
4. Llamar a las RPC como rol correspondiente: `app_capacidades`; login correcto/incorrecto; 5 fallos → bloqueo; `app_reporte_crear` con `ubicacion` y campos v3; duplicado; `app_reportes_mis`; `app_admin_aprobar_lider` como admin y como anon (NO_AUTORIZADO); suspensión revoca sesiones; `app_es_admin`.
5. Comprobar RLS: `SET ROLE anon` + SELECT a tablas → 0 filas/permiso denegado; `SET ROLE authenticated` sin perfil admin → 0 filas; con perfil admin → filas.
6. Si PGlite no es viable (versión, extensiones, `auth`), el Programador deja constancia de lo que no pudo ejecutarse y revisa el SQL contra PostgreSQL/Supabase; no se presenta como validado.

**Resultado observado por el Planificador (2026-12-23)**: se ejecutó `DB_SCHEMA.sql` completo sobre PGlite 0.6.4 con `pgcrypto`, un esquema `auth` simulado (`auth.users` mínimo y `auth.uid()` leyendo `request.jwt.claim.sub`) y los roles `anon`/`authenticated`: **37/37 comprobaciones OK**. Incluyó: aplicación y re-aplicación idempotente; `app_capacidades` con `schema_version=3`; login con teléfono normalizado; 5 fallos → bloqueo; perfil sin credencial; creación de reporte con `ubicacion` y campos v3; duplicado; fecha futura; total 0; ubicación vacía; token inválido; búsqueda en historial; cambio de PIN (trivial rechazado, sesión actual conservada); `anon` sin lectura de tablas ni EXECUTE de RPC admin; RLS de `authenticated` con y sin perfil admin; GRANT por columnas (no se puede cambiar `auth_user_id`); aprobar con PIN; suspender y revocar sesión; trigger `EB001` de último admin; registro y duplicado; validez de PIN.

**Re-verificación tras la corrección de puerta 1 (ADR-21)**: con la PK de `reportes_celulas` ya entera, la batería anterior volvió a dar **37/37 OK** en base nueva (`id` bigint identity; `app_reporte_crear` devuelve `"id": 1` numérico). Además se simuló una base preexistente con `reportes_celulas.id integer generated by default as identity` y una fila heredada: tras aplicar `DB_SCHEMA.sql` dos veces, el tipo se conservó (`integer`, identity), la fila heredada siguió presente y `app_reporte_crear` insertó y devolvió `{"id": 2, "ok": true}` con `typeof id === "number"`. El script de comprobación fue temporal y no forma parte del repositorio; el Programador debe reproducirlo en `tests/sql-pglite.mjs`. No se probó contra Supabase real ni con datos de producción.

### 14.4 Smoke test en Chrome headless

`tests/smoke.mjs`:
1. Servidor HTTP estático local (Node `http`) sobre la raíz del proyecto, puerto efímero.
2. Localizar Chrome/Edge (`CHROME_PATH` o rutas habituales de Windows/Linux); si no existe, el script termina con aviso «omitido» (no falla) y el informe lo registra.
3. Lanzar `chrome --headless=new --disable-gpu --no-sandbox --virtual-time-budget=8000 --dump-dom <url>` para `index.html` y `registro.html`; comprobar en el DOM volcado: logo, formulario, aviso de modo o de error de conexión, ausencia de `cdn.jsdelivr.net`, y que los scripts vendor cargan (marcador en el DOM, p. ej. `data-app-ready`).
4. Con `--enable-logging=stderr` revisar errores de consola; se aceptan los derivados de no haber red/supabase (p. ej. `Failed to fetch`), no los `ReferenceError`/`TypeError` ni violaciones CSP.
5. `lider.html`, `admin.html` y `reportes.html` sin sesión deben redirigir a `index.html` (se comprueba que el DOM resultante contiene el formulario de acceso).
6. Opcional (si hay red y se permite lectura): ejecutar con la configuración real solo para verificar que `detectarModo` no lanza excepciones; no se hacen escrituras.

### 14.5 Revisión estática de aceptación

- `grep` de `innerHTML` en `js/`: cada uso con datos dinámicos debe pasar por `escaparHtml` o estar justificado (solo marcados constantes).
- `grep` de `onclick=`, `oninput=`, `onchange=`, `style=`, `<style`, `cdn.jsdelivr.net` en HTML/JS: sin resultados.
- `grep` de `localStorage` en `js/`: sin uso para sesiones/credenciales.
- `grep` de `ADMIN_PASS` o de la clave legada en claro: sin resultados.
- Verificación visual/responsive en 360 px y 1280 px, teclado (Tab/Enter/Esc en modales), y `prefers-reduced-motion` (en Chrome DevTools o emulación).
- Revisión de que todos los nombres de campos/estados coinciden con `API_CONTRACT.yaml` y `DB_SCHEMA.sql`.

---

## 15. Decisiones y supuestos (ADR)

| ID | Decisión | Motivo / impacto |
|---|---|---|
| ADR-01 | Doble modo con detección por `app_capacidades()`; solo la ausencia de la función (PGRST202/42883) implica compatibilidad; un error de red no degrada a compatibilidad | Evita que un fallo de red convierta la app en insegura; mantiene retrocompatibilidad |
| ADR-02 | Administración con Supabase Auth (email+contraseña), sesión en `sessionStorage`, perfil enlazado por `perfiles.auth_user_id` | Credencial gestionada por Supabase; sin clave compartida; sin tabla de contraseñas propia |
| ADR-03 | Líderes con teléfono + PIN bcrypt y token aleatorio (hash SHA-256 en `app_sesiones`, 12 h, `sessionStorage`), rate limit 5/15 min | Cumple la decisión acordada; no depende de proveedores de teléfono/SMS |
| ADR-04 | Añadir `perfiles.suspendido_en` en 002 para distinguir `suspendido` de `pendiente` | El booleano `aprobado` solo no permite diferenciar; columna aditiva, no rompe nada |
| ADR-05 | Triggers que mantienen `suspendido_en`, revocan sesiones al suspender y bloquean desactivar/degradar al último admin (SQLSTATE `EB001`) | Integridad aunque la acción llegue por PATCH directo; evita autobloqueo |
| ADR-06 | Aprobar o reactivar un líder exige asignar PIN vía `app_admin_aprobar_lider`; aprobar y alta de credencial son atómicos | Un líder aprobado sin PIN no podría entrar; separar ambos pasos deja estados inválidos |
| ADR-07 | Unicidad de reporte por líder+fecha mediante advisory lock y comprobación en RPC, no con índice único | No se puede garantizar que los datos heredados no tengan duplicados; el índice único podría abortar la migración. En compatibilidad no hay garantía de servidor (documentado) |
| ADR-08 | Período anterior = ventana inmediatamente anterior de igual número de días | Regla explícita del brief; uniforme para todos los períodos; documentado el efecto en meses de 31 días |
| ADR-09 | Series por buckets diarios/mensuales/anuales con corte 62/730 días y emparejamiento por índice con el período anterior | Determinista y testeable; evita ambigüedad de "mes anterior" en rangos personalizados |
| ADR-10 | Inactividad = 30 días sin reportes respecto a `fin`, líderes aprobados con antigüedad > 30 días, sobre todos sus reportes | Ventana fija, explicable y verificable; no depende de filtros de categoría/tipo |
| ADR-11 | Ofrenda en centavos enteros en cliente, `numeric(12,2)` en BD, redondeo half-up, moneda configurable | Evita errores binarios y cumple el rango acordado |
| ADR-12 | Se retira la opción «Todo el historial» del motor; se cubre con rango personalizado (hasta 3660 días) | Permite comparativo contra una ventana anterior de igual duración; el panel admin muestra por defecto el mes en curso |
| ADR-13 | Sin módulo nominal de miembros ni entidad de anfitriones; `anfitrion` es metadato del perfil y `ubicacion` texto del reporte | Acordado (S5); evita ampliar el alcance sin datos de negocio |
| ADR-14 | CSP estricta sin `unsafe-inline`: se eliminan estilos y manejadores inline | Reduce XSS; exige refactor de marcado y listeners |
| ADR-15 | Supabase JS y Chart.js vendorizados con versión fija y licencia; sin CDN | Disponibilidad y cadena de suministro; funciona sin red externa para los estáticos |
| ADR-16 | `sessionStorage` para todas las sesiones; `localStorage` no se usa para credenciales | Reduce persistencia de tokens en equipos compartidos; el código actual usaba `localStorage` |
| ADR-17 | El instalador genera PINs iniciales solo para líderes aprobados y los imprime solo por consola | Evita PINs en archivos; los pendientes reciben PIN al ser aprobados; `requiere_cambio=true` fuerza cambio |
| ADR-18 | No se añade `email` a `perfiles`: el email del admin vive en `auth.users` y se consulta por el instalador | Evita duplicar identidad; el frontend no necesita el email del perfil |
| ADR-19 | En modo seguro, un admin/lider_red no envía reportes sin sesión de líder (PIN); el botón «+ Reportar Célula» del panel admin solo aparece en compatibilidad o si hay sesión de líder | Evita mezclar identidades Auth y líder; en compatibilidad se conserva el comportamiento actual |
| ADR-20 | En compatibilidad, la sesión admin y la del líder caducan a las 12 h en `sessionStorage`; el hash legado se compara con `crypto.subtle` | Mejora básica sin presentarla como seguridad; `localStorage` falsificable se elimina |
| ADR-21 | `reportes_celulas.id` es entero: `bigint generated by default as identity` en instalaciones nuevas y se respeta el tipo entero real (`smallint`/`integer`/`bigint`) en la base existente; nunca uuid ni `gen_random_uuid()`. `app_reporte_crear` declara `v_id bigint` y devuelve el id como número JSON. El instalador exige uuid solo para `perfiles.id` y `reportes_celulas.lider_id` | Corrección factual de la puerta 1: `GET /rest/v1/reportes_celulas?select=id&limit=1` en la base real devuelve `{"id": 4}`. Evita que 001/002/003 o el instalador aborten o rompan la PK existente |

### 15.1 Preguntas abiertas / bloqueos

Ninguno bloqueante. Quedan como pendientes explícitos fuera de alcance (§2.2) y como decisiones futuras: módulo nominal de miembros, entidad de anfitriones, edición/corrección de reportes, RPC de agregación en servidor si el volumen crece, y traslado a hosting propio.

---

## 16. Trazabilidad requisito → módulo → pantalla

| Requisito | Módulos (ver `MODULE_MATRIX.md`) | Pantallas / flujos |
|---|---|---|
| RF-001 | MOD-01, MOD-10 | Todas · F-01 |
| RF-002 | MOD-01, MOD-06 | `index.html`, `lider.html` · F-02 |
| RF-003 | MOD-01, MOD-06 | `index.html`, `admin.html`, `reportes.html` · F-03 |
| RF-004 | MOD-01, MOD-06 | `index.html`, `lider.html`, `admin.html` · F-04 |
| RF-005 | MOD-06, MOD-10 | `registro.html` · F-05 |
| RF-006 | MOD-07, MOD-10 | `lider.html` · F-06 |
| RF-007 | MOD-07, MOD-10 | `lider.html` · F-07 |
| RF-008 | MOD-07, MOD-10 | `lider.html` · F-07 |
| RF-009 | MOD-08, MOD-10 | `admin.html` · F-08 |
| RF-010 | MOD-04, MOD-08, MOD-09 | `admin.html`, `reportes.html` · F-09 |
| RF-011 | MOD-03, MOD-04, MOD-09 | `reportes.html` · F-09 |
| RF-012 | MOD-03, MOD-04, MOD-09 | `reportes.html` · F-09 |
| RF-013 | MOD-05, MOD-09 | `reportes.html`, `admin.html` · F-09 |
| RF-014 | MOD-11 | CLI · F-10 |
| RF-015 | MOD-10 | Migraciones |
| RF-016 | MOD-01, MOD-10 | Todas |
| RF-017 | MOD-13 | Documentación |
| RF-018 | MOD-15 | Todas |

---

## 17. Cierre del Planificador

El Handoff 1 queda listo para revisión del Orquestador. Los cuatro archivos (`SYSTEM_BLUEPRINT.md`, `DB_SCHEMA.sql`, `MODULE_MATRIX.md`, `API_CONTRACT.yaml`) se escribieron en `.triada/01_planificador/`. La puerta de salida se cumple: cada requisito del alcance tiene módulo, pantalla o flujo; cada módulo mapea a archivos, datos y funciones concretas; el contrato y el DDL comparten nombres de tablas, columnas, funciones, parámetros, códigos y enums. No hay marcadores `TODO` en decisiones críticas.

**Corrección de puerta 1 (2026-12-23, ADR-21)**: el `id` de `reportes_celulas` es entero, no uuid, según la consulta del Orquestador a la base real (`{"id": 4}`). Se actualizaron el tipo de la PK en `DB_SCHEMA.sql`, la entidad `reporte` y el retorno de `app_reporte_crear` en `API_CONTRACT.yaml`, el preflight del instalador, el MER y las tablas de este blueprint, y la matriz de módulos/verificación. `perfiles.id` y `reportes_celulas.lider_id` siguen siendo uuid. Esta corrección se registra aquí porque el Planificador solo puede escribir en `.triada/01_planificador/`; el Orquestador debe reflejarla en `.triada/CHANGE_NOTES.md`.

### 17.1 Nota de consistencia (revisión de puerta 2, 2026-12-23)

El Handoff 2 fue aprobado en puerta 2 sin cambios de nombres del contrato. Se resolvieron documentalmente sus cuatro observaciones; no se crea ADR nuevo porque ninguna cambia datos, permisos, RPC ni reglas de negocio:

1. **Conteo de columnas del historial**: CA-006 y F-07 quedan alineados en **10 columnas base** y **13 con `reportes_ampliados`**, con `colspan` dinámico; se eliminó el conteo anterior (que correspondía al detalle del panel admin, no al historial del líder).
2. **Sesión expirada**: se confirma la convención `index.html?sesion=expirada`, leída con `URLSearchParams` y limpiada con `history.replaceState(null, '', location.pathname)` tras mostrar el aviso (F-07 y `ui_events.ebenezer:sesion-expirada` del contrato).
3. **PIN actual incorrecto**: en `app_cambiar_pin`, `CREDENCIALES_INVALIDAS` se muestra contextualmente como «PIN actual incorrecto.»; el catálogo general de `errors` mantiene «Teléfono o PIN incorrectos.» (F-07 y `errors.CREDENCIALES_INVALIDAS.mensajes_contextuales` / `endpoints.app_cambiar_pin`).
4. **Catálogo de líderes y paginación**: el filtro de Líder del motor de reportes incluye perfiles con historia aunque estén pendientes o suspendidos (además de los activos); la paginación de 25 filas se aplica también a la tabla de gestión de líderes (F-08). No es cambio de contrato.
