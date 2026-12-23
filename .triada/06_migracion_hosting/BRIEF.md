# BRIEF — Migración completa de Red Ebenezer a hosting cPanel (PHP 8 + MySQL)

- Fecha: 2026-12-23 (America/Caracas)
- Raíz: `C:\Users\Usuario\OneDrive\Desktop\Sistemas\sistemas-celulas-ebenezer`
- Orquestador: `triada-sistemas`
- Estado de partida: aplicación estática v3.1 + Supabase (modo compatibilidad en producción; migraciones Supabase no aplicadas). El usuario quiere migrar **todo** (frontend + backend + base de datos) al hosting donde está LumenDev.

## 1. Contexto del hosting (evidencia)

- Captura de pantalla del usuario: **Spaceship shared hosting, cPanel File Manager**, URL `server45.shared.spaceship.host:2083/.../filemanager/index.html?dir=lumen_dev_system...`.
- En la cuenta hay varios proyectos (`agendamiento`, `colegionacionaldelocutores`, `gimnasio`, etc.) y carpetas `css`, `fonts`, `imagenes`, `js`, lo que confirma hosting compartido con PHP/MySQL y archivos estáticos.
- El usuario indicó que **creó una nueva base de datos y un usuario con todos los accesos**. No compartió nombre, usuario ni contraseña, y no deben solicitarse por chat.
- El agente no tiene acceso a conversaciones anteriores ni a cPanel; no puede desplegar por FTP/SSH ni ejecutar acciones dentro del hosting. Debe entregar un paquete desplegable y un instalador web.

## 2. Objetivo

Migrar el sistema completo a **PHP 8 + MySQL/MariaDB** para que funcione en el hosting compartido sin depender de Supabase:

- Frontend actual (HTML/CSS/JS, rediseño v3.1, motor de reportes, exportaciones) reutilizado sin cambios visuales.
- Backend PHP propio con API JSON, sesiones, autenticación, roles, reportes, administración, PIN y seguridad.
- Base de datos MySQL/MariaDB nueva, con migraciones idempotentes y datos importables desde Supabase.
- Instalador web (`instalar.php`) para configurar la BD, aplicar esquema, crear administrador, importar datos opcionales, generar PIN y bloquear la instalación.
- Paquete listo para subir por cPanel File Manager y descomprimir.
- Pruebas locales reales con PHP y MariaDB; smoke de la interfaz en modo PHP.

## 3. Decisiones y restricciones

### 3.1 Stack

- **PHP 8.1+** (probar con PHP 8.3 local; compatibilidad con 8.1/8.2 si es posible), extensiones `pdo_mysql`, `mbstring`, `openssl`, `json` (estándar).
- **MySQL 5.7+/MariaDB 10.4+**, `utf8mb4`, `InnoDB`.
- Frontend estático actual, sin build step.
- El adaptador nuevo `js/api-php.js` se carga después de `js/api.js` en las 5 páginas y solo toma el control si `EBENEZER_CONFIG.BACKEND === 'php'`. En modo Supabase (por defecto) no interfiere.
- La app estática con Supabase sigue funcionando en el repo; la versión PHP se genera en un paquete separado.

### 3.2 Estructura de despliegue

Dentro del paquete PHP:

```
index.html, registro.html, lider.html, admin.html, reportes.html
css/, js/ (incluye api-php.js), img/, vendor/ (fuentes; Supabase JS puede omitirse si no se usa)
api/index.php (front controller JSON)
api/.htaccess (opcional)
config/ (config.php generado por el instalador; proteger con .htaccess)
sql/001_esquema.sql, sql/002_datos_iniciales.sql (idempotentes)
instalar.php (wizard web), instalar-inc/ (lógica del instalador)
.htaccess (headers de seguridad, opciones, denegar config/sql/instalador auxiliar)
LEEME-HOSTING.md (instrucciones de subida y instalación)
```

El paquete se genera con un script (`scripts/empaquetar-hosting.mjs`) en `dist/hosting/` y luego ZIP. No debe incluir `node_modules`, `.triada`, `tests`, `scripts` de desarrollo, `supabase` (migraciones Supabase) ni `instalar.lock.json` de Supabase.

### 3.3 Modelo de datos MySQL (propuesta base; el Planificador la detalla)

- `perfiles`: `id CHAR(36) PRIMARY KEY` (UUID, compatible con datos actuales), `nombre_completo`, `rol` (`admin|lider_red|lider_celula`), `email` (nullable, único), `telefono` (nullable, único), `nombre_celula`, `categoria_predeterminada`, `red`, `sector`, `anfitrion`, `aprobado TINYINT(1)`, `suspendido_en DATETIME NULL`, `created_at`, `updated_at`.
- `credenciales`: `perfil_id CHAR(36) PK/FK`, `hash VARCHAR(255)` (bcrypt/argon2 vía `password_hash`), `tipo ENUM('pin','password')`, `requiere_cambio TINYINT(1)`, `intentos_fallidos`, `bloqueado_hasta DATETIME NULL`, `actualizado_en`.
- `reportes_celulas`: `id BIGINT AUTO_INCREMENT PK`, `lider_id CHAR(36) FK`, `fecha_reunion DATE`, `categoria_celula`, `tipo_celula`, conteos, `observaciones`, `ubicacion`, `visitantes`, `miembros_nuevos`, `ofrenda DECIMAL(12,2)`, `red`, `sector`, `created_at`; índice único `(lider_id, fecha_reunion)`.
- `config`: clave/valor (moneda, inicio_semana, instalado, version).
- `migraciones`: control de versiones aplicadas.
- `intentos_registro` o equivalente para limitar altas públicas por IP (opcional pero recomendado).
- `auditoria` (opcional): acciones administrativas relevantes.
- Datos existentes de Supabase: 4 perfiles y 3 reportes; importación opcional desde la API REST de Supabase (URL + anon key) durante la instalación. Preservar UUID de perfiles; los reportes se insertan sin preservar id.

### 3.4 Autenticación y sesiones

- Sesiones nativas PHP con cookies `HttpOnly`, `Secure` si HTTPS, `SameSite=Lax`, `session.use_strict_mode=1`, regeneración de ID al iniciar sesión, expiración por inactividad (12 h).
- **Líder:** teléfono + PIN (4–8 dígitos, sin secuencias ni repetidos); hash con `password_hash` (bcrypt/argon2); rate limit 5 intentos / 15 min; perfil debe estar aprobado y no suspendido.
- **Administración:** email + contraseña; hash con `password_hash`; perfil `admin`/`lider_red` activo.
- **Registro:** crea perfil pendiente; no permite duplicados de teléfono.
- **Aprobación:** admin asigna PIN; `aprobado=1`, limpia `suspendido_en`.
- **Suspensión:** `aprobado=0`, `suspendido_en=NOW()`; sesiones activas del líder dejan de ser válidas en la siguiente petición.
- **Restablecer PIN:** admin define PIN nuevo, `requiere_cambio=1`, desbloquea.
- **Cambiar PIN:** líder con PIN actual y nuevo; cierra otras sesiones si es viable (al menos actualiza hash).
- **Protección del último admin:** no se puede suspender/degradar al último administrador activo.
- **CSRF:** token por sesión devuelto en `capacidades`/`sesion` y exigido en peticiones mutantes (`X-CSRF-Token`), además de `Origin`/`SameSite`.
- **CORS:** no abrir a orígenes externos; misma origen. Responder JSON con cabeceras `X-Content-Type-Options`, `Cache-Control: no-store`.
- **Sesiones PHP en hosting compartido:** usar el manejador nativo de archivos; no requieren tabla.

### 3.5 API JSON (contrato compatible con `EbenezerAPI` actual)

Endpoints propuestos (el Planificador define nombres finales y contrato exacto):

- `GET api/index.php?accion=capacidades` → `{modo:'seguro', schema_version:3, moneda, inicio_semana, instalado:true, reportes_ampliados:true, red_sector:true, csrf_token}`.
- `POST api/index.php?accion=login_lider` `{telefono,pin}` → `{ok, perfil, requiere_cambio}`.
- `POST api/index.php?accion=login_admin` `{email,password}` → `{ok, perfil}`.
- `GET api/index.php?accion=sesion&tipo=lider|admin` → `{ok, tipo, perfil, requiere_cambio}` o `{ok:false,error:'SESION_INVALIDA'}`.
- `POST api/index.php?accion=logout` → `{ok:true}`.
- `POST api/index.php?accion=registro` `{nombre_completo, telefono, categoria_predeterminada}` → `{ok, id}`.
- `POST api/index.php?accion=reporte_crear` `{fecha_reunion, categoria_celula, tipo_celula, ubicacion, hombres, mujeres, jovenes, jovencitas, ninos, observaciones, visitantes, miembros_nuevos, ofrenda}` → `{ok, id}`.
- `GET api/index.php?accion=mis_reportes&limite=20&busqueda=` → `{ok, reportes}`.
- `POST api/index.php?accion=cambiar_pin` `{pin_actual,pin_nuevo}` → `{ok}`.
- `GET api/index.php?accion=perfiles` (admin) → `{ok, perfiles}`.
- `POST api/index.php?accion=perfil_actualizar` (admin) `{id, cambios}` → `{ok}`.
- `POST api/index.php?accion=admin_aprobar` (admin) `{id, pin}` → `{ok}`.
- `POST api/index.php?accion=admin_suspender` (admin) `{id}` → `{ok}`.
- `POST api/index.php?accion=admin_restablecer_pin` (admin) `{id, pin}` → `{ok}`.
- `GET api/index.php?accion=reportes` (admin) → `{ok, reportes}`.

Los códigos de error y mensajes deben coincidir con los ya usados por el frontend (`js/errores.js`): CREDENCIALES_INVALIDAS, CUENTA_BLOQUEADA, PENDIENTE_APROBACION, CUENTA_SUSPENDIDA, SESION_INVALIDA, NO_AUTORIZADO, NO_PERMITIDO, NO_ENCONTRADO, VALIDACION, TELEFONO_REGISTRADO, REPORTE_DUPLICADO, PIN_INVALIDO, ULTIMO_ADMIN, AUTH_INVALIDA, etc. La API devuelve `ok:false, error, mensaje, campos?`.

### 3.6 Instalador web (`instalar.php`)

Pasos:

1. Verificación de entorno: PHP >= 8.1, extensiones, permisos de escritura en `config/`, ausencia de lock. Si ya está instalado, bloquear.
2. Formulario de BD: host (normalmente `localhost`), puerto (3306), nombre, usuario, contraseña; probar conexión con PDO.
3. Aplicar `sql/001_esquema.sql` (idempotente) y crear tablas de control.
4. Importación opcional desde Supabase actual: URL + anon key + checkbox; leer `perfiles` y `reportes_celulas` por REST e importar en transacción (sin duplicar). Mostrar resumen sin datos personales.
5. Crear administrador: nombre, email, contraseña (>= 8); si existe un perfil admin importado sin email, enlazarlo; si no, crear perfil admin nuevo. Guardar hash en `credenciales`.
6. Generar PIN aleatorios (6 dígitos, válidos) para líderes activos sin credencial; mostrar tabla una sola vez (no guardar en disco). 
7. Escribir `config/config.php` (atómico, sin secretos en logs; ideal fuera de la carpeta pública si el hosting lo permite; si no, `.htaccess` deny), crear `config/instalar.lock` y marcar `config.instalado=1`. Bloquear instalador.
8. Verificación final: llamar a `capacidades`, confirmar conexión y versión; mostrar enlaces a la app.

Seguridad del instalador: no mostrar contraseñas, escapar salidas, usar token CSRF de sesión, y una vez exista lock denegar cualquier ejecución (salvo borrado manual del lock por el administrador). Si el lock no existe, el instalador es público: advertir que se ejecute inmediatamente tras subir.

### 3.7 Despliegue y pruebas

- `scripts/empaquetar-hosting.mjs`: copia los archivos públicos + backend PHP a `dist/hosting/` y prepara ZIP. El paquete no incluye secretos ni configuración de producción; el instalador los crea.
- Pruebas locales: PHP 8.3 portable + MariaDB 11.4 portable (el Orquestador los está descargando). Ejecutar `php -S` sobre `dist/hosting` y probar API con `curl`/Node + smoke Playwright en modo PHP (login admin, líder, crear reporte, panel, reportes, exportaciones).
- `php -l` sobre todos los PHP; probar instalador con navegador/HTTP.
- No publicar ni conectar a la base real del usuario; el usuario ejecutará el instalador en su hosting.

### 3.8 Supabase

- No se aplican migraciones a Supabase ni se borra nada.
- La importación de datos se hace leyendo la API REST actual (solo lectura) durante la instalación en el hosting; alternativa: archivo JSON exportado. El instalador debe poder omitir la importación.
- La app antigua con Supabase queda intacta en el repo como respaldo.

## 4. Entregables esperados

1. Backend PHP completo y seguro en el repo (`api/`, `config/`, `sql/`, `instalar.php`, `instalar-inc/`) y `js/api-php.js` + carga en las 5 páginas.
2. Script de empaquetado y paquete `dist/hosting/` + ZIP listo para cPanel.
3. Documentación `docs/MIGRACION_HOSTING.md` y `LEEME-HOSTING.md` con pasos exactos (subir ZIP, descomprimir, crear BD si falta, abrir instalador, importar datos, crear admin, PIN, verificar, seguridad posterior).
4. Pruebas reales registradas: lint PHP, instalación sobre MariaDB local, API, smoke PHP, importación de muestra.
5. Actualización de `.triada/CHANGE_NOTES.md` con la decisión de migración.

## 5. Criterios de aceptación

- La interfaz actual funciona contra la API PHP sin cambios visuales: login admin/líder, registro, reportes, admin, reportes y exportaciones.
- No hay credenciales de BD en el frontend; `config/config.php` queda protegido y bloqueado por `.htaccess`.
- Todas las consultas usan PDO preparado; todas las salidas JSON se codifican con `json_encode`; no hay SQL dinámico inseguro.
- El instalador es idempotente, se bloquea tras instalar y no imprime secretos.
- El paquete no contiene `node_modules`, `.git`, `.triada`, tests ni claves.
- Las pruebas locales pasan y están documentadas; lo no probado se declara.
