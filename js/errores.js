/* ============================================================================
 * js/errores.js — EbenezerErrores · Catálogo de errores y mapeo seguro
 * ----------------------------------------------------------------------------
 * Módulo puro (sin DOM). Expone window.EbenezerErrores y module.exports.
 * Los códigos y mensajes son los del contrato (API_CONTRACT.yaml → errors).
 * Nunca se devuelve ni se muestra error.message de PostgREST/Postgres/GoTrue.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  root.EbenezerErrores = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var MENSAJES = Object.freeze({
    CREDENCIALES_INVALIDAS: 'Teléfono o PIN incorrectos.',
    CUENTA_BLOQUEADA: 'Demasiados intentos. Intenta de nuevo en unos minutos.',
    PENDIENTE_APROBACION: 'Tu solicitud aún está pendiente de aprobación por la administración.',
    CUENTA_SUSPENDIDA: 'Tu cuenta está suspendida. Contacta a la administración.',
    CUENTA_NO_ACTIVA: 'Tu cuenta no está activa.',
    PIN_NO_CONFIGURADO: 'Tu PIN aún no ha sido asignado. Contacta a la administración.',
    PIN_INVALIDO: 'El PIN debe tener entre 4 y 8 dígitos, sin secuencias ni dígitos repetidos.',
    SESION_INVALIDA: 'Tu sesión expiró. Inicia sesión nuevamente.',
    NO_AUTORIZADO: 'No tienes autorización para esta acción.',
    NO_PERMITIDO: 'Esta acción no está permitida.',
    NO_ENCONTRADO: 'El perfil ya no existe.',
    VALIDACION: 'Revisa los campos marcados.',
    TELEFONO_REGISTRADO: 'Este número de teléfono ya tiene una solicitud o cuenta registrada.',
    REPORTE_DUPLICADO: 'Ya enviaste un reporte para esa fecha.',
    CAMPO_NO_DISPONIBLE: 'Los campos ampliados no están disponibles en el esquema actual.',
    DEMASIADAS_SOLICITUDES: 'Demasiadas solicitudes en poco tiempo. Intenta más tarde.',
    ULTIMO_ADMIN: 'No se puede desactivar al último administrador activo.',
    SIN_PERFIL_ADMIN: 'Esta cuenta no tiene acceso al panel administrativo.',
    AUTH_INVALIDA: 'Correo electrónico o contraseña incorrectos.',
    CONFIG_INCOMPLETA: 'La aplicación no está configurada. Ejecuta la instalación.',
    RPC_NO_DISPONIBLE: 'Operación no disponible en el modo actual.',
    ERROR_RED: 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.',
    ERROR_DESCONOCIDO: 'Ocurrió un error inesperado. Intenta de nuevo.'
  });

  // Mensajes contextuales del contrato (errors.*.mensajes_contextuales).
  var MENSAJES_CONTEXTUALES = Object.freeze({
    cambiar_pin: {
      CREDENCIALES_INVALIDAS: 'PIN actual incorrecto.'
    }
  });

  // Mapeo de códigos de transporte (PostgREST / GoTrue / red) → código estable.
  var MAPEO_POSTGREST = {
    '42501': 'NO_AUTORIZADO',
    'EB001': 'ULTIMO_ADMIN',
    'PGRST202': 'RPC_NO_DISPONIBLE',
    '42883': 'RPC_NO_DISPONIBLE',
    'PGRST301': 'SESION_INVALIDA',
    'PGRST303': 'SESION_INVALIDA'
  };

  var MAPEO_GOTRUE = {
    invalid_credentials: 'AUTH_INVALIDA',
    invalid_grant: 'AUTH_INVALIDA',
    email_not_confirmed: 'AUTH_INVALIDA',
    user_not_found: 'AUTH_INVALIDA',
    over_request_rate_limit: 'DEMASIADAS_SOLICITUDES',
    weak_password: 'VALIDACION',
    email_exists: 'TELEFONO_REGISTRADO',
    user_already_exists: 'TELEFONO_REGISTRADO'
  };

  function esCodigo(codigo) {
    return typeof codigo === 'string' && Object.prototype.hasOwnProperty.call(MENSAJES, codigo);
  }

  function mensajeDe(codigo, porDefecto) {
    if (esCodigo(codigo)) { return MENSAJES[codigo]; }
    if (typeof porDefecto === 'string' && porDefecto !== '') { return porDefecto; }
    return MENSAJES.ERROR_DESCONOCIDO;
  }

  function esErrorDeRed(error) {
    if (!error) { return false; }
    if (error.name === 'AuthRetryableFetchError') { return true; }
    var texto = String(error.message || '');
    return /failed to fetch|networkerror|network request failed|fetch failed|load failed|err_internet_disconnected|err_name_not_resolved/i.test(texto);
  }

  /**
   * Traduce un error de transporte a { codigo, mensaje, campos? }.
   * @param {*} error Error de supabase-js/PostgREST/GoTrue, un código estable o un objeto {codigo}.
   * @param {string} [contexto] 'login_lider' | 'cambiar_pin' | 'app_capacidades' | ...
   */
  function mapearError(error, contexto) {
    var codigo = 'ERROR_DESCONOCIDO';
    var campos;

    if (!error) {
      codigo = 'ERROR_DESCONOCIDO';
    } else if (typeof error === 'string') {
      codigo = esCodigo(error) ? error : (esErrorDeRed({ message: error }) ? 'ERROR_RED' : 'ERROR_DESCONOCIDO');
    } else if (typeof error === 'object') {
      var codigoEntrada = error.codigo || error.code;
      if (typeof codigoEntrada === 'string' && esCodigo(codigoEntrada)) {
        codigo = codigoEntrada;
      } else if (typeof codigoEntrada === 'string' && MAPEO_POSTGREST[codigoEntrada]) {
        codigo = MAPEO_POSTGREST[codigoEntrada];
      } else if (typeof codigoEntrada === 'string' && MAPEO_GOTRUE[codigoEntrada]) {
        codigo = MAPEO_GOTRUE[codigoEntrada];
      } else if (esErrorDeRed(error)) {
        codigo = 'ERROR_RED';
      } else if (error.status === 401) {
        codigo = contexto === 'login_admin' ? 'AUTH_INVALIDA' : 'SESION_INVALIDA';
      } else if (error.status === 403) {
        codigo = 'NO_AUTORIZADO';
      } else if (error.name === 'AuthApiError' || error.name === 'AuthError') {
        codigo = 'AUTH_INVALIDA';
      }
      if (error.campos && typeof error.campos === 'object') { campos = error.campos; }
    }

    var mensaje = MENSAJES[codigo] || MENSAJES.ERROR_DESCONOCIDO;
    if (contexto && MENSAJES_CONTEXTUALES[contexto] && MENSAJES_CONTEXTUALES[contexto][codigo]) {
      mensaje = MENSAJES_CONTEXTUALES[contexto][codigo];
    }
    var salida = { codigo: codigo, mensaje: mensaje };
    if (campos) { salida.campos = campos; }
    return salida;
  }

  return {
    MENSAJES: MENSAJES,
    MENSAJES_CONTEXTUALES: MENSAJES_CONTEXTUALES,
    mensajeDe: mensajeDe,
    mapearError: mapearError,
    esCodigo: esCodigo
  };
});
