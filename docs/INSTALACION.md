# Guía de instalación — Red Ebenezer v3

Esta guía describe cómo pasar del repositorio a un sistema funcionando en **modo seguro** sobre un proyecto Supabase (nuevo o existente), y cómo desplegar el frontend estático.

> Si solo necesitas saber **qué se aplica en Supabase y cómo hacerlo**, empieza por [INTEGRACION_SUPABASE.md](INTEGRACION_SUPABASE.md), que resume el camino automático y el manual por SQL Editor.

> **Lee esto antes de empezar**
> 1. Aplicar `002_seguridad_sesiones.sql` **revoca el acceso anónimo (`anon`) a las tablas** (`perfiles`, `reportes_celulas`). El frontend antiguo deja de funcionar: publica el frontend v3 **en la misma ventana** que ejecutas el instalador.
> 2. El **modo compatibilidad** (sin migraciones) **no es seguro**: solo es un puente temporal mientras se instala. La propia interfaz lo advierte con un banner permanente.
> 3. El instalador **no** se ha ejecutado contra la base real durante el desarrollo de esta versión; las migraciones se validaron en PostgreSQL en memoria (PGlite). Revisa el preflight y haz una copia de seguridad antes de ejecutarlo en producción.

---

## 1. Requisitos

| Requisito | Detalle |
|---|---|
| Node.js | ≥ 18 (probado con Node 26.14.0). |
| Dependencia del instalador | `pg` (se instala con `npm install`). |
| Proyecto Supabase | URL `https://<ref>.supabase.co`, clave publicable (`anon`), **service role** (solo para la Admin API de Auth) y cadena de conexión Postgres (`DATABASE_URL`) con un usuario propietario (p. ej. `postgres`). |
| Base de datos | PostgreSQL de Supabase con `pgcrypto` disponible, esquema `auth` con `auth.users` y roles `anon`/`authenticated` (estándar de Supabase). |
| Navegador | Chrome, Edge o Firefox modernos (para el panel y las exportaciones). |

Dependencias de desarrollo/pruebas (no necesarias en producción): `@electric-sql/pglite` 0.6.4 (validación SQL) y `playwright-core` (smoke con Chrome/Edge headless).

```bash
npm install
```

## 2. Modos de operación

- **Compatibilidad**: `app_capacidades()` no existe → acceso directo a tablas con la clave publicable, líderes solo con teléfono y administración con la clave legada (hash SHA-256 en `js/supabase-config.js`). **No protege los datos.**
- **Seguro**: `app_capacidades()` responde `modo: seguro` → RLS + RPC `security definer`, administración con Supabase Auth y líderes con teléfono + PIN (bcrypt) y token de sesión de 12 h.
- La detección es automática en cada página. Un fallo de red **no** degrada el modo: solo la ausencia de la función (PostgREST `PGRST202`/Postgres `42883`).

## 3. Instalador CLI (`npm run instalar`)

```bash
npm run instalar -- --ayuda          # ayuda, variables y aviso
npm run instalar                     # instalación guiada por consola
npm run instalar -- --forzar         # ignora instalar.lock.json y re-ejecuta
npm run instalar -- --no-interactivo # solo variables de entorno (falla si falta una obligatoria)
```

Códigos de salida: `0` éxito · `1` error · `2` abortado por lock o preflight (no se modificó nada).

### 3.1 Variables de entorno

| Variable | Obligatoria | Descripción |
|---|---|---|
| `EBENEZER_SUPABASE_URL` | Sí | `https://<ref>.supabase.co` |
| `EBENEZER_ANON_KEY` | Sí | Clave publicable (`anon`). Nunca la service role. |
| `EBENEZER_DATABASE_URL` | Sí | `postgresql://…` (recomendado `sslmode=require`). |
| `EBENEZER_SERVICE_ROLE_KEY` | Sí | Solo se usa en memoria para la Admin API de Auth. |
| `EBENEZER_ADMIN_EMAIL` | Sí | Correo del administrador (se crea/actualiza en Supabase Auth). |
| `EBENEZER_ADMIN_PASSWORD` | Sí | Contraseña del administrador (≥ 8 caracteres). |
| `EBENEZER_ADMIN_NOMBRE` | Sí | Nombre del perfil administrador (3–120). |
| `EBENEZER_MONEDA` | No | Símbolo de moneda (por defecto `Bs`). |
| `EBENEZER_INICIO_SEMANA` | No | `lunes` (por defecto) o `domingo`. |
| `EBENEZER_LEGACY_ADMIN_KEY` | No | Clave legada para el modo compatibilidad. Vacía desactiva ese acceso. Si no se define, se conserva el `ADMIN_COMPAT_HASH` actual. |

Los secretos no se muestran al escribirlos en consola, no se escriben en disco y no se imprimen en logs.

### 3.2 Pasos que ejecuta

1. **Entorno**: Node ≥ 18, existencia de las tres migraciones, `js/supabase-config.js` escribible y `pg` importable.
2. **Lock**: si existe `instalar.lock.json` y no se pasó `--forzar`, aborta con código 2 **antes de cualquier escritura o conexión**.
3. **Configuración**: consola o variables `EBENEZER_*`, con validación de formatos.
4. **Conexión y tipos**: `select version(), current_database()`; `pgcrypto` disponible; `auth.users`; roles `anon` y `authenticated`; `perfiles.id` y `reportes_celulas.lider_id` deben ser `uuid`; `reportes_celulas.id` debe ser entero (`smallint`/`integer`/`bigint`) y **se conserva** su tipo real (ADR-21). En un proyecto nuevo las tablas las crea `001`.
5. **Preflight de datos**: teléfonos duplicados y roles inválidos **abortan** (código 2, sin modificar nada); categorías/tipos fuera de enum solo avisan (los `CHECK` son `NOT VALID`).
6. **Migraciones 001 → 002 → 003**: cada archivo se ejecuta dentro de una transacción; se calcula su SHA-256 y se registra en `app_migraciones`. Si el nombre ya existe con el mismo checksum, se omite.
7. **Administrador**: busca el correo en `auth.users`; si no existe lo crea en la Admin API y si existe le restablece la contraseña. Luego enlaza/actualiza/crea el perfil en `perfiles` (rol `admin`, `aprobado = true`, `auth_user_id`).
8. **PINs iniciales**: para cada perfil `lider_celula`/`lider_red` aprobado **sin credencial** genera un PIN aleatorio de 6 dígitos válido y guarda `crypt(pin, gen_salt('bf', 10))` con `requiere_cambio = true`. La tabla de PINs se imprime **solo por consola** al final; no se guarda en disco. Los pendientes reciben PIN cuando la administración los aprueba.
9. **Configuración pública**: reescribe `js/supabase-config.js` de forma atómica (temporal + renombrado) con URL, anon key, moneda, inicio de semana, `ADMIN_COMPAT_HASH` y `APP_VERSION`. Antes de escribir comprueba que el contenido no incluya secretos.
10. **Marca de instalación y verificación**: `app_config.instalado = true` (+ `instalado_en`, `moneda`, `inicio_semana`, `app_version`) y comprobación de `app_capacidades()` (`modo = seguro`, `schema_version = 3`, `instalado = true`, capacidades v3).
11. **Lock**: solo si la verificación final pasa, escribe `instalar.lock.json` (atómico, sin secretos): versión, fecha, `proyecto_ref`, `schema_version`, migraciones con checksum, `app_version` y versión de Node.

### 3.3 Idempotencia y re-ejecución

- `--forzar` no duplica migraciones ni PINs existentes, no duplica el administrador (lo enlaza/actualiza) y reescribe configuración y lock.
- Si un paso falla tras aplicar migraciones, **no se escribe el lock**; una nueva ejecución retoma sin daño.
- `instalar.lock.json` no se versiona (está en `.gitignore`) y nunca contiene secretos.

## 4. Migraciones (orden y contenido)

| Orden | Archivo | Contenido |
|---|---|---|
| 1 | `supabase/migrations/001_esquema_base.sql` | `pgcrypto`, `app_migraciones`, tablas base (`perfiles`, `reportes_celulas` con `id bigint identity` solo si no existe), `CHECK NOT VALID`, índice único de teléfono e índices de reportes. |
| 2 | `supabase/migrations/002_seguridad_sesiones.sql` | `auth_user_id` y `suspendido_en`; `app_credenciales`, `app_sesiones`, `app_config` (versión 2); funciones internas; RPC (versión 002 sin campos v3); triggers `EB001` y de revocación; RLS; `REVOKE`/`GRANT` por columnas. **Revoca el acceso `anon`.** |
| 3 | `supabase/migrations/003_reportes_ampliados.sql` | Columnas `visitantes`, `miembros_nuevos`, `ofrenda`, `red`, `sector` en reportes; `red`, `sector`, `anfitrion` en perfiles; `CHECK` e índice; `schema_version = 3`; reemplazo de las funciones `[002→003]` y `GRANT` de las columnas nuevas. |

Los checksums SHA-256 de los archivos se pueden recalcular con:

```bash
node -e "const c=require('crypto'),f=require('fs');for(const n of ['001_esquema_base.sql','002_seguridad_sesiones.sql','003_reportes_ampliados.sql'])console.log(c.createHash('sha256').update(f.readFileSync('supabase/migrations/'+n)).digest('hex'),n)"
```

Los valores observados en esta entrega están en `.triada/03_programador/MIGRATIONS.md`. No edites una migración ya aplicada en producción: crea una nueva y registra el cambio en `.triada/CHANGE_NOTES.md`.

### Alternativa sin instalador

Si prefieres aplicar el SQL a mano (por ejemplo desde el SQL Editor de Supabase), ejecuta los archivos en orden y después completa a mano el administrador de Auth y `app_config.instalado`. El instalador automatiza todo eso y es la vía recomendada.

### Semilla opcional de demostración

`supabase/semilla_demo.sql` inserta 3 perfiles y 8 reportes de ejemplo con PIN públicos (`274913`, `835179`). **No la ejecuta el instalador**, es idempotente y se niega a ejecutarse si la base ya contiene perfiles que no sean los de la demostración. Úsala solo en proyectos de prueba:

```bash
psql "$EBENEZER_DATABASE_URL" -f supabase/semilla_demo.sql
```

## 5. Despliegue del frontend

El frontend es estático: publica **todos** estos archivos juntos (no hay build):

- `index.html`, `registro.html`, `lider.html`, `admin.html`, `reportes.html`
- `css/`, `js/`, `img/`, `vendor/`

Opciones habituales: el hosting estático de Supabase, Netlify, Vercel, GitHub Pages o cualquier servidor web (Nginx/Apache) con HTTPS. Recomendaciones:

- Servir por **HTTPS** (el acceso admin legado en modo compatibilidad requiere `crypto.subtle`, disponible solo en contextos seguros).
- No cachear agresivamente `js/supabase-config.js` (el instalador lo reescribe).
- Mantener el orden de `<script>` de cada página (vendor → `supabase-config.js` → `errores.js` → `ui.js` → `fechas.js` → `reportes-core.js` → `exportacion.js` → `informe-ui.js` → `api.js` → `auth.js` → controlador de la página).
- La CSP de cada página permite conexiones solo a `https://*.supabase.co` y `wss://*.supabase.co`, y scripts/estilos solo del propio origen. No hay CDN.

### Ventana de corte (base existente)

1. Haz copia de seguridad de `perfiles` y `reportes_celulas`.
2. Ejecuta `npm run instalar` (con la clave legada si quieres conservar el acceso compatibilidad durante la transición).
3. Publica inmediatamente el frontend v3 (reemplaza el antiguo).
4. Verifica en `index.html` la píldora «Modo seguro» y el acceso de un líder con PIN.
5. Entrega los PIN iniciales impresos por el instalador por un canal privado.

## 6. Verificación posterior

```bash
npm run verificar   # node --check + pruebas unitarias + PGlite + smoke headless
```

En el panel: entra con el administrador, comprueba «Gestión de líderes», aprueba un líder pendiente asignándole PIN, crea un reporte con `lider.html` (verifica que se guarda la ubicación) y revisa `reportes.html` (KPIs, gráficos, exportaciones CSV/Excel/PDF).

## 7. Solución de problemas

| Síntoma | Causa probable | Acción |
|---|---|---|
| «Ya existe instalar.lock.json» (código 2) | Instalación previa | Revisa el lock; si quieres reinstalar/actualizar usa `--forzar`. |
| «Modo no interactivo: falta la variable…» | Falta `EBENEZER_*` | Define todas las variables obligatorias o ejecuta sin `--no-interactivo` en una terminal interactiva. |
| «No se pudo conectar a la base de datos» | `DATABASE_URL` incorrecta, SSL o firewall | Usa la cadena de conexión del proyecto (Session pooler o conexión directa) con `sslmode=require`; verifica que tu IP esté permitida. |
| «perfiles.id debe ser uuid» / «reportes_celulas.id debe ser entero» | Esquema incompatible | El instalador no altera tipos de PK; revisa el esquema real antes de continuar. |
| «Hay teléfonos duplicados en perfiles» | Datos heredados | Corrige los duplicados (el listado muestra id, nombre y teléfono enmascarado) y vuelve a ejecutar. |
| La Admin API responde 401/403 | Service role incorrecta | Usa la clave `service_role` del proyecto (no la `anon`). |
| `js/supabase-config.js` no es escribible | Permisos | Da permisos de escritura al usuario que ejecuta el instalador. |
| Tras migrar, el frontend antiguo «no carga datos» | `002` revocó `anon` | Es lo esperado: publica el frontend v3. |
| La página muestra «La aplicación no está configurada…» | `js/supabase-config.js` sin URL/anon key o falta `vendor/supabase-js` | Ejecuta el instalador o restaura la configuración pública y el vendor. |
| Banner «No se pudo conectar con el servidor…» | Red/URL de Supabase inaccesible | Comprueba la conexión; pulsa «Reintentar». El fallo de red **no** cambia el modo. |
| El acceso admin en compatibilidad está deshabilitado | `ADMIN_COMPAT_HASH` vacío o contexto sin `crypto.subtle` (HTTP) | Usa HTTPS o define `EBENEZER_LEGACY_ADMIN_KEY` al instalar. |
| El navegador bloquea la descarga CSV/Excel | Política de descargas | Permite descargas para el sitio; la app muestra «No se pudo descargar el archivo…». |
| Los gráficos no aparecen | Chart.js no cargó | La tabla alternativa y las exportaciones siguen funcionando; revisa `vendor/chart.js/chart.umd.min.js`. |
| «Frame-ancestors is ignored when delivered via a meta element» en consola | La CSP va por `<meta>` (la directiva `frame-ancestors` solo aplica por cabecera HTTP) | Es un aviso esperado; si publicas en un servidor propio, añade `Content-Security-Policy` como cabecera HTTP. |
