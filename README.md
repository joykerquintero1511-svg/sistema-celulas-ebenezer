# Red Ebenezer · Sistema de Control de Células (v3)

Aplicación web para que los líderes de célula de la **Red Ebenezer — Iglesia de Dios en Casa** reporten semanalmente la reunión de su célula (asistencia por segmento, ubicación, observaciones y, con el esquema ampliado, visitantes, miembros nuevos y ofrenda) y para que la administración gestione líderes, consulte el motor de reportes y exporte informes.

- **Stack**: HTML5 + CSS3 + JavaScript clásico (sin build step ni framework) + Supabase (PostgREST, Auth y PostgreSQL con `pgcrypto`).
- **Recursos vendorizados** (sin CDN): `vendor/supabase-js/supabase.min.js` (supabase-js **2.121.0**) y `vendor/chart.js/chart.umd.min.js` (Chart.js **4.6.3**), con sus licencias.
- **Marca intacta**: paleta original (`#141210`, `#1f1c18`, `#b8824a`, `#9c6b38`, `#f3e8dc`, `#f6f5f2`, …) y logo `img/logo-ebenezer.png` (1000×490) sin alterar. La capa de rediseño v3.1 usa **Sora** para títulos/cifras y **Manrope** para texto y UI (fuentes locales en `vendor/fonts/`, con fallback a Segoe UI).
- **Idioma**: interfaz, comentarios y documentación en español.

> **Modo compatibilidad**: si la base aún no tiene las migraciones aplicadas, la app funciona contra el esquema actual en *modo compatibilidad* (solo teléfono para líderes y clave administrativa legada). Es un **puente temporal que no es seguro** y la interfaz lo advierte de forma permanente. El objetivo es el *modo seguro* (migraciones 002 y 003 aplicadas).

## Pantallas

| Página | Rol | Contenido |
|---|---|---|
| `index.html` | Público | Acceso de líderes (teléfono; + PIN en modo seguro) y panel plegable de administración (correo + contraseña en modo seguro; clave legada en compatibilidad). |
| `registro.html` | Público | Solicitud de registro de líder (queda pendiente de aprobación). |
| `lider.html` | Líder | Formulario de reporte con ubicación persistida, campos v3 condicionales, contadores accesibles, historial con búsqueda y cambio de PIN (solo modo seguro). |
| `admin.html` | `admin` / `lider_red` | Gestión de líderes (búsqueda, filtros, paginación de 25, editar, aprobar/reactivar con PIN, suspender, restablecer PIN), resumen con KPIs comparativos, gráficos, inactividad, desglose y detalle; exportaciones. |
| `reportes.html` | `admin` / `lider_red` | Motor de reportes: período semana/mes/año/personalizado, fecha de referencia, inicio de semana, filtros, KPIs vs ventana anterior, series, desgloses, alertas de inactividad y exportación CSV / Excel / PDF. |

## Estructura del proyecto

```
.
├─ index.html · registro.html · lider.html · admin.html · reportes.html
├─ css/            styles.css · reportes.css · rediseno.css · print.css
├─ js/
│  ├─ errores.js        Catálogo de códigos → mensajes y mapeo seguro de errores
│  ├─ ui.js             Escapado, nodos seguros, alertas, estados, skeletons, toasts
│  ├─ fechas.js         Fechas YYYY-MM-DD, períodos y buckets (puro)
│  ├─ reportes-core.js  Filtros, KPIs, variación, series, desgloses, inactividad (puro)
│  ├─ exportacion.js    CSV (BOM, ';', CRLF) y Excel SpreadsheetML .xls (puro)
│  ├─ informe-ui.js     Render compartido del informe (KPIs, gráficos, tablas, impresión)
│  ├─ supabase-config.js  Configuración pública (la reescribe el instalador)
│  ├─ api.js            EbenezerAPI: doble modo, sesiones y operaciones
│  ├─ auth.js           EbenezerAuth: acceso, registro y protección de páginas
│  ├─ lider.js · admin.js · reportes.js
├─ vendor/         supabase-js 2.121.0 · chart.js 4.6.3 · fuentes Sora/Manrope (+ licencias)
├─ supabase/
│  ├─ migrations/  001_esquema_base.sql · 002_seguridad_sesiones.sql · 003_reportes_ampliados.sql
│  └─ semilla_demo.sql   Semilla OPCIONAL de demostración
├─ scripts/        instalar.mjs (CLI) · servir.mjs (prueba local) · verificar.mjs
├─ tests/          fechas · reportes-core · exportacion · errores · sql-pglite · smoke
├─ docs/           INSTALACION.md · INTEGRACION_SUPABASE.md · OPERACION.md
└─ .triada/        Artefactos de planificación, diseño e implementación
```

## Arranque local

La app es estática, pero debe servirse por HTTP (la CSP y las llamadas a Supabase no funcionan abriendo `file://`). Por ejemplo:

```bash
# desde la raíz del proyecto (sirve solo el frontend público)
npm run servir
# alternativa con cualquier servidor estático:
# python -m http.server 8080   ·   npx http-server -p 8080
```

Abre `http://localhost:8080/index.html`. La configuración de Supabase está en `js/supabase-config.js` (URL del proyecto, clave publicable `anon`, moneda, inicio de semana y hash de la clave legada). **Nunca** debe contener la service role ni la cadena de conexión.

### Credenciales de prueba

- En un proyecto **nuevo** con `supabase/semilla_demo.sql` aplicada (opcional, solo pruebas): líderes `+584140000001` / PIN `274913` y `+584140000002` / PIN `835179`. Son PIN públicos de demostración; no usar en producción.
- El administrador se crea con el instalador (`EBENEZER_ADMIN_EMAIL` / `EBENEZER_ADMIN_PASSWORD`); no hay credenciales de administrador en el repositorio.
- En modo compatibilidad, el acceso de administración usa la clave legada (solo su hash SHA-256 está en la configuración).

## Instalación y operación

- [docs/INTEGRACION_SUPABASE.md](docs/INTEGRACION_SUPABASE.md): qué falta aplicar en Supabase, camino automático con el instalador y camino manual por SQL Editor.
- [docs/MIGRACION_HOSTING.md](docs/MIGRACION_HOSTING.md): versión PHP 8 + MySQL/MariaDB para hosting cPanel, empaquetado y pruebas locales. Paquete listo para subir: `dist/ebenezer-hosting.zip` (incluye `LEEME-HOSTING.md`).
- [docs/INSTALACION.md](docs/INSTALACION.md): instalador CLI (`npm run instalar`), variables, lock, migraciones, hosting y solución de problemas.
- [docs/OPERACION.md](docs/OPERACION.md): roles, flujos, motor de reportes, respaldos, seguridad y mantenimiento.

Resumen rápido del instalador (requiere Node ≥ 18 y acceso de propietario a la base):

```bash
npm install                 # instala pg (instalador) y dependencias de desarrollo/pruebas
npm run instalar -- --ayuda # ayuda y variables de entorno
npm run instalar            # instalación guiada (consola) o con variables EBENEZER_*
```

> **Aviso**: aplicar `002_seguridad_sesiones.sql` revoca el acceso `anon` a las tablas; el frontend antiguo deja de funcionar. Publica este frontend v3 en la misma ventana.

## Pruebas y verificación

```bash
npm test          # pruebas unitarias (fechas, reportes, exportación, errores)
npm run sql       # migraciones 001–003 + semilla sobre PGlite (Postgres en memoria)
npm run smoke     # Chrome/Edge headless con Supabase interceptado (no toca la base real)
npm run verificar # node --check + unitarias + SQL + smoke
```

Resultados observados de la última ejecución: ver `.triada/03_programador/VERIFICATION_REPORT.md`.

## Modos de operación

| | Compatibilidad | Seguro |
|---|---|---|
| Detección | `app_capacidades()` no existe (PGRST202/42883) | `app_capacidades()` responde `modo: seguro` |
| Admin | Clave legada (hash SHA-256 en el cliente) | Supabase Auth (correo + contraseña) y perfil activo enlazado |
| Líder | Teléfono | Teléfono + PIN (bcrypt) y token de sesión de 12 h |
| Datos | Acceso directo con la clave publicable | RLS + RPC `security definer`; `anon` sin acceso a tablas |
| Aviso | Banner permanente de modo temporal | Sin banner; solo la píldora «Modo seguro» |

Un error de red **no** degrada a compatibilidad: solo la ausencia de `app_capacidades()` lo hace.

## Seguridad (resumen)

- Sin `innerHTML` con datos dinámicos: todo se pinta con `textContent` / nodos creados de forma segura; CSP estricta por `<meta>` en las cinco páginas (sin `unsafe-inline`, sin CDN).
- Sesiones solo en `sessionStorage` (nunca `localStorage`): token de líder en modo seguro, sesión de Supabase Auth para administración y sesiones locales de 12 h en compatibilidad.
- PIN de 4–8 dígitos sin secuencias ni dígitos repetidos; hash bcrypt en `app_credenciales`; bloqueo temporal tras 5 intentos fallidos (15 min); la base guarda solo el hash SHA-256 del token.
- El modo compatibilidad es explícitamente inseguro y así se informa en la interfaz y en la documentación.

## Fuera de alcance (esta iteración)

Módulo nominal de miembros y de anfitriones como entidad separada (el anfitrión es metadato del perfil y la ubicación es texto del reporte), módulo financiero completo (solo se registra y agrega `ofrenda`), edición/eliminación de reportes (son append-only), notificaciones, recuperación de contraseña admin por autoservicio y traslado a hosting propio. Ver `.triada/01_planificador/SYSTEM_BLUEPRINT.md §2.2`.

## Licencias de terceros

- supabase-js 2.121.0 — MIT (`vendor/supabase-js/LICENSE`).
- Chart.js 4.6.3 — MIT (`vendor/chart.js/LICENSE.md`).
- Sora y Manrope — SIL Open Font License 1.1 (`vendor/fonts/LICENSE-Sora.txt`, `vendor/fonts/LICENSE-Manrope.txt`).
