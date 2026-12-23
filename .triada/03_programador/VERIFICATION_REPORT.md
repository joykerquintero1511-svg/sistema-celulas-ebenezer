# VERIFICATION_REPORT — Red Ebenezer v3 · Resultados observados

- Handoff 3 (AGENTE 3 PROGRAMADOR) · Fecha: 2026-12-23 (America/Caracas)
- Entorno: Windows · Node v26.14.0 · npm 11.21.3 · Google Chrome 159.0.8154.113 (headless) · `pg` 8.23.1 · `@electric-sql/pglite` 0.6.4 · `playwright-core` 1.66.1.
- Regla: aquí solo figuran comandos ejecutados y resultados observados. Lo que no se ejecutó se declara en la sección 3 como **NO EJECUTADO / NO VERIFICADO**.

---

## 1. Resumen

| # | Comprobación | Comando | Resultado observado | Estado |
|---|---|---|---|---|
| 1 | Dependencias | `node "<npm>/bin/npm-cli.js" install --no-audit --no-fund` | `added 16 packages in 5s`; exit 0. | OK |
| 2 | Sintaxis | `node scripts/verificar.mjs` (paso 1: `node --check` de `js/**.js`, `scripts/**.mjs`, `tests/**.{mjs,cjs}`) | `20/20` archivos sin errores de sintaxis. | OK |
| 3 | Pruebas unitarias | `npm test` (= `node --test tests/fechas.test.cjs tests/reportes-core.test.cjs tests/exportacion.test.cjs tests/errores.test.cjs`) | `tests 37 · pass 37 · fail 0` (≈ 0,3 s). | OK |
| 4 | Independencia de zona horaria | `TZ=Asia/Tokyo` y `TZ=UTC` + `node --test tests/fechas.test.cjs tests/reportes-core.test.cjs` | En ambos casos: `pass 24 · fail 0`. | OK |
| 5 | Migraciones + semilla (PostgreSQL en memoria) | `node tests/sql-pglite.mjs` (`npm run sql`) | `[sql-pglite] Resultado: 85/85 comprobaciones OK` (escenarios A–D). | OK |
| 6 | Smoke en Chrome headless | `node tests/smoke.mjs` (`npm run smoke`) | `[smoke] Resultado: 102/102 comprobaciones OK` (compatibilidad, líder seguro, administración segura con Auth simulada, reduced-motion, 360 px). | OK |
| 7 | Verificación integral | `node scripts/verificar.mjs` (`npm run verificar`) | exit 0: sintaxis 20/20 · unitarias 37/37 · PGlite 85/85 · smoke 102/102. | OK |
| 8 | Instalador: ayuda | `node scripts/instalar.mjs --ayuda` | exit 0; 45 líneas de ayuda (flags, variables, pasos y aviso de 002). | OK |
| 9 | Instalador: lock existente | Copia temporal del proyecto fuera del repositorio con `instalar.lock.json` y junction a `node_modules`; `node scripts/instalar.mjs` | exit **2**; mensaje «Ya existe instalar.lock.json … No se modificó nada…»; `js/supabase-config.js` idéntico (mismo hash); `--ayuda` en la copia exit 0. | OK |
| 10 | Instalador: no interactivo sin variables | Copia temporal, `node scripts/instalar.mjs --no-interactivo` sin `EBENEZER_*` | exit **2**; «Modo no interactivo: falta la variable de entorno EBENEZER_SUPABASE_URL…». | OK |
| 11 | Revisión estática | búsquedas en `*.html`, `js/*.js`, `css/*.css` y docs | Ver §2. | OK |
| 12 | Scripts de `package.json` | `npm test`, `npm run sql`, `npm run smoke` (vía `node "<npm>/bin/npm-cli.js"`) | Mismos resultados: 37/37, 85/85 y 102/102. | OK |

No se creó `instalar.lock.json` en el proyecto (comprobado: `Test-Path instalar.lock.json` → `False`). Las pruebas 9 y 10 se ejecutaron en directorios temporales de `%TEMP%`, eliminados al terminar.

## 2. Detalle observado

### 2.1 Sintaxis
- `node --check` sobre los 20 archivos: `js/errores.js`, `js/ui.js`, `js/fechas.js`, `js/reportes-core.js`, `js/exportacion.js`, `js/informe-ui.js`, `js/supabase-config.js`, `js/api.js`, `js/auth.js`, `js/lider.js`, `js/admin.js`, `js/reportes.js`, `scripts/instalar.mjs`, `scripts/verificar.mjs`, `tests/fechas.test.cjs`, `tests/reportes-core.test.cjs`, `tests/exportacion.test.cjs`, `tests/errores.test.cjs`, `tests/sql-pglite.mjs`, `tests/smoke.mjs` → 0 fallos.

### 2.2 Pruebas unitarias (37)
- **fechas (10)**: ISO/parse, sumas y diferencias con bisiestos, `diaSemana`, `inicioSemana`/`finSemana` lunes y domingo, `finMes`/`resolverPeriodo` (semana, mes, año, personalizado), `periodoAnterior` (7 días, marzo 31 días → 29/01–28/02, año bisiesto → 31/12/2022–31/12/2023), `validarRango`, `hoyCaracas` con fecha inyectada (22/12/2026 22:30 Caracas para `2026-12-23T02:30Z`, cambio de año), `generarBuckets` día/mes/año, granularidad 62/730.
- **reportes-core (14)**: `normalizarTexto`; `calcularVariacion` (B>0, 0/0, B=0 y A>0 → `nuevo`, A=0 y B>0 → −100, redondeo 1 decimal, tendencia por signo de delta); `calcularKpi` no disponible; `redondearMonto`/`aCentavos` half-up decimal (`0.005→0.01`, `1.005→1.01`, `2.675→2.68`); `filtrarReportes` (red, sector, célula, `__sin_celula__`, líder, categoría, tipo, `q` con y sin acentos, sin mutar); `calcularMetricas` con y sin campos ampliados; `construirInforme` de semana con KPIs comparativos, segmentos, series diarias, desgloses ordenados, inactividad (L7 con 37 días y L8 sin reportes; L3 reciente excluido), detalle ordenado y enriquecido; filtros (red, sin célula, líder, búsqueda) y alcance de inactivos; compatibilidad (KPIs v3 `disponible:false`, red/sector ignorados, series y detalle en null); informe vacío sin NaN; series de año (12 buckets), rango de 3 años (buckets anuales) y período anterior con menos buckets → `null`; `calcularInactivos` (ventana, antigüedad exacta 30 días, reporte futuro, alcances); `calcularSegmentos`; `agruparPor` (orden y ceros).
- **exportacion (6)**: `generarCSV` (BOM, `;`, CRLF, comillas selectivas, comillas duplicadas, saltos de línea, columnas objeto); `columnasDetalle` (18 completas / 13 sin campos v3; moneda configurable); `exportarDetalleCSV` (ofrenda `1234,50`, fechas `DD/MM/YYYY`, multilínea, columnas omitidas); `generarExcelXML` (inicio XML, 6 hojas, escapes `& < > " '`, números, fechas, sin `&` sin escapar, well-formed, nombre de hoja saneado a ≤ 31); `nombreArchivo`; hojas del Excel (Resumen con actual/anterior/diferencia/variación/tendencia; «No disponible en el esquema actual» sin campos v3).
- **errores (7)**: 23 códigos del contrato con texto; `mensajeDe` sin mensajes crudos; `mapearError` PostgREST (`42501`, `EB001`, `PGRST202`, `42883`), GoTrue (`invalid_credentials`, `email_not_confirmed`, `invalid_grant`, `over_request_rate_limit`), red, 401/403, desconocido; nunca expone `error.message`; códigos estables/objetos `{codigo}` y `campos`; contexto `cambiar_pin` → «PIN actual incorrecto.» sin alterar el catálogo.

### 2.3 SQL con PGlite (85)
Ver `MIGRATIONS.md §4`. Resultado final: **85/85**. Incluye 001–003 sobre base nueva (idempotente), base preexistente con `id integer identity`, base solo 001+002 (versión 2 y `CAMPO_NO_DISPONIBLE`), RLS/GRANT/REVOKE, RPC de líder y de administración, triggers, rate limit, cambio de PIN, semilla demo idempotente y protegida.

### 2.4 Smoke en Chrome headless (102)
`tests/smoke.mjs` levanta un servidor HTTP local (puerto efímero) y **intercepta todas las peticiones a `*.supabase.co`** con respuestas simuladas; no se realizó ninguna petición a la base real. Comprobaciones observadas:

- **Compatibilidad**: `index.html` muestra el banner literal de compatibilidad, oculta PIN y correo admin, píldora «Modo compatibilidad», sin CDN, logo cargado, label «Clave de administración», panel admin plegable con `aria-expanded`; login de líder con teléfono → `lider.html`, historial con 10 columnas y ubicación visible, `#seccion-pin` ausente, campos v3 ocultos con nota, fecha por defecto = hoy Caracas y `max` = hoy, categoría preseleccionada, contadores y total (`aria-live`), envío exitoso (INSERT simulado) con contadores a 0 y ubicación conservada, validación cliente con foco en el primer inválido; registro → `index.html?registrado=1`, alerta de éxito y URL limpia; `lider.html`, `admin.html` y `reportes.html` sin sesión redirigen a `index.html`.
- **Admin (compat, sesión local sembrada)**: 5 líderes, badge «1 pendiente», badges de estado y rol, «Restablecer PIN» deshabilitado con leyenda, sin acciones de estado para el perfil admin propio, `#btn-reportar` visible, KPIs con valor y campos v3 «No disponible», red/sector deshabilitados con «Requiere migración 003», detalle con 13 columnas, exportaciones habilitadas, enlace a `reportes.html` con filtros, apertura/cierre del diálogo de edición con foco inicial, diálogo «Aprobar acceso» sin PIN y toast «Acceso aprobado.», descarga real de `ebenezer_informe_mes_<inicio>_<fin>.csv` + alerta, búsqueda de líderes y «Limpiar», Chart.js creado (`Chart.getChart(#grafico-serie)`).
- **Reportes (compat)**: cabecera con período y «Generado el…», aviso de campos no disponibles, KPIs v3 «No disponible», KPIs de células (2) y asistentes (16) tras la animación, tabla por líder con 6 columnas, detalle con 13 columnas y 2 filas, inactividad renderizada, rango invertido marca `#hasta-error` y no recalcula, rango válido actualiza URL y anuncia «Informe actualizado.», tabla por período con 7 buckets diarios, chips de filtros activos, «Limpiar» restablece, descarga real de `ebenezer_informe_mes_*.xls`.
- **Seguro (RPC simuladas)**: `#grupo-pin` visible sin banner, píldora «Modo seguro», panel admin con correo y contraseña; PIN incorrecto → «Teléfono o PIN incorrectos.» + «Intentos restantes: 4»; login correcto → `lider.html?pin=1`; banner de PIN y `#seccion-pin` visibles; campos v3 visibles e historial con 13 columnas; ofrenda «Bs 125,50»; envío por `app_reporte_crear` simulado con éxito; PIN nuevo trivial rechazado en cliente; cambio de PIN exitoso oculta el banner y limpia `?pin=1`.
- **Administración segura (sesión de Supabase Auth simulada con JWT sin firma real y tablas/RPC simuladas)**: resolución del perfil admin por `auth_user_id`, píldora «Modo seguro · v3.0.0»; aviso de campos oculto y red/sector habilitados; «Restablecer PIN» habilitado; `#btn-reportar` oculto sin sesión de líder (ADR-19); KPIs con campos ampliados (ofrenda «Bs 175,75», visitantes 3, miembros nuevos 1); detalle con 18 columnas; consolidado por líder con 11 columnas; diálogo de edición con Red/Sector/Anfitrión visibles y guardado con toast «Perfil actualizado.»; «Aprobar líder» con PIN (PIN `1234` rechazado bajo el campo y diálogo abierto; PIN válido → toast «Líder aprobado. Ya puede acceder con su PIN.»); «Restablecer PIN» con foco inicial y toast «PIN restablecido. Las sesiones del líder se cerraron.»; «Suspender líder» con texto literal, foco inicial en Cancelar y toast «Líder suspendido. Sus sesiones activas se cerraron.»; en `reportes.html` (misma sesión): KPIs v3 con valor, aviso oculto, red/sector habilitados, detalle de 18 columnas, tabla por período con ofrenda y descarga CSV.
- **Reduced motion y 360 px**: `matchMedia('(prefers-reduced-motion: reduce)')` verdadero y KPIs con valor final inmediato (2); `scrollWidth (360) ≤ innerWidth (360)`; la tabla de líderes se presenta como tarjetas (`display:block`).
- **Consola**: 0 errores no controlados en todas las páginas (se ignora solo el aviso esperado de `frame-ancestors` en `<meta>`; ver `CODE_MODULES.md §5.6`).

### 2.5 Revisión estática (grep)
- `cdn.jsdelivr`, `cdnjs`, `unpkg` en `*.html`, `js/*.js`, `css/*.css`: **sin resultados**.
- `onclick=`, `oninput=`, `onchange=`, `onsubmit=`, `onkeydown=`, `onload=`, `onerror=`, `<style`, `style="` en `*.html`: **sin resultados**.
- `innerHTML` en `js/*.js`: solo aparece en comentarios y en la lista de atributos prohibidos de `crearElemento` (`ui.js`); no se asigna `innerHTML` en ningún punto.
- `localStorage` en `js/*.js` y `*.html`: **sin resultados**.
- «Maybel» en HTML/JS/CSS/docs: **sin resultados**.
- Clave administrativa legada en claro (`ebenezer2026`) en HTML/JS/MJS/CJS/MD/SQL/JSON/YAML del proyecto (excluyendo `node_modules`, `vendor`, `.git`): **sin resultados**.
- `ADMIN_PASS` en HTML/JS: **sin resultados**.
- `js/utils.js`: eliminado (`Test-Path` → `False`); ninguna página lo referencia.
- `instalar.lock.json`: no existe en el proyecto.

### 2.6 Instalador (lo ejecutado)
- `--ayuda`: exit 0.
- Lock existente (copia temporal): exit 2 sin modificar la configuración.
- `--no-interactivo` sin variables (copia temporal): exit 2 con el mensaje de la variable faltante.
- `verificarEntorno` (Node, migraciones presentes, config escribible, `pg` importable) se ejecutó en los tres casos anteriores (sin lock, el flujo llegó hasta la recogida de configuración).

## 3. No ejecutado / no verificado

| Ítem | Motivo | Qué queda pendiente |
|---|---|---|
| Instalador contra Supabase real (aplicar 001–003, Admin API de Auth, PINs iniciales, `app_config.instalado`, verificación final, lock) | Prohibido en esta iteración: no hay credenciales de propietario y no debe tocarse la base real. | Validar en un proyecto Supabase de pruebas antes de producción; revisar `docs/INSTALACION.md`. |
| Login de administración con Supabase Auth real (correo + contraseña, `auth_user_id`) | Requiere proyecto real. | La UI de administración en modo seguro se probó con una sesión de Auth simulada (B2) y las RPC de líder se simularon; el inicio de sesión real contra `/auth/v1/token` de Supabase no se ejecutó. |
| Login de administración en compatibilidad con la clave legada real | La clave en claro no existe en el repositorio (solo su hash). | El camino `SHA-256(clave) === ADMIN_COMPAT_HASH` no se ejecutó de extremo a extremo; el panel admin en compat se probó sembrando la sesión local y la UI. |
| Pruebas PGlite como sustituto de Supabase | PGlite usa stubs de `auth.users`, `auth.uid()` (lee `request.jwt.claim.sub`) y roles; `pgcrypto` se cargó desde el paquete contrib (esquema `public`). | En Supabase, `pgcrypto` puede estar en `extensions`; las funciones incluyen `extensions` en `search_path`, pero no se probó allí. |
| Impresión/PDF real (`window.print()`), membrete y firmas en papel | No verificable en headless. | Revisar la vista previa de impresión en Chrome/Edge (A4) antes de publicar. |
| Revisión visual humana y con lector de pantalla en 320/360/768/1024/1280 | Solo se automatizaron 1280 px y 360 px en Chrome headless. | Revisar manualmente en dispositivos/zoom; el diseño sigue los tokens de Handoff 2. |
| Instalador en modo interactivo por consola (preguntas y contraseñas ocultas) | La sesión de ejecución no es TTY. | Probar `npm run instalar` en una terminal interactiva. |
| `npm run instalar` real creando `js/supabase-config.js` | No se ejecutó la instalación completa. | El contenido generado por `contenidoConfigPublica()` replica el archivo actual; verificarlo en el primer despliegue. |
| Pruebas de concurrencia real del advisory lock (dos transacciones simultáneas) | PGlite es monohilo en estas pruebas. | El uso de `pg_advisory_xact_lock(hashtextextended(...))` está en la RPC validada; la concurrencia real queda para el proyecto de pruebas. |

## 4. Limitaciones conocidas de la entrega

- El modo compatibilidad no ofrece garantías de seguridad (por diseño); en compatibilidad la unicidad de reporte por líder y fecha solo se comprueba en el cliente.
- El motor de reportes filtra y agrega en el cliente; el límite práctico recomendado es de unos pocos miles de reportes.
- La CSP con `frame-ancestors 'none'` en `<meta>` genera un aviso de Chrome (la directiva solo aplica por cabecera HTTP); no es una violación de la política ni un error de la aplicación.
- `tests/smoke.mjs` requiere `playwright-core` y Chrome/Edge; si faltan, termina como «OMITIDO» con código 0 (no falla).
