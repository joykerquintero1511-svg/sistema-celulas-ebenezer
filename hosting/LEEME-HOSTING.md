# LEEME-HOSTING — Red Ebenezer en hosting cPanel (PHP 8 + MySQL/MariaDB)

Esta carpeta es el sistema completo listo para subir a un hosting compartido con
**PHP 8.1 o superior**, **MySQL 5.7+ / MariaDB 10.4+** y **Apache/LiteSpeed con
`.htaccess`**. No necesita Node, Composer, SSH ni Supabase: la interfaz es la
misma (HTML/CSS/JS) y el servidor habla con una base de datos MySQL propia.

---

## 1. Contenido del paquete

| Archivo / carpeta | Para qué sirve |
|---|---|
| `index.html`, `registro.html`, `lider.html`, `admin.html`, `reportes.html` | Las 5 páginas de la aplicación (las mismas de siempre). |
| `css/`, `img/`, `vendor/`, `js/` | Estilos, imágenes, fuentes, Chart.js y la lógica del frontend. `js/api-php.js` conecta la interfaz con `api/index.php`; `js/supabase-config.js` viene en modo PHP (sin Supabase). |
| `api/index.php` + `api/lib/*.php` | Backend JSON (PHP puro, PDO preparado, sesiones, CSRF, roles, reportes, administración). |
| `sql/001_esquema.sql`, `sql/002_datos_iniciales.sql` | Esquema de 7 tablas y datos base de `config`. Idempotentes. Los aplica el instalador. |
| `instalar.php` + `instalar-inc/` | Asistente web de instalación (pasos 1 a 6) y su lógica. |
| `config/` | Carpeta donde el instalador escribirá `config/config.php` (secretos) y `config/instalar.lock`. Trae `config.example.php` como documentación y un `.htaccess` que deniega el acceso. |
| `.htaccess` (+ los de `api/`, `config/`, `sql/`, `instalar-inc/`, `api/lib/`) | Cabeceras de seguridad, CSP y bloqueo de carpetas internas. |
| `LEEME-HOSTING.md` | Este archivo. |

`config/config.php` **no** viene en el paquete: lo genera el instalador en tu
hosting. Nunca lo subas desde tu computadora ni lo compartas.

---

## 2. Requisitos del hosting

- PHP **8.1+** (probado con 8.3) con `pdo_mysql`, `mbstring`, `openssl`, `json` y `session` (estándar en cPanel).
- MySQL 5.7+ o MariaDB 10.4+, con `utf8mb4` e InnoDB.
- Apache o LiteSpeed con `.htaccess` habilitado (lo habitual en cPanel/Spaceship).
- HTTPS activo (recomendado; el certificado gratuito de cPanel suele bastar).
- Una base de datos y un usuario creados en cPanel, con todos los privilegios sobre esa base.

---

## 3. Subir el paquete por cPanel File Manager

1. En cPanel abre **File Manager** y entra en la carpeta destino:
   - dominio principal: `public_html/` (o una subcarpeta, p. ej. `public_html/ebenezer/`);
   - subdominio: la carpeta que cPanel le asignó.
2. Pulsa **Upload** y sube `ebenezer-hosting.zip`.
3. Vuelve a File Manager, haz clic derecho sobre el ZIP → **Extract** → extrae en esa misma carpeta.
4. Comprueba que `index.html`, `api/`, `config/`, `instalar.php`, `sql/`, `js/`, `css/`, `img/` y `vendor/` quedan directamente dentro de la carpeta elegida (no dentro de una subcarpeta extra). Borra el ZIP después de extraer.
5. Comprueba que existen los archivos ocultos `.htaccess` (activa *Settings → Show Hidden Files*).

> Si el hosting no permite `.htaccess` (AllowOverride None o servidor Nginx), el
> paquete sigue funcionando, pero `sql/` e `instalar-inc/` podrían ser accesibles
> por HTTP. Pide a tu proveedor que habilite `.htaccess` o elimina esas carpetas
> al terminar la instalación (ver sección 7).

---

## 4. Crear la base de datos y el usuario (cPanel)

1. En cPanel abre **MySQL® Databases**.
2. Crea una base de datos, por ejemplo `tuusuario_ebenezer`. cPanel le añade el prefijo de tu cuenta.
3. Crea un usuario y una contraseña larga y única. Anótalos.
4. En **Add User To Database**, añade ese usuario a esa base y marca **ALL PRIVILEGES**.
5. Anota: **host** (normalmente `localhost`), **puerto** (`3306`), **nombre**, **usuario** y **contraseña**. Los usarás en el paso 2 del instalador.

El instalador no crea bases ni usuarios: solo se conecta con los datos que le des.

---

## 5. Ejecutar el instalador web

Abre en el navegador:

```
https://tu-dominio/ebenezer/instalar.php
```

> **Importante:** mientras no exista `config/instalar.lock`, el instalador es
> público. Ejecútalo inmediatamente después de subir el paquete y, al terminar,
> borra `instalar.php`, `instalar-inc/` y `sql/` si no los necesitas.

El asistente tiene 6 pasos:

1. **Entorno y preferencias.** Comprueba PHP, extensiones, permisos de `config/` y archivos. Elige el símbolo de moneda (por defecto `Bs`) y el inicio de semana (`lunes`/`domingo`). Si algo aparece en rojo, corrígelo antes de continuar.
2. **Base de datos.** Escribe host, puerto, nombre, usuario y contraseña. Pulsa *Probar conexión*. La contraseña no se vuelve a mostrar: si vuelves a este paso, escríbela otra vez.
3. **Esquema.** Pulsa *Aplicar esquema*. Se crean las 7 tablas y se registran los checksums de los dos archivos SQL. Se puede repetir sin duplicar nada.
4. **Importación (opcional).** Elige una de estas opciones:
   - **No importar**: empieza con la base vacía.
   - **Archivo JSON**: sube un archivo con la forma `{"perfiles": [...], "reportes_celulas": [...]}` (máximo 5 MB). Es la vía recomendada.
   - **Supabase REST (solo lectura)**: URL `https://tuproyecto.supabase.co` + clave anon (publicable). Solo lee; nunca escribe en Supabase. Si Supabase ya tiene aplicadas las migraciones seguras, la clave anon será rechazada y verás el aviso correspondiente: usa entonces el archivo JSON.
   - La importación conserva los UUID de los perfiles, crea ids nuevos para los reportes y omite (contando) duplicados, conflictos e inválidos. Se puede repetir sin duplicar.
5. **Administrador.** Nombre, correo y contraseña (mínimo 8 caracteres, dos veces). Si importaste un administrador sin correo, se enlaza con ese perfil; si no, se crea uno nuevo. Este correo y contraseña son los de acceso al panel.
6. **PIN y finalizar.** Pulsa *Finalizar instalación*. El instalador escribe `config/config.php`, marca la base como instalada, genera un **PIN aleatorio de 6 dígitos** para cada líder activo que aún no tenga PIN y escribe `config/instalar.lock`. Los PIN se muestran **una sola vez** en pantalla: anótalos o imprímelos antes de cerrar la página. No se guardan en disco ni en la sesión.

Al terminar verás la verificación final (configuración escrita, conexión nueva
con `config.php`, `instalado = 1`, `schema_version = 3`, tablas, administrador y
líderes con PIN) y los botones para ir al inicio de sesión y al registro.

### Qué hacer con los PIN

- Cada PIN es personal e intransferible. Entrégalo a su líder por un medio privado (no por grupos ni redes).
- En el primer inicio de sesión el sistema pedirá cambiarlo.
- Si un líder pierde su PIN, un administrador puede generar uno nuevo desde **Administración → Restablecer PIN**.

---

## 6. Verificación posterior

1. Abre `https://tu-dominio/ebenezer/index.html`: la píldora debe decir **«Modo seguro»** y no debe aparecer el aviso de «Modo compatibilidad».
2. Inicia sesión como administrador (correo + contraseña del paso 5) y comprueba que se listan los perfiles importados o creados.
3. Inicia sesión como líder con su teléfono y el PIN inicial y crea un reporte de prueba.
4. Abre `reportes.html` como administrador y comprueba los indicadores y la exportación CSV/XLS.
5. Prueba a abrir `https://tu-dominio/ebenezer/config/config.php` en el navegador: debe responder **403 o 404** y no mostrar nada. Haz lo mismo con `sql/001_esquema.sql` e `instalar-inc/bootstrap.php`.
6. Vuelve a abrir `instalar.php`: debe mostrar **«Instalación bloqueada»** (HTTP 403).
7. Si es posible, prueba `https://` (candado) y confirma que las cookies de sesión funcionan.

---

## 7. Seguridad posterior recomendada

- **Borra** `instalar.php`, `instalar-inc/` y `sql/` desde cPanel cuando ya no los necesites. El lock ya bloquea el instalador y `.htaccess` deniega esas carpetas, pero eliminarlas reduce la superficie de ataque. Guarda una copia del paquete original por si necesitas reinstalar.
- **No borres** `config/instalar.lock` ni `config/config.php` salvo para una recuperación controlada (ver sección 9).
- **HTTPS**: activa el certificado y fuerza la redirección a HTTPS desde cPanel (Domain → Force HTTPS Redirect).
- **Respaldos**: programa respaldos de la base de datos desde cPanel (Backup Wizard / Backup → Databases) y descarga copias periódicas.
- **Contraseña de administración**: usa una frase larga y única; no la reutilices en otros sitios. No hay cambio de contraseña de administración desde la interfaz: para cambiarla se usa el procedimiento de recuperación (sección 9) o se actualiza directamente el hash en `credenciales` (no recomendado).
- **PIN**: los PIN iniciales son de un solo uso; el sistema obliga a cambiarlos al primer acceso.
- **Ancho de banda**: no publiques `config/config.php` ni lo envíes por chat. Si sospechas que se filtró, cambia la contraseña del usuario de la base de datos en cPanel y actualiza `config/config.php` (o reinstala).
- **Sesiones**: usan el manejador nativo de PHP del hosting; no hay tablas de sesiones que limpiar.

---

## 8. Actualizar el paquete sin reinstalar

Cuando recibas una versión nueva del paquete:

1. Sube y descomprime el ZIP nuevo en una carpeta temporal del hosting.
2. Copia los archivos de la aplicación (`index.html`, `*.html`, `css/`, `js/`, `img/`, `vendor/`, y si cambió el backend: `api/`, `sql/`), **sin tocar** `config/config.php` ni `config/instalar.lock`.
3. No vuelvas a ejecutar `instalar.php` salvo que necesites recuperar el acceso de administración.
4. Si la actualización incluye cambios de esquema, revisa las notas de la versión: el instalador solo aplica los archivos SQL cuando su checksum cambia.

---

## 9. Recuperación de la contraseña de administración

No hay recuperación por correo. El procedimiento es re-ejecutar el instalador de forma controlada:

1. Desde cPanel File Manager **borra** `config/instalar.lock` y `config/config.php`.
2. Abre `instalar.php` de nuevo: completa el entorno, la base (los mismos datos), el esquema (idempotente) y la importación (puedes elegir *No importar*; si importas, los duplicados se omiten).
3. En el paso 5 escribe el **mismo correo** del administrador y una contraseña nueva. El perfil existente se actualiza y la contraseña se reemplaza.
4. Finaliza: los líderes que ya tienen PIN **no** reciben uno nuevo; solo se muestra la tabla de PIN de líderes activos que aún no tenían.
5. Vuelve a borrar `instalar.php`, `instalar-inc/` y `sql/` si los habías conservado.

> Este procedimiento **no** borra datos: no hay ningún paso que elimine perfiles, reportes ni credenciales. Aun así, haz un respaldo de la base antes de empezar.

---

## 10. Solución de problemas

| Síntoma | Causa probable | Solución |
|---|---|---|
| `instalar.php` muestra «Instalación bloqueada» (403) | Ya existe `config/instalar.lock` (instalación terminada) | Es lo esperado. Si necesitas reinstalar o recuperar el admin, sigue la sección 9. |
| «Instalación incompleta: existe config/config.php» | Quedó un `config.php` sin lock (falló un paso) | Borra `config/config.php` y vuelve a abrir el instalador. |
| La aplicación muestra «La aplicación no está configurada. Ejecuta la instalación.» (`CONFIG_INCOMPLETA`) | Falta `config/config.php` o la base tiene `config.instalado = 0` | Completa el instalador (pasos 1–6). |
| Error 500 en la API | Error de PHP o de base de datos; el detalle queda en el log de errores de cPanel | Revisa `error_log` en cPanel (Metrics → Errors). Verifica que las extensiones `pdo_mysql`/`mbstring` estén activas y que la base exista. |
| «No se pudo conectar con la base de datos (código 1045/1044/1049…)» | Usuario/contraseña incorrectos, sin permisos o base inexistente | Revisa los datos en cPanel → MySQL Databases; el usuario debe estar añadido a la base con ALL PRIVILEGES. |
| No se puede escribir `config/config.php` | Permisos de la carpeta `config/` | En File Manager pon permisos 755 o 775 a `config/` y reintenta el paso 6. |
| Supabase rechazó la lectura (401/403) | El proyecto ya tiene migraciones seguras aplicadas y la clave anon no puede leer las tablas | Descarga las tablas a un JSON con la forma indicada (o expórtalas desde Supabase) y usa *Archivo JSON*. También puedes elegir *No importar*. |
| Al iniciar sesión como líder: «PIN o teléfono incorrectos» | PIN mal escrito o aún sin aprobar | Revisa el PIN inicial; si se perdió, el administrador debe restablecerlo. |
| «Demasiados intentos. Intenta de nuevo en unos minutos.» | 5 intentos fallidos en 15 minutos (líder o administrador) | Espera 15 minutos o pide a otro administrador que restablezca el PIN. |
| Error 403 al guardar desde la aplicación | Token CSRF caducado o `Origin` distinto | Recarga la página e inténtalo de nuevo; asegúrate de entrar siempre por el mismo dominio (con o sin `www`). |
| El CSS o los iconos no cargan | El paquete se extrajo en una subcarpeta de más | Revisa que `css/`, `js/`, `img/` y `vendor/` estén junto a `index.html`. |
| El navegador bloquea scripts (CSP) | El hosting añade scripts inline o desde otro dominio | El paquete usa solo scripts locales; revisa que no haya plugins de cPanel que inyecten código. |

---

## 11. Notas técnicas breves

- La sesión de líder y la de administración pueden coexistir en el mismo navegador (dos «slots» independientes).
- Las contraseñas y PIN se guardan con `password_hash` (bcrypt); nunca en claro.
- Todas las consultas usan PDO con sentencias preparadas nativas.
- Las fechas se guardan en UTC y se muestran en `America/Caracas`.
- La ofrenda se guarda como `DECIMAL(12,2)` (máximo 999.999.999,99).
- El backend no tiene CORS: solo responde al mismo origen que sirve la aplicación.
