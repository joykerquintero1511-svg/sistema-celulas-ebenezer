# CODE_MODULES — Red Ebenezer v3 · Índice real de archivos, módulos y comandos

- Handoff 3 (AGENTE 3 PROGRAMADOR) · Fecha: 2026-12-23 (America/Caracas)
- Raíz: `C:\Users\Usuario\OneDrive\Desktop\Sistemas\sistemas-celulas-ebenezer`
- Insumos: `.triada/01_planificador/*` (Handoff 1) y `.triada/02_disenador/*` (Handoff 2)
- Alcance implementado: MOD-01 … MOD-15 de `MODULE_MATRIX.md`. Sin backend propio, sin build step, sin CDN.

---

## 1. Archivos creados / modificados / eliminados

Leyenda: **N** nuevo · **M** modificado · **E** eliminado.

### 1.1 Páginas y estilos

| Archivo | Estado | Contenido |
|---|---|---|
| `index.html` | M | Acceso (SCR-01): login de líder (teléfono; PIN condicional), panel admin plegable (`#admin-toggle` / `#admin-login-box`), `#modo-banner`, `#auth-msg`, `#mode-pill`. CSP por `<meta>`, sin inline, solo `vendor/supabase-js/supabase.min.js` + scripts locales. |
| `registro.html` | M | Solicitud de registro (SCR-02): `#registro-form` (`#reg-nombre`, `#reg-telefono`, `#reg-categoria`), `#registro-nota`, `#auth-msg`, `#modo-banner`. |
| `lider.html` | M | Panel del líder (SCR-03): `#reporte-form` (fecha con `max`, categoría, tipo, `ubicacion` con contador, 5 contadores `.counter-btn`/`.counter-input`, `#total-asistentes`, `#grupo-v3` con visitantes/miembros nuevos/ofrenda, observaciones con contador), `#tabla-mis-reportes` (10 `th` + 3 `th[data-v3]`), `#seccion-pin` (solo modo seguro; se elimina del DOM en compatibilidad), `#pin-banner`, `#modo-banner`. |
| `admin.html` | M | Panel administrativo (SCR-04): `#seccion-lideres` (`#tabla-lideres`/`#tbody-lideres`, toolbar, `#badge-pendientes`, `#paginacion-lideres`), `#seccion-filtros` (`#form-filtros`), `#seccion-resumen`, `#seccion-kpis`, `#seccion-graficos`, `#seccion-alertas`, `#seccion-desglose`, `#seccion-detalle` (`#tabla-admin-reportes`/`#tbody-admin-reportes`, `#buscar-detalle`), 4 `<dialog>` (`#modal-editar-perfil`, `#modal-aprobar`, `#modal-suspender`, `#modal-restablecer-pin`), `#print-informe`, `#toast-region`. |
| `reportes.html` | N | Motor de reportes (SCR-05): `.report-header`, `.report-actions`, `#seccion-controles`, `#filtros-activos`, `#alert-reportes`, `#seccion-kpis` (`#kpi-grid` + `#segmentos`), `#seccion-graficos` (4 canvas + 4 `<details id="datos-*">`), `#seccion-alertas`, `#seccion-tablas` (`#tabla-por-periodo`, `#tabla-por-lider`, `#tabla-por-celula`, `#tabla-por-categoria`, `#tabla-por-tipo`, `#tabla-detalle`, `#paginacion-detalle`), `#print-informe`. |
| `css/styles.css` | M | Tokens de `BRAND_TOKENS.json → css_variables` (paleta base exacta, Segoe UI, radios, sombras, foco, movimiento, capas, colores de gráficos) y todos los componentes: navbar, banner de modo, píldora, page-header, cards, botones (variantes y estados), formularios, contadores, alertas, badges, KPIs, filtros/chips, tablas + tarjetas móviles (`--cards` < 768 px, `--cards-lg` < 1024 px), paginación, estados, skeletons, gráficos, `<dialog>`, toasts, login/registro, foco visible y `prefers-reduced-motion`. |
| `css/reportes.css` | N | Cabecera del informe (`.report-header`, `--compact`), `.report-meta`, `.report-actions`, rejilla de tablas en dos columnas. |
| `css/print.css` | M | Impresión unificada admin + reportes: en pantalla `.print-only{display:none}`; en `@media print` se oculta todo `main.container > *:not(#print-informe)` y se muestra `#print-informe` (membrete con logo, `.print-kpis`, `.print-charts-row`, `.print-table`, `.print-signatures`). |

### 1.2 Módulos JavaScript

| Archivo | Estado | Responsabilidad y API pública |
|---|---|---|
| `js/errores.js` | N | **`EbenezerErrores`**: `MENSAJES` (23 códigos del contrato), `MENSAJES_CONTEXTUALES` (`cambiar_pin`), `mensajeDe`, `mapearError(error, contexto)` (PostgREST 42501/EB001/PGRST202/42883, GoTrue, red, 401/403 → códigos estables; nunca devuelve `error.message`), `esCodigo`. |
| `js/ui.js` | N | **`EbenezerUI`**: `escaparHtml`, `crearElemento`, `vaciar`, `mostrarAlerta`, `ocultarAlerta`, `renderEstado`, `renderSkeletonFilas`, `debounce`, `descargarBlob`, `formatearNumero`, `formatearMoneda`, `fechaLegible`, `fechaHoraCaracas`, `horaCaracas`, `marcarError`, `limpiarError`, `limpiarErrores`, `marcarCargando`, `normalizarTelefono`, `telefonoValido`, `esPinValido`, `prefiereMovimientoReducido`, `revelar`, `animarContador`, `mostrarToast`. Marca `html.js` para el revelado progresivo. |
| `js/fechas.js` | N | **`EbenezerFechas`** (puro): `esFechaISO`, `parseFechaISO`, `formatearFechaISO`, `hoyCaracas`, `sumarDias`, `diferenciaDias`, `diaSemana`, `inicioSemana`, `finSemana`, `finMes`, `resolverPeriodo`, `periodoAnterior`, `etiquetaPeriodo`, `validarRango`, `generarBuckets`, `granularidadParaDuracion`. Aritmética UTC sobre partes Y/M/D; sin `toISOString()` sobre fechas locales. |
| `js/reportes-core.js` | N | **`EbenezerReportes`** (puro): `CATEGORIAS`, `TIPOS`, `SEGMENTOS`, `SIN_CELULA`, `DIAS_INACTIVIDAD`, `normalizarTexto`, `filtrarReportes`, `calcularMetricas`, `calcularKpi`, `calcularVariacion`, `calcularSegmentos`, `agruparPor`, `construirSerieTemporal`, `calcularInactivos`, `redondearMonto`, `aCentavos`, `asistentesDe`, `construirInforme`. Implementa `API_CONTRACT.yaml → informe`. |
| `js/exportacion.js` | N | **`EbenezerExport`**: `generarCSV`, `descargarCSV`, `generarExcelXML`, `descargarExcel`, `nombreArchivo`, `columnasDetalle`, `exportarDetalleCSV`, `exportarInformeExcel`, `hojasInforme`. CSV con BOM, `;`, CRLF y comillas selectivas; Excel SpreadsheetML 2003 con 6 hojas. |
| `js/informe-ui.js` | N | **`EbenezerInformeUI`** (módulo de render compartido entre admin y reportes; ver §5): `pintarKpis`, `columnasDetalle`, `renderDetalle`, `renderPorLider`, `renderPorPeriodo`, `renderPorCelula`, `renderPorCategoriaTipo`, `renderInactivos`, `pintarGraficos`, `pintarTablasAlternativas`, `pintarImpresion`, `imprimirInforme`, `pintarPaginacion`, `pintarTablaSimple`. |
| `js/supabase-config.js` | M | `EBENEZER_CONFIG` congelado (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `MONEDA:'Bs'`, `INICIO_SEMANA:'lunes'`, `ADMIN_COMPAT_HASH` = SHA-256 de la clave legada, `APP_VERSION:'3.0.0'`) y `window.supabaseClient`. La clave legada en claro no aparece en ningún archivo. Lo reescribe el instalador. |
| `js/api.js` | N | **`EbenezerAPI`**: `detectarModo({forzar})`, `getModo`, `getCapacidades`, `loginLider`, `loginAdmin`, `sesionActual([tipoPreferido])`, `cerrarSesion([tipo])`, `registrarLider`, `crearReporte`, `listarMisReportes`, `cambiarPin`, `listarPerfiles`, `actualizarPerfil`, `aprobarLider`, `suspenderLider`, `restablecerPin`, `listarReportes`, `on`, `emitir`, `haySesionGuardada`, `normalizarTelefono`, `telefonoValido`, `CLAVES`. |
| `js/auth.js` | M | **`EbenezerAuth`**: `detectarYAplicar`, `pintarBanner`, `inicializarAcceso`, `inicializarRegistro`, `requerirSesionLider`, `requerirSesionAdmin`, `cerrarSesion`, `configurarBotonSalir`; auto-arranque de `index.html` y `registro.html`; oyente global de `ebenezer:sesion-expirada`. |
| `js/lider.js` | M | **`EbenezerLider`**: `inicializarPanelLider`, `cambiarConteo`, `actualizarTotal`, `validarFormularioReporte`, `guardarReporte`, `cargarMisReportes`, `inicializarCambioPin`, `obtenerEstado`. |
| `js/admin.js` | M | **`EbenezerAdmin`**: `inicializarPanelAdmin`, `cargarPerfiles`, `renderizarPerfiles`, `abrirModalEdicion`, `guardarPerfil`, `abrirModalPin`, `aprobarLider`, `abrirModalSuspension`, `suspenderLider`, `abrirModalRestablecer`, `restablecerPin`, `cargarInformeAdmin`, `renderizarKpisAdmin`, `renderizarGraficosAdmin`, `paginarDetalle`, `exportarCSV`, `exportarExcel`, `imprimirPDF`, `obtenerEstado`. |
| `js/reportes.js` | N | **`EbenezerReportesUI`**: `inicializarReportes`, `leerFiltrosDeURL`, `escribirFiltrosEnURL`, `aplicarFiltros`, `renderizarInforme`, `renderizarKpis`, `renderizarSeries`, `renderizarDesgloses`, `renderizarAlertas`, `renderizarDetalle`, `paginarDetalle`, `exportarCSV`, `exportarExcel`, `imprimirInforme`, `obtenerEstado`. |
| `js/utils.js` | E | Eliminado (su lógica pasa a `fechas.js` / `reportes-core.js` / `lider.js`); ninguna página lo carga. |

### 1.3 SQL, instalador, pruebas, vendor y documentación

| Archivo | Estado | Contenido |
|---|---|---|
| `supabase/migrations/001_esquema_base.sql` | N | Extensión `pgcrypto`, `app_migraciones`, tablas base, `CHECK NOT VALID`, `perfiles_telefono_uidx`, índices de reportes. |
| `supabase/migrations/002_seguridad_sesiones.sql` | N | Seguridad v2 (ver `MIGRATIONS.md`). |
| `supabase/migrations/003_reportes_ampliados.sql` | N | Campos ampliados, `schema_version = 3` y reemplazo de funciones `[002→003]`. |
| `supabase/semilla_demo.sql` | N | Semilla **opcional** de demostración (3 perfiles, 2 credenciales, 8 reportes; idempotente; protegida contra bases con datos reales). |
| `scripts/instalar.mjs` | N | Instalador CLI (ver §4). |
| `scripts/verificar.mjs` | N | `node --check` + unitarias + PGlite + smoke con resumen y código de salida. |
| `tests/fechas.test.cjs` | N | 10 pruebas de `EbenezerFechas`. |
| `tests/reportes-core.test.cjs` | N | 14 pruebas de `EbenezerReportes` (variación, KPIs, filtros, series, desgloses, inactividad, centavos, informe vacío, compatibilidad). |
| `tests/exportacion.test.cjs` | N | 6 pruebas de `EbenezerExport` (CSV, columnas, detalle, Excel XML y well-formedness, nombres, hojas). |
| `tests/errores.test.cjs` | N | 7 pruebas de `EbenezerErrores`. |
| `tests/sql-pglite.mjs` | N | Escenarios A–D sobre PGlite 0.6.4 con `pgcrypto`, stubs de `auth.users`/`auth.uid()` y roles `anon`/`authenticated`. |
| `tests/smoke.mjs` | N | Servidor estático local + Chrome/Edge headless (playwright-core) con Supabase interceptado (modo compatibilidad, modo seguro, reduced-motion y 360 px). |
| `vendor/supabase-js/supabase.min.js` + `LICENSE` | N | supabase-js 2.121.0 (MIT), archivo fijado. |
| `vendor/chart.js/chart.umd.min.js` + `LICENSE.md` | N | Chart.js 4.6.3 (MIT), archivo fijado. |
| `package.json`, `.gitignore` | N | Scripts `test`, `smoke`, `sql`, `verificar`, `instalar`; `pg` (dependencia) y `@electric-sql/pglite` 0.6.4 + `playwright-core` (desarrollo). `.gitignore`: `node_modules/`, `instalar.lock.json`, `.env`. |
| `README.md`, `docs/INSTALACION.md`, `docs/OPERACION.md` | M/N/N | Documentación en español. |
| `img/logo-ebenezer.png` | P | Sin cambios. |

`vendor/` se reorganizó según el plan: se movieron los archivos descargados (`supabase-js-2.121.0.js`, `chart-4.6.3.umd.js` y sus licencias) a `vendor/supabase-js/` y `vendor/chart.js/`; se actualizaron todas las referencias de las páginas.

---

## 2. Orden de `<script>` por página

- `index.html`, `registro.html`: `vendor/supabase-js/supabase.min.js` → `js/supabase-config.js` → `js/errores.js` → `js/ui.js` → `js/fechas.js` → `js/api.js` → `js/auth.js`.
- `lider.html`: igual que arriba + `js/lider.js` (no necesita Chart.js ni reportes-core: `lider.js` calcula totales y centavos localmente).
- `admin.html`: `vendor/supabase-js/supabase.min.js` → `vendor/chart.js/chart.umd.min.js` → `supabase-config.js` → `errores.js` → `ui.js` → `fechas.js` → `reportes-core.js` → `exportacion.js` → `informe-ui.js` → `api.js` → `auth.js` → `admin.js`.
- `reportes.html`: igual que `admin.html` con `js/reportes.js` al final.

## 3. Dónde vive cada operación (trazabilidad API ↔ UI)

| Operación | `api.js` | Modo seguro | Modo compatibilidad | UI que la usa |
|---|---|---|---|---|
| Detectar modo | `detectarModo` | `rpc('app_capacidades')` | PGRST202/42883 → compatibilidad (red ≠ compat) | todas (vía `auth.js`) |
| Login líder | `loginLider` | `rpc('app_login_lider')` + token en `sessionStorage` | GET `perfiles?telefono=eq.&aprobado=eq.true` + sesión 12 h | `index.html` |
| Login admin | `loginAdmin` | `supabaseAuth.auth.signInWithPassword` + GET `perfiles?auth_user_id=eq.<uid>` (cliente autenticado) | SHA-256(clave) vs `ADMIN_COMPAT_HASH` + perfil admin más antiguo | `index.html` |
| Sesión actual | `sesionActual` | `rpc('app_sesion_lider')` / `auth.getSession()` + perfil | relectura del perfil + expiración local | `auth.js`, páginas |
| Logout | `cerrarSesion` | `rpc('app_cerrar_sesion')` + `auth.signOut()` | limpia `sessionStorage` | botón «Salir» |
| Registro | `registrarLider` | `rpc('app_registro_lider')` | pre-consulta de duplicado + INSERT | `registro.html` |
| Crear reporte | `crearReporte` | `rpc('app_reporte_crear')` + token; campos v3 solo si `reportes_ampliados` | pre-consulta duplicado + INSERT con `lider_id` (sin v3) | `lider.html` |
| Mis reportes | `listarMisReportes` | `rpc('app_reportes_mis')` | GET por `lider_id` (20) + búsqueda en cliente | `lider.html` |
| Cambiar PIN | `cambiarPin` | `rpc('app_cambiar_pin')` | no disponible (`RPC_NO_DISPONIBLE`) | `lider.html` (seguro) |
| Listar perfiles / reportes | `listarPerfiles`, `listarReportes` | cliente `supabaseAuth` (JWT, RLS) | `supabaseClient` (anon) | `admin.html`, `reportes.html` |
| Editar metadatos | `actualizarPerfil` | PATCH con cliente autenticado; solo columnas editables | PATCH; guarda equivalente al trigger EB001 al degradar al último admin | `admin.html` D1 |
| Aprobar / suspender | `aprobarLider`, `suspenderLider` | `rpc('app_admin_aprobar_lider')`, `rpc('app_admin_suspender_lider')` | PATCH `aprobado` | `admin.html` D2/D3 |
| Restablecer PIN | `restablecerPin` | `rpc('app_admin_restablecer_pin')` | no disponible | `admin.html` D4 (seguro) |

Eventos emitidos: `ebenezer:modo-detectado`, `ebenezer:sesion-expirada` (`{origen}`), `ebenezer:datos-actualizados` (`{entidad}`), `ebenezer:pin-requiere-cambio` (`{perfil_id}`). Se despachan como `CustomEvent` en `window` y notifican a los oyentes de `EbenezerAPI.on`.

## 4. Instalador (`scripts/instalar.mjs`)

- Flags: `--ayuda`, `--forzar`, `--no-interactivo`; códigos 0/1/2.
- Funciones: `leerArgs`, `verificarEntorno`, `verificarLock`, `recogerConfiguracion`, `validarConfiguracion`, `probarConexion`, `preflightDatos`, `aplicarMigraciones`, `asegurarAdmin` (Admin API + `perfiles`), `generarPinsIniciales`, `contenidoConfigPublica`, `escribirConfigPublica`, `marcarInstalado`, `verificarFinal`, `escribirLock`.
- Escrituras atómicas: `js/supabase-config.js` e `instalar.lock.json` (temporal + rename). Los PIN iniciales se imprimen solo por consola.
- Véase `MIGRATIONS.md` para el detalle de migraciones y `VERIFICATION_REPORT.md` para lo que se ejecutó y lo que no.

## 5. Notas de implementación (sin cambio de contrato)

1. **`js/informe-ui.js`**: módulo adicional (no listado en el árbol del blueprint) para compartir entre `admin.js` y `reportes.js` el render de KPIs, gráficos Chart.js, tablas de desglose, detalle, paginación e impresión. No altera nombres del contrato y evita duplicar fórmulas o marcado.
2. **`sesionActual(tipoPreferido)`** acepta opcionalmente `'lider'` o `'admin'` para que `lider.html` exija sesión de líder y `admin.html`/`reportes.html` sesión de administración; sin argumento conserva el comportamiento del contrato (admin y luego líder). **`cerrarSesion(tipo)`** permite cerrar solo líder o solo administración; sin argumento cierra ambas.
3. **`detectarModo`** devuelve `{modo:'error', capacidades:null, error:{codigo, mensaje}}` cuando falla la red u otro error distinto de PGRST202/42883, para que la UI muestre el banner de error con «Reintentar» sin asumir compatibilidad.
4. **CSV**: la fecha se exporta como `DD/MM/YYYY`, en línea con la regla del contrato para Excel («fechas como texto DD/MM/YYYY»).
5. **Compatibilidad de `lider.js`**: no depende de `reportes-core.js`; el total de asistentes y la conversión de ofrenda a centavos se calculan localmente con la misma regla half-up.
6. **CSP**: se incluye `frame-ancestors 'none'` en el `<meta>` según RNF-004; Chrome registra un aviso (no un error de la app) porque esa directiva solo se aplica por cabecera HTTP. El smoke lo ignora explícitamente y el resto de la CSP no reporta violaciones.
