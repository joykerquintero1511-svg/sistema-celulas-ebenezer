# DEVIATION_LOG.md — Red Ebenezer · Migración a hosting cPanel (PHP 8 + MySQL/MariaDB)

- Fase: Programador (Handoff 3 de la migración). Fecha: 2026-12-23.
- Contrato de referencia: `.triada/06_migracion_hosting/01_planificador/{BLUEPRINT_HOSTING.md, API_CONTRACT_HOSTING.yaml, MYSQL_SCHEMA.sql, MODULE_MATRIX_HOSTING.md}`.

## 1. Desviaciones de contrato

**Ninguna.** No se renombraron acciones, campos, roles, estados, códigos de error ni flujos; no se cambió el DDL; no se añadieron endpoints ni se modificó la interfaz (solo la etiqueta `<script src="js/api-php.js"></script>` en las 5 páginas). `sql/001_esquema.sql` es copia literal de `MYSQL_SCHEMA.sql` y `api/lib/http.php` replica literalmente `MENSAJES` de `js/errores.js`.

No hay, por tanto, cambios que el Planificador deba validar en el Blueprint ni impacto de UI que el Diseñador deba revisar.

## 2. PENDIENTE_APROBACION

### PENDIENTE_APROBACION-1 · Gancho de pruebas para la importación REST (`EBENEZER_IMPORT_TEST_URL`)

- **Estado:** APROBADO por el Orquestador el 2026-12-23 (informativo; no cambia el contrato ni el comportamiento en producción).
- **Motivo:** el Blueprint exige que la importación REST valide `https://` + host `*.supabase.co` (anti-SSRF) y que `instalador-smoke.mjs` pruebe la paginación de 500 en 500 contra `mock-supabase.mjs`, que corre en `http://127.0.0.1:<puerto>`. Sin un punto de inyección es imposible que el instalador real (servido por `php -S`) hable con el mock local sin relajar la validación de URL o tocar el archivo `hosts`/certificados.
- **Alternativa implementada:** `importacion_base_http($url)` en `instalar-inc/importacion.php` usa la URL validada de Supabase (comportamiento normal) **salvo** que se cumplan las dos condiciones a la vez: `PHP_SAPI === 'cli-server'` (el servidor embebido de pruebas) **y** la variable de entorno `EBENEZER_IMPORT_TEST_URL` con la forma exacta `http://127.0.0.1:<puerto>`. En Apache/LiteSpeed/PHP-FPM (producción) la rama nunca se ejecuta. La URL escrita por el usuario se sigue validando siempre con `validar_url_supabase()` antes de calcular la base.
- **Resolución del Orquestador:** se aprueba el gancho tal cual. La doble condición (`PHP_SAPI === 'cli-server'` + variable de entorno con forma exacta `http://127.0.0.1:<puerto>`) lo hace inerte en Apache/LiteSpeed/PHP-FPM y no se configura en el hosting; se mantiene para que la prueba REST del instalador sea reproducible. No se permite ampliar el patrón a otros hosts, esquemas o puertos.
- **Impacto:** solo pruebas locales; ningún archivo del contrato cambia.

## 3. Notas de implementación (sin cambio de contrato; no requieren aprobación)

- **NI-1 · Mensajes de categoría/tipo en `reporte_crear`:** se usan los de `js/lider.js` («Selecciona la categoría de la célula.», «Selecciona el tipo de célula.»), que son los que ve el usuario en la interfaz, en lugar de los literales de `validation.mensajes_campos` del YAML («Categoría no válida.», «Tipo de célula no válido.»). El Blueprint §5.5 pide «mismos mensajes por campo que el cliente (`js/lider.js` / `api.js`)»; el resto de mensajes coincide con ambas fuentes. Si el Planificador prefiere los literales del YAML, es un cambio de dos cadenas en `api/lib/reportes.php`.
- **NI-2 · `sesion?tipo` inválido:** responde `VALIDACION` con `campos: {tipo: 'Tipo de sesión no válido.'}` (el contrato no enumeraba los campos de este caso).
- **NI-3 · `login_lider`/`login_admin` con perfil inexistente o sin credencial:** devuelven `intentos_restantes: 4` (como si fuera el primer fallo) tras una verificación dummy con `password_verify` para igualar tiempos y no revelar la existencia de la cuenta; no hay contador que actualizar en ese caso.
- **NI-4 · `logout` con `tipo`:** devuelve `csrf_token` siempre que la sesión PHP siga viva tras cerrar el slot (aunque no quede el otro slot), de modo que el adaptador pueda seguir usando el mismo token; sin `tipo` destruye la sesión y no devuelve token.
- **NI-5 · `perfil_actualizar`:** la auditoría recibe el actor explícitamente (quinto parámetro opcional de `auditar()`) para que quede registrado aunque la acción degrade el rol del propio administrador y su slot deje de validar en la misma petición. La firma canónica de `auditar()` se mantiene compatible.
- **NI-6 · `email` en el perfil público:** `perfil_publico()` incluye `email` (nullable), tal como define `entities.perfil`; el correo solo lo escribe el instalador y no es editable por la API.
- **NI-7 · `tests/hosting/setup-api.php` y `helpers.mjs`:** utilidades exclusivas de pruebas (no se empaquetan) que preparan una copia temporal de `dist/hosting` con su propio `config/config.php`; no escriben nunca en `config/config.php` del repositorio.
- **NI-8 · Ajustes en el borde del instalador:** `ejecutar_sql()` descarta un BOM UTF-8 inicial si existiera; `paso_esquema` redirige al mismo paso tras aplicar (patrón POST-redirect-GET) y el paso 4 solo permite avanzar al 5 tras marcar el paso como completado.

## 4. Validación pendiente del Orquestador

1. Revisar el diff completo (backend, instalador, adaptador, empaquetador, pruebas, documentación) y confirmar que no se tocaron `.triada/00`–`05`, `01_planificador` ni los archivos de frontend protegidos (salvo la etiqueta de `api-php.js` en las 5 páginas).
2. Aceptar o rechazar **PENDIENTE_APROBACION-1** (gancho de pruebas REST).
3. Repetir las comprobaciones de `VERIFICATION_REPORT.md` (empaquetado, `php -l`, suites de hosting, `npm test`, `scripts/verificar.mjs`).
4. Validar en el cPanel real lo que `php -S` no puede probar: `.htaccess`/CSP, denegación de `config/`, `sql/`, `instalar-inc/`, HTTPS y el instalador con la base del usuario.
