# UI_STATES — Red Ebenezer · Sistema de Control de Células (v3)

- Handoff 2 (AGENTE 2 DISEÑADOR) · Fecha: 2026-12-23 (America/Caracas)
- Insumos: `BRAND_TOKENS.json`, `COMPONENT_SPECS.md`, `SCREEN_MAP.md` y Handoff 1 (`API_CONTRACT.yaml → errors`, `SYSTEM_BLUEPRINT.md` §7, §9, §10, §11; `MODULE_MATRIX.md`).
- Objetivo: definir qué ve y qué oye el usuario en cada estado (carga, vacío, error, éxito, sesión expirada, compatibilidad, campos no disponibles, sin permiso), con mensajes exactos en español y su relación con los códigos estables del contrato.
- Regla de seguridad: **nunca** se muestra `error.message` de PostgREST/Postgres/GoTrue, ni SQL, ni rutas internas, ni tokens, PIN o teléfonos completos. El usuario ve el mensaje del catálogo (`EbenezerErrores.MENSAJES`); el código estable se conserva para diagnóstico (atributo `data-codigo` y, cuando aporta, texto «Código: …»).

---

## 0. Principios y convenciones

1. **Un estado, una causa**: «no hay datos» (vacío), «falló la carga» (error) y «no tienes permiso» (prohibido) son estados distintos y usan copy distinto. Nunca se muestra «vacío» ante un error o una falta de permiso.
2. **Carga sin saltos**: skeletons con la altura aproximada del contenido real (`COMPONENT_SPECS.md` §11); `aria-busy="true"` en la región que carga y un único texto «Cargando…» para lectores de pantalla.
3. **Errores con salida**: todo error de carga ofrece «Reintentar»; todo error de envío conserva los datos del formulario y permite corregir; todo error de permiso ofrece «Volver al inicio».
4. **Éxito visible**: toda operación que cambia datos deja una señal (alerta en línea, toast o cambio de estado de la fila) y emite `ebenezer:datos-actualizados` cuando corresponde. Nunca se oculta el resultado de una operación.
5. **Accesibilidad**: las alertas viven en contenedores `aria-live` persistentes (`#auth-msg`, `#alert-box`, `#alert-admin`, `#alert-reportes`, `#pin-msg`); los errores de campo se asocian con `aria-describedby` y `aria-invalid="true"`; el foco se gestiona explícitamente.
6. **Sin doble envío**: todo botón que dispara una escritura se bloquea con `.is-loading` + `disabled` + `aria-busy="true"` hasta la respuesta; el botón conserva su texto (el spinner es visual) para no cambiar el nombre accesible.
7. **Reducción de movimiento**: con `prefers-reduced-motion: reduce` no hay animaciones no esenciales; los contadores muestran el valor final de inmediato y los gráficos usan `animation: false`.
8. **Códigos**: los códigos de error son los del contrato (`API_CONTRACT.yaml → errors`); no se inventan códigos nuevos. Los mensajes de campo propios de la UI se listan en §2.3.

---

## 1. Catálogo de códigos de error → tratamiento de UI

| Código | Mensaje al usuario (texto exacto) | Dónde se muestra | Acción / foco | Notas |
|---|---|---|---|---|
| `CREDENCIALES_INVALIDAS` | «Teléfono o PIN incorrectos.» | `#auth-msg.alert--error` (login) o `#pin-actual-error` (cambio de PIN: «PIN actual incorrecto.») | Foco en la alerta o en el campo; si llega `intentos_restantes` se añade «Intentos restantes: N.» | No revela si el teléfono existe. En cambio de PIN el mensaje contextual es «PIN actual incorrecto.» + intentos restantes |
| `CUENTA_BLOQUEADA` | «Demasiados intentos. Intenta de nuevo en unos minutos.» | `#auth-msg` / `#pin-msg` / `#pin-actual-error` | Foco en la alerta; se añade «Podrás intentar de nuevo a las HH:MM.» si llega `bloqueado_hasta` (hora de America/Caracas) | El botón de envío se habilita de nuevo (el bloqueo lo aplica el servidor) |
| `PENDIENTE_APROBACION` | «Tu solicitud aún está pendiente de aprobación por la administración.» | `#auth-msg.alert--warning` | Foco en la alerta | No se guarda sesión |
| `CUENTA_SUSPENDIDA` | «Tu cuenta está suspendida. Contacta a la administración.» | `#auth-msg.alert--error` | Foco en la alerta | — |
| `CUENTA_NO_ACTIVA` | «Tu cuenta no está activa.» | `#alert-box` (líder) o `#alert-admin` | Foco en la alerta | Si persiste, la siguiente validación de sesión redirige |
| `PIN_NO_CONFIGURADO` | «Tu PIN aún no ha sido asignado. Contacta a la administración.» | `#pin-msg` (cambio de PIN) o `#auth-msg` | Foco en la alerta | — |
| `PIN_INVALIDO` | «El PIN debe tener entre 4 y 8 dígitos, sin secuencias ni dígitos repetidos.» | `.form-error` del campo de PIN correspondiente (`#pin-nuevo-error`, `#aprobar-pin-error`, `#restablecer-pin-error`) | Foco en el campo de PIN | No se muestra el campo `mensaje` crudo del RPC; se usa el catálogo |
| `SESION_INVALIDA` | «Tu sesión expiró. Inicia sesión nuevamente.» | Se dispara `ebenezer:sesion-expirada`; se limpia `sessionStorage` y se redirige a `index.html?sesion=expirada`; el aviso se muestra en `#auth-msg.alert--info` | — | Ver §6.1 |
| `NO_AUTORIZADO` | «No tienes autorización para esta acción.» | `#alert-admin`, `#alert-reportes`, alerta del modal o `.state--forbidden` | Foco en la alerta; si la sesión admin no es válida, redirección a `index.html` | Nunca muestra detalles de RLS |
| `NO_PERMITIDO` | «Esta acción no está permitida.» | `#modal-*-alerta` (diálogos de líder) o `#alert-admin` | Foco en la alerta del modal | P. ej. suspender a un admin o a sí mismo; la UI ya oculta esas acciones |
| `NO_ENCONTRADO` | «El perfil ya no existe.» | `#modal-*-alerta` / `#alert-admin` | Se cierra el modal y se recarga la lista; foco en la sección de líderes | — |
| `VALIDACION` | «Revisa los campos marcados.» | Alerta general del formulario + `.form-error` por campo con el mensaje recibido en `campos` (texto seguro) | Foco en el primer campo inválido | Si `campos` viene vacío, el foco va a la alerta |
| `TELEFONO_REGISTRADO` | «Este número de teléfono ya tiene una solicitud o cuenta registrada.» | `#reg-telefono-error` + `#auth-msg` con enlace «Inicia sesión» | Foco en `#reg-telefono` | — |
| `REPORTE_DUPLICADO` | «Ya enviaste un reporte para esa fecha.» | `#alert-box.alert--error` + `#fecha_reunion-error` (`aria-invalid="true"`) | Foco en `#fecha_reunion` | El formulario conserva los datos; el usuario cambia la fecha |
| `CAMPO_NO_DISPONIBLE` | «Los campos ampliados no están disponibles en el esquema actual.» | `#alert-box.alert--error` | Foco en la alerta | Solo puede ocurrir si la UI y el esquema se desincronizan; no se reintenta a ciegas |
| `DEMASIADAS_SOLICITUDES` | «Demasiadas solicitudes en poco tiempo. Intenta más tarde.» | `#auth-msg.alert--error` (registro) | Foco en la alerta | — |
| `ULTIMO_ADMIN` | «No se puede desactivar al último administrador activo.» | `#modal-editar-alerta.alert--error` / `#alert-admin` | Foco en la alerta del modal | El modal queda abierto para corregir el rol |
| `SIN_PERFIL_ADMIN` | «Esta cuenta no tiene acceso al panel administrativo.» | `#auth-msg.alert--error` (en `index.html`, tras cerrar la sesión de Auth) | Foco en la alerta | No se guarda sesión admin |
| `AUTH_INVALIDA` | «Correo electrónico o contraseña incorrectos.» | `#auth-msg.alert--error` | Foco en la alerta o en `#admin-password` | Incluye `email_not_confirmed` y credenciales inválidas de GoTrue |
| `CONFIG_INCOMPLETA` | «La aplicación no está configurada. Ejecuta la instalación.» | `.state.state--error` en lugar del contenido de la pantalla (o `#auth-msg` si es un acceso) | Sin reintento; enlace a la documentación de instalación no aplica en la app | No se inicializa nada más (F-01) |
| `RPC_NO_DISPONIBLE` | «Operación no disponible en el modo actual.» | `#auth-msg` / `#alert-admin` / `#alert-reportes` | Foco en la alerta | Solo `app_capacidades` ausente se interpreta como compatibilidad; otra RPC ausente es error real |
| `ERROR_RED` | «No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.» | Alerta del contexto (`#auth-msg`, `#alert-box`, `#alert-admin`, `#alert-reportes`, `#pin-msg`), `.mode-banner--error` o `.state--error` | Botón «Reintentar» (`data-accion="reintentar-*"` según el contexto: `reintentar-modo`, `reintentar-lideres`, `reintentar-historial`, …); foco en la alerta | Un fallo de red **no** degrada a compatibilidad (ADR-01) |
| `ERROR_DESCONOCIDO` | «Ocurrió un error inesperado. Intenta de nuevo.» | Alerta del contexto o `.state--error` | «Reintentar» si es carga; el envío se puede repetir | En consola solo código y contexto, sin datos sensibles |

**Mensajes de UI sin código del contrato** (situaciones de cliente):

| Situación | Mensaje |
|---|---|
| Acceso admin legado no configurado (`ADMIN_COMPAT_HASH` vacío) | «El acceso administrativo no está disponible: el modo compatibilidad no está configurado.» |
| `crypto.subtle` no disponible en compatibilidad | «El acceso administrativo en modo compatibilidad requiere un contexto seguro (HTTPS o localhost).» |
| Detección de modo fallida por red | Se usa el texto de `ERROR_RED` en `#modo-banner.mode-banner--error`, con botón «Reintentar» |
| Chart.js no disponible | «No se pudo cargar la biblioteca de gráficos.» (dentro de `.chart-wrapper`, `.state--error` compacto; el resto del informe sigue operativo) |
| Descarga bloqueada por el navegador | «No se pudo descargar el archivo. Intenta de nuevo.» en `#alert-reportes.alert--error` |
| Sesión expirada tras redirección | «Tu sesión expiró. Inicia sesión nuevamente.» en `#auth-msg.alert--info` |
| Sesión admin sin perfil activo enlazado | Se usa `SIN_PERFIL_ADMIN`; si el perfil existe pero fue desactivado durante la sesión, `SESION_INVALIDA` y redirección |

---

## 2. Errores de campo y alertas accesibles

### 2.1 Patrón de error de campo

```html
<div class="form-group">
  <label class="form-label" for="fecha_reunion">Fecha de la reunión</label>
  <input class="form-control is-invalid" id="fecha_reunion" name="fecha_reunion" type="date"
         aria-invalid="true" aria-describedby="fecha_reunion-help fecha_reunion-error">
  <p class="form-help" id="fecha_reunion-help">No puede ser futura.</p>
  <p class="form-error" id="fecha_reunion-error">La fecha no puede ser futura.</p>
</div>
```

- El `.form-error` existe siempre (con `hidden`) y su `id` es `<campo>-error`; el campo referencia `aria-describedby="<campo>-help <campo>-error"`.
- Con error: `aria-invalid="true"`, clase `.is-invalid`, `.form-error` visible.
- Al corregir el campo (`input`/`change`), se limpia el error y `aria-invalid`; no se espera al siguiente envío.
- Al enviar con varios errores: se marcan todos; el foco va al **primer** campo inválido en orden DOM; la alerta general dice «Revisa los campos marcados.».
- Un error de servidor con `campos` sobrescribe el mensaje del campo correspondiente; si el campo no existe en el formulario, se muestra en la alerta general.

### 2.2 Alertas accesibles

- Contenedores persistentes en el DOM (no se recrean): `#auth-msg` (`role="alert" aria-atomic="true"`), `#alert-box`, `#alert-admin`, `#alert-reportes`, `#pin-msg` (`aria-live="polite" aria-atomic="true"`; al mostrar un error se añade `role="alert"`).
- Se muestran quitando `hidden` y escribiendo el contenido con nodos creados de forma segura (`textContent`); nunca `innerHTML` con datos.
- El contenido de una alerta sigue esta estructura: icono `aria-hidden`, título corto (`<p class="alert__title">`), texto del catálogo (`<p class="alert__text">`), metadatos opcionales (`<p class="alert__meta">`: intentos restantes, hora de desbloqueo, código) y acción (`<button class="btn btn--ghost btn--sm alert__action">Reintentar</button>`).
- Para cerrar una alerta se vuelve a poner `hidden` y se vacía el contenido; el foco no se pierde (si estaba en la alerta, pasa al campo o botón relacionado).
- Las alertas de éxito permanecen visibles hasta la siguiente acción del mismo contexto; no se autodestruyen (a diferencia de los toasts).
- Los códigos se conservan en `data-codigo` del contenedor de alerta para diagnóstico; el texto «Código: …» solo se muestra cuando es útil al usuario (p. ej. en `.state__code`), nunca en errores de credenciales.

### 2.3 Catálogo de errores de campo (texto exacto)

| Campo | Situación | Mensaje |
|---|---|---|
| `telefono` (login) | Vacío | «Ingresa tu número de teléfono.» |
| `telefono` | Formato inválido | «Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).» |
| `pin` (login) | Vacío | «Ingresa tu PIN.» |
| `pin` (login) | Formato | «El PIN debe tener entre 4 y 8 dígitos.» |
| `admin-email` | Vacío / formato | «Ingresa tu correo electrónico.» / «Ingresa un correo electrónico válido.» |
| `admin-password` | Vacío (seguro) | «Ingresa tu contraseña.» |
| `admin-password` | Vacío (compat) | «Ingresa la clave de administración.» |
| `reg-nombre` | Vacío / longitud | «Ingresa tu nombre y apellido.» / «El nombre debe tener entre 3 y 120 caracteres.» |
| `reg-telefono` | Vacío / formato | Igual que `telefono` |
| `reg-categoria` | Sin selección | «Selecciona la categoría principal de tu célula.» |
| `fecha_reunion` | Vacío | «Selecciona la fecha de la reunión.» |
| `fecha_reunion` | Futura | «La fecha no puede ser futura.» |
| `fecha_reunion` | Anterior a 2020-01-01 | «La fecha no puede ser anterior al 01/01/2020.» |
| `categoria_celula` | Sin selección | «Selecciona la categoría de la célula.» |
| `tipo_celula` | Sin selección | «Selecciona el tipo de célula.» |
| `ubicacion` | Vacío | «Indica la ubicación de la célula.» |
| `ubicacion` | > 200 | «La ubicación no puede superar los 200 caracteres.» |
| `hombres`…`ninos` | Fuera de rango / no entero | «Ingresa un número entero entre 0 y 10000.» |
| Total de asistencia | Suma 0 | «Registra al menos 1 asistente en la célula.» (en `#total-error`) |
| `visitantes`, `miembros_nuevos` | Fuera de rango | «Ingresa un número entero entre 0 y 100000 o deja el campo vacío.» |
| `ofrenda` | Formato/rango | «Ingresa un monto entre 0 y 999.999.999,99 con hasta 2 decimales, o deja el campo vacío.» |
| `observaciones` | > 1000 | «Las observaciones no pueden superar los 1000 caracteres.» |
| `pin-actual` | Vacío | «Ingresa tu PIN actual.» |
| `pin-actual` | Incorrecto | «PIN actual incorrecto.» (+ «Intentos restantes: N.» si llega) |
| `pin-nuevo` | Vacío | «Ingresa un PIN nuevo.» |
| `pin-nuevo` | Trivial / formato | «El PIN debe tener entre 4 y 8 dígitos, sin secuencias ni dígitos repetidos.» |
| `pin-nuevo` | Igual al actual | «El PIN nuevo debe ser distinto del actual.» |
| `pin-confirmar` | Vacío / no coincide | «Confirma el PIN nuevo.» / «Los PIN no coinciden.» |
| `aprobar-pin`, `restablecer-pin` | Vacío / formato | «Ingresa el PIN inicial del líder.» / «El PIN debe tener entre 4 y 8 dígitos, sin secuencias ni dígitos repetidos.» |
| `aprobar-pin-confirmar`, `restablecer-pin-confirmar` | No coincide | «Los PIN no coinciden.» |
| `edit-nombre` | Vacío / longitud | «Ingresa el nombre completo.» / «El nombre debe tener entre 3 y 120 caracteres.» |
| `edit-telefono` | Formato | «Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).» |
| `edit-celula` | > 120 | «El nombre de la célula no puede superar los 120 caracteres.» |
| `edit-rol` | Sin selección | «Selecciona un rol.» |
| `edit-red`, `edit-sector` | > 100 | «La red no puede superar los 100 caracteres.» / «El sector no puede superar los 100 caracteres.» |
| `edit-anfitrion` | > 150 | «El anfitrión no puede superar los 150 caracteres.» |
| `fecha_referencia` | Formato inválido | «Selecciona una fecha de referencia válida.» |
| `desde` | Vacío / formato | «Selecciona la fecha inicial.» / «Formato de fecha inválido.» |
| `hasta` | Vacío / formato | «Selecciona la fecha final.» / «Formato de fecha inválido.» |
| `desde`/`hasta` | Rango invertido | «La fecha inicial debe ser anterior o igual a la fecha final.» (en `#hasta-error`) |
| `desde`/`hasta` | > 3660 días | «El rango no puede superar los 3660 días.» (en `#hasta-error`) |

---

## 3. Matriz de estados por pantalla

### 3.1 SCR-01 — Acceso (`index.html`)

| Estado | Disparador | Qué se muestra | Acción disponible | Foco / anuncio |
|---|---|---|---|---|
| Detección de modo | Al cargar, antes de resolver `detectarModo()` | Formularios con `<fieldset disabled>`; `#modo-banner` con `.skeleton--text`; `#auth-msg` oculto | — | `aria-busy="true"` en `#login-form` y `#admin-login-form` |
| Modo seguro | `modo = seguro` | `#grupo-pin` y `#grupo-admin-email` visibles; sin banner; `#mode-pill` «Modo seguro» | Login líder / admin | — |
| Modo compatibilidad | `modo = compatibilidad` | `#modo-banner.mode-banner--compat` con el texto literal; `#grupo-pin` y `#grupo-admin-email` ocultos; etiqueta «Clave de administración»; `#mode-pill` «Modo compatibilidad» | Login líder (solo teléfono) / admin (clave) | Banner anunciado con `role="status"` |
| Error de detección | `detectarModo()` falla por red/HTTP | `#modo-banner.mode-banner--error` con el texto de `ERROR_RED` y botón «Reintentar»; formularios deshabilitados | «Reintentar» | Banner con `role="alert"`; foco en el botón tras pulsarlo |
| Envío en curso | Submit de cualquiera de los dos formularios | Botón `.is-loading`, `disabled`, `aria-busy="true"`; el otro formulario no se bloquea | — | Sin cambio de foco |
| Credenciales de líder inválidas | `CREDENCIALES_INVALIDAS` | `#auth-msg.alert--error` con «Teléfono o PIN incorrectos.» + intentos restantes; `#pin` (o `#telefono`) con error si aplica | Corregir y reintentar | Foco en `#pin` si el error es de PIN; en la alerta si es general |
| Cuenta bloqueada | `CUENTA_BLOQUEADA` | `#auth-msg.alert--error` con el mensaje + hora de desbloqueo | Esperar | Foco en la alerta |
| Pendiente de aprobación | `PENDIENTE_APROBACION` | `#auth-msg.alert--warning` con el mensaje | — | Foco en la alerta |
| Cuenta suspendida | `CUENTA_SUSPENDIDA` | `#auth-msg.alert--error` con el mensaje | Contactar administración | Foco en la alerta |
| Admin: credenciales inválidas | `AUTH_INVALIDA` | `#auth-msg.alert--error` «Correo electrónico o contraseña incorrectos.» | Corregir | Foco en `#admin-password` |
| Admin: sin perfil | `SIN_PERFIL_ADMIN` | `#auth-msg.alert--error` «Esta cuenta no tiene acceso al panel administrativo.» (sesión de Auth cerrada) | — | Foco en la alerta |
| Admin compat deshabilitado | `ADMIN_COMPAT_HASH` vacío o sin `crypto.subtle` | `#auth-msg.alert--warning` con el mensaje correspondiente; el botón «Entrar al Panel Admin» queda `disabled` | — | Foco en la alerta al pulsar |
| Error de red | `ERROR_RED` | `#auth-msg.alert--error` con el mensaje y botón «Reintentar» | «Reintentar» | Foco en la alerta |
| Éxito de registro (redirección) | `index.html?registrado=1` | `#auth-msg.alert--success`: «¡Solicitud enviada! Tu cuenta quedó pendiente de aprobación por el administrador.» | Iniciar sesión cuando sea aprobada | `role="alert"`; el parámetro se limpia de la URL |
| Sesión expirada (redirección) | `index.html?sesion=expirada` | `#auth-msg.alert--info`: «Tu sesión expiró. Inicia sesión nuevamente.» | Iniciar sesión | `role="alert"`; parámetro limpiado |
| Ya autenticado | `sesionActual()` devuelve sesión válida | No se pinta la pantalla: redirección a `lider.html` / `admin.html` | — | — |
| Configuración incompleta | `CONFIG_INCOMPLETA` | `.state.state--error` con el mensaje; sin formularios activos | — | `role="alert"` |

### 3.2 SCR-02 — Solicitud de registro (`registro.html`)

| Estado | Disparador | Qué se muestra | Acción | Foco / anuncio |
|---|---|---|---|---|
| Detección de modo / compatibilidad / error | Igual que SCR-01 | `#modo-banner`; `#registro-nota` cambia su texto según el modo | — | Igual que SCR-01 |
| Formulario inicial | Carga correcta | Campos vacíos; `#reg-categoria` en «Selecciona…»; botón «Enviar Solicitud» | Completar | Foco inicial en `#reg-nombre` (solo si se llega por navegación; no forzar si el usuario ya interactuó) |
| Validación cliente | Submit con errores | Errores por campo (`.is-invalid` + `.form-error`); `#auth-msg.alert--error` «Revisa los campos marcados.» | Corregir | Foco en el primer campo inválido |
| Envío en curso | Submit válido | `#btn-registro.is-loading`, `disabled` | — | Sin cambio de foco |
| Teléfono ya registrado | `TELEFONO_REGISTRADO` | `#reg-telefono-error` con el mensaje; `#auth-msg.alert--error` con el mismo texto y enlace «Inicia sesión» | Corregir teléfono o iniciar sesión | Foco en `#reg-telefono` |
| Demasiadas solicitudes | `DEMASIADAS_SOLICITUDES` | `#auth-msg.alert--error` con el mensaje | Intentar más tarde | Foco en la alerta |
| Error de red / desconocido | `ERROR_RED` / `ERROR_DESCONOCIDO` | `#auth-msg.alert--error` con el mensaje + «Reintentar» | «Reintentar» | Foco en la alerta |
| Éxito | `registrarLider` devuelve `ok` | Redirección a `index.html?registrado=1` (allí se muestra la alerta de éxito) | — | — |
| Sesión ya activa | `sesionActual()` válida | Redirección a `lider.html` / `admin.html` | — | — |

### 3.3 SCR-03 — Panel del líder (`lider.html`)

| Estado | Disparador | Qué se muestra | Acción | Foco / anuncio |
|---|---|---|---|---|
| Verificación de sesión | Al cargar | Skeleton de página: cabecera de tarjeta y 3 bloques `.skeleton--text`; sin formularios activos | — | `aria-busy="true"` en `<main>` |
| Sesión inválida | `sesionActual()` devuelve `null` o `SESION_INVALIDA` | Redirección a `index.html` (o `?sesion=expirada` si había sesión y expiró) | — | — |
| Modo compatibilidad | `modo = compatibilidad` | `#modo-banner` visible; `#seccion-pin` no existe en el DOM; ayuda «En modo compatibilidad solo necesitas tu teléfono.»; nota de búsqueda en historial | — | Banner con `role="status"` |
| PIN requiere cambio | `requiere_cambio = true` o `?pin=1` | `#pin-banner.alert--warning` «Debes cambiar tu PIN antes de continuar. Usa el formulario de cambio de PIN.»; `#seccion-pin` visible | Cambiar PIN | `role="status"`; al cambiar con éxito se oculta el banner y se limpia `?pin=1` |
| Carga inicial del formulario | Datos del perfil disponibles | Fecha = hoy Caracas; categoría preseleccionada; contadores en 0; total 0; campos v3 vacíos (si aplican); historial en carga | — | — |
| Campos v3 no disponibles | `!reportes_ampliados` | `#grupo-v3` oculto; nota `#aviso-v3` «Los campos ampliados no están disponibles en el esquema actual.» | — | — |
| Validación cliente del reporte | Submit con errores | Errores por campo; `#alert-box.alert--error` «Revisa los campos marcados.»; `#total-asistentes` en 0 con aviso | Corregir | Foco en el primer campo inválido (o en `#hombres` si el error es el total) |
| Envío en curso | Submit válido | `#btn-guardar.is-loading`, `disabled`; los campos siguen editables pero el botón no | — | `aria-busy="true"` en el botón |
| Éxito del reporte | `crearReporte` devuelve `ok` | `#alert-box.alert--success` «¡Reporte enviado con éxito! Dios te bendiga.»; contadores a 0; `observaciones`, `visitantes`, `miembros_nuevos`, `ofrenda` vacíos; fecha/categoría/tipo/ubicación se conservan; historial recargado | Enviar otro reporte | Foco en `#alert-box` (`tabindex="-1"`) |
| Reporte duplicado | `REPORTE_DUPLICADO` | `#alert-box.alert--error` con «Ya enviaste un reporte para esa fecha.»; `#fecha_reunion` marcado con `.is-invalid` y su error | Cambiar la fecha | Foco en `#fecha_reunion` |
| Cuenta no activa | `CUENTA_NO_ACTIVA` | `#alert-box.alert--error` «Tu cuenta no está activa.» | — | Foco en la alerta |
| Campo no disponible | `CAMPO_NO_DISPONIBLE` | `#alert-box.alert--error` «Los campos ampliados no están disponibles en el esquema actual.» | — | Foco en la alerta |
| Error de red al enviar | `ERROR_RED` | `#alert-box.alert--error` con el mensaje + «Reintentar» (los datos del formulario se conservan) | «Reintentar» | Foco en la alerta |
| Sesión expirada durante el envío | `SESION_INVALIDA` | `ebenezer:sesion-expirada`; se limpia la sesión y se redirige a `index.html?sesion=expirada` | — | — |
| Historial cargando | Al cargar / buscar | 5 filas `.skeleton--row` dentro de `#tbody-mis-reportes` con `colspan` real; `aria-busy="true"` en la tabla | — | Texto sr-only «Cargando historial…» |
| Historial vacío | Sin reportes y sin búsqueda | Fila de estado con «Aún no has enviado reportes» y texto «Cuando envíes tu primer reporte aparecerá aquí.»; botón «Redactar mi primer reporte» | Enfoca `#fecha_reunion` y hace scroll al formulario | `role="status"` |
| Búsqueda sin resultados | Búsqueda activa sin coincidencias | «No hay reportes que coincidan con la búsqueda.» | Limpiar la búsqueda | `role="status"` |
| Error del historial | Fallo de `listarMisReportes` | Fila de estado «No se pudo cargar el historial.» con el detalle seguro (`ERROR_RED` u otro) y botón «Reintentar» | «Reintentar» (`data-accion="reintentar-historial"`) | `role="alert"`; foco en el botón tras pulsarlo |
| Búsqueda en curso | Debounce de 250 ms | `#contador-historial` muestra «Buscando…»; la tabla anterior permanece visible (sin parpadeo) | — | `aria-busy` en la tabla; sin mover foco |
| Cambio de PIN: validación | Submit con errores | Errores por campo (`#pin-actual-error`, `#pin-nuevo-error`, `#pin-confirmar-error`); `#pin-msg.alert--error` «Revisa los campos marcados.» | Corregir | Foco en el primer campo inválido |
| Cambio de PIN: envío | Submit válido | `#btn-cambiar-pin.is-loading`, `disabled` | — | — |
| Cambio de PIN: éxito | `cambiarPin` devuelve `ok` | `#pin-msg.alert--success` «PIN actualizado. Las demás sesiones se cerraron.»; campos vacíos; `#pin-banner` oculto; `requiere_cambio=false` en la sesión local | — | Foco en `#pin-msg` |
| Cambio de PIN: PIN inválido | `PIN_INVALIDO` | Error en `#pin-nuevo-error` con el mensaje del catálogo | Corregir el PIN nuevo | Foco en `#pin-nuevo` |
| Cambio de PIN: actual incorrecto | `CREDENCIALES_INVALIDAS` | `#pin-actual-error` «PIN actual incorrecto.» + intentos restantes | Corregir | Foco en `#pin-actual` |
| Cambio de PIN: bloqueado | `CUENTA_BLOQUEADA` | `#pin-msg.alert--error` con el mensaje y la hora de desbloqueo | Esperar | Foco en `#pin-msg` |
| Cambio de PIN: sin credencial | `PIN_NO_CONFIGURADO` | `#pin-msg.alert--error` «Tu PIN aún no ha sido asignado. Contacta a la administración.» | — | Foco en `#pin-msg` |
| Sin permiso | Rol no autorizado en la vista | `.state--forbidden` «No tienes autorización para esta acción.» + enlace «Volver al inicio» | «Volver al inicio» | `role="alert"` |

### 3.4 SCR-04 — Panel administrativo (`admin.html`)

| Estado | Disparador | Qué se muestra | Acción | Foco / anuncio |
|---|---|---|---|---|
| verificación de sesión / carga inicial | Al cargar | Cabecera y secciones con skeletons: 5 filas en `#tbody-lideres`, 8 `.kpi-card.is-loading`, 4 `.skeleton--chart`, 5 filas en `#tbody-admin-reportes`; botones de exportación `disabled` | — | `aria-busy="true"` en `<main>` y en cada región |
| Sesión inválida / expirada | `requerirSesionAdmin` falla | Redirección a `index.html` (o `?sesion=expirada`) | — | — |
| Sin permiso | Rol sin acceso | `.state--forbidden` «No tienes autorización para esta acción.» + «Volver al inicio» (defensa en profundidad; normalmente no se llega) | Volver | `role="alert"` |
| Modo compatibilidad | `modo = compatibilidad` | `#modo-banner`; aprobar sin PIN; «Restablecer PIN» deshabilitado con leyenda; filtros y edición de red/sector deshabilitados u ocultos; `#btn-reportar` visible | — | Banner `role="status"` |
| Líderes: cargando | `listarPerfiles()` en curso | Skeleton de 5 filas; `#badge-pendientes` con «…» | — | Texto sr-only «Cargando líderes…» |
| Líderes: vacío sin filtros | 0 perfiles | Fila de estado «Aún no hay líderes registrados.» | — | `role="status"` |
| Líderes: vacío con filtros | Filtros/búsqueda sin coincidencias | «No hay líderes que coincidan con los filtros.» | «Limpiar filtros» (botón en el estado) | `role="status"` |
| Líderes: error | Fallo de `listarPerfiles()` | «No se pudo cargar la lista de líderes.» + detalle seguro + «Reintentar» | «Reintentar» | `role="alert"`; foco en el botón |
| Líderes: éxito de acción | Editar / aprobar / suspender / restablecer | Toast (mensaje en §5) + recarga de la lista + `#badge-pendientes` actualizado; la fila refleja el nuevo estado | — | Toast `role="status"`; foco en el toast o en la fila actualizada |
| Diálogo: abierto | Clic/Enter en acción | `<dialog>` con foco inicial según §5.11 de `SCREEN_MAP.md`; fondo inerte | — | Foco atrapado; `Escape` cierra salvo envío en curso |
| Diálogo: enviando | Submit del modal | Botón de confirmación `.is-loading` + `disabled`; el modal no se cierra | — | `aria-busy="true"` en el botón |
| Diálogo: error | Error del servidor | `#modal-*-alerta.alert--error` con el mensaje del catálogo; el modal sigue abierto | Corregir o cerrar | Foco en la alerta o en el campo inválido |
| Diálogo: éxito | Respuesta `ok` | Se cierra, toast de éxito, recarga, `ebenezer:datos-actualizados` | — | Foco de vuelta al disparador (o a la sección si la fila ya no existe) |
| Informe: cargando | `listarReportes()` + `listarPerfiles()` en curso | KPIs en `.is-loading`; gráficos con `.skeleton--chart`; tablas con skeleton; exportaciones `disabled` | — | `aria-busy="true"` en `#seccion-kpis`, `#seccion-graficos`, `#seccion-desglose` y `#seccion-detalle` |
| Informe: vacío | Período/filtros sin reportes | KPIs con ceros; gráficos con «Sin datos en el período» (la serie con buckets en cero); «Por líder» y el detalle con «No hay reportes para los filtros seleccionados.»; inactivos con su estado vacío propio | Cambiar período/filtros | Los estados vacíos de tabla usan `role="status"` |
| Informe: error | Fallo de `listarReportes()` o `listarPerfiles()` | `#alert-reportes.alert--error` con el mensaje + «Reintentar»; KPIs y tablas en estado de error (no se muestran datos viejos como si fueran actuales) | «Reintentar» | Foco en la alerta |
| Informe: actualizado | Cambio de filtros | Se recalcula sin toast; `#resumen-periodo-texto` y `#resumen-generado` se actualizan; `aria-busy` durante el cálculo | — | Sin movimiento de foco |
| Filtros de red/sector no disponibles | `!red_sector` | Controles `disabled` con ayuda «Requiere migración 003»; `#aviso-campos` visible | — | — |
| KPIs no disponibles | `disponible.* = false` | Tarjetas `visitantes`, `miembros_nuevos`, `ofrenda` con «No disponible en el esquema actual» | — | Texto visible y en el nombre accesible |
| Detalle: sin resultados de búsqueda | `#buscar-detalle` sin coincidencias | «No hay reportes que coincidan con la búsqueda.»; el contador muestra «0 de N registros» | Limpiar búsqueda | `role="status"` |
| Detalle: cambio de página | Paginación | `#contador-detalle` «Mostrando 26–50 de 108»; se reemplaza el `tbody` | — | Foco en `#tabla-admin-reportes` (`tabindex="-1"`) y anuncio por `#contador-detalle` (`aria-live="polite"`) |
| Exportación: éxito | CSV/Excel/PDF | `#alert-reportes.alert--success` «Informe exportado en CSV.» / «Informe exportado en Excel.»; para PDF, el diálogo de impresión del navegador | — | Anuncio por alerta |
| Exportación: error | Descarga bloqueada | `#alert-reportes.alert--error` «No se pudo descargar el archivo. Intenta de nuevo.» | Reintentar | Foco en la alerta |

### 3.5 SCR-05 — Motor de reportes (`reportes.html`)

| Estado | Disparador | Qué se muestra | Acción | Foco / anuncio |
|---|---|---|---|---|
| Sesión inválida / expirada | `requerirSesionAdmin` falla | Redirección a `index.html` (o `?sesion=expirada`) | — | — |
| Sin permiso | Rol sin acceso | `.state--forbidden` + «Volver al inicio» | Volver | `role="alert"` |
| Carga inicial | `listarReportes()` + `listarPerfiles()` en paralelo | `#reporte-periodo` y `#reporte-generado` con skeleton; `#kpi-grid` con 8 tarjetas `.is-loading`; `#segmentos` con 5; 4 `.skeleton--chart`; tablas con skeleton; exportaciones `disabled`; controles de filtro `disabled` hasta tener el catálogo de perfiles | — | `aria-busy="true"` en `<main>`; texto sr-only «Cargando informe…» |
| Modo compatibilidad | `modo = compatibilidad` | `#modo-banner`; `#aviso-campos` visible; filtros red/sector deshabilitados con leyenda; columnas v3 omitidas; KPIs v3 no disponibles | — | Banner `role="status"` |
| Campos ampliados no disponibles | `!reportes_ampliados` | `#aviso-campos.alert--warning` «Los campos ampliados no están disponibles en el esquema actual.»; columnas v3 omitidas; ofrenda/visitantes/miembros nuevos «No disponible en el esquema actual» | — | `role="status"` |
| Filtros aplicados | Cambio de control / debounce / submit | El informe se recalcula; la URL se actualiza con `history.replaceState`; los chips se reconstruyen | — | Si el submit fue explícito: `#alert-reportes.alert--success` «Informe actualizado.»; el aviso se oculta en el siguiente cambio de filtros |
| Rango personalizado inválido | `desde > hasta`, vacío o > 3660 días | `#desde-error` / `#hasta-error`; `#alert-reportes.alert--error` «Revisa los campos marcados.»; **no** se recalcula ni se actualiza la URL | Corregir fechas | Foco en el primer campo inválido |
| Carga correcta con datos | Informe con al menos un reporte | KPIs con valores y tendencias; gráficos; alertas; tablas; exportaciones habilitadas | — | Los contadores KPI animan una vez (salvo reduced-motion) |
| Informe vacío | 0 reportes para los filtros | KPIs con ceros; serie con buckets en cero; «Asistentes por categoría», «Células por tipo» y «Por segmento» con sus ceros; «Por líder» y detalle con «No hay reportes para los filtros seleccionados.»; «Por célula» con su estado vacío; «Por categoría» y «Por tipo» con ceros (contrato); inactivos con su estado vacío | Cambiar período/filtros o «Limpiar» | `role="status"` en los estados vacíos |
| Error de carga | Fallo de `listarReportes()` / `listarPerfiles()` | `#alert-reportes.alert--error` con el mensaje del catálogo + «Reintentar»; KPIs y tablas en estado de error (no se muestran resultados parciales como completos); exportaciones `disabled` | «Reintentar» | Foco en la alerta |
| Error de una sección | Un gráfico no se puede dibujar (Chart.js ausente o error de render) | `.state--error` compacto dentro de `.chart-wrapper`: «No se pudo cargar la biblioteca de gráficos.»; el resto del informe sigue visible | — | Sin mover foco |
| Alerta de inactividad vacía | `lideres_inactivos = []` | Fila de estado «Sin líderes inactivos en la ventana de 30 días» | — | `role="status"` |
| Detalle paginado | Cambio de página | `#contador-detalle` «Mostrando 26–50 de 108»; se reemplaza el `tbody` | — | Foco en `#tabla-detalle` (`tabindex="-1"`); anuncio por `#contador-detalle` |
| Exportación CSV/Excel | Clic en el botón | Descarga del archivo; `#alert-reportes.alert--success` «Informe exportado en CSV.» / «Informe exportado en Excel.» | — | Anuncio por alerta |
| Exportación PDF | Clic en el botón | Se preparan las imágenes de los gráficos, se fija `document.title` y se abre el diálogo de impresión del navegador; al cerrar se restaura el título | — | El diálogo del navegador gestiona el foco |
| Exportación fallida | Descarga bloqueada o error del generador | `#alert-reportes.alert--error` «No se pudo descargar el archivo. Intenta de nuevo.» | Reintentar | Foco en la alerta |
| URL con parámetros inválidos | `periodo=foo`, fecha inválida, enum desconocido | Se ignoran y se usan los valores por defecto; no se muestra error | — | — |

---

## 4. Estados de componentes

### 4.1 KPIs (`KpiValor`)

Cada KPI es `{actual, anterior, delta, porcentaje, tendencia, disponible}`. El estado visual se deriva de `disponible`, `tendencia` y `porcentaje`:

| Estado | Condición | Valor | Tendencia (texto visible) | Flecha | Color | `aria-label` de la tendencia | Comparativo |
|---|---|---|---|---|---|---|---|
| Cargando | Antes de tener el informe | `.skeleton--number` | `.skeleton--text` | — | — | — | `.skeleton--text` |
| Con datos · sube | `disponible=true`, `delta > 0` | Valor formateado | `+{porcentaje} %` (coma decimal) | ▲ | Verde (`--success-ink`) | «Aumentó {porcentaje} % respecto al período anterior» | «Anterior: {valor}» |
| Con datos · baja | `delta < 0` | Valor | `−{abs(porcentaje)} %` | ▼ | Rojo (`--danger-ink`) | «Disminuyó {abs(porcentaje)} % respecto al período anterior» | «Anterior: {valor}» |
| Con datos · igual | `delta = 0` y `porcentaje = 0` | Valor | «Sin cambios» (o «0 %») | — | Neutro (`--text-muted`) | «Sin cambios respecto al período anterior» | «Anterior: {valor}» |
| Nuevo | `tendencia = 'nuevo'` (`anterior = 0`, `actual > 0`, `porcentaje = null`) | Valor | «nuevo» | ✦ (o sin flecha) | Azul información (`--info-ink`) | «Nuevo en este período: no había datos en el período anterior» | «Anterior: 0» |
| Sin datos en el período | `actual = 0`, `anterior = 0` | `0` (o `0,00` / `Bs 0,00`) | «Sin cambios» | — | Neutro | «Sin cambios respecto al período anterior» | «Anterior: 0» |
| No disponible | `disponible = false` | «No disponible en el esquema actual» (ocupa el lugar del valor) | No se muestra | — | `--text-muted` | El KPI completo se nombra «{Etiqueta}: No disponible en el esquema actual» | No se muestra |
| Error de carga | El informe no se pudo construir | `.kpi-card__value` muestra «—» | No se muestra | — | — | «No se pudo cargar el indicador» | No se muestra; la alerta de error está en `#alert-reportes` |

- **Inversión de color** (`lideres_inactivos`): con `delta > 0` el color es rojo (`--danger-ink`) y con `delta < 0` es verde (`--success-ink`); la flecha, el texto y el `aria-label` no se invierten. Si `tendencia = 'nuevo'` en un KPI invertido, se mantiene el azul informativo y el texto «nuevo».
- **Formato**: `celulas`, `asistentes`, `visitantes`, `miembros_nuevos`, `lideres_activos`, `lideres_inactivos` → entero es-VE (separador de miles `.`); `promedio_asistentes` → 2 decimales con coma; `ofrenda` → `formatearMoneda(kpi.actual, moneda)` con valores en centavos; `porcentaje` → 1 decimal con coma y signo (`+12,5 %`, `−8,3 %`).
- **Segmentos**: mismas reglas (siempre `disponible`); tarjeta compacta con valor, tendencia y comparativo; el `aria-label` de la tendencia es el mismo formato.
- **Animación**: el valor numérico cuenta de 0 al final en 700 ms; el `aria-label` y el texto final están disponibles desde el inicio; con reduced-motion se muestra el valor final sin animación. La animación no se repite en cada recálculo si el valor no cambió.
- **Accesibilidad**: la tarjeta es un `<article>` con `aria-labelledby` al rótulo; el valor no está en región `aria-live`; la tendencia lleva `aria-label` textual; el color nunca es el único indicador (flecha + signo + texto).
- **Loading → datos**: el skeleton se reemplaza en la misma tarjeta (sin cambiar la altura); `aria-busy` pasa a `false`.

### 4.2 Gráficos

| Estado | Qué se muestra |
|---|---|
| Cargando | `.chart-wrapper` con `.skeleton--chart` (altura `--chart-h` / 220 px en móvil); `<details>` oculto; `aria-busy="true"` en `.chart-card` |
| Con datos | Canvas visible con `role="img"` y `aria-label` descriptivo (período + métricas + máximo si aplica); leyenda inferior; `<details class="chart-data">` con la tabla equivalente (siempre disponible) |
| Vacío | El canvas se oculta y `.chart-empty` muestra «Sin datos en el período»; `<details>` se oculta; no se dibuja un gráfico con ceros salvo en la serie temporal (que mantiene sus buckets en cero como serie real) |
| Campo no disponible | El dataset/columna no se crea; no se muestra gráfico vacío por un campo no disponible (p. ej. ofrenda) |
| Error de biblioteca | `.state--error` compacto «No se pudo cargar la biblioteca de gráficos.»; las tablas del informe siguen funcionando |
| Reduced motion | `animation: false`; actualizaciones con `chart.update('none')`; sin transiciones |
| Impresión | Imagen `toDataURL` en `.print-chart-box img` con `alt`; si no hay datos, la caja se oculta (`.print-exclude`) |

### 4.3 Tablas, búsqueda y paginación

| Estado | Tabla | Búsqueda | Paginación |
|---|---|---|---|
| Cargando | Filas `.skeleton--row` con `colspan` real; `aria-busy="true"`; texto sr-only «Cargando…» | Deshabilitada mientras carga | Oculta |
| Vacío | Fila `.table-state` (`role="status"`) con título, texto y acción si existe; `colspan` calculado | Habilitada si la tabla ya cargó (permite limpiar) | Oculta |
| Error | Fila `.table-state` (`role="alert"`) con «No se pudo cargar…» + «Reintentar»; `colspan` calculado | Deshabilitada | Oculta |
| Con datos | Filas reales; hover de fila; estados vacíos no visibles | Operativa; debounce 250 ms; `aria-busy="true"` en la tabla mientras filtra | Visible si hay más de 25 filas; «Anterior»/«Siguiente» deshabilitados en los extremos; página actual con `aria-current="page"` |
| Cambio de página | Se reemplaza el `tbody`; no se recalcula el informe | Se conserva el texto | Contador «Mostrando X–Y de N»; foco al inicio de la tabla |
| Búsqueda sin resultados | Fila vacía «No hay reportes que coincidan con la búsqueda.» (detalle admin) o «No hay líderes que coincidan con los filtros.» | Texto visible; botón para limpiar (en el estado o el botón «Limpiar») | Oculta |
| Seleccionado | Fila nueva/actualizada tras una acción: fondo `--bronze-light` durante 2 s | — | — |
| Éxito de acción | La fila se actualiza (badge de estado, acciones disponibles) y se anuncia por toast | — | Se conserva la página si sigue existiendo; si no, se pasa a la última página válida |

- La búsqueda no filtra en el DOM con `innerHTML`; usa textContent y `normalizarTexto` (sin distinguir mayúsculas ni acentos).
- `#buscar-detalle` (solo admin) filtra el detalle ya calculado; no cambia KPIs ni desgloses; el contador refleja «N de M».

### 4.4 Modales y confirmaciones

| Estado | Comportamiento |
|---|---|
| Cerrado | `<dialog>` sin `open`; `hidden` no es necesario; no es enfocable |
| Abierto | `showModal()`; foco inicial: primer campo (editar, PIN) o «Cancelar» (suspender); `Escape` cierra si no hay envío en curso; clic en backdrop cierra si no hay envío en curso |
| Validación | Errores por campo con `.form-error` + `aria-invalid`; foco en el primer campo inválido |
| Enviando | Botón de confirmación `.is-loading` + `disabled` + `aria-busy="true"`; `Escape` y backdrop no cierran; el botón «Cancelar» queda deshabilitado |
| Error | `#modal-*-alerta.alert--error` con el mensaje del catálogo; el modal sigue abierto; foco en la alerta o en el campo |
| Éxito | `dialog.close()`; toast de éxito; `ebenezer:datos-actualizados`; el foco vuelve al disparador |
| Confirmación destructiva | `.btn--danger` para la acción; foco inicial en «Cancelar»; copy en §4.6 |

### 4.5 Botones, campos y foco

| Elemento | Hover | Focus | Active | Disabled | Loading | Seleccionado |
|---|---|---|---|---|---|---|
| `.btn--primary` | Fondo `--bronze-hover`, texto blanco | Anillo 3 px `--focus-color` (`--focus-color-on-dark` en superficies oscuras), offset 2 px | `scale(.985)` + sombra interior | `--disabled-*`, sin hover | `.is-loading`: spinner, texto oculto, `aria-busy="true"`, `disabled` | — |
| `.btn--outline` / `.btn--ghost` | Fondo indicado en `COMPONENT_SPECS.md` §2.2 | Igual | Igual | Igual | Igual | `.is-active` + `aria-pressed="true"` (p. ej. toggle admin abierto) |
| `.btn--danger` | `--danger-hover` | Igual | Igual | Igual | Igual | — |
| `.form-control` | Borde `--border-strong` | Borde `--bronze` + `--shadow-input-focus` | — | Fondo `--disabled-bg`, texto `--disabled-text` | — | — |
| Campo inválido | — | Anillo rojo suave | — | — | — | `aria-invalid="true"` + `.is-invalid` |
| Fila de tabla | Fondo `--surface-raised` | Botones internos con su anillo | — | — | — | Fila recién actualizada resaltada 2 s |
| Página de paginación | Fondo `--bronze-light` | Anillo | — | `disabled` en extremos | — | `aria-current="page"` + `.is-current` |
| Chip de filtro | — | Anillo en el botón quitar | — | — | — | — |

### 4.6 Confirmaciones (copy exacto y foco inicial)

| Acción | Disparador | Copy | Botón primario | Foco inicial | Estilo |
|---|---|---|---|---|---|
| Suspender líder | Botón «Suspender» de la fila | Título «Suspender líder»; texto «¿Suspender a {nombre}? El líder no podrá ingresar y sus sesiones activas se cerrarán.» | «Suspender» (`.btn--danger`) | «Cancelar» | Peligro |
| Aprobar/Reactivar (compat) | Botón «Aprobar»/«Reactivar» | Título «Aprobar acceso» / «Reactivar acceso»; texto «{nombre} podrá ingresar con su teléfono.» | «Aprobar acceso» / «Reactivar acceso» (`.btn--primary`) | «Cancelar» | Normal |
| Restablecer PIN | Botón «Restablecer PIN» de la fila | Título «Restablecer PIN»; aviso «Se cerrarán todas las sesiones del líder y deberá cambiar el PIN al ingresar.» | «Restablecer PIN» (`.btn--danger`) | `#restablecer-pin` | Sensible |
| Aprobar con PIN (seguro) | Botón «Aprobar»/«Reactivar» | Título «Aprobar líder» / «Reactivar líder»; ayuda «Entrega este PIN al líder por un canal privado. Deberá cambiarlo al ingresar.» | «Aprobar y asignar PIN» / «Reactivar y asignar PIN» (`.btn--primary`) | `#aprobar-pin` | Normal |
| Limpiar filtros del informe | Botón «Limpiar» | No pide confirmación: acción reversible que recalcula | — | — | — |
| Salir | Botón «Salir» | No pide confirmación: cierra la sesión y redirige | — | — | — |

- `window.confirm`/`window.alert` están prohibidos: todas las confirmaciones usan `<dialog>`.
- Las acciones irreversibles del sistema (eliminar perfiles/reportes) no existen; por eso no hay diálogos de borrado.

### 4.7 Doble envío y feedback inmediato

| Formulario | Al pulsar enviar | Prevención |
|---|---|---|
| Login líder / admin | Botón `.is-loading` + `disabled`; `aria-busy="true"`; se ignora un segundo submit | Un flag en memoria + `disabled`; se restaura al recibir respuesta o error |
| Registro | Igual | Igual; si hay error de red, el botón se restaura y los datos se conservan |
| Reporte de célula | Igual; se conserva el formulario | Igual; si `REPORTE_DUPLICADO`, no se reintenta automáticamente |
| Cambio de PIN | Igual | Igual |
| Diálogos admin | Botón de confirmación `.is-loading`; no se cierra el modal hasta la respuesta | Igual |
| Exportaciones | Los botones se deshabilitan mientras se genera el archivo | Se habilitan al terminar (o al error) |
| Filtros / búsqueda | `aria-busy` en la región; debounce de 250 ms cancela temporizadores anteriores | Cancelación de peticiones obsoletas (si aplica) / última respuesta gana |

---

## 5. Toasts (feedback de acciones administrativas)

| Situación | Variante | Título / texto | Duración |
|---|---|---|---|
| Perfil actualizado | `.toast--success` | «Perfil actualizado.» | 5 s |
| Líder aprobado (seguro) | `.toast--success` | «Líder aprobado. Ya puede acceder con su PIN.» | 5 s |
| Acceso aprobado (compat) | `.toast--success` | «Acceso aprobado.» | 5 s |
| Líder reactivado | `.toast--success` | «Líder reactivado. Ya puede acceder con su PIN.» (seguro) / «Acceso reactivado.» (compat) | 5 s |
| Líder suspendido (seguro) | `.toast--success` | «Líder suspendido. Sus sesiones activas se cerraron.» | 5 s |
| Acceso suspendido (compat) | `.toast--success` | «Acceso suspendido.» | 5 s |
| PIN restablecido | `.toast--success` | «PIN restablecido. Las sesiones del líder se cerraron.» | 5 s |
| Exportación CSV / Excel | `.toast--success` (opcional, además de la alerta) | «Informe exportado en CSV.» / «Informe exportado en Excel.» | 5 s |
| Error de escritura | `.toast--error` (además de la alerta del contexto) | Título «No se pudo completar la acción» + texto del catálogo | 8 s |

- El toast no sustituye a la alerta en línea ni a los errores de campo; es un refuerzo. El foco no se mueve al toast salvo que la acción haya cerrado el modal y el disparador ya no exista.
- `aria-live="polite"` en `#toast-region`; cada toast `role="status"`; botón de cierre con `aria-label="Cerrar notificación"`; pausa del temporizador con hover/focus.

---

## 6. Sesión, modo y campos no disponibles

### 6.1 Sesión expirada

- Disparadores: `SESION_INVALIDA` en una RPC; `app_sesion_lider` devuelve error; expiración local (12 h) detectada por `sesionActual()`; `401` de Supabase Auth; `signOut` forzado.
- Efecto: `ebenezer:sesion-expirada` con `detail: {origen: "lider"|"admin"}` → se limpia `sessionStorage` (claves de sesión), se muestra el aviso y se redirige a `index.html?sesion=expirada`.
- En `index.html`: `#auth-msg.alert--info` «Tu sesión expiró. Inicia sesión nuevamente.» (`role="alert"`, foco en la alerta); el parámetro se elimina de la URL con `history.replaceState`.
- No se muestra el mensaje «sesión expirada» en una pantalla que ya redirigió; el usuario nunca queda en un panel vacío sin explicación.

### 6.2 Modo compatibilidad y campos no disponibles

| Situación | Comportamiento visible |
|---|---|
| Modo compatibilidad | Banner permanente con el texto literal del blueprint en todas las pantallas; `#mode-pill` «Modo compatibilidad»; nunca se afirma que el acceso sea seguro; el login admin usa «Clave de administración»; no hay campos de PIN |
| Detección de modo fallida | `.mode-banner--error` + «Reintentar»; formularios y acciones dependientes del modo deshabilitados; no se asume compatibilidad |
| Sin migración 003 | Filtros de red/sector deshabilitados con «Requiere migración 003»; campos v3 no renderizados; KPIs/columnas v3 con «No disponible en el esquema actual» u omitidas; `#aviso-campos` visible en admin/reportes; edición de red/sector/anfitrión oculta; «Restablecer PIN» deshabilitado con su leyenda |
| Migración 002 aplicada pero sin 003 | Igual que «Sin migración 003»: el modo es seguro pero `reportes_ampliados=false` y `red_sector=false` |
| Botón o campo no disponible | `disabled` + `.form-help` o `.inline-msg` con el motivo; `aria-describedby`; nunca un botón mudo |

### 6.3 Diferencia entre «vacío», «error» y «sin permiso»

| Estado | Título | Texto | Icono | Rol | Acción |
|---|---|---|---|---|---|
| Vacío (líder) | «Aún no has enviado reportes» | «Cuando envíes tu primer reporte aparecerá aquí.» | Hoja/bandeja | `status` | «Redactar mi primer reporte» |
| Vacío (búsqueda) | «No hay reportes que coincidan con la búsqueda.» | «Prueba con otras palabras o limpia la búsqueda.» | Lupa | `status` | «Limpiar búsqueda» |
| Vacío (líderes) | «No hay líderes que coincidan con los filtros.» | «Ajusta la búsqueda o los filtros.» | Filtro | `status` | «Limpiar filtros» |
| Vacío (informe) | «No hay reportes para los filtros seleccionados.» | «Prueba con otro período o limpia los filtros.» | Bandeja | `status` | «Limpiar filtros» |
| Vacío (inactivos) | «Sin líderes inactivos en la ventana de 30 días» | — | Escudo/check | `status` | — |
| Error de carga | «No se pudo cargar {la lista / el historial / el informe}» | Mensaje del catálogo (`ERROR_RED`, etc.) | Triángulo | `alert` | «Reintentar» |
| Sin permiso | «No tienes autorización para esta acción.» | «Tu cuenta no tiene acceso a esta sección.» | Candado | `alert` | «Volver al inicio» |

---

## 7. Referencias cruzadas

- Componentes y clases: `COMPONENT_SPECS.md` §4 (alertas), §6 (KPIs), §8 (tablas), §9 (modales), §11 (skeletons), §12 (estados), §13 (gráficos), §16 (toasts).
- IDs y flujos por pantalla: `SCREEN_MAP.md` §2–§6.
- Contrato de errores y validaciones: `API_CONTRACT.yaml → errors`, `validation`; eventos `ui_events`.
- Tokens de color de estados: `BRAND_TOKENS.json → color.semantic`, `color.badges`.

---

## Observaciones para Planificador

1. **Mensaje de `CREDENCIALES_INVALIDAS` en el cambio de PIN**: el contrato define el mensaje «Teléfono o PIN incorrectos.» para el login, pero `app_cambiar_pin` devuelve el mismo código cuando el PIN actual es incorrecto. La UI usa el mensaje contextual «PIN actual incorrecto.» (más «Intentos restantes: N.») bajo `#pin-actual`. No se cambia el código ni el flujo; se solicita confirmar que el Planificador acepta ese texto contextual o fije uno único en el contrato.
2. **Parámetro `sesion=expirada`**: se usa para transportar el aviso de sesión expirada tras la redirección (`index.html?sesion=expirada`), con validación por `URLSearchParams` y limpieza posterior. Es una convención de UI no fijada en el Handoff 1; se pide confirmación o mecanismo alternativo antes de implementar.
3. **Estado vacío de «Por categoría» y «Por tipo»**: el contrato (§7.5) indica que las categorías/tipos sin datos aparecen con ceros, por lo que esas dos tablas no muestran estado vacío mientras exista informe; el estado vacío general se aplica a «Por líder», «Por célula» y «Detalle». Se documenta para evitar contradicciones en la implementación.
4. **Toasts**: se usan para el resultado de acciones administrativas y exportaciones; los errores siempre tienen además su alerta en línea. Si el Planificador prefiere prescindir de toasts, las alertas en línea cubren todos los casos sin cambiar el contrato.
