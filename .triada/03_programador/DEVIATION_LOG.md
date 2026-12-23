# DEVIATION_LOG — Red Ebenezer v3 · Desviaciones y decisiones de implementación

- Handoff 3 (AGENTE 3 PROGRAMADOR) · Fecha: 2026-12-23 (America/Caracas)
- Contrato de referencia: `.triada/01_planificador/API_CONTRACT.yaml`, `DB_SCHEMA.sql`, `SYSTEM_BLUEPRINT.md`, `MODULE_MATRIX.md`; diseño: `.triada/02_disenador/*`.

## Estado

**Sin desviaciones de contrato.** No se renombró ningún campo, estado, rol, RPC, código de error, tabla ni flujo. No hay entradas `PENDIENTE_APROBACION`.

## Notas de implementación (no cambian el contrato; no requieren aprobación)

| # | Nota | Motivo / impacto |
|---|---|---|
| N-1 | Se añadió `js/informe-ui.js` (`EbenezerInformeUI`) como módulo de render compartido entre `admin.js` y `reportes.js` (KPIs, gráficos, tablas, paginación, impresión). | Evita duplicar el render y las fórmulas; ambos controladores siguen usando `EbenezerReportes.construirInforme`. No altera nombres ni estructura del `informe`. |
| N-2 | `EbenezerAPI.sesionActual([tipoPreferido])` acepta opcionalmente `'lider'` o `'admin'`; `cerrarSesion([tipo])` permite cerrar solo un tipo de sesión. Sin argumento se comportan como dice el contrato. | `lider.html` debe exigir sesión de líder y `admin.html`/`reportes.html` sesión de administración, incluso si coexisten ambas (p. ej. administrador que también reporta, ADR-19). |
| N-3 | `detectarModo()` devuelve `{modo:'error', capacidades:null, error:{codigo, mensaje}}` ante fallos de red/HTTP distintos de PGRST202/42883 y emite `ebenezer:modo-detectado` con `modo:'error'`. | Permite mostrar el banner de error con «Reintentar» sin asumir compatibilidad (ADR-01); los modos válidos siguen siendo `seguro` y `compatibilidad`. |
| N-4 | El CSV de detalle exporta la fecha como `DD/MM/YYYY`. | El contrato fija ese formato para Excel («fechas como texto DD/MM/YYYY») y no lo contradice para CSV; se mantiene coherencia entre ambas exportaciones. |
| N-5 | `lider.js` calcula localmente el total de asistentes y la conversión de ofrenda a centavos (misma regla half-up) en lugar de cargar `reportes-core.js` en `lider.html`. | Mantiene ligera la página del líder; el resultado es idéntico y está cubierto por el smoke (ofrenda «Bs 125,50» en modo seguro). |
| N-6 | Los errores de carga de `perfiles`/`reportes` en `reportes.html` y en el informe de `admin.html` pintan el estado de error dentro de las secciones (KPIs «—», tablas con «No se pudo cargar el informe», gráficos con el mismo texto) además de la alerta con «Reintentar». | Cumple `UI_STATES.md §3.4/§3.5` (no mostrar datos viejos como actuales). |
| N-7 | «Limpiar» en `admin.html` restablece el informe a `periodo = mes`, `fecha_referencia = hoy Caracas`, inicio de semana por defecto y filtros vacíos, sin tocar los filtros de gestión de líderes. | `SCREEN_MAP.md §1.5`. |
| N-8 | En compatibilidad, `actualizarPerfil` aplica en el cliente una guarda equivalente al trigger `EB001`: si se intenta degradar el rol del último perfil `admin`/`lider_red` activo, devuelve `ULTIMO_ADMIN` sin enviar el PATCH. | El esquema en compatibilidad no tiene el trigger; la guarda evita autobloqueos. El servidor sigue siendo la autoridad en modo seguro. |
| N-9 | El smoke ignora explícitamente el aviso de Chrome «The Content Security Policy directive 'frame-ancestors' is ignored when delivered via a <meta> element». | La CSP de RNF-004 se incluye literal en `<meta>`; `frame-ancestors` solo tiene efecto por cabecera HTTP. No es una violación de la política. |

## Pendientes fuera de alcance (heredados del Handoff 1, §2.2)

- Módulo nominal de miembros y de anfitriones como entidad separada (el anfitrión es `perfiles.anfitrion` y la ubicación es texto del reporte).
- Módulo financiero completo (solo se registra y agrega `ofrenda`).
- Edición o eliminación de reportes (append-only).
- Notificaciones, recuperación de contraseña admin por autoservicio y 2FA.
- Aplicación real de las migraciones en producción y pruebas contra el Supabase real (no ejecutadas en esta iteración; ver `VERIFICATION_REPORT.md §3`).
