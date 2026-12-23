# Integración en Supabase — qué falta y cómo hacerlo

- Fecha: 2026-12-23
- Aplica a: proyecto Supabase actual de Red Ebenezer (`hbrgshprbmkunxowvrjz`) o a uno nuevo.
- Regla de oro: **la app ya está conectada a Supabase** (URL y clave publicable en `js/supabase-config.js`). Lo que falta es aplicar las migraciones y crear el acceso administrativo seguro. Hasta que eso se haga, la app funciona en **modo compatibilidad**.

---

## 1. Qué está integrado ya y qué no

| Pieza | Estado |
|---|---|
| Conexión de la app a Supabase (URL + clave publicable) | **Ya está** en `js/supabase-config.js`. |
| Lectura/escritura con el esquema actual (`perfiles`, `reportes_celulas`) | **Ya funciona** en modo compatibilidad. |
| Migración `001_esquema_base.sql` | **Pendiente de aplicar** en Supabase. |
| Migración `002_seguridad_sesiones.sql` | **Pendiente de aplicar**. Activa RLS, revoca `anon`, crea RPC, credenciales y sesiones. |
| Migración `003_reportes_ampliados.sql` | **Pendiente de aplicar**. Añade visitantes, miembros nuevos, ofrenda, red, sector y anfitrión. |
| Usuario administrador en Supabase Auth y perfil enlazado | **Pendiente de crear**. |
| PIN de los líderes existentes | **Pendiente de asignar**; el instalador lo hace automáticamente. |
| Semilla de demostración | Opcional, solo para un proyecto de pruebas. |

> **Importante:** aplicar `002` revoca el acceso `anon` a las tablas. El frontend v3 ya está preparado para modo seguro y modo compatibilidad; el frontend antiguo dejaría de funcionar. Publica el frontend v3 en la misma ventana en que apliques las migraciones.

---

## 2. Antes de tocar Supabase

1. Entra al proyecto en [supabase.com](https://supabase.com) → **Project Settings → Database** y localiza la cadena de conexión Postgres (`DATABASE_URL`).
2. En **Project Settings → API** copia:
   - URL del proyecto.
   - Clave publicable (`anon`).
   - Clave `service_role` (solo para el instalador; nunca va al frontend).
3. En **Authentication → Users**, crea o ten a mano el correo y contraseña del administrador. Si lo haces con el instalador, él lo crea por ti.
4. Haz un respaldo de `perfiles` y `reportes_celulas` (Database → Backups o un `pg_dump`).

---

## 3. Camino recomendado: instalador automático

Desde la raíz del proyecto, con Node 18 o superior:

```bash
npm install
npm run instalar
```

El instalador pide:

| Dato | Dónde se obtiene |
|---|---|
| URL del proyecto Supabase | Project Settings → API |
| Clave publicable (`anon`) | Project Settings → API |
| `DATABASE_URL` | Project Settings → Database (usa `sslmode=require`) |
| `service_role` | Project Settings → API (solo se usa en memoria) |
| Correo, contraseña y nombre del administrador | Los defines tú; contraseña de 8+ caracteres |
| Moneda e inicio de semana | Opcional; por defecto `Bs` y `lunes` |

Qué hace por ti:

1. Verifica Node, archivos, permisos de escritura y conexión.
2. Comprueba tipos y datos (por ejemplo, teléfonos duplicados).
3. Aplica `001`, `002` y `003` en orden, dentro de transacciones y con checksums.
4. Crea o actualiza el usuario administrador en **Supabase Auth** y lo enlaza a un perfil `admin`.
5. Genera PIN aleatorios para los líderes activos que aún no tienen credencial y los imprime **solo en la consola**.
6. Reescribe `js/supabase-config.js` con la configuración pública (sin secretos).
7. Escribe `instalar.lock.json` y marca `app_config.instalado = true`.

Anota los PIN que imprima la consola y entrégalos por un canal privado. Si se pierde uno, el administrador puede usar **Restablecer PIN** en el panel.

También puedes usar variables de entorno y modo no interactivo (`--no-interactivo`); la lista completa está en `docs/INSTALACION.md` y en `node scripts/instalar.mjs --ayuda`.

---

## 4. Camino manual (SQL Editor de Supabase)

Úsalo solo si no puedes ejecutar el instalador. Los archivos están en `supabase/migrations/` y **deben ejecutarse en este orden**:

1. `001_esquema_base.sql`
2. `002_seguridad_sesiones.sql`
3. `003_reportes_ampliados.sql`

Copia el contenido completo de cada archivo en **SQL Editor → New query** y pulsa **Run**. No cambies el orden. Los tres son idempotentes y no borran datos.

### 4.1 Crear el administrador en Supabase Auth

1. Ve a **Authentication → Users → Add user → Create new user**.
2. Escribe el correo y una contraseña segura.
3. Activa **Auto Confirm User** (o confirma el correo manualmente).
4. Copia el **UID** del usuario creado.

### 4.2 Enlazar el perfil administrador

En **SQL Editor**, sustituye `PEGA_AQUI_EL_UID` por el UID del paso anterior y ejecuta:

```sql
-- Si ya existe un perfil administrador, enlazarlo:
update public.perfiles
set auth_user_id = 'PEGA_AQUI_EL_UID',
    rol = 'admin',
    aprobado = true,
    suspendido_en = null
where id = (
    select id
    from public.perfiles
    where rol = 'admin' and auth_user_id is null
    order by created_at
    limit 1
);
```

Si la consulta anterior actualizó **0 filas**, crea el perfil administrador:

```sql
insert into public.perfiles (nombre_completo, rol, aprobado, auth_user_id)
values ('Administración Red Ebenezer', 'admin', true, 'PEGA_AQUI_EL_UID');
```

> El perfil debe quedar con `aprobado = true` y `auth_user_id` igual al UID de Auth. Sin eso, el login administrativo responderá «Esta cuenta no tiene acceso al panel administrativo».

### 4.3 PIN de los líderes existentes

Los líderes aprobados antes de la migración no tienen PIN. Tienes dos opciones:

- **Recomendado:** usa el instalador; genera PIN aleatorios y los muestra una sola vez.
- **Manual:** entra al panel con el administrador nuevo y usa **Restablecer PIN** en cada líder activo. La app crea la credencial y te muestra el PIN una sola vez.

### 4.4 Verificar en Supabase

En SQL Editor:

```sql
select public.app_capacidades();
select count(*) as administradores_enlazados
from public.perfiles
where rol = 'admin' and aprobado = true and auth_user_id is not null;
select count(*) as credenciales_pin from public.app_credenciales;
```

`app_capacidades()` debe devolver `modo: "seguro"` y `schema_version: 3` (o superior). No pegues resultados con datos personales en chats o capturas.

---

## 5. Publicar el frontend y comprobar

1. Publica en el hosting (o sirve en local) **todo** el frontend v3: `index.html`, `registro.html`, `lider.html`, `admin.html`, `reportes.html`, `css/`, `js/`, `img/`, `vendor/`.
2. Si el proyecto Supabase es distinto al actual, actualiza `js/supabase-config.js` (el instalador lo hace por ti).
3. Abre `index.html` y comprueba que la píldora diga **«Modo seguro»** y que ya no aparezca el aviso amarillo de compatibilidad.
4. Entra al panel administrativo con **correo + contraseña** (ya no con la clave legada).
5. Prueba un líder con **teléfono + PIN**.
6. En `reportes.html`, verifica que los filtros de **Red** y **Sector** ya estén habilitados y que los KPIs de visitantes, miembros nuevos y ofrenda muestren valores.
7. Recomendado: en **Authentication → Providers / Settings**, desactiva el registro público de Supabase Auth. Solo el instalador debe crear cuentas administrativas.

---

## 6. Si algo falla

| Síntoma | Causa probable | Solución |
|---|---|---|
| Sigue apareciendo «Modo compatibilidad» | Las migraciones no se aplicaron o el frontend quedó en caché. | Ejecuta `select public.app_capacidades();`; si no existe, aplica 001–003. Recarga con `Ctrl+F5`. |
| «Esta cuenta no tiene acceso al panel administrativo» | El usuario de Auth no está enlazado al perfil. | Revisa `auth_user_id`, `rol = 'admin'` y `aprobado = true`. |
| «Teléfono o PIN incorrectos» | El líder no tiene PIN o el PIN no coincide. | Restablece PIN desde el panel. |
| El panel admin no carga datos | `002` revocó `anon` y el frontend antiguo sigue publicado. | Publica el frontend v3. |
| «Los campos ampliados no están disponibles» | Falta aplicar `003`. | Aplica `003_reportes_ampliados.sql`. |
| Las fuentes o los gráficos no cargan | La app no usa CDN; todo está en `vendor/`. | Verifica que `vendor/` (incluido `vendor/fonts/`) se haya publicado completo. |

> **No** ejecutes `002` en producción sin haber publicado el frontend v3 y sin respaldo. Si necesitas ayuda para ejecutar el instalador con tus credenciales, pásame el resultado de `npm run instalar` (sin secretos) o compárteme solo los errores.
