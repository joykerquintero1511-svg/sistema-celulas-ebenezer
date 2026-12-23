# CIERRE — Migración de Red Ebenezer a hosting cPanel (PHP 8 + MySQL/MariaDB)

- Fecha: 2026-12-23 (America/Caracas)
- Orquestador: `triada-sistemas`
- Fases ejecutadas: Planificador (handoff PHP/MySQL) → Programador (implementación) → Cierre de integración. Diseñador no ejecutado: la interfaz no se rediseñó en esta migración.
- Paquete final: `dist/hosting/` y `dist/ebenezer-hosting.zip` (59 archivos, 1.025.779 bytes; SHA-256 del ZIP en la sección 4).

## 1. Resultado

Se construyó una versión completa **PHP 8 + MySQL/MariaDB** del sistema, sin dependencia de Supabase en producción y conservando la misma interfaz y el motor de reportes de la v3.1:

- Backend PHP puro con 15 acciones JSON, PDO preparado, sesiones nativas con dos slots (líder/admin), CSRF, rate limit, `password_hash`, bloqueo del último administrador y auditoría.
- Esquema MySQL/MariaDB de 7 tablas (`perfiles`, `credenciales`, `reportes_celulas`, `config`, `migraciones`, `intentos_registro`, `auditoria`).
- Adaptador `js/api-php.js` intercambiable: solo se activa con `EBENEZER_CONFIG.BACKEND === 'php'`; en el repo Supabase no interfiere.
- Instalador web `instalar.php` en 6 pasos: entorno, BD, esquema idempotente, importación opcional (JSON o Supabase REST de solo lectura), administrador, PIN iniciales y bloqueo.
- Empaquetador por lista blanca a `dist/hosting/` + ZIP para cPanel.
- Documentación de despliegue: `hosting/LEEME-HOSTING.md` y `docs/MIGRACION_HOSTING.md`.

## 2. Trazabilidad de la migración

| Requisito | Implementación | Evidencia |
|---|---|---|
| Backend PHP con API JSON | `api/index.php`, `api/lib/*.php` | `api-smoke`: 142/142. |
| Autenticación líder (PIN) y admin (contraseña) | `api/lib/autenticacion.php`, `sesion.php`, `credenciales` | `api-smoke` y UI PHP: login, bloqueo, revocación. |
| Registro público con rate limit | `accion_registro`, `intentos_registro` | `api-smoke`: 30/10 min → 429 en el intento 31. |
| Reportes de líder con v3 y duplicados | `api/lib/reportes.php`, índice único `(lider_id, fecha_reunion)` | `api-smoke` y UI PHP: ofrenda, snapshot red/sector, duplicado. |
| Administración y permisos | `api/lib/perfiles.php`, `auditoria.php` | `api-smoke`: editar, aprobar, suspender, restablecer PIN, último admin. |
| Instalador web | `instalar.php`, `instalar-inc/*.php` | `instalador-smoke`: 65/65 JSON y 51/51 REST. |
| Importación desde Supabase | `instalar-inc/importacion.php` | Fixture/mock: 504 perfiles y 503 reportes paginados; duplicados omitidos. |
| Adaptador JS | `js/api-php.js` + etiqueta en 5 páginas | `smoke-php`: 45/45. |
| Paquete cPanel | `scripts/empaquetar-hosting.mjs` | `empaquetado.test`: 9/9; ZIP reproducible. |
| Seguridad de hosting | `.htaccess`, `config.example.php`, `hosting/htaccess/*` | Revisión estática; pendiente de validar en Apache/LiteSpeed real. |
| App Supabase intacta | Solo se añadió la etiqueta `api-php.js` | `node scripts/verificar.mjs`: exit 0; 102/102 smoke; 85/85 SQL. |

## 3. Verificación ejecutada por el Orquestador

| Comprobación | Resultado |
|---|---|
| `node scripts/empaquetar-hosting.mjs` | 59 archivos / 1.781.595 bytes; ZIP 59 archivos / 1.025.779 bytes. |
| `php -l` (PHP 8.3.38) | 20/20 archivos PHP del repo sin errores. |
| `node --test tests/hosting/empaquetado.test.mjs` | 9/9. |
| `node tests/hosting/instalador-smoke.mjs` | 65/65 (JSON) + 51/51 (REST mock). |
| `node tests/hosting/api-smoke.mjs` | 142/142 contra MariaDB 11.4.8. |
| `node tests/hosting/smoke-php.mjs` | 45/45 con Playwright/Chrome. |
| `node scripts/verificar.mjs` (app Supabase) | exit 0: sintaxis 29/29, unitarias 37/37, PGlite 85/85, smoke 102/102. |
| Revisión del diff | Solo etiqueta `api-php.js` en las 5 páginas; sin cambios de CSS, controladores ni diseño. |

### Decisión sobre PENDIENTE_APROBACION-1

Se aprueba el gancho de pruebas `EBENEZER_IMPORT_TEST_URL` de `instalar-inc/importacion.php`: solo se activa si `PHP_SAPI === 'cli-server'` y la variable tiene la forma exacta `http://127.0.0.1:<puerto>`. En Apache/LiteSpeed/PHP-FPM no se ejecuta y no se configura en el hosting. No hay desviaciones de contrato pendientes.

## 4. Cómo desplegar en Spaceship/cPanel

1. En cPanel, entra a la carpeta destino (por ejemplo `public_html/celulas` o el subdominio que corresponda).
2. Sube `dist/ebenezer-hosting.zip` y extraclo ahí; borra el ZIP.
3. Verifica que `index.html`, `api/`, `config/`, `instalar.php`, `sql/`, `js/`, `css/`, `img/` y `vendor/` quedan en la misma carpeta, y que los `.htaccess` están presentes (Show Hidden Files).
4. Abre `https://tu-dominio/celulas/instalar.php`.
5. Paso 1: entorno y preferencias (moneda `Bs`, inicio `lunes`).
6. Paso 2: datos de la base y usuario que creaste en cPanel (host normalmente `localhost`, puerto `3306`).
7. Paso 3: aplicar esquema.
8. Paso 4: importar datos. Recomendado: **Supabase REST (solo lectura)** con la URL y la clave publicable actuales; si falla por 401/403, usar **Archivo JSON** o **No importar**. La importación conserva los UUID de perfiles y omite duplicados.
9. Paso 5: crear el administrador (nombre, correo, contraseña).
10. Paso 6: finalizar; anotar los PIN que se muestran una sola vez.
11. Verificar: `index.html` debe mostrar «Modo seguro»; login admin con correo/contraseña; login líder con teléfono/PIN; `reportes.html`; exportaciones.
12. Seguridad posterior: borrar `instalar.php`, `instalar-inc/` y `sql/` cuando ya no se necesiten; forzar HTTPS; programar respaldos de la base.

> El paquete **no** fue subido al cPanel del usuario desde este entorno. El agente no tiene acceso a cPanel, FTP, SSH ni a conversaciones anteriores. La base y el usuario creados por el usuario no fueron usados ni probados directamente; el instalador se probó con bases desechables locales.

## 5. Pendientes / limitaciones

- Validar en el hosting real: `.htaccess`/CSP, denegación HTTP de `config/`, `sql/`, `instalar-inc/`, `api/lib/`, HTTPS y cookies `Secure`.
- Probar la importación REST contra el Supabase real durante la instalación (solo lectura). Si la clave anon ya no lee tablas, usar JSON.
- MySQL 5.7 real no probado (se probó MariaDB 11.4.8; el SQL evita características incompatibles).
- La contraseña de administración no se cambia desde la interfaz; el procedimiento de recuperación está documentado.
- El paquete Supabase del repo sigue disponible como respaldo; no se aplicaron sus migraciones.

## 6. Artefactos

- Paquete: `dist/hosting/`, `dist/ebenezer-hosting.zip`
- Guía de subida: `hosting/LEEME-HOSTING.md`
- Guía técnica: `docs/MIGRACION_HOSTING.md`
- Plan: `.triada/06_migracion_hosting/01_planificador/`
- Verificación del Programador: `.triada/06_migracion_hosting/03_programador/VERIFICATION_REPORT.md`
- ADR: `.triada/CHANGE_NOTES.md` → CN-007
