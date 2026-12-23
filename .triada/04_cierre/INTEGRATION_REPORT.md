# INTEGRATION_REPORT — Red Ebenezer v3 · Cierre de integración

- Fecha: 2026-12-23 (America/Caracas)
- Orquestador: `triada-sistemas`
- Raíz: `C:\Users\Usuario\OneDrive\Desktop\Sistemas\sistemas-celulas-ebenezer`
- Fases ejecutadas: Planificador → Diseñador → Programador → Cierre de integración.
- Estado: **entrega técnica completada y verificada en local/headless/PGlite**; instalación real en Supabase pendiente de ejecución por el operador (no se tocó la base de producción).

## 1. Trazabilidad Requisito → Pantalla → Módulo

| Requisito | Pantalla / artefacto | Módulo(s) | Evidencia |
|---|---|---|---|
| RF-001, RF-004: detección de modo y aviso de compatibilidad | `index.html`, `registro.html`, `lider.html`, `admin.html`, `reportes.html` | `js/api.js`, `js/auth.js`, `js/ui.js` | Banner literal de compatibilidad, píldora de modo y bloqueo de PIN/email admin en pruebas smoke y prueba real de solo lectura. |
| RF-002, RF-003: login seguro de líder (PIN + token 12 h) y admin (Supabase Auth) | `index.html` | `js/api.js`, `js/auth.js`, `supabase/migrations/002_seguridad_sesiones.sql` | Smoke modo seguro con RPC/Auth simuladas; PGlite valida login, rate limit, sesiones y RLS. |
| RF-005: solicitud de registro | `registro.html` | `js/auth.js`, `js/api.js`, RPC `app_registro_lider` | Smoke de registro en compatibilidad; PGlite valida alta pendiente y duplicado. |
| RF-006, RF-007, RF-008: reporte de líder, ubicación, historial, cambio de PIN | `lider.html` | `js/lider.js`, `js/api.js`, `js/ui.js`, `js/fechas.js` | Smoke: 10/13 columnas, `ubicacion` persistida, campos v3, PIN y cambio de PIN; PGlite valida RPC `app_reporte_crear` y duplicados. |
| RF-009: gestión de líderes | `admin.html` | `js/admin.js`, `js/api.js`, RPC de administración | Smoke: búsqueda, filtros, 4 diálogos, aprobar con PIN, suspender, restablecer PIN, edición de metadatos. |
| RF-010: panel administrativo con KPIs y gráficos | `admin.html` | `js/admin.js`, `js/reportes-core.js`, `js/informe-ui.js` | Smoke: KPIs, Chart.js, detalle, enlace a reportes; prueba real de solo lectura cargó panel y gráfico. |
| RF-011, RF-012: motor de reportes y comparativos | `reportes.html` | `js/reportes.js`, `js/reportes-core.js`, `js/fechas.js`, `js/informe-ui.js` | Pruebas unitarias 37/37; smoke: períodos, rango inválido/válido, buckets, chips, inactividad, 13/18 columnas. |
| RF-013: exportaciones CSV/Excel/PDF | `admin.html`, `reportes.html` | `js/exportacion.js`, `js/informe-ui.js`, `css/print.css` | Smoke descarga CSV y Excel reales; unitarias validan BOM, `;`, CRLF, escapes XML y hojas; PDF por `window.print()` (no impreso en papel). |
| RF-014: instalador guiado | `scripts/instalar.mjs` | `pg`, Admin API de Supabase Auth, `supabase/migrations/*` | `--ayuda` exit 0; pruebas de lock y no interactivo en copia temporal; ejecución real pendiente. |
| RF-015: migraciones idempotentes y aditivas | `supabase/migrations/*`, `supabase/semilla_demo.sql` | PGlite | 85/85 comprobaciones; base nueva, re-aplicación, base preexistente y escenario 001+002. |
| RF-016: RLS, RPC `security definer`, bcrypt, token hash | `supabase/migrations/002_*`, `003_*` | SQL/Postgres | PGlite: `anon` sin tablas/RPC admin, RLS con/sin admin, grants por columnas, `EB001`, rate limit. |
| RF-017: documentación | `README.md`, `docs/INSTALACION.md`, `docs/OPERACION.md` | — | Revisados; incluyen advertencia de corte, lock, modos, operación y problemas. |
| RF-018: marca y textos | Todas las páginas | `css/styles.css`, `css/print.css`, `css/reportes.css`, `css/rediseno.css` | Paleta base y logo intactos (hash del logo `64DF6D22…F6FA89`); tipografía v3.1 Sora + Manrope autorizada por el usuario; «Mayvel Mora y Vanessa de Mora» unificado. |
| RNF-003/004: XSS/CSP | Todas las páginas | `js/ui.js`, `js/*.js` | Sin `innerHTML` con datos, sin inline, CSP por `<meta>` en las 5 páginas, sin CDN; recursos en `vendor/`. |
| RNF-005/006/007: accesibilidad, responsive, reduced-motion | Todas las páginas | CSS + JS | Smoke: 360 px sin desborde, tabla como tarjetas, reduced-motion con valores finales; IDs únicos y un solo `h1` por página. |
| RNF-008: rendimiento | `admin.html`, `reportes.html` | `js/reportes-core.js`, `js/informe-ui.js` | Paginación 25, búsqueda con debounce, agregación en una pasada; límite práctico documentado (~miles de reportes). |
| RNF-009: fechas locales | `lider.html`, `admin.html`, `reportes.html` | `js/fechas.js` | Unitarias con `TZ=Asia/Tokyo` y `TZ=UTC`; `hoyCaracas()` con `America/Caracas`. |
| RNF-010: sin secretos en frontend | `js/supabase-config.js`, `instalar.lock.json` | `scripts/instalar.mjs` | Grep sin clave legada en claro; config solo con URL/anon/hash; lock ausente en el repo; instalador no guarda service role ni `DATABASE_URL`. |

## 2. Checklist de verificación (evidencia observada)

| Comprobación | Comando | Resultado |
|---|---|---|
| Sintaxis | `node scripts/verificar.mjs` | **21/21** archivos OK (incluye `scripts/servir.mjs`). |
| Pruebas unitarias | `npm test` (vía `node "<npm>/bin/npm-cli.js" test`) | **37/37** (fechas 10, reportes-core 14, exportación 6, errores 7). |
| Zona horaria | `TZ=Asia/Tokyo` y `TZ=UTC` sobre fechas + reportes-core | 24/24 en ambos. |
| SQL PGlite | `node tests/sql-pglite.mjs` | **85/85**. |
| Smoke Chrome headless | `node tests/smoke.mjs` | **102/102**; dos ejecuciones consecutivas 102/102 y ejecución final dentro de `verificar` 102/102. |
| Verificación integral | `node scripts/verificar.mjs` | **exit 0**: sintaxis OK, unitarias OK, SQL OK, smoke OK. |
| Instalador (ayuda) | `node scripts/instalar.mjs --ayuda` | **exit 0**. |
| Instalador (lock / no interactivo) | Copia temporal fuera del proyecto | Lock existente → exit 2 sin escribir; faltan variables → exit 2. No se creó `instalar.lock.json` en el repo. |
| Prueba real de solo lectura | Script temporal contra el Supabase actual (admin legado) | Modo compatibilidad detectado; login admin OK; panel cargó 4 perfiles, gráfico y detalle; **0 escrituras**; único 404: sonda `app_capacidades` (esperada). Script eliminado. |
| Revisión estática | Greps de seguridad | Sin `localStorage`, `innerHTML =`, CDN, inline, `ADMIN_PASS`, clave legada en claro ni «Maybel». |
| Estructura HTML | Comprobación de IDs/encabezados | Sin IDs duplicados; 1 `h1` por página; `<caption>` en tablas de líder/admin/reportes. |
| Higiene | `git status`, lock | Sin `instalar.lock.json`; sin archivos `_debug`; log temporal del Orquestador eliminado; `node_modules` ignorado. |

### 2.1 Correcciones del Orquestador durante la integración

- `favicon` con el logo existente en las 5 páginas (elimina el 404 de recurso; no toca assets).
- `tests/smoke.mjs`: la comprobación de columnas del historial del líder seguro ahora espera a que el historial termine de cargar; se eliminó la intermitencia detectada en la primera ejecución de verificación.
- Rediseño visual v3.1 (CN-005): fuentes locales Sora + Manrope, login split-screen, cabeceras oscuras, dashboard priorizado, corrección del toolbar de detalle y `reportes.css` en admin.
- Guía de integración en Supabase y servidor local (CN-006): `docs/INTEGRACION_SUPABASE.md`, `scripts/servir.mjs`.
- Registro en `.triada/CHANGE_NOTES.md` (CN-001 a CN-006).

## 3. Arranque local y despliegue (resumen)

### Local

```bash
npm install
python -m http.server 8080        # o npx http-server -p 8080
# abrir http://localhost:8080/index.html
```

La app arranca en **modo compatibilidad** contra el Supabase actual sin tocar la base. Para probar el modo seguro en un proyecto nuevo: `npm run instalar` (con credenciales de propietario) y, opcionalmente, `supabase/semilla_demo.sql` (solo pruebas). Luego publicar el frontend v3 en la misma ventana.

### Hosting

Publicar `*.html`, `css/`, `js/`, `img/`, `vendor/` por HTTPS. No publicar `node_modules`, `tests`, `scripts`, `.triada`, `supabase` ni `instalar.lock.json`. Añadir la CSP como cabecera HTTP si el hosting lo permite (la meta no aplica `frame-ancestors`).

## 4. Pendientes / decisiones que requieren acción humana

1. **Aplicar las migraciones en Supabase** con `npm run instalar` y credenciales de propietario; hacer respaldo previo de `perfiles` y `reportes_celulas`. Sin esto, producción sigue en modo compatibilidad inseguro.
2. **Validar el instalador en un proyecto Supabase de pruebas**: creación de admin en Auth, PINs iniciales, Admin API, verificación final y lock. No se ejecutó contra la base real.
3. **Probar login real de Supabase Auth** y acceso de un líder con PIN tras la migración.
4. **Revisar la vista previa de impresión A4** y la revisión visual humana en móvil/escritorio con lector de pantalla.
5. **Decidir alcance futuro**: membresía nominal, anfitriones como entidad, módulo financiero completo, edición/corrección de reportes, notificaciones y recuperación de contraseña admin.
6. **Opcional:** desactivar el registro público de Supabase Auth (solo el instalador crea cuentas admin) y añadir CSP por cabecera HTTP en el hosting.

## 5. Conclusión

La refactorización se completó sin cambiar de stack, sin rediseñar la marca y sin escribir en la base real. La app funciona extremo a extremo en modo compatibilidad contra el esquema actual; el modo seguro está implementado y validado en PGlite y smoke con Supabase simulado. La única acción crítica pendiente para eliminar el riesgo de acceso anónimo a los datos es ejecutar el instalador y publicar el frontend v3 en la misma ventana.
