# Guía de operación — Red Ebenezer v3

Documento para administradores, líderes de red y responsables técnicos: roles, flujos diarios, motor de reportes, seguridad, respaldo y mantenimiento.

---

## 1. Roles y permisos

| Rol | Cómo entra (modo seguro) | Puede |
|---|---|---|
| `admin` | Supabase Auth: correo + contraseña | Todo lo de administración (igual que `lider_red`), salvo suspenderse o degradarse a sí mismo / al último administrador. |
| `lider_red` | Supabase Auth: correo + contraseña | Panel administrativo, gestión de líderes y reportes. Si además reporta, necesita sesión de líder (teléfono + PIN). |
| `lider_celula` | Teléfono + PIN | Enviar reportes propios, ver su historial y cambiar su PIN. |
| Anónimo | — | Ver las pantallas de acceso y registro, iniciar sesión y solicitar el registro como líder. |

Estados de un perfil (derivados, no hay columna `estado`):

- **Pendiente**: `aprobado = false` y `suspendido_en = null` (solicitud recién registrada).
- **Activo**: `aprobado = true`.
- **Suspendido**: `aprobado = false` y `suspendido_en` con fecha.

Reglas que aplica el servidor (no solo la interfaz):

- Aprobar o reactivar un líder exige asignar un PIN nuevo (RPC `app_admin_aprobar_lider`); la credencial y la activación son atómicas.
- Suspender revoca todas las sesiones activas del líder y fija `suspendido_en`.
- Restablecer PIN revoca todas las sesiones del líder y obliga a cambiarlo al ingresar.
- No se puede aprobar, suspender ni restablecer PIN a un perfil `admin` (esas cuentas usan Supabase Auth) ni a uno mismo.
- El trigger `EB001` impide desactivar o degradar al último administrador activo (`ULTIMO_ADMIN`).
- No existe eliminación de perfiles ni de reportes desde la aplicación (los reportes son append-only).

## 2. Operación diaria

### 2.1 Líder de célula

1. Entra en `index.html` con su teléfono y PIN. Si es su primer acceso (o la administración restableció su PIN), se le pide cambiarlo.
2. En `lider.html` completa: fecha de la reunión (no futura, ≥ 01/01/2020), categoría, tipo de célula, **ubicación** (obligatoria y persistida), asistencia por grupo (Hombres, Mujeres, Jóvenes, Jovencitas, Niños; total ≥ 1) y observaciones (opcional).
3. Con el esquema ampliado (migración 003) aparecen además **Visitantes**, **Miembros nuevos** y **Ofrenda** (opcionales; vacío = «no informado»).
4. Envía el reporte. Un líder no puede tener dos reportes en la misma fecha (`REPORTE_DUPLICADO`).
5. En «Mis últimos reportes enviados» consulta hasta 20 reportes (búsqueda por ubicación, observaciones, categoría, tipo o fecha). El historial muestra 10 columnas base y 13 con campos ampliados.
6. En «Cambiar PIN» (solo modo seguro) actualiza su PIN: 4–8 dígitos, sin secuencias ni dígitos repetidos; el nuevo debe ser distinto del actual. Al cambiarlo se cierran las demás sesiones.

### 2.2 Administración

- **Gestión de líderes** (`admin.html`): búsqueda por nombre, teléfono o célula; filtros por estado, rol, red, sector y categoría; paginación de 25; badge de pendientes.
  - **Editar**: nombre, teléfono, célula, categoría, rol y (con migración 003) red, sector y anfitrión. El estado no se edita aquí.
  - **Aprobar / Reactivar**: asigna PIN inicial (4–8 dígitos) y entrega el PIN por un canal privado; el líder deberá cambiarlo al entrar.
  - **Suspender**: pide confirmación; cierra las sesiones del líder.
  - **Restablecer PIN**: solo en modo seguro; cierra las sesiones y obliga a cambiar el PIN.
- **Resumen del período**: filtra el informe (por defecto el mes en curso), revisa KPIs, gráficos, alertas de inactividad, consolidado por líder y detalle paginado; exporta o abre «Ver informe completo» (`reportes.html` con los mismos filtros).
- **+ Reportar Célula**: visible en compatibilidad o si quien administra tiene además una sesión de líder válida (ADR-19).

### 2.3 Registro de nuevos líderes

En `registro.html` la persona indica nombre, teléfono y categoría. Se crea un perfil **pendiente** (sin credencial). La administración lo aprueba asignándole un PIN. Los teléfonos duplicados se rechazan.

## 3. Motor de reportes (`reportes.html`)

### 3.1 Períodos y comparativo

- **Semana**: de lunes a domingo (o domingo a sábado si se elige «Inicio de semana: Domingo»), según la fecha de referencia.
- **Mes**: del día 1 al último día del mes de la fecha de referencia.
- **Año**: del 1 de enero al 31 de diciembre.
- **Rango personalizado**: desde/hasta, ambos válidos, `desde ≤ hasta`, máximo 3660 días (no existe la opción «todo el historial»; se cubre con un rango personalizado).
- **Período anterior**: ventana inmediatamente anterior de **igual número de días** (no «mes calendario anterior»). Ejemplos: marzo (31 días) compara contra el 29/01–28/02 en año no bisiesto; un año bisiesto de 366 días compara contra el 31/12/2022–31/12/2023.
- **Variación**: `(actual − anterior) / anterior × 100` con 1 decimal; si el anterior es 0 y el actual > 0 la tendencia es **nuevo** (sin porcentaje); si ambos son 0, «Sin cambios». La tendencia se decide por el signo de la diferencia, no por el porcentaje redondeado. En «Líderes inactivos» el color se invierte (menos es mejor).

### 3.2 Filtros

Red y sector (solo con migración 003; igualdad exacta sobre los datos del reporte), célula (`nombre_celula` del perfil o «Sin célula»), líder (incluye líderes con historia aunque estén pendientes o suspendidos), categoría, tipo de célula y búsqueda de texto (sin distinguir mayúsculas ni acentos sobre líder, célula, ubicación, observaciones, red y sector). Los filtros de red/sector deshabilitados muestran la leyenda «Requiere migración 003».

Los filtros de `reportes.html` se guardan en la URL (`periodo`, `ref`, `inicio_semana`, `red`, `sector`, `celula`, `lider_id`, `categoria`, `tipo`, `q`, `desde`, `hasta`); los valores inválidos se ignoran. Los chips resumen los filtros activos y permiten quitarlos.

### 3.3 Indicadores y secciones

- **KPIs**: células, asistentes, promedio por célula, visitantes, miembros nuevos, ofrenda (en la moneda configurada), líderes activos y líderes inactivos; más los cinco segmentos de asistencia. Cada uno con valor actual, anterior, variación y tendencia.
- **Campos no disponibles** (modo compatibilidad o solo migración 002): visitantes, miembros nuevos y ofrenda muestran «No disponible en el esquema actual» y no se exportan.
- **Serie temporal**: buckets diarios (períodos ≤ 62 días), mensuales (≤ 730 días) o anuales; cada bucket compara actual vs anterior por índice. Tabla «Ver datos del gráfico» como alternativa accesible.
- **Gráficos**: serie (asistentes, asistentes del período anterior, células y ofrenda si está disponible), asistentes por categoría, células por tipo (dona) y distribución por segmento.
- **Inactividad**: líderes `lider_celula` activos (aprobados, no suspendidos, con al menos 30 días de antigüedad) sin reportes en los últimos 30 días hasta el fin del período; se muestran último reporte y días sin reporte. El alcance son red/sector/célula/líder (no categoría/tipo/búsqueda).
- **Desgloses**: por período, por líder, por célula, por categoría y por tipo (las categorías/tipos sin datos aparecen con ceros). **Detalle** paginado de 25 en 25.

### 3.4 Exportaciones

| Formato | Resultado |
|---|---|
| CSV | `ebenezer_informe_<tipo>_<inicio>_<fin>.csv`, UTF-8 con BOM, separador `;`, fin de línea CRLF, comillas solo cuando el texto contiene `;`, comillas o saltos de línea; ofrenda con coma decimal (`1234,50`); fechas `DD/MM/YYYY`. |
| Excel | `ebenezer_informe_<tipo>_<inicio>_<fin>.xls` (SpreadsheetML 2003) con hojas Resumen, Por líder, Por célula, Por categoría, Por tipo y Detalle. |
| PDF | Botón «Exportar PDF / Imprimir»: convierte los gráficos en imágenes, fija el título `Reports_Red_Ebenezer_<inicio>_<fin>` y abre la impresión del navegador. El bloque impreso incluye membrete, período, KPIs, gráficos, tablas, alertas y firmas («Mayvel Mora y Vanessa de Mora» / «Pastor Principal»). Elige «Guardar como PDF» en el diálogo de impresión. |

Las columnas `Red`, `Sector`, `Visitantes`, `Miembros nuevos` y `Ofrenda` se omiten cuando el campo no está disponible.

## 4. Seguridad operativa

- **Sesiones**: se guardan en `sessionStorage` (se pierden al cerrar la pestaña). El token de líder dura 12 h; la sesión de administración la gestiona Supabase Auth. «Salir» revoca el token de líder y cierra la sesión de Auth.
- **PIN**: 4–8 dígitos, sin dígitos repetidos ni secuencias; hash bcrypt; 5 intentos fallidos bloquean 15 minutos. El PIN nunca se muestra ni se registra.
- **Modo compatibilidad**: no protege los datos (cualquiera con la clave publicable puede leer las tablas). Úsalo solo como puente mientras se ejecuta el instalador; la interfaz lo advierte de forma permanente.
- **Clave legada**: solo se guarda su hash SHA-256 en `js/supabase-config.js`. No existe en claro en el repositorio. Para desactivar el acceso admin legado, vuelve a ejecutar el instalador con `EBENEZER_LEGACY_ADMIN_KEY` vacía (`--forzar`).
- **Reportes de error**: la interfaz muestra mensajes del catálogo con un código estable; nunca detalles de Postgres/PostgREST/GoTrue. En consola solo se registran códigos, sin tokens, PIN ni teléfonos.

## 5. Respaldo y recuperación

- **Respaldo**: usa las copias automáticas de Supabase (Database → Backups) o `pg_dump` con la cadena de conexión de propietario. Incluye al menos `perfiles`, `reportes_celulas`, `app_credenciales`, `app_sesiones`, `app_config` y `app_migraciones`. Las cuentas de administración viven en `auth.users` (incluidas en el respaldo de Supabase).
- **Restauración**: restaura el volcado en un proyecto nuevo, aplica `001`–`003` si el volcado no las incluye, vuelve a ejecutar el instalador (`--forzar`) para enlazar al administrador y regenerar PINs faltantes, y publica el frontend.
- **Rotación de PIN**: si un líder olvida su PIN, la administración usa «Restablecer PIN» y le entrega el nuevo por un canal privado.
- **Rotación de la clave de administración (modo seguro)**: se gestiona en Supabase Auth (Dashboard → Authentication → Users o restablecimiento por correo). El instalador también puede restablecerla con `--forzar`.

## 6. Mantenimiento técnico

- **Versiones fijadas**: supabase-js 2.121.0 y Chart.js 4.6.3 en `vendor/`. Para actualizar, descarga la versión, sustitúyela con su licencia y ejecuta `npm run verificar`.
- **Pruebas**: `npm test` (unitarias), `npm run sql` (migraciones + semilla en PGlite), `npm run smoke` (Chrome/Edge headless con Supabase interceptado; nunca toca la base real), `npm run verificar` (todo).
- **Migraciones**: nunca edites una migración ya aplicada; crea una nueva numerada. El instalador omite las que conservan su checksum y re-ejecuta las modificadas.
- **Volumen de datos**: el motor filtra y agrega en el cliente; el límite práctico recomendado es de unos pocos miles de reportes. Si el volumen crece, la evolución natural es exponer una RPC de agregación en el servidor (fuera del alcance actual).
- **Zona horaria**: todas las fechas de negocio son `YYYY-MM-DD`; «hoy» se calcula en `America/Caracas`. No depende de la zona horaria del dispositivo.

## 7. Solución de problemas frecuentes

| Situación | Qué verás | Qué hacer |
|---|---|---|
| PIN incorrecto | «Teléfono o PIN incorrectos.» + intentos restantes | Reintentar; tras 5 fallos, esperar 15 min (se muestra la hora de desbloqueo). |
| Cuenta pendiente / suspendida | «Tu solicitud aún está pendiente…» / «Tu cuenta está suspendida…» | Contactar a la administración. |
| Sesión vencida | Redirección a `index.html?sesion=expirada` con «Tu sesión expiró…» | Iniciar sesión de nuevo. |
| Reporte duplicado | «Ya enviaste un reporte para esa fecha.» | Cambiar la fecha. |
| Campos ampliados no disponibles | KPI «No disponible en el esquema actual», campos ocultos | Aplicar la migración 003 con el instalador. |
| Filtros de red/sector deshabilitados | Leyenda «Requiere migración 003» | Aplicar la migración 003. |
| «No se pudo cargar el informe» | Alerta con botón «Reintentar» | Revisar conexión y permisos del perfil (rol `admin`/`lider_red` activo y enlazado a Auth). |
| Botones de exportación deshabilitados | Sin informe calculado | Esperar la carga o reintentar; si el error persiste, revisar la consola. |
| El PDF sale sin gráficos | Algún gráfico no tenía datos o el navegador bloqueó la impresión | Los gráficos sin datos se omiten por diseño; verifica que el informe tenga datos en el período. |
| No aparece «+ Reportar Célula» en modo seguro | El administrador no tiene sesión de líder | Iniciar sesión como líder (teléfono + PIN) en `index.html`; el botón aparece al volver al panel. |
