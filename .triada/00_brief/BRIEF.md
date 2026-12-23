# BRIEF — Auditoría y refactorización de `sistema-celulas-ebenezer`

- Fecha: 2026-12-23 (America/Caracas)
- Raíz del proyecto: `C:\Users\Usuario\OneDrive\Desktop\Sistemas\sistemas-celulas-ebenezer`
- Orquestador: Tríada de Sistemas (`triada-sistemas`)
- Idioma de entrega: español

## 1. Pedido del usuario (resumen fiel)

Auditar y refactorizar profesionalmente el sistema de control de células de la Red Ebenezer. Se solicita:

1. Diagnóstico exhaustivo: módulos, rutas, scripts, tablas/relaciones, fallos críticos, bugs, consultas inseguras, XSS/CSRF/sesiones, rendimiento, enlaces rotos y huecos funcionales (líderes, anfitriones, asistencia, miembros, visitantes, ofrendas/aportes, reportes de actividad y roles de administración).
2. Elevar UI/UX a nivel corporativo-tecnológico, preservando exactamente paleta, tipografías, escudos/logos y assets. Incluir búsqueda/filtros, estados vacíos, skeletons, microinteracciones, responsividad real y animaciones tecnológicas de alto impacto con `prefers-reduced-motion`.
3. Motor de reportes para administradores (semanal, mensual, anual y rango personalizado) que cubra todo el sistema: células, asistencia, crecimiento/membresía, visitantes, liderazgo, inactividad/alertas y métricas financieras si existen en el esquema. Filtros por red/sector/célula/líder, KPIs comparativos contra el período anterior, gráficos, desglose tabular y exportación real CSV/Excel y PDF/impresión limpia.
4. Instalador guiado (`install`/setup) para despliegues nuevos: verificación de entorno y permisos, configuración y prueba de BD, creación automática de esquema/migraciones idempotentes, administrador inicial, guardado seguro de configuración y bloqueo post-instalación.
5. Entrega con resumen ejecutivo, cambios por módulo, guía de instalación/uso y pendientes.

## 2. Restricciones de preservación

- **Identidad visual intacta**: mantener la paleta existente (`--stone-dark #141210`, `--stone-card #1f1c18`, `--bronze #b8824a`, `--bronze-hover #9c6b38`, `--bronze-light #f3e8dc`, `--bg-app #f6f5f2`, blanco, textos y estados), la tipografía `Segoe UI, system-ui, -apple-system, sans-serif` y el logo `img/logo-ebenezer.png` (1000×490). No rediseñar la marca ni eliminar assets.
- **Stack actual**: HTML5 + CSS3 + JavaScript en navegador + Supabase (PostgREST y, opcionalmente, Supabase Auth). No hay backend PHP/Node en producción, ni build step, ni package manager. No migrar a otro stack ni a otro proveedor.
- **Supabase se mantiene** hasta el traslado futuro al hosting propio. No cambiar de proveedor ni de motor.
- **Retrocompatibilidad**: los módulos activos deben seguir funcionando contra el esquema actual mientras no se apliquen migraciones. Los cambios de esquema serán aditivos e idempotentes; nunca destructivos.
- **Idioma**: código, comentarios clave, vistas, reportes y documentación en español claro.

## 3. Estado verificado del sistema (evidencia de inspección)

### Archivos

- `index.html`: acceso de líderes por teléfono y acceso administrativo por clave. Carga Supabase JS desde CDN.
- `registro.html`: solicitud de registro de líder (nombre, teléfono, categoría). Carga Supabase JS desde CDN.
- `lider.html`: formulario de reporte de célula e historial propio. Carga Supabase JS desde CDN.
- `admin.html`: gestión de líderes, filtros, estadísticas, gráficos, tabla detallada y bloque de impresión. Carga Supabase JS y Chart.js desde CDN.
- `js/supabase-config.js`: URL y clave publicable de Supabase embebidas; crea `supabaseClient`.
- `js/auth.js`: login por teléfono, login admin con clave constante `ADMIN_PASS`, sesión en `localStorage`, registro y cierre de sesión.
- `js/utils.js`: suma de asistencia, formato de fecha y cálculo de semana.
- `js/lider.js`: carga de perfil, formulario, guardado de reporte e historial.
- `js/admin.js`: carga de líderes y reportes, filtros, KPIs, gráficos, tablas e impresión.
- `css/styles.css`: tokens, login, formularios, navbar, tarjetas, estadísticas, tablas y responsive con tarjetas móviles.
- `css/print.css`: membrete, tablas y firmas para impresión/PDF.
- `img/logo-ebenezer.png`: único asset gráfico.
- `README.md`: vacío.
- No existen tests, migraciones, instalador, `.env`, ni documentación técnica.

### Esquema real consultado (solo lectura) en Supabase

- `perfiles`: `id`, `nombre_completo`, `rol`, `nombre_celula`, `categoria_predeterminada`, `created_at`, `aprobado`, `telefono`.
- `reportes_celulas`: `id`, `lider_id`, `fecha_reunion`, `categoria_celula`, `tipo_celula`, `hombres`, `mujeres`, `jovenes`, `jovencitas`, `ninos`, `observaciones`, `created_at`, `ubicacion`.
- Datos actuales: 4 perfiles, 3 reportes. La clave publicable permite leer ambas tablas sin sesión (hallazgo crítico de RLS).
- No existen columnas `visitantes`, `miembros_nuevos`, `ofrenda`, `red`, `sector`, `anfitrion`, `auth_user_id` ni `email` en el esquema actual.
- `reportes_celulas.ubicacion` existe, pero el formulario de líder no la envía al insertar.
- Auth de Supabase: email habilitado; registro público habilitado; proveedor teléfono deshabilitado.

### Hallazgos críticos preliminares

1. Clave administrativa constante y visible en `js/auth.js`; el flag `ebenezer_admin_auth` en `localStorage` puede falsificarse desde consola.
2. Login de líder solo por teléfono y sesión = UUID de perfil en `localStorage`; cualquiera con el teléfono o el UUID puede suplantar.
3. RLS no protege `perfiles` ni `reportes_celulas` frente a `anon`; se exponen teléfonos y datos de reportes.
4. XSS almacenado: `admin.js` y `lider.js` insertan datos de BD con `innerHTML` sin escapar (nombre, célula, ubicación, observaciones, etc.).
5. `ubicacion` se captura pero no se guarda; el historial del líder declara 10 columnas y solo pinta 9; los `colspan` de error/estado están desalineados.
6. No hay validación de fechas futuras, duplicados, longitudes, rangos de asistencia ni integridad en servidor; el primer administrador sin perfil devuelve `id: null`.
7. Sin paginación ni búsqueda en tablas; se cargan todos los registros; CDN sin versión fijada ni integridad.
8. Inconsistencia de nombre propio: «Maybel» en pie de firmas y «Mayvel» en encabezado; normalizar a «Mayvel Mora y Vanessa de Mora» (dato de marca, sin rediseño).
9. No existen módulos de anfitriones, miembros, visitantes, ofrendas/aportes, alertas de inactividad ni roles administrativos diferenciados más allá de `admin`, `lider_red`, `lider_celula`.
10. No hay instalador, migraciones, documentación ni pruebas.

## 4. Alcance acordado de esta iteración

### 4.1 Módulos que se construirán o refactorizarán

- **Acceso y registro**: UI renovada, doble modo de autenticación (compatibilidad y seguro), validaciones, mensajes accesibles.
- **Panel del líder**: reporte con `ubicacion` persistida, campos ampliados opcionales (visitantes, miembros nuevos, ofrenda) cuando el esquema v3 esté disponible, historial con búsqueda/estado vacío y cambio de PIN en modo seguro.
- **Panel administrativo**: gestión de líderes con búsqueda, filtros, edición de metadatos (célula, red, sector, anfitrión, rol), aprobación/suspensión, restablecimiento de PIN; KPIs comparativos; gráficos; detalle paginado con búsqueda; exportación.
- **Motor de reportes** (`reportes.html`): períodos semana/mes/año/personalizado, fecha de referencia, inicio de semana configurable (lunes por defecto / domingo), filtros por red, sector, célula, líder, categoría, tipo y búsqueda; KPIs vs período anterior; gráficos; tablas por período, líder, célula y detalle; alertas de inactividad; exportación CSV, Excel (SpreadsheetML `.xls`) y PDF por impresión.
- **Instalador** (`scripts/instalar.mjs`, comando `npm run instalar`): CLI guiada, verificación de entorno/permisos, configuración de Supabase (URL, anon key, `DATABASE_URL`, service role), prueba de conexión, migraciones idempotentes, administrador inicial, PINs iniciales para líderes existentes, guardado de configuración pública y lock post-instalación.
- **Documentación**: README, guía de instalación/operación, artefactos de tríada en `.triada/`.

### 4.2 Esquema y seguridad (migraciones idempotentes, no aplicadas en esta iteración)

- `001_esquema_base.sql`: asegura tablas, extensiones e índices existentes sin borrar datos.
- `002_seguridad_sesiones.sql`: `app_credenciales` (PIN con bcrypt vía `pgcrypto`), `app_sesiones` (token aleatorio con hash SHA-256 y expiración), `app_config`, vínculo `perfiles.auth_user_id` con `auth.users`, RLS activado, políticas solo para administradores autenticados y RPC `security definer` para login/registro/reportes/cambio de PIN.
- `003_reportes_ampliados.sql`: columnas opcionales `visitantes`, `miembros_nuevos`, `ofrenda numeric(12,2)`, `red` y `sector` en reportes; `red`, `sector` y `anfitrion` en perfiles; versión de esquema 3; actualización de RPC de creación de reporte.
- La app detecta capacidades con `app_capacidades()`: si no existe, opera en **modo compatibilidad** contra el esquema actual; si existe, opera en **modo seguro**. El modo seguro usa Supabase Auth (email/contraseña) para administración y RPC con token de sesión + PIN para líderes.
- El modo compatibilidad mantiene la funcionalidad actual, pero la clave administrativa legada se guarda solo como hash SHA-256 en configuración y la UI advierte que es un modo temporal. No se presenta como seguridad real.
- Créditos: PIN de 4 a 8 dígitos, hash bcrypt; sesión de líder de 12 horas en `sessionStorage`; rate limit de 5 intentos/15 minutos por perfil.
- La creación del administrador de Supabase Auth se realiza en el instalador con service role (nunca se guarda en el frontend).

### 4.3 Moneda y precisión (si se activa el módulo financiero opcional)

- Moneda por defecto: bolívares (`Bs`), configurable en `EBENEZER_CONFIG.MONEDA` (p. ej. `USD`).
- Precisión: 2 decimales, `numeric(12,2)` en BD; redondeo half-up a 2 decimales en presentación; sin cálculos de impuestos ni conversión de moneda.
- Rango válido: 0 ≤ ofrenda ≤ 999.999.999,99; validación en cliente y en RPC/constraint.
- Si el esquema no tiene la columna, el campo no se muestra y los reportes indican «No disponible en el esquema actual».

### 4.4 Filtros red/sector/célula

- `red` y `sector` son metadatos administrables por el administrador en perfiles (migración 003). Los reportes nuevos toman una instantánea de red/sector del perfil al momento de crearse.
- `célula` se identifica con `perfiles.nombre_celula` y/o `reportes_celulas.ubicacion`; el filtro de célula usa el nombre de célula del perfil del líder.
- Si el esquema actual no tiene red/sector, esos filtros aparecen deshabilitados con leyenda «Requiere migración 003».

### 4.5 Instalador y lock

- Comando: `npm run instalar` (requiere Node ≥ 18; única dependencia de runtime del instalador: `pg`).
- Lock local: `instalar.lock.json` (sin secretos) y marca `app_config.instalado = true` en BD. Si existe el lock, el instalador aborta salvo `--forzar` explícito.
- Configuración pública generada: `js/supabase-config.js` con URL, anon key, moneda y hash legado; nunca service role ni cadena de conexión.
- No se ejecutarán migraciones sobre la base de datos de producción durante esta iteración: no hay credenciales de propietario. El código quedará listo para aplicarlas con el instalador.

## 5. Supuestos y decisiones registradas

- **S1**: se conserva la tabla `perfiles` y `reportes_celulas`; no se renombran columnas existentes.
- **S2**: el login legado por teléfono y la clave administrativa legada se mantienen solo como puente de compatibilidad mientras no se apliquen las migraciones. El modo seguro es el objetivo.
- **S3**: la semana ISO inicia el lunes; se podrá configurar domingo desde el motor de reportes/URL. Zona horaria de referencia: `America/Caracas`; las fechas se manejan como fechas locales `YYYY-MM-DD` para evitar desfases por UTC.
- **S4**: se añaden campos opcionales de visitantes, miembros nuevos y ofrenda en la migración 003; su visibilidad depende de la detección de capacidades.
- **S5**: no se implementan aún módulos completos de membresía individual (lista nominal de miembros) ni de anfitriones como entidad separada; el anfitrión se registra como metadato del perfil y la ubicación como texto del reporte. Se documentan como pendientes.
- **S6**: las exportaciones son 100 % cliente: CSV UTF-8 con BOM y separador `;`, Excel SpreadsheetML `.xls`, PDF vía `window.print()` con hoja de impresión dedicada.
- **S7**: los recursos de terceros (Supabase JS y Chart.js) se fijan y se sirven localmente desde `vendor/` para evitar dependencia de CDN y problemas de disponibilidad.
- **S8**: no se modifica el logo ni se añaden imágenes de marca; las animaciones serán CSS/JS nativas.

## 6. Criterios de aceptación

- La app carga y funciona en modo compatibilidad con el esquema actual sin errores de consola ni pérdida de datos.
- Todos los datos dinámicos insertados en HTML están escapados; no hay `innerHTML` con contenido no confiable sin escapar.
- El reporte de líder persiste `ubicacion`; el historial muestra columnas coherentes.
- Panel admin y motor de reportes calculan KPIs, comparativos vs período anterior, series y tablas; exportan CSV, Excel y PDF.
- `prefers-reduced-motion` desactiva animaciones; navegación por teclado y etiquetas ARIA presentes en controles clave.
- Las migraciones son idempotentes y el instalador es repetible, con lock y sin secretos en el frontend.
- Verificación real registrada: comprobación de sintaxis, pruebas unitarias de lógica de reportes/fechas/CSV, prueba smoke en Chrome headless y revisión de artefactos.
