'use strict';
// Pruebas unitarias de js/errores.js (EbenezerErrores) — sin red, sin DOM.
const test = require('node:test');
const assert = require('node:assert/strict');
const Errores = require('../js/errores.js');

const CODIGOS_CONTRATO = [
  'CREDENCIALES_INVALIDAS', 'CUENTA_BLOQUEADA', 'PENDIENTE_APROBACION', 'CUENTA_SUSPENDIDA', 'CUENTA_NO_ACTIVA',
  'PIN_NO_CONFIGURADO', 'PIN_INVALIDO', 'SESION_INVALIDA', 'NO_AUTORIZADO', 'NO_PERMITIDO', 'NO_ENCONTRADO',
  'VALIDACION', 'TELEFONO_REGISTRADO', 'REPORTE_DUPLICADO', 'CAMPO_NO_DISPONIBLE', 'DEMASIADAS_SOLICITUDES',
  'ULTIMO_ADMIN', 'SIN_PERFIL_ADMIN', 'AUTH_INVALIDA', 'CONFIG_INCOMPLETA', 'RPC_NO_DISPONIBLE', 'ERROR_RED', 'ERROR_DESCONOCIDO'
];

test('MENSAJES contiene todos los códigos del contrato con su texto exacto', () => {
  CODIGOS_CONTRATO.forEach(codigo => {
    assert.equal(Errores.esCodigo(codigo), true, codigo);
    assert.equal(typeof Errores.MENSAJES[codigo], 'string');
    assert.ok(Errores.MENSAJES[codigo].length > 0);
  });
  assert.equal(Errores.esCodigo('INVENTADO'), false);
  assert.equal(Errores.esCodigo(null), false);
  assert.equal(Errores.mensajeDe('CREDENCIALES_INVALIDAS'), 'Teléfono o PIN incorrectos.');
  assert.equal(Errores.mensajeDe('REPORTE_DUPLICADO'), 'Ya enviaste un reporte para esa fecha.');
  assert.equal(Errores.mensajeDe('SESION_INVALIDA'), 'Tu sesión expiró. Inicia sesión nuevamente.');
  assert.equal(Errores.mensajeDe('ULTIMO_ADMIN'), 'No se puede desactivar al último administrador activo.');
  assert.equal(Errores.mensajeDe('VALIDACION'), 'Revisa los campos marcados.');
  assert.equal(Errores.mensajeDe('ERROR_RED'), 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.');
});

test('mensajeDe nunca devuelve el mensaje crudo ni códigos desconocidos', () => {
  assert.equal(Errores.mensajeDe('NO_EXISTE'), Errores.MENSAJES.ERROR_DESCONOCIDO);
  assert.equal(Errores.mensajeDe('NO_EXISTE', 'Texto propio de UI'), 'Texto propio de UI');
  assert.equal(Errores.mensajeDe(null, ''), Errores.MENSAJES.ERROR_DESCONOCIDO);
  assert.equal(Errores.mensajeDe('relation "perfiles" does not exist'), Errores.MENSAJES.ERROR_DESCONOCIDO);
});

test('mapearError: códigos PostgREST (42501, EB001, PGRST202/42883)', () => {
  assert.deepEqual(Errores.mapearError({ code: '42501', message: 'permission denied for table perfiles' }), { codigo: 'NO_AUTORIZADO', mensaje: 'No tienes autorización para esta acción.' });
  assert.deepEqual(Errores.mapearError({ code: 'EB001', message: 'ULTIMO_ADMIN', detail: 'No se puede...' }), { codigo: 'ULTIMO_ADMIN', mensaje: 'No se puede desactivar al último administrador activo.' });
  assert.equal(Errores.mapearError({ code: 'PGRST202', message: 'Could not find the function public.app_capacidades' }).codigo, 'RPC_NO_DISPONIBLE');
  assert.equal(Errores.mapearError({ code: '42883', message: 'function app_capacidades() does not exist' }).codigo, 'RPC_NO_DISPONIBLE');
});

test('mapearError: GoTrue, red, 401/403 y errores desconocidos', () => {
  assert.equal(Errores.mapearError({ code: 'invalid_credentials', message: 'Invalid login credentials', status: 400 }).codigo, 'AUTH_INVALIDA');
  assert.equal(Errores.mapearError({ code: 'email_not_confirmed', message: 'Email not confirmed' }).codigo, 'AUTH_INVALIDA');
  assert.equal(Errores.mapearError({ code: 'invalid_grant', message: 'Invalid grant' }).codigo, 'AUTH_INVALIDA');
  assert.equal(Errores.mapearError({ code: 'over_request_rate_limit', message: 'Rate limit' }).codigo, 'DEMASIADAS_SOLICITUDES');
  assert.equal(Errores.mapearError(new TypeError('Failed to fetch')).codigo, 'ERROR_RED');
  assert.equal(Errores.mapearError({ name: 'AuthRetryableFetchError', message: 'Failed to fetch' }).codigo, 'ERROR_RED');
  assert.equal(Errores.mapearError({ message: 'NetworkError when attempting to fetch resource.' }).codigo, 'ERROR_RED');
  assert.equal(Errores.mapearError({ status: 401, message: 'JWT expired' }).codigo, 'SESION_INVALIDA');
  assert.equal(Errores.mapearError({ status: 401, message: 'Invalid login credentials' }, 'login_admin').codigo, 'AUTH_INVALIDA');
  assert.equal(Errores.mapearError({ status: 403, message: 'forbidden' }).codigo, 'NO_AUTORIZADO');
  assert.equal(Errores.mapearError({ message: 'algo raro' }).codigo, 'ERROR_DESCONOCIDO');
  assert.equal(Errores.mapearError(null).codigo, 'ERROR_DESCONOCIDO');
});

test('mapearError nunca expone error.message ni detalles internos', () => {
  const crudo = 'duplicate key value violates unique constraint "perfiles_telefono_uidx" DETAIL: Key (telefono)=(04121234567) already exists.';
  const salida = Errores.mapearError({ code: '23505', message: crudo });
  assert.equal(salida.codigo, 'ERROR_DESCONOCIDO');
  assert.equal(salida.mensaje, Errores.MENSAJES.ERROR_DESCONOCIDO);
  assert.ok(!JSON.stringify(salida).includes('perfiles_telefono_uidx'));
  assert.ok(!JSON.stringify(salida).includes('04121234567'));
  const salida2 = Errores.mapearError({ code: '42501', message: crudo });
  assert.ok(!JSON.stringify(salida2).includes('perfiles_telefono_uidx'));
});

test('mapearError acepta códigos estables, objetos {codigo} y conserva campos', () => {
  assert.deepEqual(Errores.mapearError('CUENTA_BLOQUEADA'), { codigo: 'CUENTA_BLOQUEADA', mensaje: 'Demasiados intentos. Intenta de nuevo en unos minutos.' });
  assert.equal(Errores.mapearError({ codigo: 'NO_PERMITIDO' }).codigo, 'NO_PERMITIDO');
  const conCampos = Errores.mapearError({ codigo: 'VALIDACION', campos: { ubicacion: 'La ubicación es obligatoria.' } });
  assert.equal(conCampos.codigo, 'VALIDACION');
  assert.equal(conCampos.campos.ubicacion, 'La ubicación es obligatoria.');
  assert.equal(Errores.mapearError('texto cualquiera').codigo, 'ERROR_DESCONOCIDO');
});

test('mensaje contextual de cambio de PIN (CREDENCIALES_INVALIDAS)', () => {
  assert.equal(Errores.MENSAJES.CREDENCIALES_INVALIDAS, 'Teléfono o PIN incorrectos.', 'el catálogo general no cambia');
  assert.deepEqual(Errores.mapearError({ codigo: 'CREDENCIALES_INVALIDAS' }, 'cambiar_pin'), { codigo: 'CREDENCIALES_INVALIDAS', mensaje: 'PIN actual incorrecto.' });
  assert.equal(Errores.mapearError({ codigo: 'CREDENCIALES_INVALIDAS' }, 'login_lider').mensaje, 'Teléfono o PIN incorrectos.');
});
