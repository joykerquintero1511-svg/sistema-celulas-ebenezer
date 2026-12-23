# COMPONENT_SPECS — Red Ebenezer · Sistema de Control de Células (v3)

- Handoff 2 (AGENTE 2 DISEÑADOR) · Fecha: 2026-12-23 (America/Caracas)
- Insumos: `BRAND_TOKENS.json` (mismo directorio) y Handoff 1: `SYSTEM_BLUEPRINT.md`, `MODULE_MATRIX.md`, `API_CONTRACT.yaml`.
- Alcance: especificación de componentes reutilizables para `css/styles.css`, `css/reportes.css` y `css/print.css`. **No es código de aplicación**; el Programador implementa las clases, atributos y comportamientos aquí definidos.
- Regla de paridad: los nombres de entidades, campos, estados, roles, RPC y códigos de error son los del Handoff 1 y no se renombran. Las clases CSS son vocabulario de presentación y no sustituyen al contrato.
- Fuera de alcance: pantallas o módulos no listados en el Handoff 1 (no hay pantalla de configuración, ni CRUD de miembros/anfitriones, ni edición de reportes).

---

## 0. Convenciones

### 0.1 Nomenclatura y CSP

- **BEM ligero**: bloque (`.card`), elemento (`.card__header`), modificador (`.card--interactive`) y estado (`.is-loading`, `.is-invalid`, `.is-current`, `.is-revealed`). Los atributos ARIA y `data-*` son los hooks de comportamiento.
- **Sin estilos ni manejadores inline**: prohibidos `style="…"`, `<style>`, `onclick`, `oninput`, `onchange`, `onkeydown`, etc. Todo se enlaza con `addEventListener` y se muestra/oculta con el atributo `hidden` o clases. La CSP del blueprint (RNF-004) no admite `unsafe-inline`.
- **Iconografía**: SVG en línea embebido en el HTML con `aria-hidden="true"` y `focusable="false"` cuando es decorativo; los botones que solo llevan icono tienen `aria-label`. No se usan fuentes de iconos ni imágenes externas.
- **Contenido dinámico**: siempre `textContent` o `EbenezerUI.escaparHtml`; las plantillas de filas escapan cada interpolación (RNF-003). `observaciones` y `ubicacion` se muestran con `white-space: pre-wrap`.
- **Visibilidad**: `[hidden] { display: none !important; }` global. No se usa `style.display`.
- **Tokens**: todo valor visual sale de las variables de `BRAND_TOKENS.json → css_variables`. Los gráficos leen sus colores con `getComputedStyle(document.documentElement)`.

### 0.2 Mapa de renombres respecto del código actual

El código legado se reescribe; estos son los equivalentes para que no queden clases huérfanas.

| Legado (`css/styles.css` / HTML actual) | Canónico Handoff 2 | Nota |
|---|---|---|
| `.btn-primary` | `.btn.btn--primary` | Cambia el color del texto a `--stone-dark` por contraste AA (5,6:1) |
| `.btn-dark` | `.btn.btn--dark` | — |
| `.btn-outline` (navbar oscuro) | `.btn.btn--outline-light` | Para superficies claras existe `.btn--outline` |
| `.btn-reset` | `.btn.btn--outline` | — |
| `.btn-block` | `.btn.btn--block` | — |
| `.stat-card`, `.stats-grid` | `.kpi-card`, `.kpi-grid` | Se añaden tendencia, comparativo y estado no disponible |
| `.badge-cat` | `.badge.badge--categoria` | Se conserva el color bronce claro / `--bronze-ink` |
| `table.mobile-cards` | `table.data-table.data-table--cards` | Mismo comportamiento de tarjetas, con `data-label` por celda |
| `.print-hide-table`, `.print-stats-block`, `.cero-en-print` | `.print-only`, `.no-print`, `.print-exclude` | Impresión unificada admin + reportes |
| `#alert-box`, `.alert-error`, `.alert-success` | `.alert.alert--error`, `.alert.alert--success` | Se añaden `--warning`, `--info`, `--compat` |
| `.admin-toggle-btn`, `.admin-divider` | `.auth-toggle`, `.auth-divider` | Botón con `aria-expanded` / `aria-controls`; ver §3.5 |
| `.print-header`, `.print-stats-block`, `.print-signatures` (impresión) | Se conservan los nombres `.print-header`, `.print-table`, `.print-signatures` | Se amplían con `.print-kpis`, `.print-chart-box`, `.print-filters` |

### 0.3 Escala de capas

`--z-sticky` (navbar) 100 · `--z-dropdown` 200 · `--z-backdrop` 900 · `--z-dialog` 1000 · `--z-toast` 1100 · `--z-skip` 1200. El skip link queda por encima de todo.

---

## 1. Shell y navegación

### 1.1 Skip link

- Clase: `.skip-link` (`<a href="#contenido">Saltar al contenido</a>`), primer elemento enfocable del `<body>`.
- Oculto hasta recibir foco (`:focus`): aparece arriba a la izquierda, fondo `--stone-dark`, texto blanco, borde bronce, `z-index: var(--z-skip)`.
- Destino: `<main id="contenido" tabindex="-1">`; al activarlo el foco pasa al `main`.

### 1.2 Navbar (`.navbar`)

**Anatomía**

```html
<header class="navbar">
  <div class="navbar__brand">
    <img class="navbar__logo" src="img/logo-ebenezer.png" alt="Red Ebenezer" width="82" height="40">
    <div class="navbar__titles">
      <span class="navbar__title">RED EBENEZER</span>
      <span class="navbar__subtitle" id="nav-celula-nombre">Iglesia de Dios en Casa</span>
    </div>
  </div>
  <nav class="navbar__nav" aria-label="Secciones">
    <a class="navbar__link" href="admin.html" aria-current="page">Panel</a>
    <a class="navbar__link" href="reportes.html">Reportes</a>
  </nav>
  <div class="navbar__user">
    <span class="navbar__user-name" id="nav-user-name">Nombre del usuario</span>
    <a class="btn btn--outline-light btn--sm" id="btn-reportar" href="lider.html">+ Reportar Célula</a>
    <button class="btn btn--outline-light btn--sm" type="button" id="btn-salir">Salir</button>
  </div>
</header>
```

- **Fondo** `--stone-dark`, texto blanco, borde inferior `3px solid var(--bronze)`, `position: sticky; top: 0; z-index: var(--z-sticky)`.
- `.navbar__logo`: 40 px de alto, ancho automático (relación 1000:490), sin recorte.
- `.navbar__title`: 1.05 rem, 700, mayúsculas, `letter-spacing: .04em`. `.navbar__subtitle`: 0.75 rem, `--bronze`, una línea con `text-overflow: ellipsis` (el nombre completo queda en `title` y en el perfil).
- `.navbar__nav`: enlaces con `.navbar__link` (0.875 rem, 600, color `--on-dark-soft`). Hover/focus: texto blanco y subrayado de bronce que crece con `transform: scaleX` (220 ms). Activo: `aria-current="page"` + subrayado fijo `--bronze` + texto blanco. No se usa solo el color: el activo lleva además `aria-current`.
- `.navbar__user`: nombre con `max-width: 16ch` y elipsis, botones `.btn--outline-light.btn--sm`. En `admin.html`, `#btn-reportar` solo se renderiza si aplica la condición de ADR-19 (ver `SCREEN_MAP.md`).
- El botón «Salir» es `<button type="button">`; ejecuta `EbenezerAuth.cerrarSesion()`.
- **Variante líder**: sin `.navbar__nav`; el subtítulo muestra `nombre_celula` o «Iglesia de Dios en Casa».
- **Variante admin/reportes**: `.navbar__nav` con «Panel» y «Reportes».

**Responsive**

| Ancho | Comportamiento |
|---|---|
| ≥ 1024 px | Una fila de 64 px: marca a la izquierda, nav al centro, usuario a la derecha |
| 768–1023 px | Dos filas: marca + usuario arriba; nav debajo, alineada a la izquierda |
| < 768 px | Marca (logo 32 px de alto) y usuario en filas separadas; nav con `overflow-x: auto` y `white-space: nowrap`; botones de usuario de 44 px de alto mínimo; sin desborde de página |

**Accesibilidad**: `<header>` + `<nav aria-label="Secciones">`; contraste blanco sobre `--stone-dark` 18,8:1; foco visible con `--focus-color-on-dark`; las etiquetas de los botones no dependen del icono.

### 1.3 Banner de modo (`.mode-banner`)

Comunica el modo de operación detectado (`modo`), el aviso de compatibilidad y el fallo de detección. Se renderiza una sola vez por página en `#modo-banner` (en `index.html` y `registro.html` dentro de `.login-card`, antes de `#auth-msg`; en el resto, primer hijo de `<main>`).

```html
<div id="modo-banner" class="mode-banner mode-banner--compat" role="status" aria-live="polite">
  <span class="mode-banner__icon" aria-hidden="true">!</span>
  <p class="mode-banner__text">Modo compatibilidad temporal: los datos no están protegidos. Aplica las migraciones con el instalador.</p>
  <button type="button" class="btn btn--outline btn--sm mode-banner__action">Reintentar</button>
</div>
```

| Variante | Cuándo | Estilo | Contenido |
|---|---|---|---|
| `.mode-banner--compat` | `modo = compatibilidad` (RF-001/RF-004) | Fondo `--warning-bg`, borde izquierdo `4px solid var(--warning)`, texto `--warning-ink`; en `index.html`/`registro.html` se admite la misma variante sobre la tarjeta oscura con `--stone-card` de fondo y texto `--on-dark-soft` | Texto literal del blueprint: «Modo compatibilidad temporal: los datos no están protegidos. Aplica las migraciones con el instalador.» Sin botón de acción |
| `.mode-banner--error` | `detectarModo()` falla por red/HTTP (no por PGRST202/42883) | Fondo `--danger-bg`, borde `--danger`, texto `--danger-ink` | «No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.» + botón `.mode-banner__action` «Reintentar» (`data-accion="reintentar-modo"`) |
| `.mode-banner--seguro` | `modo = seguro` | No se muestra banner. Solo `.mode-pill` discreto en el pie de `index.html`/`registro.html`: «Modo seguro» | — |
| (oculto) | Mientras se detecta el modo | `hidden`; se muestra un `.skeleton` de una línea en su lugar si la detección tarda más de 300 ms | — |

- `role="status"` y `aria-live="polite"`; cuando aparece un error de detección se cambia a `role="alert"` para anunciarlo.
- En `index.html` y `registro.html` el banner de compatibilidad puede ir dentro de `.login-card`; en el resto va sobre fondo claro.
- **Regla**: el fallo de red nunca se presenta como compatibilidad (ADR-01 / F-01).

### 1.4 `.mode-pill`

Píldora informativa (no interactiva) con borde `--stone-line`, texto `--on-dark-muted`, 0.75 rem. En acceso: «Modo seguro» cuando corresponde; en el pie de `admin.html`/`reportes.html`: «Modo seguro · v3.0.0» o «Modo compatibilidad · v3.0.0» (la versión sale de `EBENEZER_CONFIG.APP_VERSION`).

### 1.5 Encabezado de página (`.page-header`)

```html
<div class="page-header">
  <div class="page-header__text">
    <p class="page-header__eyebrow">Administración</p>
    <h1 class="page-header__title">Panel administrativo</h1>
    <p class="page-header__subtitle">Gestión de líderes y resumen de reportes de células.</p>
  </div>
  <div class="page-header__actions">…</div>
</div>
```

- `.page-header__eyebrow`: `.overline` (12 px, 700, mayúsculas, `--bronze-ink`).
- Título `h1` (1.75 rem, 700; 1.5 rem en móvil), subtítulo `--text-muted` (máx. 70 ch).
- Acciones a la derecha en escritorio; debajo y a ancho completo en móvil (`flex-wrap`).
- En `reportes.html` se usa `.report-header` (§14); en `lider.html` el encabezado de página es opcional y breve (saludo + célula).

### 1.6 Contenedores y tarjetas

| Clase | Especificación |
|---|---|
| `.container` | `max-width: 1200px; margin-inline: auto; padding-inline: 1rem` (1.5rem ≥ 768, 2rem ≥ 1280). Nunca genera scroll horizontal de página |
| `.card` | Fondo `--surface`, borde `1px solid var(--border)`, radio `--radius-xl`, padding `--card-pad` (16/20/24), sombra `--shadow-sm`, margen inferior `--section-gap` |
| `.card--interactive` | Solo con `@media (hover: hover)`: hover `translateY(-2px)`, borde `--bronze-line`, sombra `--shadow-glow`; en `:focus-within` el mismo realce |
| `.card--flush` | Padding 0 para tablas a sangre; el encabezado y el pie recuperan su padding |
| `.card__header` | Flex con `justify-content: space-between`, `gap: .75rem`, `flex-wrap: wrap`, borde inferior `1px solid var(--bronze-light)` y padding inferior `.75rem` |
| `.card__title` | `h2`/`h3` 1.125–1.25 rem, 700, color `--text-main` |
| `.card__subtitle` | 0.875 rem, `--text-muted` |
| `.card__body` | Flujo vertical con `gap: 1rem` |
| `.card__footer` | Borde superior `--border`, padding superior `.75rem`, acciones alineadas a la derecha (en móvil, a ancho completo) |
| `.section` | Bloque con `margin-bottom: var(--section-gap)` y `scroll-margin-top: 84px` (para anclas bajo la navbar sticky) |
| `.section-title` | Título de sección con barra izquierda de bronce (`border-left: 4px solid var(--bronze); padding-left: .65rem`) |

---

## 2. Botones y enlaces

### 2.1 Botón base (`.btn`)

```html
<button class="btn btn--primary" type="submit" id="btn-guardar">
  <span class="btn__label">Enviar Reporte</span>
</button>
```

- `inline-flex`, `align-items: center`, `justify-content: center`, `gap: .5rem`, altura mínima `42px` (`.btn--sm` 36 px, `.btn--lg` 48 px), padding horizontal según tamaño, `border-radius: var(--radius-md)`, `font-weight: 600`, `font-size: .9375rem`, `line-height: 1.2`, `cursor: pointer`, `text-decoration: none`, `white-space: nowrap`, `transition: background-color var(--dur-fast) var(--ease-standard), color …, box-shadow …, transform var(--dur-instant)`.
- En móvil (`< 480px`) todo botón táctil mide al menos `44px` de alto; los botones de icono (`.btn--icon`) tienen `min-width: 44px; min-height: 44px` y `padding: 0`.
- `.btn--block` ancho 100 %. `.btn--responsive`: ancho 100 % por debajo de 480 px, ancho automático por encima.
- `.btn__icon` 18 px, `aria-hidden`; `.btn__spinner` círculo de 16 px con borde `2px solid currentColor` y animación `eb-spin` de 700 ms lineal.

### 2.2 Variantes

| Variante | Fondo / texto | Hover | Uso |
|---|---|---|---|
| `.btn--primary` | `--bronze` / `--stone-dark` (5,6:1) | fondo `--bronze-hover`, texto blanco (4,6:1) | Acción principal única por contexto: «Ingresar al Sistema», «Enviar Reporte», «Aplicar/Actualizar», «Filtrar», «Aprobar acceso» |
| `.btn--dark` | `--stone-dark` / blanco | fondo `--stone-hover` | Acciones secundarias de énfasis: «Exportar PDF / Imprimir» en el panel admin, encabezados de modal |
| `.btn--outline` | blanco / `--text-main`, borde `--border-strong` | fondo `--bronze-light`, borde `--bronze`, texto `--bronze-ink` | Acciones secundarias en superficies claras: «Limpiar», «Cancelar», «Reintentar», «Editar» |
| `.btn--outline-light` | transparente / `#f5f5f4`, borde `rgba(255,255,255,.38)` | fondo `rgba(255,255,255,.10)`, borde `--bronze` | Acciones dentro de `.navbar`, `.total-banner` o cabecera oscura: «Salir», «+ Reportar Célula» |
| `.btn--ghost` | transparente / `--text-main` | fondo `--border-subtle` | Acciones terciarias y de fila (iconos de tabla) |
| `.btn--danger` | `--danger` / blanco (4,8:1) | fondo `--danger-hover` | Confirmación destructiva: «Suspender líder» |
| `.btn--danger-outline` | blanco / `--danger-ink`, borde `--danger-border` | fondo `--danger-bg` | Acción de fila «Suspender» (no destructiva inmediata; abre confirmación) |
| `.btn--link` | transparente / `--bronze-ink`, subrayado | texto `--bronze`, subrayado grueso | Enlace dentro de texto o «Regístrate aquí» |
| `.btn--sm` / `.btn--lg` | — | — | Tablas, toolbar (sm); formularios de acceso (lg en `index`) |

### 2.3 Estados

| Estado | Cómo se ve | Cómo se implementa |
|---|---|---|
| Hover | Cambio de fondo/color según tabla; en `.btn--primary` invierte el texto a blanco | `:hover` solo con `@media (hover: hover)` |
| Focus | Anillo `3px` `--focus-color` con offset 2 px (en oscuro `--focus-color-on-dark`) | `:focus-visible`; nunca `outline: none` sin anillo |
| Active | `transform: scale(0.985)` + sombra interior, 90 ms | `:active` / `.is-pressed` |
| Disabled | Fondo `--disabled-bg`, texto `--disabled-text`, borde `--disabled-border`, `cursor: not-allowed`, sin hover | `disabled` + `aria-disabled="true"` cuando aplique; se explica el motivo con `.form-help` o `title` + texto visible (p. ej. «Requiere modo seguro (migraciones aplicadas)») |
| Loading | Conserva el ancho, oculta `.btn__label` con `opacity: 0`, muestra `.btn__spinner` centrado, `aria-busy="true"`, `disabled` | `.is-loading` + `disabled`; previene doble envío |
| Seleccionado | Borde bronce + fondo `--bronze-light` | `aria-pressed="true"` / `.is-active` (p. ej. «Acceso al Panel Administrativo» cuando está desplegado) |

**Accesibilidad**: el texto del botón es la etiqueta accesible; si se usa icono solo, `aria-label`. No se cambia el texto del botón durante la carga (solo spinner + `aria-busy`), para no romper el nombre accesible.

---

## 3. Formularios

### 3.1 Grupo de campo

```html
<div class="form-group">
  <label class="form-label" for="telefono">Número de teléfono <span class="form-label__optional">(obligatorio)</span></label>
  <input class="form-control" id="telefono" name="telefono" type="tel" autocomplete="tel" inputmode="tel"
         placeholder="Ej.: 0412-1234567" aria-describedby="telefono-help telefono-error" required>
  <p class="form-help" id="telefono-help">Se guarda sin espacios, guiones ni paréntesis.</p>
  <p class="form-error" id="telefono-error" hidden></p>
</div>
```

| Clase | Especificación |
|---|---|
| `.form-group` | Flujo vertical, `gap: .375rem`, margen inferior `1rem` |
| `.form-label` | 0.875 rem, 600, `--text-main`; en `.login-card`/`.card--dark` color `--on-dark-soft`. Siempre asociado con `for`/`id` |
| `.form-label__optional` | 0.75 rem, 400, `--text-muted` (en oscuro `--on-dark-muted`). Para campos opcionales se prefiere «(opcional)» |
| `.form-control` | Ancho 100 %, altura `42px`, padding `.625rem .75rem`, borde `1px solid var(--border)`, radio `--radius-md`, fondo blanco, texto `--text-main`, `font-size: .9375rem`; placeholder `--text-soft` |
| `select.form-control` | Misma altura; flecha nativa; opción vacía inicial «Selecciona…» cuando el campo lo requiera (p. ej. `#reg-categoria`); en el reporte, `categoria_celula` se preselecciona de `perfil.categoria_predeterminada` si existe |
| `textarea.form-control` | `min-height: 5.5rem`, `resize: vertical`, `max-height: 14rem`; `white-space: pre-wrap` |
| `.form-control--pin` | `text-align: center`, `letter-spacing: .35em`, `font-variant-numeric: tabular-nums`, `maxlength: 8`, `inputmode="numeric"`, `autocomplete="off"` |
| `.form-control--mono` | Para claves de acceso: `letter-spacing: .08em` |
| `.form-help` | 0.75 rem, `--text-muted`, `line-height: 1.4` |
| `.form-error` | 0.75 rem, 600, `--danger-ink`; se muestra con `hidden=false` y un icono `aria-hidden`; el campo recibe `aria-invalid="true"` y borde `--danger` |
| `.form-control.is-invalid` | Borde `1px solid var(--danger)`, fondo `#fff7f7` (derivado de `--danger-bg` aclarado), anillo de foco `0 0 0 3px rgba(220,38,38,.18)` |
| `.form-grid` | Grid; `--2`: 2 columnas ≥ 768 px, `--3`: 3 columnas ≥ 1024 px; 1 columna por debajo |
| `.form-actions` | Flex con `gap: .75rem`, `flex-wrap: wrap`, alineado a la derecha en ≥ 480 px; en móvil los botones ocupan el ancho |
| `.input-affix-group` | Envoltura para prefijo de moneda («Bs») + input; el prefijo es `.input-affix` (fondo `--surface-muted`, borde `--border`, texto `--text-muted`, no editable) y se asocia visualmente; el `label` sigue siendo del input |
| `.char-counter` | Contador de caracteres alineado a la derecha (`0/200`), 0.75 rem, `--text-muted`; cambia a `--warning-ink` al 90 % y a `--danger-ink` al superar el máximo (el envío ya está bloqueado) |

### 3.2 Estados del campo

| Estado | Borde / anillo | Notas |
|---|---|---|
| Normal | `--border` | Placeholder `--text-soft`, 4,8:1 |
| Hover | `--border-strong` | `@media (hover: hover)` |
| Focus | Borde `--bronze` + `box-shadow: var(--shadow-input-focus)` | Visible también con foco de ratón; en oscuro borde `--bronze` y anillo `--shadow-focus-dark` |
| Inválido | Borde `--danger` + `.form-error` visible | `aria-invalid="true"`, `aria-describedby` apunta al error |
| Disabled | `--disabled-bg`, texto `--disabled-text`, borde `--disabled-border` | Se acompaña de `.form-help` con el motivo exacto («Requiere migración 003», «Requiere modo seguro (migraciones aplicadas)») |
| Readonly | Fondo `--surface-muted`, borde discontinuo | Para datos calculados (total de asistentes, período) |

### 3.3 Validación y errores

- La validación de servidor manda; el cliente replica los límites del contrato antes de enviar (`API_CONTRACT.yaml → validation`).
- Al enviar con errores: no se hace la petición; se marca cada campo con `.is-invalid`, se muestra su `.form-error` y se mueve el foco al **primer** campo inválido; la alerta general del formulario indica «Revisa los campos marcados.» (código `VALIDACION`).
- Los errores del servidor con `campos` (mapa campo→mensaje) se pintan en el `.form-error` correspondiente; el texto visible es el mensaje seguro del contrato, nunca `error.message`.
- Al corregir un campo, su error se limpia en `input`/`change` (sin esperar al siguiente envío).
- `novalidate` en el `<form>` para controlar el mensaje propio y mantener el estilo; se conservan `required`, `min`, `max`, `maxlength`, `pattern`, `inputmode`, `autocomplete` como ayuda semántica.

### 3.4 Campos canónicos por formulario

| Formulario | `name` / `id` | Campo del contrato | Validación cliente (resumen) |
|---|---|---|---|
| Login líder | `telefono`, `pin` | `p_telefono`, `p_pin` | Teléfono normalizado `^\+?[0-9]{7,15}$`; PIN `^[0-9]{4,8}$` (solo modo seguro) |
| Login admin | `admin-email`, `admin-password` | email/contraseña (Supabase Auth) o clave legada | Email válido en modo seguro; contraseña no vacía; clave no vacía en compatibilidad |
| Registro | `reg-nombre`, `reg-telefono`, `reg-categoria` | `p_nombre`, `p_telefono`, `p_categoria` | Nombre 3–120; teléfono normalizado; categoría en `[Adultos, Jóvenes, Niños]` |
| Reporte | `fecha_reunion`, `categoria_celula`, `tipo_celula`, `ubicacion`, `hombres`, `mujeres`, `jovenes`, `jovencitas`, `ninos`, `observaciones`, `visitantes`, `miembros_nuevos`, `ofrenda` | `p_fecha_reunion`, `p_categoria`, `p_tipo`, `p_ubicacion`, segmentos, `p_observaciones`, `p_visitantes`, `p_miembros_nuevos`, `p_ofrenda` | Ver `SCREEN_MAP.md` SCR-03 y `API_CONTRACT.yaml → validation` |
| Cambio de PIN | `pin-actual`, `pin-nuevo`, `pin-confirmar` | `p_pin_actual`, `p_pin_nuevo` | 4–8 dígitos; nuevo ≠ actual; no repetido ni secuencial; confirmación igual |
| Editar perfil | `edit-nombre`, `edit-telefono`, `edit-celula`, `edit-categoria`, `edit-rol`, `edit-red`, `edit-sector`, `edit-anfitrion` | campos de `perfiles` editables | Longitudes y enums del contrato; `red/sector/anfitrion` solo si `red_sector` |
| Aprobar / restablecer PIN | `aprobar-pin`, `aprobar-pin-confirmar`, `restablecer-pin`, `restablecer-pin-confirmar` | `p_pin`, `p_pin_nuevo` | PIN válido + confirmación coincidente |

### 3.5 Patrón de acceso (`index.html` y `registro.html`)

Estas clases se usan en las dos pantallas de acceso; sustituyen los estilos inline que hoy tienen ambas páginas (hallazgo M-05 / B-02).

| Clase | Especificación |
|---|---|
| `.login-container` | `main` de acceso: `min-height: 100dvh`, flex centrado, padding `1.25rem`, fondo `radial-gradient(circle at top, var(--stone-glow) 0%, var(--stone-dark) 80%)` |
| `.login-card` | Fondo `--stone-card`, borde `1px solid var(--stone-line)`, radio `--radius-2xl`, ancho `100%`, `max-width: var(--container-login)`, padding `2rem` (`1.25rem` < 480 px), sombra `--shadow-lg`, texto `--on-dark-soft` |
| `.login-header` | Texto centrado, margen inferior `1.5rem`; `.login-logo` 140 px de ancho (`120px` en móvil), alto automático, `border-radius: var(--radius-md)`; `.verse` con `--text-verse`, `--bronze`, itálica; `h1` blanco, `--text-h1` (1.5rem en móvil) |
| `.form-title` | Título de sección dentro de la tarjeta (p. ej. «Acceso de líderes»): `1rem`, 700, blanco en `.login-card` o `--text-main` en tarjetas claras, margen inferior `.75rem` |
| `.auth-link` | Texto centrado, `.875rem`, `--on-dark-soft`; los enlaces usan `--bronze-bright` (contraste 10,3:1 sobre `--stone-card`) con subrayado al hover/focus |
| `.auth-divider` | Bloque separador: `border-top: 1px solid var(--stone-line)`, `margin-top: 1.25rem`, `padding-top: 1rem`, texto centrado |
| `.auth-toggle` | Botón plegable de ancho completo: fondo transparente, texto `--bronze-bright` 600, padding `.5rem`, radio `--radius-md`, `aria-expanded`; un chevron `aria-hidden` rota 180° cuando está expandido; hover fondo `rgba(255,255,255,.06)`; `:focus-visible` con `--focus-color-on-dark` |
| `.auth-panel` | `#admin-login-box`: fondo `--stone-dark`, borde `1px solid var(--stone-line-strong)`, radio `--radius-lg`, padding `1rem`, margen superior `1rem`, texto alineado a la izquierda |
| `.login-card .form-control` | Fondo `--stone-dark`, borde `--stone-line-strong`, texto blanco; placeholder `--on-dark-muted`; foco borde `--bronze` + `box-shadow: var(--focus-shadow-dark)`; inválido borde `--danger` |
| `.auth-footer` | Pie centrado dentro de `.login-card` (debajo del bloque de administración), margen superior `1.25rem`, contiene `.mode-pill` |

- Los campos del panel admin usan `.form-control--mono` para la clave en compatibilidad.
- En `.login-card` no se usan las utilidades de superficie clara (`.card`, `.alert--warning` con fondo claro): las variantes de alerta se adaptan con fondo semántico y texto oscuro, que mantienen contraste sobre la tarjeta.
- El foco de todos los controles dentro de `.login-card` usa `--focus-color-on-dark` (`--bronze-bright`).

---

## 4. Alertas y mensajes

### 4.1 Alerta (`.alert`)

```html
<div id="auth-msg" class="alert alert--error" role="alert" aria-atomic="true">
  <span class="alert__icon" aria-hidden="true">!</span>
  <div class="alert__body">
    <p class="alert__title">No se pudo iniciar sesión</p>
    <p class="alert__text">Teléfono o PIN incorrectos.</p>
    <p class="alert__meta">Intentos restantes: 3</p>
  </div>
  <button type="button" class="btn btn--ghost btn--sm alert__action" hidden>Reintentar</button>
</div>
```

| Variante | Fondo / borde / texto | Uso |
|---|---|---|
| `.alert--success` | `--success-bg` / `--success-border` / `--success-ink` | Confirmaciones: reporte enviado, PIN actualizado, perfil actualizado |
| `.alert--error` | `--danger-bg` / `--danger-border` / `--danger-ink` | Errores de envío, red, sesión, permisos |
| `.alert--warning` | `--warning-bg` / `--warning-border` / `--warning-ink` | Advertencias no bloqueantes: modo compatibilidad, búsqueda limitada a 20 registros, campos ampliados no disponibles |
| `.alert--info` | `--info-bg` / `--info-border` / `--info-ink` | Información: sesión expirada redirigida, PIN requerido |
| `.alert--compat` | Igual que `--warning`, con icono de escudo | Variante semántica del aviso de compatibilidad dentro de tarjetas claras |

- Borde izquierdo `4px solid currentColor`, radio `--radius-md`, padding `.75rem 1rem`, `display: flex; gap: .625rem; align-items: flex-start`.
- `.alert__icon`: círculo de 22 px con el símbolo; `aria-hidden="true"` (el texto ya comunica).
- `.alert__title` 0.875 rem 700; `.alert__text` 0.875 rem; `.alert__meta` 0.75 rem con `opacity` visual (usar `--text-muted`/color heredado).
- `.alert__action`: botón de reintento o enlace a la acción; se muestra solo cuando aplica.
- **Visibilidad**: el contenedor existe siempre en el HTML con `hidden`; al mostrar se quita `hidden`. Para cerrar se vuelve a poner `hidden` y se vacía el contenido.
- **Anuncio**: `index.html` y `registro.html` usan `#auth-msg` con `role="alert"` (errores y avisos de acceso). El resto usa `aria-live="polite"` + `aria-atomic="true"` y añade `role="alert"` cuando el mensaje es un error. El contenedor no se recrea (solo cambia su contenido) para que el lector lo anuncie.

### 4.2 Mensaje en línea (`.inline-msg`)

Texto de estado junto a un control (p. ej. «Mostrando los últimos 20 reportes»), 0.75 rem `--text-muted`, con icono opcional. No se anuncia por sí solo; si comunica el resultado de una acción, usar `.alert`.

### 4.3 `aria-live` por pantalla

| Pantalla | Contenedor | Atributos |
|---|---|---|
| `index.html` | `#auth-msg` | `role="alert" aria-atomic="true"` |
| `registro.html` | `#auth-msg` | `role="alert" aria-atomic="true"` |
| `lider.html` | `#alert-box`, `#pin-msg`, `#total-asistentes` | `aria-live="polite" aria-atomic="true"`; `#total-asistentes` anuncia el total |
| `admin.html` | `#alert-admin`, `#tbody-lideres` (estados), `#tbody-admin-reportes` | `aria-live="polite"` en la alerta; las filas de estado usan `role="status"` |
| `reportes.html` | `#alert-reportes`, `#kpi-grid` (solo el texto sr-only de carga), `#tbody-detalle` | `aria-live="polite"` en alerta; estados de tabla con `role="status"` |

---

## 5. Badges

### 5.1 Badge base (`.badge`)

```html
<span class="badge badge--activo"><span class="badge__dot" aria-hidden="true"></span>Activo</span>
```

- `inline-flex`, `align-items: center`, `gap: .375rem`, altura `1.5rem`, padding `0 .5rem`, radio `--radius-sm`, borde `1px solid`, `font-size: .75rem`, `font-weight: 700`, `white-space: nowrap`.
- El texto es obligatorio: el color y el punto son refuerzo, nunca el único portador del estado.
- El punto `.badge__dot` (7 px) usa el color `dot` del token.

### 5.2 Variantes

| Clase | Texto | Uso |
|---|---|---|
| `.badge--pendiente` | «Pendiente» | `estado = pendiente` (`aprobado=false`, `suspendido_en=null`) |
| `.badge--activo` | «Activo» | `estado = activo` (`aprobado=true`) |
| `.badge--suspendido` | «Suspendido» | `estado = suspendido` (`aprobado=false`, `suspendido_en≠null`) |
| `.badge--categoria` | «Adultos», «Jóvenes» o «Niños» | `categoria_celula` / `categoria_predeterminada`; sin punto |
| `.badge--rol` | «Administración», «Líder de red» o «Líder de célula» | `rol`; el valor literal se conserva en `data-valor` y en el `title` |
| `.badge--conteo` | «3 pendientes» | `#badge-pendientes` en la gestión de líderes; se actualiza tras cada carga |
| `.badge--neutral` | Texto neutro | Conteos de registros, granularidad de serie («Por día», «Por mes», «Por año») |

- Estados nunca traducidos a otros valores: el badge muestra el literal del enum `estado_perfil` capitalizado («Pendiente», «Activo», «Suspendido»).
- Los badges de rol son informativos; los permisos reales los aplica el servidor.

---

## 6. KPI cards, tendencia y segmentos

### 6.1 Rejilla (`.kpi-grid`)

- `display: grid; gap: var(--grid-gap); grid-template-columns: 1fr` (< 480 px), `repeat(2, minmax(0, 1fr))` (480–1023 px), `repeat(4, minmax(0, 1fr))` (≥ 1024 px).
- El panel admin y `reportes.html` muestran 8 KPIs en el mismo orden: `celulas`, `asistentes`, `promedio_asistentes`, `visitantes`, `miembros_nuevos`, `ofrenda`, `lideres_activos`, `lideres_inactivos`.
- Debajo, `.segment-grid` (5 tarjetas compactas `.kpi-card.kpi-card--segment`): `hombres`, `mujeres`, `jovenes`, `jovencitas`, `ninos`.

### 6.2 Tarjeta KPI (`.kpi-card`)

```html
<article class="kpi-card" id="kpi-asistentes" data-kpi="asistentes" aria-labelledby="kpi-asistentes-label">
  <div class="kpi-card__header">
    <h3 class="kpi-card__label" id="kpi-asistentes-label">Asistentes</h3>
  </div>
  <p class="kpi-card__value" id="kpi-asistentes-valor" data-valor="128">128</p>
  <p class="kpi-card__trend kpi-card__trend--sube" id="kpi-asistentes-tendencia"
     aria-label="Aumentó 12,5 % respecto al período anterior">
    <span class="kpi-card__arrow" aria-hidden="true"></span>
    <span>+12,5 %</span>
  </p>
  <p class="kpi-card__comparison" id="kpi-asistentes-anterior">Anterior: 114</p>
</article>
```

**Anatomía**

| Elemento | Especificación |
|---|---|
| `.kpi-card` | Fondo `--surface`, borde `1px solid var(--border)`, borde superior `4px solid var(--bronze)`, radio `--radius-xl`, padding `1.25rem` (1rem en móvil), sombra `--shadow-sm`, `min-width: 0` |
| `.kpi-card__label` | `.overline`: 12 px, 700, mayúsculas, `--text-muted`; sin cortar (wrap permitido) |
| `.kpi-card__value` | `--text-kpi`, 800, `--text-main`, `tabular-nums`, `line-height: 1.1`, `margin-top: .5rem`; admite un `.kpi-card__unit` (p. ej. moneda) |
| `.kpi-card__trend` | 0.8125 rem, 700; color según tendencia y sentido |
| `.kpi-card__arrow` | Triángulo CSS `aria-hidden`: arriba (sube), abajo (baja), guion (igual), destello/«nuevo» (sin flecha) |
| `.kpi-card__comparison` | 0.75 rem, `--text-muted`: «Anterior: …» con el valor anterior formateado; «Anterior: 0» cuando el período anterior no tuvo datos (tendencia `nuevo` o `igual` con ambos en cero) |
| `.kpi-card__unavailable` | Texto «No disponible en el esquema actual», 0.875 rem, 600, `--text-muted`, con icono de candado/info `aria-hidden`. Sustituye a valor, tendencia y comparativo |
| `.kpi-card--segment` | Variante compacta: padding `.875rem 1rem`, valor 1.375 rem, sin borde superior de 4 px (borde superior 2 px `--bronze-line`), tendencia solo con porcentaje y `aria-label` |

**Colores de tendencia (siempre con flecha + texto + `aria-label`)**

| Tendencia | Clase | Color | Flecha | Texto de variación |
|---|---|---|---|---|
| `sube` | `.kpi-card__trend--sube` | `--success-ink` | ▲ | `+12,5 %` (o `+1.234,5 %` con `Intl`) |
| `baja` | `.kpi-card__trend--baja` | `--danger-ink` | ▼ | `−8,3 %` (signo menos tipográfico) |
| `igual` | `.kpi-card__trend--igual` | `--text-muted` | — | `0 %` o `Sin cambios` |
| `nuevo` | `.kpi-card__trend--nuevo` | `--info-ink` | ✦ (o none) | `nuevo` (cuando `porcentaje === null` y `tendencia === 'nuevo'`) |

- **Inversión para `lideres_inactivos`**: `.kpi-card__trend--invertida` intercambia los colores (sube = malo → `--danger-ink`; baja = bueno → `--success-ink`). La flecha y el `aria-label` no se invierten: «Aumentó…» / «Disminuyó…».
- **Formato**: `celulas`, `asistentes`, `visitantes`, `miembros_nuevos`, `lideres_activos`, `lideres_inactivos` como enteros (`Intl.NumberFormat('es-VE')`); `promedio_asistentes` con 2 decimales; `ofrenda` como `Bs 1.234,56` con `EbenezerUI.formatearMoneda(kpi.actual, moneda)`.
- **`aria-label` de tendencia** (texto exacto):
  - `sube`: «Aumentó {porcentaje con coma decimal} % respecto al período anterior».
  - `baja`: «Disminuyó {porcentaje absoluto} % respecto al período anterior».
  - `igual`: «Sin cambios respecto al período anterior».
  - `nuevo`: «Nuevo en este período: no había datos en el período anterior».
  - `no disponible`: el valor y la tarjeta usan «No disponible en el esquema actual».
- El `aria-label` va en `.kpi-card__trend` (o en la tarjeta si se prefiere un solo nombre); el texto visible no se oculta a lectores. No usar `aria-live` en el valor animado.
- **Contador animado**: al pintar por primera vez, `.kpi-card__value` pasa de 0 al valor final en 700 ms (`requestAnimationFrame`, easeOutCubic). El valor final está en `data-valor` y se escribe como `textContent` al terminar; con `prefers-reduced-motion: reduce` se escribe directamente. No animar si el valor no es finito.
- **Loading**: `.kpi-card.is-loading` muestra `.skeleton--title` (60 % ancho), `.skeleton--number` (70 % ancho, 2rem alto) y `.skeleton--text` (45 %); conserva la altura mínima de la tarjeta para evitar saltos. `aria-busy="true"` en `.kpi-grid`.
- **Vacío**: con el informe vacío se muestran ceros reales (`0`, `0,00`, `Bs 0,00`) y tendencia `igual`/`nuevo` según el motor; no se sustituyen por «—» salvo `disponible=false`. Los KPIs no desaparecen.

---

## 7. Filtros, búsqueda y chips

### 7.1 Barra de filtros (`.filters-bar`)

```html
<form class="filters-bar" id="form-filtros" novalidate>
  <div class="filter-field">
    <label class="form-label" for="periodo">Período</label>
    <select class="form-control" id="periodo" name="periodo">…</select>
  </div>
  …
  <div class="filter-actions">
    <button class="btn btn--primary" type="submit" id="btn-aplicar">Aplicar/Actualizar</button>
    <button class="btn btn--outline" type="button" id="btn-limpiar">Limpiar</button>
  </div>
</form>
```

- `display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: .85rem; align-items: end`. En ≥ 1280 px admite 4 columnas; en móvil 1 columna.
- `.filter-field` agrupa label + control + `.form-help`/`.form-error`; `min-width: 0` para que los selects no desborden.
- `.filter-field--wide` ocupa dos columnas en ≥ 1024 px (`grid-column: span 2`), p. ej. la búsqueda `q`.
- `.filter-actions`: `display: flex; gap: .5rem; align-items: center; flex-wrap: wrap`; en móvil ambos botones a ancho completo.
- Los filtros deshabilitados (`red`, `sector` con `!red_sector`) llevan `disabled`, `aria-describedby` al `.form-help` con el texto **«Requiere migración 003»**, y el campo se muestra atenuado. No se oculta: se explica.
- Los campos que solo aplican a un período (`desde`, `hasta` en personalizado; `fecha_referencia` fuera de personalizado) se ocultan con `hidden` y se deshabilitan para no enviar valores. Al cambiar `periodo`, el foco no se mueve salvo que el campo enfocado desaparezca; en ese caso pasa al siguiente control visible.
- Al cambiar un control se recalcula el informe (debounce 250 ms para `q`), y el botón «Aplicar/Actualizar» (submit) fuerza el recálculo. `Enter` dentro del formulario aplica.

### 7.2 Búsqueda (`.search-field`)

```html
<div class="search-field">
  <label class="visually-hidden" for="buscar-lider">Buscar líderes</label>
  <span class="search-field__icon" aria-hidden="true">⌕</span>
  <input class="form-control search-field__input" id="buscar-lider" type="search" placeholder="Buscar por nombre, teléfono o célula" autocomplete="off">
</div>
```

- Icono decorativo a la izquierda (padding-left del input para no solaparlo), sin botón de limpiar propio (el navegador aporta el nativo de `type="search"`).
- Búsquedas con debounce de 250 ms (`EbenezerUI.debounce`).
- En `lider.html`, el placeholder es «Buscar por ubicación, observaciones o fecha».
- En el detalle de admin, `#buscar-detalle` filtra el detalle ya construido por el motor (sin volver a consultar la BD).

### 7.3 Chips de filtros activos (`.filter-chips`)

- Lista de chips (`.filter-chip`) que resume los filtros aplicados: «Período: Mensual», «Red: Norte», «Búsqueda: “oración”». El chip es una etiqueta; su único elemento interactivo es el botón `.filter-chip__remove` (cuando existe), con `aria-label="Quitar filtro Red"`, que limpia ese filtro y recalcula.
- En `reportes.html` y `admin.html` se muestran entre la barra de filtros y los KPIs. Si no hay filtros activos (aparte del período), la lista se oculta.

---

## 8. Tablas, paginación y tarjetas móviles

### 8.1 Estructura y contenedor

```html
<div class="table-responsive" role="region" aria-label="Detalle de reportes" tabindex="0">
  <table class="data-table data-table--cards-lg" id="tabla-admin-reportes">
    <caption class="data-table__caption">Detalle de reportes recibidos en el período</caption>
    <thead>
      <tr><th scope="col">Fecha</th>…<th scope="col" class="num">Total</th></tr>
    </thead>
    <tbody id="tbody-admin-reportes">…</tbody>
  </table>
</div>
```

- **Convención de IDs**: la tabla es `id="tabla-<nombre>"` y su cuerpo es `id="tbody-<nombre>"` (p. ej. `tabla-detalle` / `tbody-detalle`, `tabla-mis-reportes` / `tbody-mis-reportes`, `tabla-lideres` / `tbody-lideres`). El controlador solo reemplaza el contenido del `tbody`.
- `.table-responsive`: `overflow-x: auto; -webkit-overflow-scrolling: touch; border-radius: var(--radius-lg)`; foco visible al desplazarse con teclado (el contenedor es enfocable porque puede haber scroll).
- `<caption class="data-table__caption">`: visible o `.visually-hidden`; describe la tabla y, si aplica, el período.
- `th` siempre con `scope="col"`; los encabezados agrupados usan `scope="colgroup"`.
- `.data-table`: `width: 100%; border-collapse: collapse; font-size: .875rem`. Cabecera `th` con fondo `--stone-dark`, texto blanco, `border-bottom: 3px solid var(--bronze)`, `white-space: nowrap`, padding `.75rem .625rem`. Celdas con borde inferior `--border`, padding `.75rem .625rem`, alineación superior.
- `.num`: alineación a la derecha y `font-variant-numeric: tabular-nums`. Los encabezados numéricos también llevan `.num`.
- `.cell-main` (texto principal, 600) y `.cell-sub` (0.75 rem, `--text-muted`): para nombre + teléfono, líder + ubicación.
- `.cell-wrap`: `white-space: pre-wrap; overflow-wrap: anywhere; min-width: 180px; max-width: 340px` para `observaciones` y `ubicacion`.
- `.cell-nowrap`: `white-space: nowrap` para fechas, badges y números.
- `.row-actions`: `display: flex; flex-wrap: wrap; gap: .375rem` para los botones de acción de fila (`.btn--sm`); nunca se ocultan acciones primarias en móvil.
- Hover de fila: fondo `--surface-raised` en 140 ms (solo puntero fino). Sin animar alturas.
- Cebra opcional: no se usa en pantalla (solo en impresión) para no competir con las tarjetas móviles.
- **Estados dentro de la tabla**: fila `<tr class="table-state"><td colspan="{N}">…</td></tr>`, con `N` calculado por `EbenezerUI.renderEstado` (nunca un número fijo a mano). El `td` contiene el bloque `.state--compact` con icono, título, texto y acción de reintento si aplica; `role="status"` para carga/vacío y `role="alert"` para error.

### 8.2 Tarjetas móviles

- `.data-table--cards`: por debajo de **768 px** la tabla se presenta como tarjetas.
- `.data-table--cards-lg`: por debajo de **1024 px** (tablas anchas: detalle, por líder, por período, inactivos).
- Mecanismo:
  - `thead` se oculta visualmente con la técnica `.visually-hidden` (no `display: none`) para conservar la semántica; cada `td` lleva `data-label="Nombre de la columna"` (el mismo texto que su `th`).
  - `table`, `tbody`, `tr`, `td` pasan a `display: block`; cada `tr` es una tarjeta con fondo `--surface-muted`, borde `--border`, radio `--radius-lg`, padding `.65rem .8rem`, margen inferior `.75rem`.
  - Cada `td` es una fila flex `justify-content: space-between; gap: .75rem; text-align: right; border-bottom: 1px solid var(--border)`; el pseudo-elemento `::before { content: attr(data-label); font-weight: 700; color: var(--text-main); text-align: left; flex: 0 0 42%; }` muestra la etiqueta.
  - La primera celda de la tarjeta (`.cell-main`) puede ir a ancho completo sin `::before` si actúa como título de la tarjeta (clase `.data-table__title-cell`).
  - Las celdas con `colspan` (estados) no muestran `::before` y se centran.
  - Los botones de acción quedan a ancho completo o en una fila propia al final de la tarjeta.
- En modo tarjetas no hay scroll horizontal de tabla; la página nunca desborda a 320 px.
- Los datos nunca se eliminan en móvil: todas las columnas se muestran como pares etiqueta/valor.

### 8.3 Paginación (`.pagination`)

```html
<nav class="pagination" aria-label="Paginación del detalle">
  <button class="btn btn--outline btn--sm pagination__btn" type="button" data-pagina="anterior">Anterior</button>
  <span class="pagination__info">Mostrando 1–25 de 108 · Página 1 de 5</span>
  <button class="btn btn--outline btn--sm pagination__btn" type="button" data-pagina="siguiente">Siguiente</button>
</nav>
```

- Tamaño de página: **25 filas** (RNF-008 y blueprint §7.5). En tablas con búsqueda, al cambiar la búsqueda se vuelve a la página 1.
- Botones «Anterior»/«Siguiente» con `disabled` en los extremos, más números de página si hay más de 5 (máximo 5 botones numéricos + elipsis). El actual lleva `aria-current="page"` y `.is-current`.
- `.pagination__info` usa `aria-live="polite"` para anunciar «Mostrando 1 a 25 de 108».
- Si hay 0 o 1 página, la paginación se oculta.
- En móvil los botones se reparten en dos filas y la información va arriba.

### 8.4 Barra de herramientas de tabla (`.table-toolbar`)

- Flex con `flex-wrap: wrap; gap: .75rem; align-items: flex-end; justify-content: space-between`; contiene búsqueda, filtros y metadatos (conteo de registros, badge de pendientes).
- En móvil: búsqueda a ancho completo, filtros en grid de 1 columna y metadatos debajo.
- `.table-toolbar__meta` muestra «N registros» con `aria-live="polite"`.

---

## 9. Modales y confirmaciones (`<dialog>`)

### 9.1 Modal base

```html
<dialog class="modal modal--md" id="modal-editar-perfil" aria-labelledby="modal-editar-titulo">
  <div class="modal__header">
    <div>
      <h2 class="modal__title" id="modal-editar-titulo">Editar perfil</h2>
      <p class="modal__subtitle" id="modal-editar-subtitulo">Actualiza los metadatos del líder.</p>
    </div>
    <button type="button" class="btn btn--ghost btn--icon modal__close" data-cerrar aria-label="Cerrar ventana">×</button>
  </div>
  <div class="modal__body">
    <div class="alert alert--error" id="modal-editar-alerta" role="alert" aria-atomic="true" hidden></div>
    <form class="modal__form" id="form-editar-perfil" novalidate>…</form>
  </div>
  <div class="modal__footer">
    <button type="button" class="btn btn--outline" data-cerrar>Cancelar</button>
    <button type="submit" class="btn btn--primary" form="form-editar-perfil" id="btn-guardar-perfil">Guardar cambios</button>
  </div>
</dialog>
```

- Se abre con `dialog.showModal()` (foco atrapado y `::backdrop` nativos). `::backdrop { background: var(--scrim); }`.
- `.modal`: ancho `min(100% - 2rem, var(--modal-w-md))`, `max-height: min(90vh, 760px)`, padding `0`, borde `1px solid var(--stone-line)`, radio `--radius-xl`, fondo `--surface`, sombra `--shadow-xl`; `display: flex; flex-direction: column` cuando está abierto (`dialog[open]`). `.modal--sm` 400 px, `.modal--md` 560 px, `.modal--lg` 720 px.
- `.modal__header`: `display: flex; justify-content: space-between; gap: 1rem; padding: 1.25rem 1.5rem; background: var(--stone-dark); color: #fff; border-bottom: 3px solid var(--bronze); border-radius: var(--radius-xl) var(--radius-xl) 0 0`. Título blanco 1.125 rem 700; subtítulo `--on-dark-soft` 0.875 rem.
- `.modal__body`: `padding: 1.5rem; overflow-y: auto; display: grid; gap: 1rem`.
- `.modal__footer`: `padding: 1rem 1.5rem; border-top: 1px solid var(--border); display: flex; gap: .75rem; justify-content: flex-end; flex-wrap: wrap; background: var(--surface-muted); border-radius: 0 0 var(--radius-xl) var(--radius-xl)`. En móvil, botones a ancho completo con la acción principal primero en el DOM o al final visual.
- `.modal__close`: icono «×» con `aria-label="Cerrar ventana"`, foco visible.
- **Cierre**: `Escape` (comportamiento nativo del `<dialog>`, que se intercepta en `cancel` si hay envío en curso), botón cerrar, botón Cancelar y clic en el backdrop (solo si no hay envío en curso). Al cerrar se restaura el foco en el disparador y se limpia el formulario.
- **Foco inicial**: en formularios, el primer campo editable; en confirmaciones destructivas, el botón «Cancelar» (`.modal__footer .btn--outline`).
- **Doble envío**: al enviar, el botón de confirmación pasa a `.is-loading` con `disabled` y `aria-busy="true"`; el modal no se cierra hasta recibir respuesta. Si hay error, se muestra `.alert--error` dentro de `.modal__body` y el foco va a la alerta o al campo inválido.
- Al cerrar con éxito: `dialog.close()`, el foco vuelve al disparador, se emite `ebenezer:datos-actualizados` (lo hace la capa de datos) y se muestra el toast/alert de éxito.
- **Responsive**: en `< 480px` el diálogo ocupa `calc(100vw - 1rem)` y se alinea al fondo (`margin-top: auto`) con `max-height: 92vh`; los campos del formulario pasan a una columna.

### 9.2 Diálogos canónicos del panel administrativo

| id | Tamaño | Título | Contenido | Acción primaria | Foco inicial |
|---|---|---|---|---|---|
| `#modal-editar-perfil` | `--lg` | «Editar perfil» | Campos `edit-nombre`, `edit-telefono`, `edit-celula`, `edit-categoria`, `edit-rol`, `edit-red`, `edit-sector`, `edit-anfitrion` (los tres últimos solo con `red_sector`); ayuda de que el rol `admin` no usa PIN | «Guardar cambios» → `actualizarPerfil(id, cambios)` | `#edit-nombre` |
| `#modal-aprobar` | `--md` | «Aprobar líder» / «Reactivar líder» (compat: «Aprobar acceso») | Nombre y teléfono del líder; en modo seguro PIN (`#aprobar-pin`) y confirmación (`#aprobar-pin-confirmar`) con la ayuda «Entrega este PIN al líder por un canal privado. Deberá cambiarlo al ingresar.»; en compatibilidad solo texto de confirmación «El líder podrá ingresar con su teléfono.» | «Aprobar y asignar PIN» / «Aprobar acceso» → `aprobarLider(id, pin)` | `#aprobar-pin` (seguro); botón «Cancelar» en compatibilidad |
| `#modal-suspender` | `--sm` | «Suspender líder» | Nombre del líder y consecuencia: «El líder no podrá ingresar y sus sesiones activas se cerrarán.» | Botón `.btn--danger` «Suspender» → `suspenderLider(id)` | Botón «Cancelar» |
| `#modal-restablecer-pin` | `--md` | «Restablecer PIN» | PIN nuevo (`#restablecer-pin`) y confirmación (`#restablecer-pin-confirmar`); aviso «Se cerrarán todas las sesiones del líder y deberá cambiar el PIN al ingresar.» | Botón `.btn--danger` «Restablecer PIN» → `restablecerPin(id, pin)` | `#restablecer-pin` |

- Los modales de aprobar y restablecer usan `.btn--primary` para aprobar y `.btn--danger` para restablecer (acción sensible). «Suspender» usa `.btn--danger`.
- El PIN nunca se muestra en claro tras enviarlo; los campos se limpian al cerrar.
- El diálogo de confirmación de suspensión no se abre si el perfil es el propio usuario o `rol = admin`: en esos casos la acción no se renderiza (ver `SCREEN_MAP.md`).

---

## 10. Contadores de asistencia

```html
<fieldset class="attendance">
  <legend class="attendance__legend">Asistencia por grupo</legend>
  <div class="demo-grid">
    <div class="demo-box" data-campo="hombres">
      <label class="demo-box__label" for="hombres">Hombres</label>
      <div class="counter-control">
        <button type="button" class="counter-btn" data-accion="menos" data-campo="hombres" aria-label="Quitar uno a Hombres">−</button>
        <input type="number" class="counter-input" id="hombres" name="hombres" value="0" min="0" max="10000" step="1" inputmode="numeric" aria-describedby="hombres-error">
        <button type="button" class="counter-btn" data-accion="mas" data-campo="hombres" aria-label="Sumar uno a Hombres">+</button>
      </div>
      <p class="form-error" id="hombres-error" hidden></p>
    </div>
    …
  </div>
</fieldset>
```

- `.attendance`: `border: 0; margin: 1rem 0; padding: 0`; `.attendance__legend`: 0.9 rem, 700, `--text-main`, margen inferior `.5rem` (sustituye al `<label>` suelto actual, que no estaba asociado a los inputs).
- `.demo-grid`: `display: grid; grid-template-columns: repeat(auto-fit, minmax(132px, 1fr)); gap: .85rem`; en 360 px caben 2 columnas, en 320 px pasa a 1 columna y en escritorio se muestran 5 columnas.
- `.demo-box`: fondo `--surface-muted`, borde `1px solid var(--border)`, radio `--radius-lg`, padding `.75rem`, texto centrado; `:focus-within` borde `--bronze` + `box-shadow: var(--shadow-glow-soft)`.
- `.demo-box__label`: 0.85 rem, 700, `--text-main`, `display: block`, margen inferior `.5rem`; asociado con `for` al input.
- `.counter-control`: `display: flex; align-items: center; justify-content: center; gap: .4rem`.
- `.counter-btn`: 40×40 px (44×44 en táctil), borde `--border`, fondo blanco, radio `--radius-md`, texto `--stone-dark`, 1.2 rem, 700; hover fondo `--bronze-light` y borde `--bronze`; active `scale(.96)`; `:disabled` cuando se alcanza el mínimo/máximo (0 o 10000). `aria-label` explícito; `aria-controls` al input si se desea.
- `.counter-input`: 56 px de ancho, centrado, 1.1 rem, 700, `tabular-nums`, borde `--border`, radio `--radius-sm`; sin flechas nativas (`appearance: textfield`). Acepta solo enteros 0..10000; si se escribe un valor inválido se marca `.is-invalid` y se informa en el `.form-error` del `.demo-box`.
- `.total-banner`: fondo `--stone-dark`, texto blanco, radio `--radius-lg`, padding `.85rem 1.25rem`, borde izquierdo `5px solid var(--bronze)`, flex `space-between`, `margin: 1rem 0`. `.total-banner__label` (0.9 rem, 600), `.total-banner__value` (1.5 rem, 800, `--bronze-bright`, `tabular-nums`). El valor tiene `aria-live="polite" aria-atomic="true"`; al cambiar, destello de 320 ms (`@keyframes eb-count-flash`). Si el total es 0, el banner muestra «0» y un `.total-banner__hint` «Registra al menos 1 asistente» en `--warning-border`.
- Los contadores nunca se deshabilitan durante el envío (solo el botón de envío); si el envío tiene éxito se reinician a 0 y el foco permanece en el botón de envío o en la alerta de éxito.
- Sin JS no se puede enviar: el formulario depende de los listeners; se documenta como requisito de la app (no hay fallback).

---

## 11. Skeletons

| Clase | Forma | Uso |
|---|---|---|
| `.skeleton` | Bloque con fondo base `--border`, radio `--radius-sm`, `overflow: hidden`, `position: relative` | Base |
| `.skeleton::after` | Barrido `linear-gradient(90deg, transparent, rgba(255,255,255,.55), transparent)` animado 1400 ms lineal infinito | Con `prefers-reduced-motion` se desactiva (fondo plano) |
| `.skeleton--text` | Altura `.875rem`, ancho 100 % (modificable con clases de ancho) | Líneas de texto |
| `.skeleton--title` | Altura `1.25rem`, ancho 55 % | Títulos de tarjeta |
| `.skeleton--number` | Altura `2rem`, ancho 60 % | Valor de KPI |
| `.skeleton--circle` | `border-radius: 50%`, 36×36 px | Avatares/iconos |
| `.skeleton--chart` | Altura `var(--chart-h)` (220 px en móvil), ancho 100 % | Gráficos |
| `.skeleton--row` | Altura `2.75rem`, ancho 100 % | Filas de tabla (representadas como `<tr><td colspan=N>`) |
| `.skeleton--button` | Altura `42px`, ancho `120px` | Botones en carga (no suele usarse; preferir `.btn.is-loading`) |

- **Región de carga**: `.skeleton-region` con `role="status"` y un `.visually-hidden` «Cargando…»; `aria-busy="true"` en el contenedor que se está cargando.
- **Tablas**: `EbenezerUI.renderSkeletonFilas(tbody, {filas, columnas})` inserta filas con una única celda `colspan=columnas` que contiene `filas` bloques `.skeleton--row`; o filas con celdas skeleton por columna. Debe reservar la altura aproximada de las filas reales (44 px por fila) para evitar saltos.
- **KPIs**: 8 tarjetas con la estructura de §6.2 en estado `.is-loading`.
- **Gráficos**: `.chart-wrapper` con `.skeleton--chart` superpuesto; el canvas permanece oculto hasta tener datos.
- **Duración**: solo se muestra si la carga tarda más de ~150 ms; al terminar se reemplaza por el contenido real sin animación de layout.
- **Accesibilidad**: los skeletons son decorativos (`aria-hidden="true"` en los bloques) y el texto «Cargando…» es el único anuncio; al terminar, la región pasa a `aria-busy="false"`.

---

## 12. Estados vacíos y de error (`.state`)

```html
<div class="state state--empty" role="status">
  <span class="state__icon" aria-hidden="true">▤</span>
  <h3 class="state__title">Aún no has enviado reportes</h3>
  <p class="state__text">Cuando envíes tu primer reporte aparecerá aquí.</p>
  <div class="state__actions">
    <button type="button" class="btn btn--primary btn--sm" data-accion="ir-a-formulario">Redactar mi primer reporte</button>
  </div>
</div>
```

| Variante | Icono (aria-hidden) | Título | Uso |
|---|---|---|---|
| `.state--empty` | Contorno de bandeja/hoja | «No hay datos» comprensible | Listas y tablas sin registros |
| `.state--error` | Triángulo de alerta | «No se pudo cargar…» | Fallo de carga; incluye `.state__actions` con botón «Reintentar» |
| `.state--forbidden` | Candado | «No tienes autorización para esta acción.» | Bloqueo de vista por rol (defensa en profundidad) |
| `.state--unavailable` | Candado/info | «No disponible en el esquema actual» | Campos o KPIs no disponibles (dentro de tarjetas) |

- `.state`: `display: grid; justify-items: center; text-align: center; gap: .5rem; padding: 2rem 1rem; color: var(--text-muted)`.
- `.state__icon`: 40 px, color `--bronze` (vacío), `--danger` (error), `--text-soft` (no disponible); decorativo.
- `.state__title`: 1rem, 700, `--text-main`; `.state__text`: 0.875 rem, `--text-muted`, `max-width: 46ch`.
- `.state__actions`: `display: flex; gap: .5rem; flex-wrap: wrap; justify-content: center; margin-top: .5rem`.
- `.state__code`: 0.75 rem, `--text-muted`, `font-family: inherit`; muestra el código estable del contrato (p. ej. «Código: ERROR_RED») para diagnóstico, sin detalles internos.
- `.state--compact`: versión para celdas de tabla (`padding: 1.25rem .75rem`), sin borde.
- **Diferencia vacío vs sin permiso**: el vacío usa `role="status"` y copy de «no hay datos»; el de permiso usa `role="alert"` y copy de autorización. Nunca se muestra «vacío» cuando en realidad falló la carga o falta permiso.
- El estado de carga no usa `.state`: usa skeletons (§11).

---

## 13. Gráficos

### 13.1 Tarjeta y contenedor

```html
<article class="card chart-card">
  <header class="chart-card__header">
    <div>
      <h3 class="chart-card__title">Serie temporal</h3>
      <p class="chart-card__subtitle">Asistentes y células por día</p>
    </div>
    <span class="badge badge--neutral">Por día</span>
  </header>
  <div class="chart-wrapper">
    <canvas id="grafico-serie" role="img" aria-label="Serie temporal de asistentes y células del 21/12/2026 al 27/12/2026"></canvas>
    <div class="chart-empty" hidden>Sin datos en el período</div>
  </div>
  <details class="chart-data">
    <summary>Ver datos del gráfico</summary>
    <div class="table-responsive">…tabla equivalente…</div>
  </details>
</article>
```

- `.charts-grid`: grid de 1 columna (< 1024 px) y 2 columnas (≥ 1024 px), `gap: var(--grid-gap)`.
- `.chart-card`: `.card` sin margen inferior; `padding: 1.25rem`. `.chart-card__header`: flex `justify-content: space-between; align-items: flex-start; gap: .75rem; margin-bottom: .75rem; flex-wrap: wrap`.
- `.chart-card__title`: 1.05 rem, 700. `.chart-card__subtitle`: 0.8125 rem, `--text-muted`.
- `.chart-wrapper`: `position: relative; height: var(--chart-h); width: 100%` (220 px en móvil, 260 px en escritorio; 300 px para la serie temporal en ≥ 1280 px). `canvas` con `role="img"` y `aria-label` descriptivo que incluye período y métricas; el canvas no es enfocable.
- `.chart-empty`: superposición centrada sobre el wrapper (fondo `--surface`, texto `--text-muted`, 0.875 rem, borde discontinuo `--border`) con el texto «Sin datos en el período»; se muestra con `hidden=false` y el canvas se oculta.
- `.chart-data`: `<details>` con `<summary>` enfocable («Ver datos del gráfico»), que contiene una tabla `.data-table` con los mismos datos (alternativa textual y accesible, también útil para copiar). Debe existir siempre que haya datos. Si no hay datos, se oculta.
- Cuando `disponible.ofrenda = false`, el dataset de ofrenda no se crea y la serie no lo menciona; el KPI y las tablas muestran «No disponible en el esquema actual». No se muestra un gráfico vacío por un campo no disponible.

### 13.2 Gráficos canónicos (mismos ids en `admin.html` y `reportes.html`)

| `id` canvas | Título | Tipo Chart.js | Datasets / ejes | Notas |
|---|---|---|---|---|
| `#grafico-serie` | «Serie temporal» | `bar` + `line` combinado | `Asistentes` (barras, eje `y` izquierdo, `--chart-series-asistentes`), `Asistentes período anterior` (línea discontinua, `--chart-anterior`, `borderDash [6,4]`, sin relleno), `Células` (línea, eje `y1` derecho, `--chart-series-celulas`), `Ofrenda` solo si `disponible.ofrenda` (línea, eje `y2` oculto, `--chart-series-ofrenda`) | Eje x con `etiqueta` de cada bucket; `y` entero ≥ 0; `y1` entero ≥ 0; leyenda inferior; subtítulo con granularidad («Por día», «Por mes», «Por año»); tooltip con valores formateados y moneda |
| `#grafico-categoria` | «Asistentes por categoría» | `bar` vertical | `Asistentes` por `Adultos`, `Jóvenes`, `Niños` (colores de `charts.categorias`) | Muestra las 3 categorías aunque estén en 0; tooltip con asistentes y participación |
| `#grafico-tipo` | «Células por tipo» | `doughnut` | `Oración`, `Crecimiento`, `Discipulado` (colores de `charts.tipos`), `borderColor: #ffffff`, `borderWidth: 2` | Leyenda inferior con el conteo; tooltip «N células (X %)» |
| `#grafico-segmentos` | «Distribución por segmento» | `bar` horizontal (`indexAxis: 'y'`) | `Hombres`, `Mujeres`, `Jóvenes`, `Jovencitas`, `Niños` (colores de `charts.segments`) | Valores del informe `segmentos[*].actual`; leyenda oculta (eje y con etiquetas); tooltip |

- **Opciones comunes**: `responsive: true`, `maintainAspectRatio: false`, `animation` según `prefers-reduced-motion` (600 ms `easeOutQuart` o `false`), `plugins.legend.labels.color: var(--chart-text)`, `plugins.legend.labels.usePointStyle: true`, `plugins.legend.position: 'bottom'`, `plugins.tooltip` con fondo `--chart-tooltip-bg`, texto `--chart-tooltip-text`, borde `--chart-tooltip-border`, `scales.x.grid.display: false`, `scales.y.grid.color: var(--chart-grid)`, `scales.y.ticks.color: var(--chart-tick)`, `scales.y.beginAtZero: true`, `scales.y.ticks.precision: 0`, `borderRadius: 6`, `maxBarThickness: 42`, `font.family: 'Segoe UI', system-ui, -apple-system, sans-serif`.
- **Colores**: obtenerlos con `getComputedStyle(document.documentElement).getPropertyValue('--chart-…')` y `trim()`; nunca literales hexadecimales en JS (hallazgo B-03).
- **Actualización**: al recalcular el informe se actualizan los datos con `chart.update('none')` si reduced-motion; si no, con la animación configurada. No se recrea el canvas si ya existe.
- **Accesibilidad**: cada canvas tiene `aria-label` redactado por el controlador (p. ej. «Serie temporal de asistentes y células del 21/12/2026 al 27/12/2026. Máximo de asistentes: 45 el 25/12/2026.»); la tabla en `.chart-data` es la alternativa completa; los colores no son el único canal (leyenda, etiquetas y tabla).
- **Sin Chart.js**: si `window.Chart` no está disponible, se muestra `.state--error` «No se pudo cargar la biblioteca de gráficos.» dentro de `.chart-wrapper` y las tablas siguen funcionando. No debe romper el resto de la página.
- **Impresión**: antes de `window.print()`, el controlador convierte cada canvas en imagen (`toDataURL('image/png')`) y la asigna a las imágenes `.print-chart-box img` del bloque de impresión; si un gráfico no tiene datos, su caja se oculta.

---

## 14. Contenedor de reportes (`reportes.html` y sección de informe de `admin.html`)

### 14.1 Cabecera del informe (`.report-header`)

```html
<header class="report-header">
  <img class="report-header__logo" src="img/logo-ebenezer.png" alt="Red Ebenezer" width="106" height="52">
  <div class="report-header__titles">
    <p class="report-header__eyebrow">Iglesia de Dios en Casa</p>
    <h1 class="report-header__title">Reporte de Células — Red Ebenezer</h1>
    <p class="report-header__verse">“Hasta aquí nos ha ayudado Dios” — 1 Samuel 7:12</p>
  </div>
  <dl class="report-meta">
    <div class="report-meta__item"><dt>Período</dt><dd id="reporte-periodo">…</dd></div>
    <div class="report-meta__item"><dt>Generado</dt><dd id="reporte-generado">…</dd></div>
  </dl>
</header>
```

- Fondo `--surface`, borde `1px solid var(--border)`, borde superior `4px solid var(--bronze)`, radio `--radius-xl`, padding `1.25rem 1.5rem`, flex con wrap; en móvil logo y títulos apilados y el `dl` debajo en dos columnas.
- `#reporte-periodo`: `periodo.etiqueta` del informe (p. ej. «Semana del 21/12/2026 al 27/12/2026»). `#reporte-generado`: fecha/hora legible de `generado_en` en America/Caracas («Generado el 23/12/2026 a las 10:45»).
- No confundir con `.print-header` (solo impresión).
- En `admin.html` la cabecera del informe es más compacta: `.report-header.report-header--compact` (sin logo grande; título «Resumen del período» y `#resumen-periodo-texto`).

### 14.2 Acciones de exportación (`.report-actions`)

```html
<div class="report-actions no-print" role="group" aria-label="Exportar informe">
  <button type="button" class="btn btn--outline" id="btn-exportar-csv" data-accion="exportar-csv">Exportar CSV</button>
  <button type="button" class="btn btn--outline" id="btn-exportar-excel" data-accion="exportar-excel">Exportar Excel</button>
  <button type="button" class="btn btn--dark" id="btn-exportar-pdf" data-accion="exportar-pdf">Exportar PDF / Imprimir</button>
</div>
```

- Los tres botones se deshabilitan (`disabled`) mientras no haya un informe calculado o mientras se esté cargando; si el informe está vacío, siguen habilitados (exportan cabeceras y ceros) salvo que el controlador decida lo contrario; nunca se exporta a medias durante una carga.
- «Exportar CSV» descarga `ebenezer_informe_<periodo.tipo>_<inicio>_<fin>.csv`; «Exportar Excel» descarga `.xls`; «Exportar PDF / Imprimir» prepara las imágenes de los gráficos, fija `document.title` y llama a `window.print()` (el nombre sugerido del PDF es `Reports_Red_Ebenezer_<inicio>_<fin>.pdf`).
- Tras exportar se anuncia en `#alert-reportes` (o toast) «Informe exportado en CSV.» / «Informe exportado en Excel.» sin bloquear la interfaz. La impresión no requiere confirmación.
- Los botones van en la barra de acciones del informe, encima de los filtros; en móvil se apilan a ancho completo.

### 14.3 Secciones y orden

1. `#modo-banner` (si aplica) y `#aviso-campos` (campos no disponibles: `.alert--warning` con «Los campos ampliados no están disponibles en el esquema actual.» cuando `disponible.ofrenda/visitantes/miembros_nuevos = false`; el texto de red/sector es «Requiere migración 003» en los filtros).
2. `.report-header` + `.report-actions`.
3. `#seccion-controles` (`.card` con `#form-filtros`, `.filters-bar` y `.filter-chips`).
4. `#alert-reportes` (`.alert`, `aria-live="polite"`).
5. `#seccion-kpis` (`.section`): `h2` «Indicadores del período», `.kpi-grid` (`#kpi-grid`), `.segment-grid` (`#segmentos`).
6. `#seccion-graficos`: `h2` «Evolución y distribución», `.charts-grid` con las 4 `.chart-card`.
7. `#seccion-alertas`: `h2` «Alertas de inactividad», texto de ventana y tabla `#tabla-inactivos` o `.state--empty`.
8. `#seccion-tablas`: `h2` «Desglose del período», subsecciones con `h3`: «Por período» (`#tabla-por-periodo`), «Por líder» (`#tabla-por-lider`), «Por célula» (`#tabla-por-celula`), «Por categoría» (`#tabla-por-categoria`), «Por tipo» (`#tabla-por-tipo`), «Detalle de reportes» (`#tabla-detalle` + `#paginacion-detalle` + `#contador-detalle`).
9. `#print-informe` (`.print-only`), ver §15.
10. Pie `.app-footer.no-print`: «Red Ebenezer · Iglesia de Dios en Casa» + `.mode-pill`.

- Cada tabla dentro de `.card.card--flush` o `.card` con su `caption`; las secciones con `id` y `scroll-margin-top`.
- En admin, el orden es: gestión de líderes → filtros → KPIs → gráficos → alertas → desglose por líder → detalle → impresión.

---

## 15. Impresión (`css/print.css`)

- **Regla general**: `.print-only { display: none; }` en pantalla; en `@media print` pasa a `display: block` (o `flex`/`grid` según el bloque). `.no-print`, `.navbar`, `.skip-link`, `.toast-region`, `.modal`, `.report-actions`, `.filters-bar`, `.filter-chips`, `.table-toolbar`, `.pagination`, `.btn`, `.state__actions` se ocultan con `display: none !important`.
- **Página**: `@page { size: A4 portrait; margin: 12mm; }`; `body { background: #fff; color: #1c1917; font-size: 10pt; line-height: 1.35; print-color-adjust: exact; -webkit-print-color-adjust: exact; }`; `.container { max-width: 100%; margin: 0; padding: 0; }`; `.card { border: none; box-shadow: none; padding: 0; margin-bottom: 10px; }`.
- **Membrete (`.print-header`)**: flex, logo `.print-logo` 68×68 px con fondo blanco y padding 4 px, texto: título «IGLESIA DE DIOS EN CASA — RED EBENEZER», versículo en `--bronze-bright` itálica, «Informe Estadístico de Células | Líderes de Red: Mayvel Mora y Vanessa de Mora», período `#print-periodo-texto` y «Generado el …» `#print-generado`. Fondo `--stone-dark`, borde inferior `3px solid var(--bronze)`, radio 8 px, padding 12–16 px, `page-break-inside: avoid`.
- **Secciones**: `.print-section-title` con borde izquierdo bronce de 4 px, 10,5 pt, 700, `page-break-after: avoid`.
- **KPIs impresos (`.print-kpis`)**: grid `repeat(auto-fit, minmax(110px, 1fr))`, cada `.print-kpi` con borde `#d6d3d1`, borde superior bronce de 3 px, fondo `#faf9f6`, valor 12,5 pt 800 y etiqueta 7,5 pt. Se imprimen los 8 KPIs y los segmentos; los no disponibles muestran «No disponible en el esquema actual» en 7,5 pt.
- **Gráficos**: `.print-charts-row` en 2 columnas, `.print-chart-box` con borde `#e7e5e4`, radio 8 px, padding 8 px; las imágenes (`img.print-chart-img`) se llenan con `toDataURL` antes de imprimir y `alt` descriptivo; `max-height: 175px; object-fit: contain`. Si no hay gráfico, la caja se oculta (`.print-exclude`).
- **Tablas**: `.print-table` 8,8 pt; `th` fondo `#141210`, texto blanco, borde `#141210`; `td` borde `#d6d3d1`; filas pares `#faf9f6`; `page-break-inside: avoid`; los encabezados se repiten con `thead { display: table-header-group; }`.
- **Firmas (`.print-signatures`)**: flex `space-around`, `margin-top: 28px`, `page-break-inside: avoid`; dos `.signature-box` de 210 px con borde superior `1px solid #1c1917`: «Mayvel Mora y Vanessa de Mora / Líderes de Red Ebenezer» y «Pastor Principal / Iglesia de Dios en Casa».
- **Bloques por pantalla**:
  - `admin.html`: `#print-informe` con membrete, período, KPIs, gráficos, desgloses (por líder y por período), alertas de inactividad y firmas.
  - `reportes.html`: `#print-informe` con membrete, período y filtros, KPIs, gráficos, alertas de inactividad, tablas de desglose, detalle y firmas.
- `document.title` se fija temporalmente a `Reports_Red_Ebenezer_<inicio>_<fin>` antes de `window.print()` y se restaura en `afterprint`.
- Sin animaciones ni transiciones en impresión. Los colores semánticos se imprimen con su texto (nunca solo color).

---

## 16. Toasts (`.toast-region`)

- Contenedor único por página: `<div class="toast-region" id="toast-region" aria-live="polite" aria-atomic="false"></div>`, fijo abajo a la derecha en escritorio (`right: 1rem; bottom: 1rem; z-index: var(--z-toast)`), abajo al centro a ancho completo en móvil.
- Cada `.toast` (`role="status"`) contiene icono (`aria-hidden`), `.toast__body` con `.toast__title` (opcional) y `.toast__text`, y `.toast__close` (`aria-label="Cerrar notificación"`). Variantes `.toast--success`, `.toast--error`, `.toast--info`.
- **Uso**: éxito de acciones administrativas (perfil actualizado, líder aprobado, líder suspendido, PIN restablecido) y confirmación de exportación. Los errores se muestran siempre en la alerta en línea del contexto; el toast de error es opcional y nunca el único canal.
- **Temporización**: éxito/info se cierran solos a los 5 s; error a los 8 s; se pausa el temporizador con hover o foco; máximo 3 toasts visibles (los más antiguos se retiran). El botón de cerrar siempre está disponible.
- No se usa `alert()` ni `confirm()` nativos en ningún flujo.

---

## 17. Utilidades, foco y movimiento

| Utilidad | Efecto |
|---|---|
| `.visually-hidden` | Oculta visualmente sin retirar del árbol de accesibilidad (`position: absolute; width: 1px; height: 1px; clip-path: inset(50%); overflow: hidden; white-space: nowrap`) |
| `.stack` | Flujo vertical con `gap: var(--space-4)` |
| `.cluster` | Flex con `flex-wrap: wrap; gap: var(--space-3); align-items: center` |
| `.full-width` | `width: 100%` |
| `.num` | `text-align: right; font-variant-numeric: tabular-nums` |
| `.nowrap` | `white-space: nowrap` |
| `.text-muted` / `.text-danger` / `.text-success` | Color semántico de texto (con los tokens `--text-muted`, `--danger-ink`, `--success-ink`) |
| `.overline` | 0.75 rem, 700, `text-transform: uppercase`, `letter-spacing: .06em`, color heredado; rótulo de sección o de KPI |
| `.section` | `margin-bottom: var(--section-gap); scroll-margin-top: 84px` |
| `.app-footer` | Pie discreto, 0.75 rem, `--text-muted`, flex con `.mode-pill` |

- **Foco global**: `:focus-visible { outline: var(--focus-width) solid var(--focus-color); outline-offset: var(--focus-offset); border-radius: var(--radius-sm); }`; en `.navbar`, `.login-container`, `.mode-banner--compat`, `.total-banner`, `.modal__header`, `.print-header` se usa `--focus-color-on-dark` en los descendientes interactivos.
- **Movimiento**: aplicar `motion` de `BRAND_TOKENS.json`. Toda animación debe estar envuelta o anulada en `@media (prefers-reduced-motion: reduce)`; los contadores y gráficos consultan `window.matchMedia('(prefers-reduced-motion: reduce)').matches` antes de animar.
- **`[data-reveal]`**: el controlador añade la clase `.is-revealed` con `IntersectionObserver`; si el usuario prefiere movimiento reducido o no hay observer, se marca todo como revelado de inmediato. El CSS base nunca oculta `[data-reveal]` sin JS.

---

## 18. Inventario componente → contrato

| Componente | Clases principales | IDs / atributos | Entidad / campo / acción del Handoff 1 |
|---|---|---|---|
| Navbar | `.navbar`, `.navbar__*` | `#nav-user-name`, `#nav-celula-nombre`, `#btn-salir`, `#btn-reportar` | `perfiles.nombre_completo`, `perfiles.nombre_celula`, `cerrarSesion()` |
| Banner de modo | `.mode-banner`, `.mode-banner--compat/error` | `#modo-banner` | `modo` (`compatibilidad`/`seguro`), `app_capacidades()`, evento `ebenezer:modo-detectado` |
| Badge de estado | `.badge--pendiente/activo/suspendido` | `data-estado` | `estado_perfil` derivado de `aprobado` y `suspendido_en` |
| Badge de categoría | `.badge--categoria` | `data-categoria` | `categoria_celula` / `categoria_predeterminada` (`Adultos`, `Jóvenes`, `Niños`) |
| Badge de rol | `.badge--rol` | `data-rol` | `rol` (`admin`, `lider_red`, `lider_celula`) |
| KPI | `.kpi-card`, `.kpi-card__trend--*` | `data-kpi`, `data-valor` | Claves `informe.kpis.*`, `informe.segmentos.*` (`actual`, `anterior`, `delta`, `porcentaje`, `tendencia`, `disponible`) |
| Tabla de líderes | `.data-table` | `#tabla-lideres` / `#tbody-lideres` | `perfiles` (`nombre_completo`, `telefono`, `nombre_celula`, `categoria_predeterminada`, `rol`, `red`, `sector`, estado) |
| Tabla de historial | `.data-table` | `#tabla-mis-reportes` / `#tbody-mis-reportes` | `reportes_celulas` propios; columnas Fecha, Ubicación, Categoría, Tipo, H, M, Jóv, Jovtas, Niños, Total (+ 3 columnas v3) |
| Tabla de detalle | `.data-table--cards-lg` | `#tabla-admin-reportes`, `#tabla-detalle` | `informe.detalle[*]`, `total_registros` |
| Tabla de inactivos | `.data-table` | `#tabla-inactivos` | `informe.alertas.lideres_inactivos[*]`, `alertas.dias_ventana` |
| Modal editar | `.modal` | `#modal-editar-perfil` | `actualizarPerfil(id, cambios)` / `PATCH perfiles` |
| Modal aprobar | `.modal` | `#modal-aprobar` | `aprobarLider(id, pin)` / `app_admin_aprobar_lider` (compat: `aprobado=true`) |
| Modal suspender | `.modal` | `#modal-suspender` | `suspenderLider(id)` / `app_admin_suspender_lider` (compat: `aprobado=false`) |
| Modal restablecer PIN | `.modal` | `#modal-restablecer-pin` | `restablecerPin(id, pin)` / `app_admin_restablecer_pin` (solo seguro) |
| Contadores | `.attendance`, `.demo-box`, `.counter-*`, `.total-banner` | `#hombres`…`#ninos`, `#total-asistentes` | `hombres`, `mujeres`, `jovenes`, `jovencitas`, `ninos`; `total_asistentes` |
| Exportaciones | `.report-actions` | `#btn-exportar-csv`, `#btn-exportar-excel`, `#btn-exportar-pdf` | `EbenezerExport.exportarDetalleCSV`, `exportarInformeExcel`, `imprimirInforme`/`imprimirPDF` |
| Toast | `.toast-region`, `.toast` | `#toast-region` | Resultado de escrituras exitosas; evento `ebenezer:datos-actualizados` |
| Alertas | `.alert--*` | `#auth-msg`, `#alert-box`, `#pin-msg`, `#alert-admin`, `#alert-reportes` | `EbenezerErrores.MENSAJES` / `mapearError` |
| Gravedad de campos | `.form-error` | `<campo>-error` | `VALIDACION` (`campos`), `PIN_INVALIDO`, `TELEFONO_REGISTRADO` |

---

## Observaciones para Planificador

1. **Conteo de columnas del historial del líder (contradicción documental, no bloqueante)**: `SYSTEM_BLUEPRINT.md` §F-07 enumera 10 columnas (Fecha, Ubicación, Categoría, Tipo, H, M, Jóv, Jovtas, Niños, Total), mientras que el CA-006 habla de «las mismas 11 columnas (incluida Ubicación)». Con `reportes_ampliados = true` se añaden Visitantes, Miembros nuevos y Ofrenda. Este Handoff 2 especifica **10 columnas base / 13 con campos ampliados**, con `colspan` calculado dinámicamente por `EbenezerUI.renderEstado`. Se solicita al Planificador unificar el CA-006 o el listado de F-07; no se cambia ningún nombre de campo.
2. **Color del texto del botón primario**: la paleta base no cambia, pero el botón primario legado (texto blanco sobre `#b8824a`) no alcanza 4,5:1 (3,3:1). El diseño usa texto `--stone-dark` sobre `--bronze` (5,6:1) y blanco sobre `--bronze-hover` en hover (4,6:1). Es una decisión de accesibilidad dentro de la paleta; no requiere cambio de contrato.
3. **Tokens semánticos de alerta e información**: el Handoff 1 solo fija `--danger` y `--success`; se añaden derivados semánticos (ámbar para advertencia, azul para información) y `--bronze-ink` para texto sobre `--bronze-light`. No son colores de marca nuevos ni modifican entidades o flujos.
4. **Estados de sesión en la URL de acceso**: para mostrar el aviso de sesión expirada tras la redirección se propone `index.html?sesion=expirada` (leído con `URLSearchParams` y validado, igual que `registrado=1`). Es una convención de UI; si el Planificador prefiere otro mecanismo (p. ej. `sessionStorage` de un solo uso), debe indicarlo antes de la implementación.
5. **El filtro de líder del informe incluye líderes suspendidos/pendientes que tengan reportes históricos** (con sufijo de estado en la opción), para no perder trazabilidad; el catálogo de células usa `nombre_celula` y el valor especial `__sin_celula__`. No cambia el contrato de filtros; se documenta como criterio de presentación.
6. **Paginación de la gestión de líderes**: se aplica el mismo tamaño de 25 filas que exige RNF-008, aunque el blueprint no lo detalla para esa tabla. Sin impacto en el contrato.
