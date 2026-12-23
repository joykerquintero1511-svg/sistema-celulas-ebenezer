# SCREEN_MAP — Red Ebenezer · Sistema de Control de Células (v3)

- Handoff 2 (AGENTE 2 DISEÑADOR) · Fecha: 2026-12-23 (America/Caracas)
- Insumos: `BRAND_TOKENS.json` y `COMPONENT_SPECS.md` (mismo directorio) + Handoff 1 (`SYSTEM_BLUEPRINT.md` §4, §5, §7, §9, §10, §11; `MODULE_MATRIX.md`; `API_CONTRACT.yaml`).
- Contenido: mapa de las 5 pantallas del alcance, layout global, navegación por rol, visibilidad por modo/capacidades, wireframes, campos y acciones con IDs y claves **exactas** del Handoff 1.
- No se añaden pantallas ni módulos fuera de alcance. No hay pantalla de configuración ni de instalación (el instalador es CLI, MOD-11).

---

## 0. Resumen de pantallas

| Pantalla | Archivo | Módulo | Roles que acceden | Requisitos | Flujos |
|---|---|---|---|---|---|
| **SCR-01** Acceso | `index.html` | MOD-06 | Anónimo (si ya hay sesión válida, redirige) | RF-001, RF-002, RF-003, RF-004, RF-018; RNF-003…007 | F-01, F-02, F-03, F-04 |
| **SCR-02** Solicitud de registro | `registro.html` | MOD-06 | Anónimo | RF-005, RF-001, RF-018; RNF-003…007 | F-01, F-05 |
| **SCR-03** Panel del líder | `lider.html` | MOD-07 | `lider_celula` (y `admin`/`lider_red` con perfil propio en compatibilidad, o con sesión de líder en modo seguro) | RF-006, RF-007, RF-008, RF-018; RNF-003…007 | F-01, F-06, F-07 |
| **SCR-04** Panel administrativo | `admin.html` | MOD-08 | `admin`, `lider_red` | RF-009, RF-010, RF-013, RF-018; RNF-003…008 | F-01, F-03, F-04, F-08, F-09 |
| **SCR-05** Motor de reportes | `reportes.html` | MOD-09 | `admin`, `lider_red` | RF-010, RF-011, RF-012, RF-013, RF-018; RNF-003…008 | F-01, F-03, F-04, F-09 |

**Superposiciones (diálogos) de SCR-04**, especificadas en §5.11:

| id | Nombre | Recurso |
|---|---|---|
| SCR-04-D1 | Editar perfil | `#modal-editar-perfil` |
| SCR-04-D2 | Aprobar / reactivar líder (asignar PIN) | `#modal-aprobar` |
| SCR-04-D3 | Suspender líder (confirmación) | `#modal-suspender` |
| SCR-04-D4 | Restablecer PIN | `#modal-restablecer-pin` |

No existen otras rutas de aplicación. Los estados «sin permiso», «sesión expirada», «error de carga» y «modo compatibilidad» se resuelven dentro de estas pantallas o con redirección a `index.html` (ver `UI_STATES.md`).

---

## 1. Layout global, navegación y reglas compartidas

### 1.1 Shell común

- **Páginas internas** (`lider.html`, `admin.html`, `reportes.html`): `<body>` → `.skip-link` → `<header class="navbar">` → `<main id="contenido" class="container" tabindex="-1">` → `.app-footer.no-print`. La navbar es sticky (64 px en escritorio) y usa los componentes de `COMPONENT_SPECS.md` §1.2.
- **Páginas de acceso** (`index.html`, `registro.html`): `<body class="auth-body">` → `.skip-link` → `<main id="contenido" class="login-container">` → `.login-card` (máx. 420 px) → pie `.auth-footer` con `.mode-pill`. No llevan navbar. El fondo es `radial-gradient(circle at top, var(--stone-glow) 0%, var(--stone-dark) 80%)`.
- **Título de página** (`<title>`):
  - `index.html`: «Acceso | Red Ebenezer - Iglesia de Dios en Casa»
  - `registro.html`: «Registro de Líder | Red Ebenezer - Iglesia de Dios en Casa»
  - `lider.html`: «Panel Líder Celular | Red Ebenezer»
  - `admin.html`: «Administración | Red Ebenezer - Iglesia de Dios en Casa»
  - `reportes.html`: «Reporte de Células — Red Ebenezer»
  - Durante la impresión el título cambia temporalmente a `Reports_Red_Ebenezer_<inicio>_<fin>` y se restaura en `afterprint`.
- **No hay breadcrumb separado**: la navbar marca la sección activa con `aria-current="page"` y el `h1` de la página indica la ubicación. En `admin.html` y `reportes.html` los enlaces «Panel» y «Reportes» de la navbar son la navegación principal.
- **Logo y versículo** aparecen en `index.html`, `registro.html` (logo + versículo), en el bloque de impresión de `admin.html` y `reportes.html`, y en la cabecera del informe de `reportes.html`. El logo `img/logo-ebenezer.png` se usa sin alterar (1000×490).
- **Textos de marca**: «Mayvel Mora y Vanessa de Mora» en la cabecera/impresión (nunca «Maybel»).

### 1.2 Mapa de navegación

```
                         ┌──────────────────────────────┐
                         │   SCR-01 index.html (acceso) │◀──────────────┐
                         └───────┬──────────────┬───────┘               │
              líder (tel + PIN)  │              │  admin (email+clave /  │
              F-02 / F-04        │              │  email+contraseña)     │
                                 ▼              ▼  F-03 / F-04          │
                    ┌──────────────────┐   ┌──────────────────────┐     │
                    │ SCR-03 lider.html│   │ SCR-04 admin.html    │     │
                    │ (reporte,hist.,  │   │ (líderes + resumen)  │     │
                    │  cambio de PIN)  │   └──────┬────────┬──────┘     │
                    └────────▲─────────┘          │        │            │
                             │  + Reportar Célula │        │ «Panel» /  │
                             │  (solo compat o    │        │ «Reportes» │
                             │  sesión de líder)  │        ▼            │
                             │                    │  ┌──────────────────────┐
                             └────────────────────┘  │ SCR-05 reportes.html │
                                                     └──────────────────────┘
   SCR-02 registro.html ──(solicitud enviada, F-05)──▶ index.html?registrado=1

   Salir (navbar)  ──▶ index.html           Sesión expirada ──▶ index.html?sesion=expirada
   «Ver informe completo» (admin) ──▶ reportes.html?<filtros actuales>
```

- **Salir**: `EbenezerAuth.cerrarSesion()` revoca el token (modo seguro) o limpia `sessionStorage` (compatibilidad) y redirige a `index.html`.
- **Sesión expirada** (evento `ebenezer:sesion-expirada`): limpia `sessionStorage`, muestra el aviso y redirige a `index.html?sesion=expirada`.
- **Regreso**: `reportes.html` tiene enlace «Panel» (`admin.html`) en la navbar; `admin.html` tiene «Reportes» (`reportes.html`) y «Ver informe completo» (`#btn-ver-informe`) con los filtros actuales.
- **`+ Reportar Célula`** (`#btn-reportar`, navbar de `admin.html`): visible solo si `modo = compatibilidad` **o** existe sesión de líder válida (ADR-19). En modo seguro sin sesión de líder no se renderiza. Enlaza a `lider.html`.
- **login/registro**: `index.html` enlaza a `registro.html` («Regístrate aquí»); `registro.html` enlaza a `index.html` («Inicia sesión aquí»).

### 1.3 Menú por rol y por pantalla

| Pantalla | Anónimo | `lider_celula` | `admin` / `lider_red` |
|---|---|---|---|
| `index.html` | Formulario de líder + bloque admin plegable | Redirige a `lider.html` si la sesión es válida | Redirige a `admin.html` si la sesión admin es válida |
| `registro.html` | Formulario de solicitud | Redirige a `lider.html` (sesión de líder) | Redirige a `admin.html` (sesión admin) |
| `lider.html` | Redirige a `index.html` | Acceso completo: reporte, historial, cambio de PIN (seguro) | Solo con sesión de líder (seguro) o sesión local con perfil (compat); si no, redirige a `index.html` |
| `admin.html` | Redirige a `index.html` | Sin permiso → redirige a `index.html` (no se muestra la pantalla) | Acceso completo |
| `reportes.html` | Redirige a `index.html` | Sin permiso → redirige a `index.html` | Acceso completo |

- `admin` y `lider_red` son equivalentes a efectos de permisos (`app_es_admin()`).
- La UI **oculta** lo que el rol no puede usar, pero la autorización real es RLS/GRANT/RPC (regla de oro del blueprint §5.2). Si un rol no autorizado llega a una vista, se muestra `.state--forbidden` con «No tienes autorización para esta acción.» como defensa en profundidad (ver `UI_STATES.md`).

### 1.4 Visibilidad por modo y capacidades

| Elemento | `modo = compatibilidad` | `modo = seguro`, `reportes_ampliados = false` | `modo = seguro`, `reportes_ampliados = true` |
|---|---|---|---|
| `#modo-banner` | Visible, texto de aviso de compatibilidad | Oculto | Oculto |
| Login de líder: `#grupo-pin` | Oculto (`hidden`), ayuda «En modo compatibilidad solo necesitas tu teléfono.» | Visible | Visible |
| Login admin: `#grupo-admin-email` | Oculto; `#admin-password` con etiqueta «Clave de administración» | Visible; etiqueta «Contraseña» | Visible; etiqueta «Contraseña» |
| `#seccion-pin` (líder) | Oculto | Visible | Visible |
| Campos v3 del reporte (`#grupo-v3`, fila `visitantes`, `miembros_nuevos`, `ofrenda`) | Ocultos; no se envían | Ocultos (no existen en el esquema) | Visibles y opcionales |
| Columnas v3 del historial del líder | Ocultas | Ocultas | Visibles (Visitantes, Miembros nuevos, Ofrenda) |
| Filtros `red`, `sector` (informe) y `lider-red`, `lider-sector` (gestión de líderes) | Deshabilitados con leyenda «Requiere migración 003» | Deshabilitados con leyenda «Requiere migración 003» (esquema 002) | Activos con opciones del catálogo |
| Edición de `red`, `sector`, `anfitrion` en `#modal-editar-perfil` | Campos ocultos | Campos ocultos | Campos visibles |
| Modal `#modal-aprobar` | Sin PIN: solo confirmación «Aprobar acceso» | Con PIN + confirmación | Con PIN + confirmación |
| Botón «Restablecer PIN» en la tabla de líderes | Deshabilitado con leyenda «Requiere modo seguro (migraciones aplicadas)» | Habilitado | Habilitado |
| `#btn-reportar` (navbar admin) | Visible | Visible solo con sesión de líder (ADR-19) | Visible solo con sesión de líder (ADR-19) |
| KPIs `visitantes`, `miembros_nuevos`, `ofrenda` | «No disponible en el esquema actual» | «No disponible en el esquema actual» | Valores con comparativo |
| Columnas `red`, `sector`, `visitantes`, `miembros_nuevos`, `ofrenda` en tablas de informe | Omitidas | Omitidas | Presentes |
| `#aviso-campos` (`.alert--warning`) | Visible: «Los campos ampliados no están disponibles en el esquema actual.» | Visible | Oculto |
| Exportaciones CSV/Excel | Sin columnas v3 | Sin columnas v3 | Con columnas v3 |
| `.mode-pill` | «Modo compatibilidad · v3.0.0» | «Modo seguro · v3.0.0» | «Modo seguro · v3.0.0» |

- Mientras `detectarModo()` está en curso, los formularios y botones que dependen del modo están deshabilitados y se muestra un skeleton de una línea en `#modo-banner`; si la detección falla por red, `#modo-banner.mode-banner--error` muestra el error con «Reintentar» y las acciones siguen deshabilitadas.
- `capacidades.inicio_semana` (seguro) o `EBENEZER_CONFIG.INICIO_SEMANA` (compat) fijan el valor inicial de `#inicio_semana`; `capacidades.moneda` o `EBENEZER_CONFIG.MONEDA` fijan el símbolo mostrado en ofrendas.

### 1.5 Controles de informe compartidos (`admin.html` y `reportes.html`)

Los mismos `id`, `name`, etiquetas y opciones se usan en ambas pantallas; el controlador construye el mismo objeto `filtros` y llama a `EbenezerReportes.construirInforme`.

| Control | `id` / `name` | Tipo | Etiqueta | Opciones / formato | Valor por defecto | Notas |
|---|---|---|---|---|---|---|
| Período | `periodo` | `select` | «Período» | `semana` «Semanal» · `mes` «Mensual» · `anio` «Anual» · `personalizado` «Rango personalizado» | `mes` (admin); URL válida o `mes` (reportes) | Enum `periodo`; no existe la opción «Todo el historial» (ADR-12) |
| Fecha de referencia | `fecha_referencia` | `date` | «Fecha de referencia» | `YYYY-MM-DD` | `hoyCaracas()` | Oculto y deshabilitado en `personalizado`; se usa para semana/mes/año |
| Desde | `desde` | `date` | «Desde» | `YYYY-MM-DD` | Primer día del mes de `fecha_referencia` al pasar a personalizado | Visible solo en `personalizado`; `desde ≤ hasta`; rango ≤ 3660 días |
| Hasta | `hasta` | `date` | «Hasta» | `YYYY-MM-DD` | `fecha_referencia` (o `hoyCaracas()` si la referencia es futura) | Visible solo en `personalizado`; mismas reglas que `desde` |
| Inicio de semana | `inicio_semana` | `select` | «Inicio de semana» | `lunes` «Lunes» · `domingo` «Domingo» | `capacidades.inicio_semana` o `EBENEZER_CONFIG.INICIO_SEMANA` (fallback `lunes`) | Aplica a `periodo = semana` y al período anterior |
| Red | `red` | `select` | «Red» | Opción vacía «Todas las redes» + valores distintos de `perfiles.red` | `""` | Deshabilitado si `!red_sector`; ayuda «Requiere migración 003»; `aria-describedby` |
| Sector | `sector` | `select` | «Sector» | Opción vacía «Todos los sectores» + valores distintos de `perfiles.sector` | `""` | Igual que `red` |
| Célula | `celula` | `select` | «Célula» | Opción vacía «Todas las células» + `nombre_celula` distintos ordenados + `__sin_celula__` «Sin célula» | `""` | El valor especial es el del contrato (`informe.filtros.celula`) |
| Líder | `lider_id` | `select` | «Líder» | Opción vacía «Todos los líderes» + perfiles con `rol = lider_celula` y cualquier perfil presente en reportes; texto «Nombre · Célula» y sufijo «(Pendiente)»/«(Suspendido)» si no está activo | `""` | Un líder inactivo o suspendido con historia debe poder filtrarse |
| Categoría | `categoria` | `select` | «Categoría» | Opción vacía «Todas las categorías» + `Adultos`, `Jóvenes`, `Niños` | `""` | Enum `categoria_celula` |
| Tipo de célula | `tipo` | `select` | «Tipo de célula» | Opción vacía «Todos los tipos» + `Oración`, `Crecimiento`, `Discipulado` | `""` | Enum `tipo_celula` |
| Búsqueda | `q` | `search` | «Búsqueda» | Texto libre; placeholder «Buscar por líder, célula, ubicación u observación» | `""` | Debounce 250 ms; se normalizan acentos y mayúsculas en el motor |
| Aplicar/Actualizar | `btn-aplicar` | `submit` | — | Texto «Aplicar/Actualizar» | — | Botón primario del formulario `#form-filtros`; recalcula y actualiza la URL (reportes) o el estado (admin) |
| Limpiar | `btn-limpiar` | `button` | — | Texto «Limpiar» | — | Restablece los valores por defecto y recalcula; no limpia los filtros de gestión de líderes |

- Cada control tiene `<label for="…">` asociado (visible). El botón «Limpiar» es `type="button"`.
- Los cambios en `periodo`, `fecha_referencia`, `desde`, `hasta`, `inicio_semana`, `red`, `sector`, `celula`, `lider_id`, `categoria`, `tipo` recalculan el informe; `q` lo hace tras 250 ms de inactividad. «Aplicar/Actualizar» fuerza el recálculo (útil tras un error o para confirmar con teclado).
- Errores de rango personalizado: se muestran en `.form-error` bajo `#desde` / `#hasta` (`#desde-error`, `#hasta-error`) y no se recalcula el informe; el foco va al primer campo inválido. Mensajes en `UI_STATES.md` §2.
- Si un valor seleccionado ya no existe en el catálogo tras recargar, se restablece a `""` y se recalcula.
- **Chips**: `#filtros-activos` (`.filter-chips`) resume los filtros distintos de los valores por defecto, con botón `.filter-chip__remove` por chip (`aria-label="Quitar filtro …"`).
- Los filtros de `reportes.html` se leen de la URL y se escriben con `history.replaceState` tras aplicar: `periodo`, `ref` (fecha de referencia), `inicio_semana`, `red`, `sector`, `celula`, `lider_id`, `categoria`, `tipo`, `q`, `desde`, `hasta`. Todo valor se valida contra enums/fechas; lo inválido se ignora y se usa el valor por defecto (nunca se inyecta en el DOM).

### 1.6 Convenciones de IDs

- Campos de formulario: `id` = `name` = nombre del campo del contrato cuando existe (`fecha_reunion`, `categoria_celula`, `tipo_celula`, `ubicacion`, `hombres`, `mujeres`, `jovenes`, `jovencitas`, `ninos`, `observaciones`, `visitantes`, `miembros_nuevos`, `ofrenda`, `telefono`, `pin`, `red`, `sector`, `periodo`, `q`…). Los campos con prefijo (`reg-`, `edit-`, `aprobar-`, `restablecer-`, `pin-`) son los indicados en cada pantalla.
- Tablas: `id="tabla-<nombre>"` y cuerpo `id="tbody-<nombre>"` (ver `COMPONENT_SPECS.md` §8.1).
- Alertas: `#auth-msg` (acceso/registro), `#alert-box` (líder), `#alert-admin` y `#alert-reportes` (admin), `#modal-*-alerta` (diálogos).
- Botones con acción: `data-accion="…"` y `data-id="<uuid>"` en acciones de fila; los IDs fijos se listan en cada pantalla.
- Los IDs no se duplican dentro de una página. Las páginas comparten los IDs de los controles de informe y de los gráficos porque son documentos distintos.

---

## 2. SCR-01 — Acceso (`index.html`)

### 2.1 Ficha

| Campo | Valor |
|---|---|
| ID / nombre | SCR-01 · Acceso |
| Ruta | `index.html` (query: `registrado=1`, `sesion=expirada`) |
| Módulo | MOD-06 (`index.html`, `js/auth.js`) |
| Roles | Anónimo. Con sesión válida redirige: líder → `lider.html` (`?pin=1` si `requiere_cambio`); admin → `admin.html` |
| Requisitos | RF-001, RF-002, RF-003, RF-004, RF-018; RNF-003, RNF-004, RNF-005, RNF-006, RNF-007; CA-001, CA-002, CA-003, CA-015 |
| Datos | `modo` y `capacidades` (`app_capacidades()`), resultado de `loginLider` / `loginAdmin`. No lista datos de negocio |
| Llamadas | `EbenezerAPI.detectarModo()`, `loginLider(telefono, pin)`, `loginAdmin({email, password})` o `loginAdmin({clave})`, `sesionActual()` |

### 2.2 Wireframe (móvil y escritorio; tarjeta única de 420 px)

```
┌────────────────────────────────────────────┐   fondo: piedra + halo bronce
│              [logo-ebenezer.png]           │   logo 140 px (120 en móvil)
│    “Hasta aquí nos ha ayudado Dios”        │   --bronze, itálica
│               — 1 Samuel 7:12              │
│              Reporte de Células            │   h1
│                                            │
│  [ modo-banner (solo compatibilidad/error) ]│
│  [ auth-msg (alerta) ]                     │
│                                            │
│  Acceso de líderes                         │   .form-title
│  Número de teléfono                        │
│  [ Ej.: 0412-1234567                     ] │   #telefono
│  PIN                    (solo modo seguro) │
│  [ ••••                                  ] │   #pin (grupo oculto en compat)
│  [        Ingresar al Sistema           ]  │   #btn-login
│  ¿Tienes una célula y aún no tienes        │
│  cuenta?  Regístrate aquí                  │   enlace a registro.html
│  ────────────────────────────────────────  │   .auth-divider
│  [        Acceso al Panel Administrativo ▾ ]│  #admin-toggle
│  ┌ #admin-login-box (plegable, hidden) ───┐ │
│  │ Correo electrónico        (seguro)     │ │  #admin-email
│  │ [                                   ]  │ │
│  │ Contraseña / Clave de administración   │ │  #admin-password
│  │ [                                   ]  │ │
│  │ [      Entrar al Panel Admin        ]  │ │  #btn-admin-login
│  └────────────────────────────────────────┘ │
│              · Modo seguro ·               │   #mode-pill
└────────────────────────────────────────────┘
```

### 2.3 Secciones y elementos

| Orden | Elemento | id | Notas |
|---|---|---|---|
| 1 | Saltar al contenido | `.skip-link` | `href="#contenido"` |
| 2 | Contenedor de acceso | `.login-container` (`main#contenido`) | `min-height: 100dvh`, centrado |
| 3 | Tarjeta | `.login-card` | Fondo `--stone-card`, borde `--stone-line`, radio `--radius-2xl`, sombra `--shadow-lg`, padding `2rem` (`1.25rem` en móvil) |
| 4 | Cabecera | `.login-header` | Logo, `.verse`, `<h1>Reporte de Células</h1>` |
| 5 | Banner de modo | `#modo-banner` | `.mode-banner`; oculto en seguro; ver §1.4 |
| 6 | Alerta | `#auth-msg` | `.alert`, `role="alert"`, `aria-atomic="true"`, `hidden` inicial |
| 7 | Título de sección líder | `.form-title` | «Acceso de líderes» |
| 8 | Formulario líder | `#login-form` | `novalidate` |
| 9 | Enlace a registro | `.auth-link` | «¿Tienes una célula y aún no tienes cuenta? Regístrate aquí» → `registro.html` |
| 10 | Separador y botón plegable | `.auth-divider` > `#admin-toggle` | `.auth-toggle`; `type="button"`, `aria-expanded="false"`, `aria-controls="admin-login-box"`; texto «Acceso al Panel Administrativo» |
| 11 | Panel admin | `#admin-login-box` (`hidden`) | `.auth-panel`; contiene `#admin-login-form` |
| 12 | Pie | `.auth-footer` > `#mode-pill` | «Modo seguro» / «Modo compatibilidad» (sin afirmar seguridad en compat) |

### 2.4 Campos

| Campo | id / name | Tipo / atributos | Etiqueta y ayuda | Visible | Contrato |
|---|---|---|---|---|---|
| Teléfono | `telefono` | `type="tel"`, `autocomplete="tel"`, `inputmode="tel"`, `maxlength="20"` | «Número de teléfono»; ayuda «Ej.: 0412-1234567. Se guarda sin espacios, guiones ni paréntesis.»; error `#telefono-error` | Siempre | `p_telefono` (se normaliza antes de enviar) |
| PIN | `pin` | `type="password"`, `inputmode="numeric"`, `autocomplete="off"`, `maxlength="8"`, `pattern="[0-9]{4,8}"` | «PIN»; ayuda «PIN de 4 a 8 dígitos.»; error `#pin-error` | Solo modo seguro (grupo `#grupo-pin`) | `p_pin` |
| Email admin | `admin-email` | `type="email"`, `autocomplete="username"`, `maxlength="254"` | «Correo electrónico»; error `#admin-email-error` | Solo modo seguro (grupo `#grupo-admin-email`) | Email de Supabase Auth |
| Contraseña / clave admin | `admin-password` | `type="password"`, `autocomplete="current-password"` (seguro) / `"off"` (compat), `maxlength="128"` | Seguro: «Contraseña». Compat: «Clave de administración»; ayuda «Clave administrativa legada. Este modo no es seguro.»; error `#admin-password-error` | Dentro del panel admin | Contraseña de Auth / `clave` (se compara con `ADMIN_COMPAT_HASH`) |

### 2.5 Acciones y llamadas

| Acción | Elemento | Comportamiento | Errores y tratamiento |
|---|---|---|---|
| Ingresar como líder | `#btn-login` (submit de `#login-form`) | Valida teléfono (y PIN si seguro). Botón `.is-loading`, `disabled`, `aria-busy="true"`. `loginLider(telefono, pin)` → guarda la sesión que gestione `EbenezerAPI` y redirige a `lider.html` (`?pin=1` si `requiere_cambio`) | `CREDENCIALES_INVALIDAS` (con `intentos_restantes` si viene), `CUENTA_BLOQUEADA` (con hora de desbloqueo si viene), `PENDIENTE_APROBACION`, `CUENTA_SUSPENDIDA`, `ERROR_RED`, `ERROR_DESCONOCIDO`; los errores de formato se muestran en el campo (ver `UI_STATES.md` §2.3) |
| Mostrar/ocultar acceso admin | `#admin-toggle` | Alterna `hidden` en `#admin-login-box`, actualiza `aria-expanded`; al abrir, el foco pasa a `#admin-email` (seguro) o `#admin-password` (compat) | — |
| Ingresar como administración | `#btn-admin-login` (submit de `#admin-login-form`) | Valida según modo. `loginAdmin({email, password})` (seguro) o `loginAdmin({clave})` (compat). Redirige a `admin.html` | `AUTH_INVALIDA`, `SIN_PERFIL_ADMIN` (se cierra la sesión de Auth y se muestra el mensaje), `NO_AUTORIZADO`, `ERROR_RED`, `ERROR_DESCONOCIDO`; en compatibilidad, si `ADMIN_COMPAT_HASH` está vacío o no hay `crypto.subtle`, el acceso admin queda deshabilitado con su mensaje propio (ver `UI_STATES.md` §1) |
| Ir a registro | enlace `.auth-link` | Navega a `registro.html` | — |
| Reintentar detección de modo | `.mode-banner__action` (`data-accion="reintentar-modo"`) | `detectarModo({forzar: true})`; vuelve a aplicar la visibilidad | Si persiste, se mantiene el banner de error; los formularios siguen deshabilitados |

### 2.6 Visibilidad condicional

- **Modo seguro**: `#grupo-pin` y `#grupo-admin-email` visibles; `#admin-password` con etiqueta «Contraseña»; sin `#modo-banner`; `#mode-pill` = «Modo seguro».
- **Modo compatibilidad**: `#grupo-pin` y `#grupo-admin-email` ocultos; ayuda de compatibilidad bajo `#telefono`; `#admin-password` con etiqueta «Clave de administración»; `#modo-banner` visible con el texto literal del blueprint; `#mode-pill` = «Modo compatibilidad».
- **Detección en curso**: `#login-form` y `#admin-login-form` con `<fieldset disabled>` o botones `disabled`; `#modo-banner` con `.skeleton--text`; el resto visible.
- **Error de detección**: `#modo-banner.mode-banner--error` con el mensaje de `ERROR_RED` y botón «Reintentar»; formularios deshabilitados.
- **Parámetros**: `?registrado=1` → alerta de éxito (mensaje en `UI_STATES.md`); `?sesion=expirada` → alerta informativa «Tu sesión expiró. Inicia sesión nuevamente.»; cualquier otro valor se ignora. Al mostrar el aviso, se limpia el parámetro con `history.replaceState` para que no reaparezca al recargar.

### 2.7 Responsive

| Ancho | Comportamiento |
|---|---|
| ≥ 480 px | Tarjeta de 420 px centrada, logo 140 px, padding 2rem, botones a ancho completo |
| 320–479 px | Padding de tarjeta 1.25rem, logo 120 px, `h1` 1.5rem, botones de 48 px de alto; sin desborde horizontal; el panel admin ocupa el ancho de la tarjeta |

### 2.8 Teclado y foco

- Orden: skip link → `#telefono` → `#pin` (si seguro) → `#btn-login` → enlace de registro → `#admin-toggle` → (si está abierto) `#admin-email` (si seguro) → `#admin-password` → `#btn-admin-login`.
- `Enter` envía el formulario enfocado. `Espacio`/`Enter` activan el botón plegable.
- Al mostrar un error, el foco pasa al primer campo inválido; si el error es general (credenciales, bloqueo, red), el foco pasa a `#auth-msg` (`tabindex="-1"`).
- Al abrir el panel admin, el foco se mueve al primer campo visible del panel (`#admin-email` en modo seguro, `#admin-password` en compatibilidad); al cerrarlo, el foco vuelve a `#admin-toggle`.

---

## 3. SCR-02 — Solicitud de registro (`registro.html`)

### 3.1 Ficha

| Campo | Valor |
|---|---|
| ID / nombre | SCR-02 · Solicitud de registro de líder |
| Ruta | `registro.html` |
| Módulo | MOD-06 (`registro.html`, `js/auth.js`) |
| Roles | Anónimo (con sesión válida redirige como en SCR-01) |
| Requisitos | RF-005, RF-001, RF-018; RNF-003…007; F-05 |
| Llamadas | `EbenezerAPI.detectarModo()`, `registrarLider({nombre_completo, telefono, categoria_predeterminada})` |

### 3.2 Wireframe

```
┌────────────────────────────────────────────┐
│              [logo-ebenezer.png]           │
│    “Hasta aquí nos ha ayudado Dios”        │
│               — 1 Samuel 7:12              │
│            Solicitud de Registro           │
│  [ modo-banner (si compatibilidad/error) ] │
│  [ auth-msg ]                              │
│  Nombre y apellido *                       │
│  [ Ej.: Carlos Pérez                     ] │  #reg-nombre
│  Número de teléfono *                      │
│  [ Ej.: 0412-1234567                     ] │  #reg-telefono
│  Se guarda sin espacios, guiones ni paréntesis. │
│  Categoría principal de tu célula *        │
│  [ Selecciona… ▾ ]                         │  #reg-categoria
│  ⓘ Tu solicitud quedará pendiente…         │  #registro-nota
│  [           Enviar Solicitud           ]  │  #btn-registro
│  ¿Ya tienes cuenta?  Inicia sesión aquí    │  enlace a index.html
│              · Modo … ·                    │  #mode-pill
└────────────────────────────────────────────┘
```

### 3.3 Secciones y campos

| Elemento | id / name | Tipo / atributos | Etiqueta y ayuda | Contrato |
|---|---|---|---|---|
| Alerta | `#auth-msg` | `.alert`, `role="alert"` | — | — |
| Formulario | `#registro-form` | `novalidate` | — | `registrarLider` |
| Nombre | `reg-nombre` | `type="text"`, `autocomplete="name"`, `maxlength="120"`, `minlength="3"` | «Nombre y apellido»; placeholder «Ej.: Carlos Pérez»; ayuda «Entre 3 y 120 caracteres.»; error `#reg-nombre-error` | `nombre_completo` / `p_nombre` |
| Teléfono | `reg-telefono` | `type="tel"`, `autocomplete="tel"`, `inputmode="tel"`, `maxlength="20"` | «Número de teléfono»; placeholder «Ej.: 0412-1234567»; ayuda de normalización; error `#reg-telefono-error` | `telefono` / `p_telefono` |
| Categoría | `reg-categoria` | `select`, opción vacía «Selecciona…» + `Adultos`, `Jóvenes`, `Niños` | «Categoría principal de tu célula»; error `#reg-categoria-error` | `categoria_predeterminada` / `p_categoria` |
| Nota de modo | `#registro-nota` | `.inline-msg` | Seguro: «Tu solicitud quedará pendiente hasta que la administración la apruebe y te asigne un PIN.» Compat: «Tu solicitud quedará pendiente de aprobación por la administración.» | — |
| Enviar | `#btn-registro` | `submit`, `.btn.btn--primary.btn--block` | «Enviar Solicitud» | — |
| Volver | `.auth-link` | `<a href="index.html">` | «¿Ya tienes cuenta? Inicia sesión aquí» | — |
| Pie | `#mode-pill` | `.mode-pill` | «Modo seguro» / «Modo compatibilidad» | — |

### 3.4 Comportamiento

- Envío: valida nombre (3–120 tras `trim`), teléfono normalizado (`^\+?[0-9]{7,15}$`) y categoría; botón `.is-loading` y `disabled`; llama a `registrarLider`; si `ok`, redirige a `index.html?registrado=1`.
- Errores: `VALIDACION` con `campos` → errores por campo; `TELEFONO_REGISTRADO` → error en `#reg-telefono` («Este número de teléfono ya tiene una solicitud o cuenta registrada.») y enlace «Inicia sesión» en la alerta; `DEMASIADAS_SOLICITUDES` → alerta general; `ERROR_RED` → alerta con «Reintentar» (el botón de envío vuelve a estar disponible).
- En modo compatibilidad se conserva el comportamiento de alta directa (perfil pendiente); no se menciona PIN.
- Responsive y teclado: igual que SCR-01 (orden: skip link → `#reg-nombre` → `#reg-telefono` → `#reg-categoria` → `#btn-registro` → enlace de inicio de sesión).

---

## 4. SCR-03 — Panel del líder (`lider.html`)

### 4.1 Ficha

| Campo | Valor |
|---|---|
| ID / nombre | SCR-03 · Panel del líder celular |
| Ruta | `lider.html` (query `pin=1` fuerza la vista de cambio de PIN en modo seguro) |
| Módulo | MOD-07 (`lider.html`, `js/lider.js`) |
| Roles | `lider_celula` (y `admin`/`lider_red` con perfil en compatibilidad, o con sesión de líder en modo seguro; ADR-19) |
| Requisitos | RF-006, RF-007, RF-008, RF-018; RNF-003…007; CA-006, CA-007, CA-008, CA-011; F-06, F-07 |
| Datos | `perfil` de la sesión (`nombre_completo`, `nombre_celula`, `categoria_predeterminada`), `capacidades` (`reportes_ampliados`), reportes propios |
| Llamadas | `EbenezerAPI.sesionActual()`, `listarMisReportes({limite: 20, busqueda})`, `crearReporte(datos)`, `cambiarPin(pinActual, pinNuevo)`, `cerrarSesion()` |

### 4.2 Wireframe (escritorio ≥ 1024 px; en móvil todo apila en una columna)

```
┌ navbar ─────────────────────────────────────────────────────────────────────┐
│ [logo] RED EBENEZER                          [Nombre del líder]  [Salir]    │
│        Mi Célula / Iglesia de Dios en Casa                                  │
└─────────────────────────────────────────────────────────────────────────────┘
 <main class="container">
 [modo-banner (compat)]
 [pin-banner «Debes cambiar tu PIN…» (seguro, requiere_cambio)]        (no-print)
 ┌ Card: Nuevo reporte de célula ────────────────────────────────────────────┐
 │ [alert-box]                                                               │
 │ Fecha de la reunión *      Categoría de la célula *   Tipo de célula *    │
 │ [ 2026-12-23          ]    [ Adultos ▾ ]              [ Oración ▾ ]        │
 │ Ubicación / sector o casa anfitriona *                                    │
 │ [ Ej.: Casa de Familia Pérez, Las Adjuntas                              ] │
 │ Asistencia por grupo                                                      │
 │ ┌ Hombres ─┐ ┌ Mujeres ─┐ ┌ Jóvenes ─┐ ┌ Jovencitas ┐ ┌ Niños ───┐        │
 │ │ − [ 0 ] +│ │ − [ 0 ] +│ │ − [ 0 ] +│ │ − [ 0 ] +  │ │ − [ 0 ] +│        │
 │ └──────────┘ └──────────┘ └──────────┘ └────────────┘ └──────────┘        │
 │ ┌ Total de asistentes en la célula                              0 ┐       │
 │ └─────────────────────────────────────────────────────────────────┘       │
 │ [solo v3] Visitantes [    ]  Miembros nuevos [    ]  Ofrenda [Bs][      ] │
 │ Observaciones / peticiones de oración (opcional)                 0/1000   │
 │ [ Ej.: Se oró por sanidad de la familia Pérez…                          ] │
 │                                               [   Enviar Reporte   ]      │
 └───────────────────────────────────────────────────────────────────────────┘
 ┌ Card: Mis últimos reportes enviados ──────────────────────────────────────┐
 │ [Buscar en mi historial…]                            N reportes            │
 │ ┌───────────────────────────────────────────────────────────────────────┐ │
 │ │ Fecha │ Ubicación │ Categoría │ Tipo │ H │ M │ Jóv │ Jovtas │ Niños │ Total │ (+ v3) │ │
 │ │ …                                                                     │ │
 │ └───────────────────────────────────────────────────────────────────────┘ │
 │ Mostrando los últimos 20 reportes. (nota en compatibilidad)               │
 └───────────────────────────────────────────────────────────────────────────┘
 ┌ Card #seccion-pin: Cambiar PIN (solo modo seguro) ───────────────────────┐
 │ [pin-msg]                                                                 │
 │ PIN actual *        PIN nuevo *         Confirmar PIN nuevo *             │
 │ [            ]      [            ]      [                  ]              │
 │ Ayuda: 4 a 8 dígitos, sin secuencias ni dígitos repetidos.                │
 │                                              [     Cambiar PIN     ]      │
 └───────────────────────────────────────────────────────────────────────────┘
 [footer .app-footer]
```

### 4.3 Navbar y banners

- `#nav-celula-nombre`: `perfil.nombre_celula` o «Iglesia de Dios en Casa».
- `#nav-user-name`: `perfil.nombre_completo`.
- `#btn-salir`: botón «Salir» (`.btn--outline-light.btn--sm`); sin enlace al panel admin.
- `#modo-banner`: visible solo en compatibilidad o error de detección.
- `#pin-banner` (`.alert.alert--warning`): visible en modo seguro cuando `requiere_cambio = true` o `?pin=1`; texto «Debes cambiar tu PIN antes de continuar. Usa el formulario de cambio de PIN.»; al cambiar el PIN con éxito se oculta y se limpia `?pin=1`.

### 4.4 Formulario de reporte (`#reporte-form`)

| Campo | id / name | Tipo / atributos | Etiqueta y ayuda | Obligatorio | v3 | Validación cliente (contrato) |
|---|---|---|---|---|---|---|
| Fecha de la reunión | `fecha_reunion` | `type="date"`, `max` = hoy Caracas | «Fecha de la reunión»; error `#fecha_reunion-error` | Sí | No | `YYYY-MM-DD`, `≥ 2020-01-01`, `≤ hoyCaracas()`; valor inicial `hoyCaracas()` |
| Categoría | `categoria_celula` | `select` `Adultos`/`Jóvenes`/`Niños` | «Categoría de la célula»; preselección = `perfil.categoria_predeterminada` si existe | Sí | No | Enum `categoria_celula` |
| Tipo | `tipo_celula` | `select` `Oración`/`Crecimiento`/`Discipulado` | «Tipo de célula» | Sí | No | Enum `tipo_celula` |
| Ubicación | `ubicacion` | `type="text"`, `maxlength="200"` | «Ubicación / sector o casa anfitriona»; placeholder «Ej.: Casa de Familia Pérez, Las Adjuntas»; contador `.char-counter` «0/200»; error `#ubicacion-error` | Sí | No | 1–200 tras `trim`; **se persiste** (A-01) |
| Asistencia | `hombres`, `mujeres`, `jovenes`, `jovencitas`, `ninos` | `type="number"`, `min="0"`, `max="10000"`, `step="1"`, `inputmode="numeric"` + botones ± (`data-accion="menos|mas"`, `data-campo`) | «Hombres», «Mujeres», «Jóvenes», «Jovencitas», «Niños» (labels asociados); error por segmento `#<campo>-error` | Sí (0 por defecto) | No | Entero 0..10000; suma ≥ 1; el error de total se muestra en `#total-error` |
| Total | `#total-asistentes` | `output`/`span` con `aria-live="polite"` | «Total de asistentes en la célula» | — | No | Suma de los 5 segmentos; si es 0, `.total-banner__hint` «Registra al menos 1 asistente» |
| Visitantes | `visitantes` | `type="number"`, `min="0"`, `max="100000"`, `step="1"`, `inputmode="numeric"` | «Visitantes (opcional)»; ayuda «Déjalo vacío si no aplica.» | No | Sí | Entero 0..100000; vacío = `null` |
| Miembros nuevos | `miembros_nuevos` | igual que visitantes | «Miembros nuevos (opcional)» | No | Sí | Igual que visitantes |
| Ofrenda | `ofrenda` | `type="text"`, `inputmode="decimal"`, `autocomplete="off"`, `maxlength="16"`, dentro de `.input-affix-group` con prefijo `.input-affix` = moneda | «Ofrenda (opcional)»; ayuda «Hasta 2 decimales. Puedes usar coma o punto. Déjalo vacío si no aplica.» | No | Sí | Decimal 0..999.999.999,99 con hasta 2 decimales (acepta coma o punto, normaliza a punto); vacío = `null`; se envía como string decimal con 2 decimales |
| Observaciones | `observaciones` | `textarea`, `rows="3"`, `maxlength="1000"` | «Observaciones / peticiones de oración (opcional)»; contador «0/1000»; error `#observaciones-error` | No | No | ≤ 1000; se admite multilínea (`pre-wrap`) |
| Enviar | `btn-guardar` | `submit`, `.btn.btn--primary` | «Enviar Reporte» | — | — | `.is-loading` durante el envío |

- Los campos v3 están dentro de `#grupo-v3` (`hidden` si `!reportes_ampliados`); se envían solo si están visibles y con valor no vacío. Cuando `!reportes_ampliados`, el formulario muestra la nota `#aviso-v3` (`.inline-msg`) «Los campos ampliados no están disponibles en el esquema actual.» para explicar su ausencia.
- **Envío**: `crearReporte(datos)` con `fecha_reunion`, `categoria_celula`, `tipo_celula`, `ubicacion`, los 5 segmentos, `observaciones`, y (si aplica) `visitantes`, `miembros_nuevos`, `ofrenda`. En modo seguro la capa `EbenezerAPI` añade el token; en compatibilidad añade `lider_id` del perfil. **Prevención de doble envío**: el botón se deshabilita y pasa a `.is-loading` hasta la respuesta.
- **Éxito**: alerta `#alert-box.alert--success` «¡Reporte enviado con éxito! Dios te bendiga.»; se reinician a 0 los 5 contadores, `observaciones`, `visitantes`, `miembros_nuevos` y `ofrenda`; se conservan `fecha_reunion`, `categoria_celula`, `tipo_celula` y `ubicacion`; se actualiza el total y se recarga el historial. El foco pasa a la alerta (`tabindex="-1"`).
- **Errores**: `VALIDACION` (campos), `REPORTE_DUPLICADO` (alerta + marca `#fecha_reunion` como inválido con el texto «Ya enviaste un reporte para esa fecha.»), `CAMPO_NO_DISPONIBLE` (alerta), `CUENTA_NO_ACTIVA` (alerta), `SESION_INVALIDA` (limpia la sesión y redirige a `index.html?sesion=expirada`), `ERROR_RED` (alerta con «Reintentar», conserva los datos del formulario).

### 4.5 Historial (`#tabla-mis-reportes`)

- Herramientas: `.table-toolbar` con `#buscar-reportes` (`.search-field`, `type="search"`, label «Buscar en mi historial», placeholder «Buscar por ubicación, observaciones o fecha») y `#contador-historial` («N reportes», `aria-live="polite"`). Búsqueda con debounce de 250 ms.
- Tabla: `#tabla-mis-reportes` / `#tbody-mis-reportes`, `caption` «Mis últimos reportes enviados», clases `.data-table.data-table--cards-lg` (tarjetas < 1024 px), contenedor `.table-responsive` con `role="region"` y `aria-label`.
- **Columnas base (10)**, en este orden, con `th scope="col"` y `data-label` en cada `td`:

| # | Columna | Campo | Formato |
|---|---|---|---|
| 1 | Fecha | `fecha_reunion` | `DD/MM/YYYY` (`fechaLegible`) |
| 2 | Ubicación | `ubicacion` | Texto, `.cell-wrap` |
| 3 | Categoría | `categoria_celula` | `.badge--categoria` |
| 4 | Tipo | `tipo_celula` | Texto literal |
| 5 | H | `hombres` | Entero |
| 6 | M | `mujeres` | Entero |
| 7 | Jóv | `jovenes` | Entero |
| 8 | Jovtas | `jovencitas` | Entero |
| 9 | Niños | `ninos` | Entero |
| 10 | Total | suma de los 5 segmentos (`total_asistentes`) | Entero en negrita |

- **Columnas v3 (si `reportes_ampliados`)**: 11 «Visitantes» (`visitantes`), 12 «Miembros nuevos» (`miembros_nuevos`), 13 «Ofrenda» (`ofrenda`, formato `Bs 1.234,56`; `null` → «—»). Con v3 el historial tiene **13 columnas**.
- El `colspan` de las filas de estado se calcula con el número real de columnas (10 o 13) mediante `EbenezerUI.renderEstado`; nunca se escribe a mano (corrige A-02).
- **Estados**: carga (skeleton de filas), vacío sin búsqueda «Aún no has enviado reportes» + acción «Redactar mi primer reporte» (enfoca `#fecha_reunion`), vacío con búsqueda «No hay reportes que coincidan con la búsqueda.», error «No se pudo cargar el historial.» + «Reintentar» (`data-accion="reintentar-historial"`).
- En modo compatibilidad la búsqueda se aplica en cliente sobre los últimos 20 reportes; se muestra la nota «En modo compatibilidad la búsqueda solo se aplica a los últimos 20 reportes.». En modo seguro se envía `p_busqueda` a `app_reportes_mis` (límite 20).
- Sin paginación (el contrato limita a 20).

### 4.6 Cambio de PIN (`#seccion-pin`, solo modo seguro)

| Campo | id / name | Tipo / atributos | Etiqueta | Validación |
|---|---|---|---|---|
| PIN actual | `pin-actual` | `password`, `inputmode="numeric"`, `maxlength="8"`, `autocomplete="current-password"` | «PIN actual» | 4–8 dígitos; no vacío |
| PIN nuevo | `pin-nuevo` | `password`, `inputmode="numeric"`, `maxlength="8"`, `autocomplete="new-password"` | «PIN nuevo» | 4–8 dígitos; no repetido (todos iguales); no secuencial ascendente ni descendente; distinto del actual |
| Confirmar | `pin-confirmar` | `password`, `inputmode="numeric"`, `maxlength="8"`, `autocomplete="new-password"` | «Confirmar PIN nuevo» | Igual a `pin-nuevo` |

- Alerta `#pin-msg` (`aria-live="polite"`), botón `#btn-cambiar-pin` «Cambiar PIN» (`.btn--primary`, `.is-loading` al enviar). Cada campo lleva su `.form-error` con `id` `#pin-actual-error`, `#pin-nuevo-error` y `#pin-confirmar-error`, referenciado con `aria-describedby`.
- La ayuda visible define la regla: «El PIN debe tener entre 4 y 8 dígitos, sin secuencias ni dígitos repetidos (por ejemplo, 1234 o 0000 no son válidos).»
- Éxito: «PIN actualizado. Las demás sesiones se cerraron.» Se limpian los campos, se oculta `#pin-banner` y se actualiza `requiere_cambio=false` en la sesión local. El foco pasa a `#pin-msg`.
- Errores: `PIN_INVALIDO` (mensaje del servidor en `#pin-nuevo-error` o en `#pin-msg`), `CREDENCIALES_INVALIDAS` (en `#pin-actual-error` con intentos restantes si vienen), `CUENTA_BLOQUEADA` (alerta), `SESION_INVALIDA` (redirige), `PIN_NO_CONFIGURADO` (alerta «Tu PIN aún no ha sido asignado. Contacta a la administración.»), `ERROR_RED`.
- En compatibilidad `#seccion-pin` no existe en el DOM (no se crea) y no hay PIN.

### 4.7 Responsive

| Ancho | Comportamiento |
|---|---|
| ≥ 1024 px | Fecha/categoría/tipo en 3 columnas; contadores en 5 columnas; campos v3 en 3 columnas; historial como tabla (con scroll horizontal controlado si hace falta, `.table-responsive`); botón de envío alineado a la derecha |
| 768–1023 px | Fecha/categoría en 2 columnas y tipo debajo; contadores en 3 columnas; campos v3 en 2 columnas; historial en tarjetas (`.data-table--cards-lg`) |
| 480–767 px | Todo en 1 columna; contadores en 2 columnas; historial en tarjetas; botones de envío y PIN a ancho completo |
| 360–479 px | 1 columna; contadores en 2 columnas (min. 132 px); total y alertas a ancho completo; sin desborde horizontal |
| 320–359 px | 1 columna; contadores en 1 columna; total y alertas a ancho completo; sin desborde horizontal |

### 4.8 Teclado y foco

- Orden: skip link → navbar (`#btn-salir`) → `#fecha_reunion` → `#categoria_celula` → `#tipo_celula` → `#ubicacion` → por cada segmento: botón «−», input, botón «+» → (v3) `#visitantes` → `#miembros_nuevos` → `#ofrenda` → `#observaciones` → `#btn-guardar` → `#buscar-reportes` → (si hay estados con acción) botón de reintento/redactar → `#seccion-pin` (si visible): `#pin-actual` → `#pin-nuevo` → `#pin-confirmar` → `#btn-cambiar-pin`.
- Los inputs numéricos admiten flechas ↑/↓ nativas; los botones ± son enfocables y tienen `aria-label`.
- `Enter` en un campo del formulario envía el reporte (submit); no así dentro de la sección de PIN (formulario independiente).
- Al enviar con error, el foco va al primer campo inválido; con error general, a `#alert-box`.

---

## 5. SCR-04 — Panel administrativo (`admin.html`)

### 5.1 Ficha

| Campo | Valor |
|---|---|
| ID / nombre | SCR-04 · Panel administrativo |
| Ruta | `admin.html` |
| Módulo | MOD-08 (`admin.html`, `js/admin.js`; se apoya en MOD-01, MOD-02, MOD-03, MOD-04, MOD-05, MOD-06, MOD-12, MOD-13) |
| Roles | `admin`, `lider_red` (sesión válida obligatoria; si no, redirección a `index.html`) |
| Requisitos | RF-009, RF-010, RF-013, RF-018; RNF-003…008; CA-005, CA-011, CA-015; F-08, F-09 |
| Datos | `perfiles` (todos), `reportes_celulas` (todos), `capacidades`, `modo`, `perfil` admin |
| Llamadas | `listarPerfiles()`, `listarReportes()`, `actualizarPerfil(id, cambios)`, `aprobarLider(id, pin)`, `suspenderLider(id)`, `restablecerPin(id, pin)`, `construirInforme(...)`, `exportarDetalleCSV`, `exportarInformeExcel`, `imprimirPDF()` |

### 5.2 Wireframe (escritorio ≥ 1280 px)

```
┌ navbar ──────────────────────────────────────────────────────────────────────────────┐
│ [logo] RED EBENEZER          Panel ●   Reportes      [Nombre]  [+ Reportar Célula] [Salir] │
│        Iglesia de Dios en Casa | Líderes de Red: Mayvel Mora y Vanessa de Mora        │
└──────────────────────────────────────────────────────────────────────────────────────┘
 <main class="container">
 [modo-banner (compat/error)]
 [aviso-campos (alerta warning si faltan campos v3)]
 [alert-admin]
 ┌ page-header: Administración / Panel administrativo                               ┐
 │ Gestión de líderes y resumen de reportes de células.                             │
 └───────────────────────────────────────────────────────────────────────────────────┘
 ┌ Card #seccion-lideres: Gestión de líderes                    [N pendientes]       ┐
 │ [Buscar líderes…] [Estado ▾] [Rol ▾] [Red ▾] [Sector ▾] [Categoría ▾] [Limpiar]   │
 │ (nota: Restablecer PIN requiere modo seguro…)  (nota: Red y Sector requieren…)   │
 │ ┌───────────────────────────────────────────────────────────────────────────────┐ │
 │ │ Nombre         │ Célula │ Red* │ Sector* │ Categoría │ Rol │ Estado │ Acciones │ │
 │ │ Juan Pérez     │ Célula A│ Norte│ Este    │ Adultos   │ Líder célula │ Activo │ [Editar][Suspender][Restablecer PIN] │
 │ │ …                                                                             │ │
 │ └───────────────────────────────────────────────────────────────────────────────┘ │
 │ [Anterior]  Página 1 de 3 · 62 líderes  [Siguiente]                               │
 └───────────────────────────────────────────────────────────────────────────────────┘
 ┌ Card #seccion-filtros: Filtros del informe ───────────────────────────────────────┐
 │ Período ▾ | Fecha de referencia | (Desde | Hasta si personalizado) | Inicio semana ▾ │
 │ Red ▾ | Sector ▾ | Célula ▾ | Líder ▾ | Categoría ▾ | Tipo ▾ | Búsqueda q           │
 │ [Aplicar/Actualizar] [Limpiar]                                                    │
 │ [chips de filtros activos]                                                        │
 └───────────────────────────────────────────────────────────────────────────────────┘
 [alert-reportes]
 ┌ #seccion-resumen ─────────────────────────────────────────────────────────────────┐
 │ Resumen del período · [período en texto] · [generado en]                         │
 │                              [CSV] [Excel] [PDF / Imprimir] [Ver informe completo] │
 └───────────────────────────────────────────────────────────────────────────────────┘
 ┌ #seccion-kpis ────────────────────────────────────────────────────────────────────┐
 │ [KPI Células] [KPI Asistentes] [KPI Promedio] [KPI Visitantes]                    │
 │ [KPI Miembros nuevos] [KPI Ofrenda] [KPI Líderes activos] [KPI Líderes inactivos] │
 │ [H][M][Jóvenes][Jovencitas][Niños]  (#segmentos, tarjetas compactas)              │
 └───────────────────────────────────────────────────────────────────────────────────┘
 ┌ #seccion-graficos: Evolución y distribución ──────────────────────────────────────┐
 │ [Serie temporal (2 col en xl)]            [Asistentes por categoría]             │
 │ [Células por tipo (dona)]                  [Distribución por segmento]            │
 └───────────────────────────────────────────────────────────────────────────────────┘
 ┌ #seccion-alertas: Alertas de inactividad (30 días) ───────────────────────────────┐
 │ Tabla: Líder | Célula | Red* | Sector* | Teléfono | Último reporte | Días sin reporte │
 └───────────────────────────────────────────────────────────────────────────────────┘
 ┌ #seccion-desglose: Desglose por líder ────────────────────────────────────────────┐
 │ Tabla: Líder | Célula | Red* | Sector* | Células | Asistentes | Promedio | Participación | Visitantes* | Miembros nuevos* | Ofrenda* │
 └───────────────────────────────────────────────────────────────────────────────────┘
 ┌ #seccion-detalle: Detalle de reportes                         [N registros]       ┐
 │ [Buscar en el detalle…]                                                           │
 │ Tabla de 18 columnas (13 sin v3) …                                                │
 │ [Anterior]  Mostrando 1–25 de 108  [Siguiente]                                    │
 └───────────────────────────────────────────────────────────────────────────────────┘
 [bloque .print-only #print-informe]
 [footer .app-footer · mode-pill]
```

### 5.3 Navbar y estado de sesión

- Navbar con `#nav-user-name` = `perfil.nombre_completo`; enlaces de nav «Panel» (`aria-current="page"`) y «Reportes» (`reportes.html`); `#btn-reportar` condicional (ADR-19, §1.2); `#btn-salir`.
- Subtítulo de marca: «Iglesia de Dios en Casa» (el subtítulo largo con los nombres de lideresas puede mostrarse en el `page-header` o en el bloque de impresión; si se muestra en la navbar, usar «Iglesia de Dios en Casa | Líderes de Red: Mayvel Mora y Vanessa de Mora»).
- `requerirSesionAdmin()`: si no hay sesión admin válida, redirige a `index.html`; si la sesión existía y expiró, emite `ebenezer:sesion-expirada` y redirige a `index.html?sesion=expirada`. Si el perfil existe pero no es `admin`/`lider_red` o no está activo, se trata como `SIN_PERFIL_ADMIN` (se cierra la sesión de Auth y se muestra el aviso en `index.html`).
- `#aviso-campos` (`.alert.alert--warning`, `role="status"`): visible cuando `!reportes_ampliados` (o `!red_sector`) con el texto «Los campos ampliados no están disponibles en el esquema actual.»; se oculta cuando todas las capacidades están activas. Se ubica bajo `#modo-banner`.

### 5.4 Gestión de líderes (`#seccion-lideres`)

**Cabecera**: título «Gestión de líderes» + `#badge-pendientes` (`.badge.badge--conteo`, texto «N pendientes»; se calcula sobre todos los perfiles con estado `pendiente`, no solo los filtrados) + `.inline-msg` «`#nota-reset-pin`» con el texto «Restablecer PIN: requiere modo seguro (migraciones aplicadas).» (solo en compatibilidad; los botones deshabilitados lo referencian con `aria-describedby`).

**Toolbar** (`.table-toolbar`):

| Control | id | Tipo | Opciones / etiqueta | Notas |
|---|---|---|---|---|
| Buscar | `buscar-lider` | `.search-field` (`type="search"`) | Label «Buscar líderes» (visualmente oculto), placeholder «Buscar por nombre, teléfono o célula» | Debounce 250 ms; búsqueda sin distinguir mayúsculas ni acentos sobre `nombre_completo`, `telefono`, `nombre_celula` |
| Estado | `lider-estado` | `select` | «Todos los estados» · `pendiente` «Pendiente» · `activo` «Activo» · `suspendido` «Suspendido» | Valores derivados de `aprobado` y `suspendido_en` |
| Rol | `lider-rol` | `select` | «Todos los roles» · `admin` «Administración» · `lider_red` «Líder de red» · `lider_celula` «Líder de célula» | — |
| Red | `lider-red` | `select` | «Todas las redes» + valores distintos de `perfiles.red` | Deshabilitado si `!red_sector`; ayuda «Requiere migración 003» |
| Sector | `lider-sector` | `select` | «Todos los sectores» + valores distintos de `perfiles.sector` | Igual que red |
| Categoría | `lider-categoria` | `select` | «Todas las categorías» · `Adultos` · `Jóvenes` · `Niños` | Corresponde a `categoria_predeterminada` |
| Limpiar | `btn-limpiar-lideres` | `button` | «Limpiar» | Restablece búsqueda y filtros a sus valores por defecto |
| Conteo | `#contador-lideres` | `span` (`.table-toolbar__meta`) | «N líderes» | `aria-live="polite"`; refleja el resultado filtrado |

**Tabla** `#tabla-lideres` / `#tbody-lideres`, `caption` «Líderes de la Red Ebenezer», `.data-table.data-table--cards-lg` (tarjetas < 1024 px), ordenada según `perfiles` (`aprobado asc, nombre_completo asc`).

| Columna | `data-label` | Contenido | Visible |
|---|---|---|---|
| 1 | «Nombre» | `.cell-main` `nombre_completo` + `.cell-sub` `telefono` (o «Sin teléfono») | Siempre |
| 2 | «Célula» | `nombre_celula` o «—» | Siempre |
| 3 | «Red» | `red` o «—» | Solo `red_sector` |
| 4 | «Sector» | `sector` o «—» | Solo `red_sector` |
| 5 | «Categoría» | `.badge--categoria` con `categoria_predeterminada` o «—» | Siempre |
| 6 | «Rol» | `.badge--rol` con etiqueta legible: `admin` → «Administración», `lider_red` → «Líder de red», `lider_celula` → «Líder de célula»; `data-valor` = literal | Siempre |
| 7 | «Estado» | `.badge--pendiente` / `.badge--activo` / `.badge--suspendido` según la derivación del contrato | Siempre |
| 8 | «Acciones» | `.row-actions` con botones `.btn--sm` según la matriz siguiente | Siempre |

**Acciones por fila** (cada botón: `data-accion`, `data-id="<uuid>"`, `aria-label` con el nombre del líder cuando el texto visible es ambiguo):

| Condición del perfil | «Editar» | «Aprobar» / «Reactivar» | «Suspender» | «Restablecer PIN» |
|---|---|---|---|---|
| `rol = admin` | Sí | No | No | No |
| Perfil propio (`id = perfil` de la sesión) | Sí | No | No | No |
| `rol ≠ admin`, no propio, estado `pendiente` | Sí | Sí → «Aprobar» (`#modal-aprobar`) | No | Sí (seguro) / deshabilitado (compat) |
| `rol ≠ admin`, no propio, estado `activo` | Sí | No | Sí (`#modal-suspender`) | Sí (seguro) / deshabilitado (compat) |
| `rol ≠ admin`, no propio, estado `suspendido` | Sí | Sí → «Reactivar» (`#modal-aprobar`) | No | Sí (seguro) / deshabilitado (compat) |

- Cuando no hay acciones de estado disponibles (perfil `admin` o perfil propio), esas acciones se sustituyen por «—» con un `.visually-hidden` «Sin acciones de estado para este perfil»; el botón «Editar» permanece.
- En compatibilidad, «Aprobar»/«Reactivar» y «Suspender» funcionan con `PATCH aprobado` a través de `EbenezerAPI`; el modal de aprobar no muestra campos de PIN. «Restablecer PIN» se renderiza `disabled` con `aria-describedby="nota-reset-pin"` y la leyenda visible.
- Las acciones de estado (aprobar/reactivar, suspender, restablecer PIN) sobre el propio perfil o sobre un perfil `admin` no se renderizan (no solo se deshabilitan); el servidor las bloquea igualmente (`NO_PERMITIDO`).
- **Estados de la tabla**: carga (skeleton de 5 filas), vacío sin filtros «Aún no hay líderes registrados.», vacío con filtros «No hay líderes que coincidan con los filtros.», error «No se pudo cargar la lista de líderes.» + «Reintentar» (`data-accion="reintentar-lideres"`).
- **Paginación** `#paginacion-lideres`: 25 filas por página; al cambiar filtros o búsqueda se vuelve a la página 1; tras una acción se conserva la página actual si sigue existiendo.
- Tras cada escritura exitosa: `ebenezer:datos-actualizados` (`entidad: "perfiles"`), recarga de perfiles, actualización de `#badge-pendientes`, toast de éxito y foco en el toast o en la fila actualizada (si sigue visible).

### 5.5 Filtros e informe

- Reutiliza los controles de §1.5 dentro de `#form-filtros` en `#seccion-filtros`; por defecto `periodo = mes` y `fecha_referencia = hoyCaracas()`.
- El informe se construye con `EbenezerReportes.construirInforme({reportes, lideres, filtros, periodo, disponibilidad, moneda, modo, ahora})` con:
  - `disponibilidad = {visitantes: capacidades.reportes_ampliados, miembros_nuevos: idem, ofrenda: idem, red_sector: capacidades.red_sector}` (en compatibilidad todo `false`).
  - `filtros` con `red`, `sector`, `celula`, `lider_id`, `categoria`, `tipo`, `q` (valores vacíos = `null`).
  - `periodo` resuelto con `EbenezerFechas.resolverPeriodo({tipo, fechaReferencia, inicioSemana, desde, hasta})`.
- El detalle del panel usa el mismo `informe.detalle`; la búsqueda `#buscar-detalle` se aplica en cliente sobre ese detalle sin cambiar los filtros del motor (no altera KPIs ni desgloses).

### 5.6 KPIs del panel (`#seccion-kpis`)

- `#seccion-resumen` es la cabecera del informe en el panel: título «Resumen del período», `#resumen-periodo-texto` (`.report-meta`) con `periodo.etiqueta`, `#resumen-generado` («Generado el DD/MM/YYYY a las HH:MM», America/Caracas, a partir de `generado_en`) y las acciones `#btn-exportar-csv`, `#btn-exportar-excel`, `#btn-exportar-pdf` y `#btn-ver-informe` (enlace a `reportes.html` con los filtros actuales como parámetros de URL; mismos nombres que §1.5, `ref` para la fecha de referencia).
- `#seccion-kpis` contiene `#kpi-grid` (8 KPIs) y `#segmentos` (5 tarjetas compactas).
- `#kpi-grid` con los 8 KPIs en el orden: `celulas`, `asistentes`, `promedio_asistentes`, `visitantes`, `miembros_nuevos`, `ofrenda`, `lideres_activos`, `lideres_inactivos`, con los IDs `#kpi-<clave>`, `#kpi-<clave>-valor`, `#kpi-<clave>-tendencia`, `#kpi-<clave>-anterior` (ver `COMPONENT_SPECS.md` §6).
- `#segmentos` con las 5 tarjetas compactas: `hombres`, `mujeres`, `jovenes`, `jovencitas`, `ninos` (`#kpi-hombres`, …).
- Etiquetas visibles: «Células», «Asistentes», «Promedio por célula», «Visitantes», «Miembros nuevos», «Ofrenda», «Líderes activos», «Líderes inactivos»; segmentos: «Hombres», «Mujeres», «Jóvenes», «Jovencitas», «Niños».
- `lideres_inactivos` invierte el color de la tendencia (menor es mejor); la flecha y el texto accesible no se invierten.
- KPIs no disponibles (`disponible=false`): `visitantes`, `miembros_nuevos`, `ofrenda` muestran «No disponible en el esquema actual» (sin valor, sin tendencia, sin comparativo). El resto siempre tiene valor.

### 5.7 Gráficos del panel (`#seccion-graficos`)

- Cuatro `.chart-card` con los `id` de canvas `#grafico-serie`, `#grafico-categoria`, `#grafico-tipo`, `#grafico-segmentos`, sus `<details>` `#datos-serie`, `#datos-categoria`, `#datos-tipo`, `#datos-segmentos` y las tablas alternativas correspondientes (ver `COMPONENT_SPECS.md` §13).
- La serie temporal usa `informe.series` (etiquetas y buckets actual/anterior); el resto usa `informe.desgloses.por_categoria`, `por_tipo` y `informe.segmentos`.
- Si no hay reportes en el período: cada gráfico muestra «Sin datos en el período» (la serie mantiene sus buckets en cero; el resto muestra el estado vacío del gráfico). El gráfico de ofrenda solo existe si `disponible.ofrenda`.

### 5.8 Alertas de inactividad (`#seccion-alertas`)

- Título «Alertas de inactividad»; texto: «Se considera inactivo al líder activo sin reportes en los últimos 30 días (hasta el fin del período).»
- Tabla `#tabla-inactivos` / `#tbody-inactivos`, `caption` «Líderes inactivos en la ventana de 30 días», `.data-table.data-table--cards-lg`; columnas: «Líder» (`nombre_completo`), «Célula» (`nombre_celula` o «—»), «Red»†, «Sector»†, «Teléfono» (`telefono` o «—»), «Último reporte» (`ultimo_reporte` en `DD/MM/YYYY` o «Sin reportes» si es `null`), «Días sin reporte» (`dias_sin_reporte` o «—»).
- Vacío: `.state.state--empty` «Sin líderes inactivos en la ventana de 30 días» (dentro del `tbody` como fila de estado o como bloque bajo la tabla; se elige fila de estado con `colspan`).
- Los datos provienen de `informe.alertas.lideres_inactivos` y `alertas.dias_ventana`.

### 5.9 Desglose por líder (`#seccion-desglose`)

- Tabla `#tabla-por-lider` / `#tbody-por-lider`, `caption` «Consolidado por líder en el período», `.data-table.data-table--cards-lg`; columnas: «Líder» (`etiqueta` + `.cell-sub` `nombre_celula`), «Célula» (`nombre_celula` o «Sin célula»), «Red»†, «Sector»†, «Células» (`celulas`), «Asistentes» (`asistentes`), «Promedio» (`promedio`, 2 decimales), «Participación» (`participacion_pct`, 1 decimal + «%»), «Visitantes»†, «Miembros nuevos»†, «Ofrenda»† (`ofrenda_centavos` formateada).
- Vacío: «No hay reportes para los filtros seleccionados.» El orden es el que devuelve el motor (asistentes descendente y nombre).

### 5.10 Detalle de reportes (`#seccion-detalle`)

- Cabecera «Detalle de reportes» + `#contador-detalle` («N registros», `aria-live="polite"`).
- `#buscar-detalle`: `.search-field`, `type="search"`, label «Buscar en el detalle», placeholder «Buscar por líder, célula, ubicación, categoría, observaciones…»; filtra `informe.detalle` en cliente (texto normalizado) y reinicia a la página 1. Si hay búsqueda activa, el contador muestra «N de M registros».
- Tabla `#tabla-admin-reportes` / `#tbody-admin-reportes`, `caption` «Detalle de reportes recibidos en el período», `.data-table.data-table--cards-lg`.
- **Columnas (18 con v3; 13 sin campos v3)** con `data-label`:

| # | Columna | Campo de `informe.detalle` | Formato |
|---|---|---|---|
| 1 | Fecha | `fecha_reunion` | `DD/MM/YYYY` |
| 2 | Líder | `lider_nombre` | Texto; `.cell-main` junto con ubicación en la misma tarjeta móvil |
| 3 | Célula | `nombre_celula` | Texto o «—» |
| 4 | Red† | `red` | Texto o «—» |
| 5 | Sector† | `sector` | Texto o «—» |
| 6 | Ubicación | `ubicacion` | `.cell-wrap` |
| 7 | Categoría | `categoria_celula` | `.badge--categoria` |
| 8 | Tipo | `tipo_celula` | Texto |
| 9–13 | H, M, Jóv, Jovtas, Niños | `hombres`, `mujeres`, `jovenes`, `jovencitas`, `ninos` | Enteros `.num` |
| 14 | Total | `total_asistentes` | Entero en negrita `.num` |
| 15 | Visitantes† | `visitantes` | Entero o «—» (`null` = no informado) |
| 16 | Miembros nuevos† | `miembros_nuevos` | Entero o «—» |
| 17 | Ofrenda† | `ofrenda` | Número decimal (p. ej. `125.5`) convertido con `EbenezerReportes.aCentavos` y formateado con `EbenezerUI.formatearMoneda`; «—» si `null` |
| 18 | Observaciones | `observaciones` | `.cell-wrap`; «—» si vacío |

- (†) Columnas presentes solo si `disponible.red_sector` / `disponible.visitantes` / `miembros_nuevos` / `ofrenda`; como todas dependen de la migración 003, se muestran u omiten juntas.
- Paginación `#paginacion-detalle` de 25 filas; `#contador-detalle` muestra «Mostrando 1–25 de 108»; vacío «No hay reportes para los filtros seleccionados.» / «No hay reportes que coincidan con la búsqueda.» (si la búsqueda del detalle está activa).
- En móvil (`.data-table--cards-lg`), la primera celda (Fecha) y la celda Líder/Ubicación pueden actuar como título de la tarjeta; todas las demás muestran su `data-label`.

### 5.11 Diálogos (SCR-04-D1 … D4)

Todos usan `<dialog class="modal">` con `aria-labelledby`, `showModal()`, foco atrapado, `Escape` para cerrar (salvo envío en curso), retorno de foco al botón que lo abrió y `.alert--error` interno `#modal-*-alerta` para errores del servidor. El botón de confirmación se bloquea con `.is-loading` durante la petición.

**Convención de errores de campo en diálogos**: cada campo editable lleva su `.form-error` con `id="<campo>-error"` y `aria-describedby` (p. ej. `#edit-nombre-error`, `#edit-telefono-error`, `#edit-celula-error`, `#edit-rol-error`, `#edit-red-error`, `#edit-sector-error`, `#edit-anfitrion-error`, `#aprobar-pin-error`, `#aprobar-pin-confirmar-error`, `#restablecer-pin-error`, `#restablecer-pin-confirmar-error`). Los identificadores de alerta interna son `#modal-editar-alerta`, `#modal-aprobar-alerta`, `#modal-suspender-alerta` y `#modal-restablecer-alerta`.

**SCR-04-D1 · Editar perfil (`#modal-editar-perfil`, `.modal--lg`)**

| Campo | id | Tipo | Etiqueta | Validación / nota |
|---|---|---|---|---|
| (oculto) | `edit-id` | `hidden` | — | `perfiles.id` |
| Nombre completo | `edit-nombre` | `text`, `maxlength="120"` | «Nombre completo» | 3–120 |
| Teléfono | `edit-telefono` | `tel`, `maxlength="20"` | «Teléfono» | Opcional; normalizado; 7–15 dígitos; vacío = `null` |
| Célula | `edit-celula` | `text`, `maxlength="120"` | «Nombre de la célula» | Opcional; ≤ 120; vacío = `null` |
| Categoría | `edit-categoria` | `select`: «Sin categoría» (`""`), `Adultos`, `Jóvenes`, `Niños` | «Categoría predeterminada» | Opcional; `null` si vacío |
| Rol | `edit-rol` | `select`: `lider_celula` «Líder de célula», `lider_red` «Líder de red», `admin` «Administración» | «Rol» | Obligatorio; si se degrada al último admin activo → `ULTIMO_ADMIN` |
| Red | `edit-red` | `text`, `maxlength="100"` | «Red» | Solo `red_sector`; opcional; ≤ 100 |
| Sector | `edit-sector` | `text`, `maxlength="100"` | «Sector» | Solo `red_sector`; opcional; ≤ 100 |
| Anfitrión | `edit-anfitrion` | `text`, `maxlength="150"` | «Anfitrión» | Solo `red_sector`; opcional; ≤ 150 |
| Guardar | `#btn-guardar-perfil` | `submit` | «Guardar cambios» | Envía solo los campos modificados a `actualizarPerfil(id, cambios)`; nunca `id`, `aprobado`, `auth_user_id`, `suspendido_en`, `created_at` |

- Título «Editar perfil»; subtítulo con el nombre actual; foco inicial `#edit-nombre`.
- Éxito: cierre, toast «Perfil actualizado.», recarga y `ebenezer:datos-actualizados`. Error `ULTIMO_ADMIN` → «No se puede desactivar al último administrador activo.» en `#modal-editar-alerta`; `VALIDACION` → errores por campo; `NO_AUTORIZADO` → alerta; `NO_ENCONTRADO` → «El perfil ya no existe.» + cierre y recarga.

**SCR-04-D2 · Aprobar / reactivar líder (`#modal-aprobar`, `.modal--md`)**

| Elemento | id | Detalle |
|---|---|---|
| (oculto) | `aprobar-id` | uuid del perfil |
| Resumen | `#aprobar-resumen` | Nombre y teléfono del líder (texto escapado) |
| PIN | `aprobar-pin` | Solo modo seguro; `password`, `inputmode="numeric"`, `maxlength="8"`; etiqueta «PIN inicial»; ayuda «Entrega este PIN al líder por un canal privado. Deberá cambiarlo al ingresar.» |
| Confirmar PIN | `aprobar-pin-confirmar` | Solo modo seguro; etiqueta «Confirmar PIN» |
| Nota compat | `#aprobar-nota-compat` | «El líder podrá ingresar con su teléfono.» (solo compatibilidad) |
| Confirmar | `#btn-confirmar-aprobar` | Seguro: «Aprobar y asignar PIN» / «Reactivar y asignar PIN». Compat: «Aprobar acceso» / «Reactivar acceso». `.btn--primary` |

- Títulos: «Aprobar líder» (estado `pendiente`), «Reactivar líder» (estado `suspendido`); en compatibilidad «Aprobar acceso» / «Reactivar acceso».
- Éxito: cierre, toast «Líder aprobado. Ya puede acceder con su PIN.» (seguro) o «Acceso aprobado.» (compat). Error `PIN_INVALIDO` → error bajo `#aprobar-pin`; `NO_PERMITIDO` → «Esta acción no está permitida.»; `NO_ENCONTRADO` → «El perfil ya no existe.»; `NO_AUTORIZADO`; `ERROR_RED`.
- Foco inicial: `#aprobar-pin` en modo seguro; botón «Cancelar» en compatibilidad.

**SCR-04-D3 · Suspender líder (`#modal-suspender`, `.modal--sm`)**

| Elemento | id | Detalle |
|---|---|---|
| (oculto) | `suspender-id` | uuid del perfil |
| Texto | `#suspender-texto` | «¿Suspender a {nombre}? El líder no podrá ingresar y sus sesiones activas se cerrarán.» |
| Cancelar | botón `data-cerrar` | «Cancelar» (foco inicial) |
| Confirmar | `#btn-confirmar-suspension` | «Suspender», `.btn--danger` |

- No se abre para el propio perfil ni para `rol = admin` (esas acciones no se renderizan).
- Éxito: cierre, toast «Líder suspendido. Sus sesiones activas se cerraron.» (seguro) o «Acceso suspendido.» (compat); recarga. Errores: `NO_PERMITIDO`, `NO_ENCONTRADO`, `NO_AUTORIZADO`, `ERROR_RED`.

**SCR-04-D4 · Restablecer PIN (`#modal-restablecer-pin`, `.modal--md`)**

| Elemento | id | Detalle |
|---|---|---|
| (oculto) | `restablecer-id` | uuid del perfil |
| Resumen | `#restablecer-resumen` | Nombre del líder |
| PIN nuevo | `restablecer-pin` | `password`, `inputmode="numeric"`, `maxlength="8"`; etiqueta «PIN nuevo» |
| Confirmar PIN | `restablecer-pin-confirmar` | Etiqueta «Confirmar PIN nuevo» |
| Aviso | `.alert.alert--warning` | «Se cerrarán todas las sesiones del líder y deberá cambiar el PIN al ingresar.» |
| Confirmar | `#btn-confirmar-restablecer` | «Restablecer PIN», `.btn--danger` |

- Solo disponible en modo seguro; en compatibilidad el botón de la fila está deshabilitado con la leyenda.
- Éxito: cierre, toast «PIN restablecido. Las sesiones del líder se cerraron.», recarga. Errores: `PIN_INVALIDO` (bajo `#restablecer-pin`), `NO_PERMITIDO`, `NO_ENCONTRADO`, `NO_AUTORIZADO`.
- Foco inicial `#restablecer-pin`.

### 5.12 Impresión del panel (`.print-only #print-informe`)

- Bloque oculto en pantalla que se imprime con `imprimirPDF()`:
  - `.print-header`: logo `.print-logo`, «IGLESIA DE DIOS EN CASA — RED EBENEZER», versículo, «Informe Estadístico de Células | Líderes de Red: Mayvel Mora y Vanessa de Mora», `#print-periodo-texto` (período) y `#print-generado`.
  - `.print-kpis`: los 8 KPIs y los 5 segmentos (con «No disponible en el esquema actual» cuando corresponda).
  - `.print-charts-row`: imágenes `#print-img-serie`, `#print-img-categoria`, `#print-img-tipo`, `#print-img-segmentos` (cajas ocultas si el gráfico no tiene datos).
  - Tablas `.print-table`: `#print-tabla-por-periodo` (opcional) y `#print-tabla-lideres` (desglose por líder), `#print-tabla-inactivos`.
  - `.print-signatures`: «Mayvel Mora y Vanessa de Mora / Líderes de Red Ebenezer» y «Pastor Principal / Iglesia de Dios en Casa».
- `window.print()` se llama tras convertir los canvas a imagen y fijar `document.title`.

### 5.13 Permisos, modo y errores del panel

- Todas las escrituras pasan por `EbenezerAPI`; la UI no llama a Supabase directamente (regla de puerta de `MODULE_MATRIX.md`).
- Errores de escritura se muestran en el diálogo correspondiente y, tras cerrarlo, en `#alert-admin` con el código; nunca se muestra `error.message`.
- `NO_AUTORIZADO` en cualquier carga → redirección a `index.html` (sesión no válida) o `.state--forbidden` si la sesión es válida pero el rol no tiene permiso.
- La tabla y los KPIs no se rompen si una escritura falla: los datos previos permanecen y se informa el error.

### 5.14 Responsive

| Ancho | Comportamiento |
|---|---|
| ≥ 1280 px | Contenedor 1200 px; KPIs 4 columnas; gráficos 2 columnas; filtros en 4 columnas; tablas en formato tabla |
| 1024–1279 px | KPIs 4 columnas; gráficos 2 columnas; filtros en 3 columnas; tablas en formato tabla con scroll horizontal interno si es necesario |
| 768–1023 px | KPIs 2 columnas; gráficos 1 columna; filtros en 2 columnas; tablas anchas en tarjetas (`.data-table--cards-lg`); barra de herramientas con búsqueda a ancho completo |
| 320–767 px | 1 columna; KPIs en 1 columna (< 480) o 2 (≥ 480); botones de acciones de fila a ancho completo dentro de la tarjeta; paginación en dos filas; sin desborde de página |

### 5.15 Teclado y foco

- Orden general: skip link → navbar (Panel, Reportes, `#btn-reportar` si existe, Salir) → buscador de líderes → filtros de líderes → botones de acciones de la fila → paginación → filtros del informe → chips → acciones del resumen (CSV, Excel, PDF, Ver informe completo) → resúmenes `<summary>` de los gráficos → búsqueda del detalle → paginación del detalle → pie.
- En los diálogos: foco atrapado; `Escape` cierra si no hay envío en curso; al cerrar, el foco vuelve al botón que abrió el diálogo (si la fila desapareció por un filtro, al encabezado de la sección).
- Tras una carga de tabla, el foco no se mueve; los cambios de estado se anuncian con el toast (`aria-live="polite"`).

---

## 6. SCR-05 — Motor de reportes (`reportes.html`)

### 6.1 Ficha

| Campo | Valor |
|---|---|
| ID / nombre | SCR-05 · Motor de reportes |
| Ruta | `reportes.html` + query de filtros (`periodo`, `ref`, `inicio_semana`, `red`, `sector`, `celula`, `lider_id`, `categoria`, `tipo`, `q`, `desde`, `hasta`) |
| Módulo | MOD-09 (`reportes.html`, `js/reportes.js`, `css/reportes.css`; usa MOD-01…MOD-06, MOD-12, MOD-13) |
| Roles | `admin`, `lider_red` (sesión válida obligatoria; si no, redirección a `index.html`) |
| Requisitos | RF-010, RF-011, RF-012, RF-013, RF-018; RNF-003…008; CA-009, CA-010, CA-011, CA-012, CA-015; F-09 |
| Datos | `perfiles`, `reportes_celulas`, `capacidades`, `modo`, `informe` completo |
| Llamadas | `listarReportes()`, `listarPerfiles()` en paralelo, `construirInforme(...)`, `exportarDetalleCSV(informe)`, `exportarInformeExcel(informe)`, `imprimirInforme()` |

### 6.2 Wireframe (escritorio ≥ 1280 px)

```
┌ navbar ───────────────────────────────────────────────────────────────────────┐
│ [logo] RED EBENEZER        Panel   Reportes ●        [Nombre]          [Salir] │
└───────────────────────────────────────────────────────────────────────────────┘
 <main class="container">
 [modo-banner (compat/error)]
 [aviso-campos (alerta warning si faltan campos v3)]
 ┌ .report-header ──────────────────────────────────────────────────────────────┐
 │ [logo 52px]  IGLESIA DE DIOS EN CASA                                         │
 │              Reporte de Células — Red Ebenezer                               │
 │              “Hasta aquí nos ha ayudado Dios” — 1 Samuel 7:12               │
 │                                   Período: Semana del 21/12/2026 al 27/12/2026 │
 │                                   Generado: 23/12/2026, 10:45               │
 └──────────────────────────────────────────────────────────────────────────────┘
 [Exportar CSV] [Exportar Excel] [Exportar PDF / Imprimir]        (report-actions)
 ┌ Card #seccion-controles: Controles del informe ─────────────────────────────┐
 │ Período ▾ | Fecha de referencia | Desde | Hasta | Inicio de semana ▾         │
 │ Red ▾ | Sector ▾ | Célula ▾ | Líder ▾                                        │
 │ Categoría ▾ | Tipo de célula ▾ | Búsqueda [________________________]         │
 │ [Aplicar/Actualizar] [Limpiar]                                               │
 │ [chips de filtros activos]                                                   │
 └──────────────────────────────────────────────────────────────────────────────┘
 [alert-reportes]
 ┌ #seccion-kpis ───────────────────────────────────────────────────────────────┐
 │ Indicadores del período                                                      │
 │ [Células] [Asistentes] [Promedio] [Visitantes]                               │
 │ [Miembros nuevos] [Ofrenda] [Líderes activos] [Líderes inactivos]            │
 │ [Hombres] [Mujeres] [Jóvenes] [Jovencitas] [Niños]                           │
 └──────────────────────────────────────────────────────────────────────────────┘
 ┌ #seccion-graficos ───────────────────────────────────────────────────────────┐
 │ Evolución y distribución                                                     │
 │ [Serie temporal (ancho completo en xl)]   [Asistentes por categoría]         │
 │ [Células por tipo]                        [Distribución por segmento]         │
 └──────────────────────────────────────────────────────────────────────────────┘
 ┌ #seccion-alertas ────────────────────────────────────────────────────────────┐
 │ Alertas de inactividad · ventana de 30 días                                  │
 │ Tabla: Líder | Célula | Red* | Sector* | Teléfono | Último reporte | Días    │
 └──────────────────────────────────────────────────────────────────────────────┘
 ┌ #seccion-tablas ─────────────────────────────────────────────────────────────┐
 │ Desglose del período                                                         │
 │ Por período        [tabla de buckets actual vs anterior]                     │
 │ Por líder          [tabla]            Por célula      [tabla]                │
 │ Por categoría      [tabla]            Por tipo        [tabla]                │
 │ Detalle de reportes · N registros                                            │
 │ [tabla de 18 columnas, 25 filas por página]                                  │
 │ [Anterior] Mostrando 1–25 de 108 [Siguiente]                                 │
 └──────────────────────────────────────────────────────────────────────────────┘
 [bloque .print-only #print-informe]
 [footer .app-footer · mode-pill]
```

### 6.3 Cabecera del informe y acciones

- `.report-header`: logo 52 px, `.report-header__eyebrow` «Iglesia de Dios en Casa», `h1` «Reporte de Células — Red Ebenezer», `.report-header__verse` con el versículo, `#reporte-periodo` = `informe.periodo.etiqueta`, `#reporte-generado` = «Generado el DD/MM/YYYY a las HH:MM» (America/Caracas) a partir de `informe.generado_en`.
- `.report-actions.no-print` (`role="group" aria-label="Exportar informe"`): `#btn-exportar-csv` «Exportar CSV», `#btn-exportar-excel` «Exportar Excel», `#btn-exportar-pdf` «Exportar PDF / Imprimir».
- Los botones se deshabilitan mientras no haya informe (carga inicial o error) y se habilitan al terminar el cálculo. Exportar con el informe vacío produce archivos con cabeceras y ceros (CSV/Excel) o una impresión con «Sin datos en el período»; no se bloquea.

### 6.4 Controles (`#seccion-controles`)

- `#form-filtros` contiene los controles de §1.5 en el orden del wireframe: fila 1 (`periodo`, `fecha_referencia`, `desde`, `hasta`, `inicio_semana`), fila 2 (`red`, `sector`, `celula`, `lider_id`), fila 3 (`categoria`, `tipo`, `q`), y `.filter-actions` con `#btn-aplicar` y `#btn-limpiar`.
- `#desde`/`#hasta` solo se muestran (y habilitan) en `periodo = personalizado`; `#fecha_referencia` se oculta y deshabilita en ese caso.
- Al cargar: se leen los filtros de la URL, se validan y se aplican; los controles se rellenan con los valores efectivos. Si la URL trae un valor inválido, se ignora y se usa el valor por defecto sin mostrar error.
- Al aplicar (cambio, debounce de `q`, o submit): se valida el rango personalizado; si es inválido, se muestran errores bajo `#desde`/`#hasta`, no se recalcula y no se actualiza la URL. Si es válido, se construye el informe, se renderiza, se actualiza la URL con `history.replaceState` y se anuncia «Informe actualizado.» en `#alert-reportes` solo si la acción fue explícita (botón), no en cada cambio.
- `#btn-limpiar`: restablece `periodo = mes`, `fecha_referencia = hoyCaracas()`, `inicio_semana` por defecto, filtros vacíos, `desde`/`hasta` vacíos; recalcula y limpia la URL.

### 6.5 KPIs (`#seccion-kpis`)

- Mismos `id`, etiquetas, orden y reglas que el panel (§5.6): `#kpi-grid` con 8 tarjetas y `#segmentos` con 5.
- Si el período no tiene datos, los KPIs muestran ceros (no se ocultan); las tarjetas no disponibles muestran «No disponible en el esquema actual».
- La tendencia `nuevo` (porcentaje `null`) muestra el texto «nuevo» y el `aria-label` «Nuevo en este período: no había datos en el período anterior».
- `lideres_inactivos` usa la fecha `fin` del período evaluado y la ventana de 30 días; su comparativo es contra `fin_anterior` y su color de tendencia está invertido.

### 6.6 Gráficos (`#seccion-graficos`)

- Mismos `id` de canvas y `<details>` que el panel (§5.7): `#grafico-serie`, `#grafico-categoria`, `#grafico-tipo`, `#grafico-segmentos`; `#datos-serie`, `#datos-categoria`, `#datos-tipo`, `#datos-segmentos`.
- La serie temporal muestra todos los buckets de `informe.series.puntos` (etiquetas `dia: DD/MM`, `mes: MM/YYYY`, `anio: YYYY`) con su `actual` y `anterior` (si `anterior` es `null`, el punto anterior queda vacío); la granularidad se indica en la insignia y el subtítulo.
- La tabla alternativa de la serie (`#datos-serie`) replica las columnas de la tabla «Por período».

### 6.7 Alertas de inactividad (`#seccion-alertas`)

- Mismo contenido y columnas que §5.8: tabla `#tabla-inactivos` / `#tbody-inactivos`, vacío «Sin líderes inactivos en la ventana de 30 días», texto de la ventana de 30 días. Datos de `informe.alertas`.

### 6.8 Tablas de desglose (`#seccion-tablas`)

Todas las tablas usan `.data-table` + `.data-table--cards` o `.data-table--cards-lg`, `caption`, `th scope="col"` (y `scope="colgroup"` para los grupos de «Actual»/«Anterior»), `data-label` en cada `td`, y una fila de estado con `colspan` calculado si no hay datos.

**6.8.1 Por período** — `#tabla-por-periodo` / `#tbody-por-periodo`, `caption` «Serie por período»; `.data-table--cards-lg`.

| Columna | Origen (`series.puntos[i]`) | Notas |
|---|---|---|
| Período | `etiqueta` + rango `inicio`–`fin` (`.cell-sub`) | `etiqueta` según granularidad |
| Células (actual) / (anterior) | `actual.celulas` / `anterior?.celulas` | «—» si `anterior` es `null` |
| Asistentes (actual) / (anterior) | `actual.asistentes` / `anterior?.asistentes` | — |
| Visitantes (actual) / (anterior)† | `actual.visitantes` / `anterior?.visitantes` | Omitir si `!disponible.visitantes`; «—» si `null` |
| Miembros nuevos (actual) / (anterior)† | `actual.miembros_nuevos` / `anterior?.miembros_nuevos` | Omitir si `!disponible.miembros_nuevos` |
| Ofrenda (actual) / (anterior)† | `actual.ofrenda_centavos` / `anterior?.ofrenda_centavos` | Formato de moneda; omitir si `!disponible.ofrenda` |

- Encabezado agrupado: primera fila con «Período» (`rowspan="2"`), «Actual» y «Anterior» (`colspan` según columnas disponibles); segunda fila con las métricas.
- Sin datos: la serie siempre tiene buckets; se muestran con ceros y «—» en el anterior si no hay período anterior.

**6.8.2 Por líder** — `#tabla-por-lider` / `#tbody-por-lider`, `caption` «Desglose por líder»; `.data-table--cards-lg`.

| Columna | Origen (`desgloses.por_lider[i]`) | Notas |
|---|---|---|
| Líder | `etiqueta` + `.cell-sub` `nombre_celula` | — |
| Célula | `nombre_celula` o «Sin célula» | — |
| Red† / Sector† | `red` / `sector` | Solo si `disponible.red_sector`; «—» si `null` |
| Células | `celulas` | `.num` |
| Asistentes | `asistentes` | `.num` |
| Promedio | `promedio` | 2 decimales |
| Participación | `participacion_pct` | 1 decimal + «%» |
| Visitantes† | `visitantes` | Omitir si no disponible; «—» si `null` |
| Miembros nuevos† | `miembros_nuevos` | Omitir si no disponible |
| Ofrenda† | `ofrenda_centavos` | Formato de moneda; omitir si no disponible |

- Vacío: fila de estado «No hay reportes para los filtros seleccionados.» con `colspan` = número de columnas visibles.

**6.8.3 Por célula** — `#tabla-por-celula` / `#tbody-por-celula`, `caption` «Desglose por célula»; columnas: Célula (`etiqueta`), Líderes (`lideres`), Células (`celulas`), Asistentes (`asistentes`), Promedio (`promedio`), Participación (`participacion_pct` + «%»). Vacío con el mismo texto.

**6.8.4 Por categoría** — `#tabla-por-categoria` / `#tbody-por-categoria`, `caption` «Desglose por categoría»; columnas: Categoría (`etiqueta`), Células, Asistentes, Promedio, Participación. Las categorías sin datos aparecen con ceros (contrato §7.5); no se vacía la tabla mientras exista el informe.

**6.8.5 Por tipo** — `#tabla-por-tipo` / `#tbody-por-tipo`, `caption` «Desglose por tipo de célula»; columnas: Tipo (`etiqueta`), Células, Asistentes, Promedio, Participación. Igual que categoría: los tipos sin datos aparecen con ceros.

**6.8.6 Detalle** — `#tabla-detalle` / `#tbody-detalle`, `caption` «Detalle de reportes del período», `.data-table--cards-lg`; mismas 18/13 columnas que §5.10 (sin búsqueda local: la búsqueda es el filtro `q` del informe). Paginación `#paginacion-detalle` de 25 filas; `#contador-detalle` «Mostrando 1–25 de N» (`aria-live="polite"`). Vacío «No hay reportes para los filtros seleccionados.».

- **Paginación**: botones generados con `data-pagina="anterior"`, `data-pagina="siguiente"` y números; el botón de la página actual lleva `aria-current="page"`. Cambiar de página no recalcula el informe.
- **Búsqueda**: el filtro `q` del formulario se aplica en el motor (no hay un segundo buscador en el detalle). La tabla se actualiza al aplicar.

### 6.9 Exportaciones

| Botón | Acción | Resultado |
|---|---|---|
| `#btn-exportar-csv` | `EbenezerExport.exportarDetalleCSV(informe)` | Descarga `ebenezer_informe_<periodo.tipo>_<inicio>_<fin>.csv` (UTF-8 con BOM, `;`, CRLF, columnas de `exports.csv.columnas_detalle` omitiendo las no disponibles; ofrenda con coma decimal) |
| `#btn-exportar-excel` | `EbenezerExport.exportarInformeExcel(informe)` | Descarga `.xls` SpreadsheetML con hojas `Resumen`, `Por líder`, `Por célula`, `Por categoría`, `Por tipo`, `Detalle` |
| `#btn-exportar-pdf` | `imprimirInforme()` | Prepara imágenes de los gráficos, fija el título del documento y llama a `window.print()` |

- Tras CSV/Excel se muestra en `#alert-reportes.alert--success` «Informe exportado en CSV.» / «Informe exportado en Excel.» (y opcionalmente un toast). Si el navegador bloquea la descarga, se informa con «No se pudo descargar el archivo. Intenta de nuevo.» (`ERROR_DESCONOCIDO`).
- Los archivos se generan en el cliente; no se envían datos a ningún servidor distinto de Supabase.

### 6.10 Impresión (`#print-informe`)

- Contenido: `.print-header` (logo, título institucional, versículo, lideresas, `#print-periodo-texto`, `#print-generado`), línea de filtros aplicados (`#print-filtros`), `.print-kpis` (8 KPIs + 5 segmentos), `.print-charts-row` con `#print-img-serie`, `#print-img-categoria`, `#print-img-tipo`, `#print-img-segmentos`, títulos de sección `.print-section-title` y tablas `.print-table` para los desgloses (`#print-tabla-por-periodo`, `#print-tabla-por-lider`, `#print-tabla-por-celula`, `#print-tabla-por-categoria`, `#print-tabla-por-tipo`, `#print-tabla-detalle`) y alertas de inactividad (`#print-tabla-inactivos`), y `.print-signatures`.
- En pantalla este bloque está oculto (`.print-only`). Todo el contenido dinámico se escapa antes de insertarse.
- Sin controles, navbar, paginación ni botones en la impresión (`.no-print`).

### 6.11 Responsive

| Ancho | Comportamiento |
|---|---|
| ≥ 1280 px | Controles en 4 columnas; KPIs en 4 columnas; gráficos en 2 columnas; tablas en formato tabla (scroll horizontal interno si es necesario) |
| 1024–1279 px | Controles en 3 columnas; KPIs en 4; gráficos en 2; tablas `--cards-lg` pasan a tabla a partir de 1024 |
| 768–1023 px | Controles en 2 columnas; KPIs en 2; gráficos en 1; tablas anchas en tarjetas; cabecera del informe apilada |
| 320–767 px | 1 columna; KPIs en 1 (< 480) o 2 (≥ 480); acciones de exportación a ancho completo; `report-header` con logo arriba y metadatos en dos filas; sin desborde de página |

### 6.12 Teclado y foco

- Orden: skip link → navbar (Panel, Reportes, Salir) → controles del informe en el orden de §6.4 → «Aplicar/Actualizar» → «Limpiar» → chips (botones de quitar) → acciones de exportación → `<summary>` de cada gráfico → búsqueda no aplica → paginación del detalle → enlaces del pie.
- Al aplicar con error de rango, el foco va al primer campo inválido (`#desde` o `#hasta`). Al aplicar con éxito mediante el botón, se anuncia «Informe actualizado.» en `#alert-reportes` sin mover el foco.
- Los cambios de página del detalle mueven el foco al inicio de la tabla (`#tabla-detalle` con `tabindex="-1"`) y anuncian «Mostrando 26–50 de 108» mediante `#contador-detalle`.
- `Enter` en los controles del formulario aplica; `Espacio`/`Enter` abren los `<details>` de datos.

---

## 7. Navegación por teclado — resumen

| Pantalla | Recorrido principal | Atajos / comportamiento |
|---|---|---|
| SCR-01 | Skip → teléfono → (PIN) → Ingresar → registro → toggle admin → (email) → (contraseña/clave) → Entrar | `Enter` envía; el toggle actualiza `aria-expanded` y mueve el foco al primer campo del panel |
| SCR-02 | Skip → nombre → teléfono → categoría → Enviar → inicio de sesión | `Enter` envía |
| SCR-03 | Skip → Salir → formulario de reporte (fecha → categoría → tipo → ubicación → contadores → v3 → observaciones → Enviar) → buscar historial → acción del estado vacío o de error (si aplica) → cambio de PIN | Flechas ↑/↓ en inputs numéricos; `Enter` envía el formulario activo |
| SCR-04 | Skip → navbar → gestión de líderes (búsqueda, filtros, acciones, paginación) → filtros del informe → exportaciones y enlace → gráficos (`<summary>`) → búsqueda del detalle → paginación → pie | Diálogos con foco atrapado; `Escape` cierra; retorno de foco al disparador |
| SCR-05 | Skip → navbar → controles → Aplicar → Limpiar → chips → exportaciones → `<summary>` de gráficos → paginación del detalle → pie | `Enter` aplica filtros; `Escape` no aplica (no hay diálogos en esta pantalla) |

- **Foco visible** en todos los controles (`:focus-visible`, anillo de 3 px bronce; `--focus-color-on-dark` en superficies oscuras).
- **Sin trampas de foco** fuera de los `<dialog>`; el skip link es siempre el primer enfocable.
- **Orden DOM = orden visual**; no se usa `tabindex` positivo.

---

## 8. Permisos por pantalla y estado sin permiso

| Situación | SCR-01 / SCR-02 | SCR-03 | SCR-04 / SCR-05 |
|---|---|---|---|
| Sin sesión | Se muestra el formulario | Redirige a `index.html` | Redirige a `index.html` |
| Sesión de líder en pantalla admin | — | — | Redirige a `index.html` (no se renderiza el panel) |
| Sesión admin en `lider.html` sin sesión de líder (modo seguro) | — | Redirige a `index.html` (ADR-19) | — |
| Sesión válida pero rol sin permiso en la vista | — | `.state--forbidden` «No tienes autorización para esta acción.» + enlace «Volver al inicio» | `.state--forbidden` + enlace «Volver al inicio» |
| Sesión expirada | — | Redirige a `index.html?sesion=expirada` | Redirige a `index.html?sesion=expirada` |
| Acción no permitida en servidor (`NO_PERMITIDO`, `NO_AUTORIZADO`) | — | Alerta con el mensaje del contrato | Alerta/diálogo con el mensaje del contrato; no se rompe la tabla |
| Perfil admin no enlazado (`SIN_PERFIL_ADMIN`) | Alerta en `#auth-msg`; no se guarda sesión | — | — |

- La UI nunca muestra datos de otro líder a un `lider_celula` (el historial usa `app_reportes_mis`/consulta filtrada por `lider_id`). En modo seguro, RLS y RPC son la garantía.

---

## 9. Trazabilidad requisito → pantalla → controles

| Requisito | Pantalla(s) | Controles / secciones |
|---|---|---|
| RF-001 | SCR-01…05 | `#modo-banner`, `#mode-pill`, `ebenezer:modo-detectado` |
| RF-002 | SCR-01, SCR-03 | `#telefono`, `#pin`, `#btn-login`; `#seccion-pin` |
| RF-003 | SCR-01, SCR-04, SCR-05 | `#admin-email`, `#admin-password`, `#btn-admin-login`; `requerirSesionAdmin` |
| RF-004 | SCR-01…05 | Banner de compatibilidad; `#admin-password` como clave; ayudas de modo |
| RF-005 | SCR-02 | `#registro-form`, `#reg-nombre`, `#reg-telefono`, `#reg-categoria` |
| RF-006 | SCR-03 | `#reporte-form`, `#ubicacion`, `#grupo-v3`, `#total-asistentes`, `#btn-guardar` |
| RF-007 | SCR-03 | `#buscar-reportes`, `#tabla-mis-reportes`, `#tbody-mis-reportes`, estados vacío/error |
| RF-008 | SCR-03 | `#seccion-pin`, `#pin-actual`, `#pin-nuevo`, `#pin-confirmar`, `#pin-banner` |
| RF-009 | SCR-04 | `#seccion-lideres`, `#tabla-lideres`, filtros `lider-*`, `#modal-editar-perfil`, `#modal-aprobar`, `#modal-suspender`, `#modal-restablecer-pin` |
| RF-010 | SCR-04, SCR-05 | `#kpi-grid`, `#segmentos`, `#seccion-graficos`, `#seccion-desglose`, tablas de desglose |
| RF-011 | SCR-04, SCR-05 | `#periodo`, `#fecha_referencia`, `#desde`, `#hasta`, `#inicio_semana`; etiqueta de período |
| RF-012 | SCR-04, SCR-05 | Filtros de §1.5; `#tabla-inactivos`; KPIs, series y desgloses |
| RF-013 | SCR-04, SCR-05 | `#btn-exportar-csv`, `#btn-exportar-excel`, `#btn-exportar-pdf`, `#print-informe` |
| RF-018 | Todas | Logo sin alterar, versículo, «Mayvel Mora y Vanessa de Mora» |

---

## Observaciones para Planificador

1. **Columnas del historial del líder (contradicción documental, no bloqueante)**: el CA-006 habla de «las mismas 11 columnas (incluida Ubicación)», pero `SYSTEM_BLUEPRINT.md` §F-07 enumera 10 columnas base (Fecha, Ubicación, Categoría, Tipo, H, M, Jóv, Jovtas, Niños, Total). Con `reportes_ampliados = true` se añaden Visitantes, Miembros nuevos y Ofrenda. Este mapa especifica **10 columnas base y 13 con campos ampliados**, con `colspan` calculado dinámicamente. Se pide unificar el CA-006 o el listado de F-07; no se renombra ningún campo.
2. **Convención `index.html?sesion=expirada`**: el blueprint indica que el evento `ebenezer:sesion-expirada` redirige a `index.html` con aviso, pero no fija el mecanismo. Se propone el parámetro `sesion=expirada` (validado con `URLSearchParams`, igual que `registrado=1`) y se limpia con `history.replaceState`. Si el Planificador prefiere otro mecanismo, debe indicarlo antes de implementar.
3. **Contador de columnas de la tabla «Por período»**: se propone encabezado agrupado «Actual» / «Anterior» con las métricas de `MetricsBucket` (`celulas`, `asistentes`, `visitantes`, `miembros_nuevos`, `ofrenda_centavos`). No cambia el modelo `informe`; solo su presentación.
4. **Filtro de líder**: se incluyen perfiles con reportes históricos aunque estén suspendidos o pendientes, con sufijo de estado, para no perder trazabilidad. El contrato de filtros no cambia.
5. **Paginación de la gestión de líderes**: 25 filas por página, coherente con RNF-008, aunque el blueprint no lo detalla para esa tabla.
