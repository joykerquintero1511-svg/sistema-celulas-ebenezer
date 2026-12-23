/* ============================================================================
 * js/api-php.js — EbenezerAPI para el backend PHP + MySQL (modo hosting)
 * ----------------------------------------------------------------------------
 * Se carga DESPUÉS de js/api.js en las 5 páginas y solo toma el control si
 * window.EBENEZER_CONFIG.BACKEND === 'php'. En modo Supabase (BACKEND ausente)
 * retorna sin tocar window.EbenezerAPI ni emitir nada.
 *
 * Interfaz intercambiable con js/api.js:
 *   - Mismos métodos, CLAVES, eventos (bus interno + CustomEvent) y utilidades.
 *   - Las peticiones van a EBENEZER_CONFIG.API_BASE (por defecto api/index.php)
 *     con la cookie de sesión PHP (credentials: same-origin) y el token CSRF
 *     en la cabecera X-CSRF-Token (nunca en cookies legibles por JS).
 *   - Ante un 403 NO_AUTORIZADO en POST refresca capacidades (nuevo token) y
 *     reintenta una sola vez.
 *   - Marca EbenezerAPI.__backend = 'php' (solo informativo para pruebas).
 * ========================================================================== */
(function (root) {
  'use strict';
  if (!root.EBENEZER_CONFIG || root.EBENEZER_CONFIG.BACKEND !== 'php') { return; }

  var global = root;
  var CLAVES = Object.freeze({
    MODO: 'ebenezer_modo',
    SESION_LIDER: 'ebenezer_sesion_lider',
    COMPAT_LIDER: 'ebenezer_compat_lider',
    COMPAT_ADMIN: 'ebenezer_compat_admin',
    PHP_LIDER: 'ebenezer_php_lider',
    PHP_ADMIN: 'ebenezer_php_admin',
    PHP_CSRF: 'ebenezer_php_csrf'
  });
  var CACHE_MODO_MS = 5 * 60 * 1000;
  var ROLES_ADMIN = ['admin', 'lider_red'];
  var ROLES = ['admin', 'lider_red', 'lider_celula'];
  var CAMPOS_EDITABLES = ['nombre_completo', 'telefono', 'nombre_celula', 'categoria_predeterminada', 'rol', 'red', 'sector', 'anfitrion'];
  var CATEGORIAS = ['Adultos', 'Jóvenes', 'Niños'];

  var modoMemoria = null;
  var capacidadesMemoria; // undefined = no resuelto
  var perfilAdminMemoria = null;
  var csrfMemoria = '';
  var oyentes = {};

  /* ------------------------------------------------------------------ *
   *  Utilidades internas
   * ------------------------------------------------------------------ */

  function errores() {
    return global.EbenezerErrores || {
      MENSAJES: { ERROR_DESCONOCIDO: 'Ocurrió un error inesperado. Intenta de nuevo.', ERROR_RED: 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.' },
      mensajeDe: function (c, d) { return d || 'Ocurrió un error inesperado. Intenta de nuevo.'; },
      mapearError: function () { return { codigo: 'ERROR_DESCONOCIDO', mensaje: 'Ocurrió un error inesperado. Intenta de nuevo.' }; }
    };
  }

  function config() { return global.EBENEZER_CONFIG || {}; }

  function esRolAdmin(rol) { return ROLES_ADMIN.indexOf(rol) >= 0; }

  function normalizarTelefono(telefono) {
    return String(telefono === null || telefono === undefined ? '' : telefono).replace(/[\s\-().]/g, '');
  }

  function telefonoValido(telefono) {
    return /^\+?[0-9]{7,15}$/.test(normalizarTelefono(telefono));
  }

  function ahoraMs() { return Date.now(); }

  function leerJSON(clave) {
    try {
      var texto = global.sessionStorage.getItem(clave);
      return texto ? JSON.parse(texto) : null;
    } catch (error) { return null; }
  }

  function guardarJSON(clave, valor) {
    try { global.sessionStorage.setItem(clave, JSON.stringify(valor)); return true; } catch (error) { return false; }
  }

  function leerTexto(clave) {
    try { return global.sessionStorage.getItem(clave); } catch (error) { return null; }
  }

  function guardarTexto(clave, valor) {
    try { global.sessionStorage.setItem(clave, valor); return true; } catch (error) { return false; }
  }

  function borrarClave(clave) {
    try { global.sessionStorage.removeItem(clave); } catch (error) { /* sin almacenamiento */ }
  }

  function falloValidacion(campos) {
    return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: campos };
  }

  /* ------------------------------------------------------------------ *
   *  Eventos (mismo bus interno + CustomEvent que js/api.js)
   * ------------------------------------------------------------------ */

  function on(evento, manejador) {
    if (typeof manejador !== 'function') { return false; }
    if (!oyentes[evento]) { oyentes[evento] = []; }
    oyentes[evento].push(manejador);
    return true;
  }

  function emitir(evento, detalle) {
    (oyentes[evento] || []).slice().forEach(function (fn) {
      try { fn(detalle); } catch (error) { /* un oyente no debe romper la API */ }
    });
    if (typeof global.dispatchEvent === 'function' && typeof global.CustomEvent === 'function') {
      try { global.dispatchEvent(new global.CustomEvent(evento, { detail: detalle })); } catch (error) { /* sin DOM */ }
    }
  }

  function notificarSesionExpirada(origen) {
    emitir('ebenezer:sesion-expirada', { origen: origen });
  }

  /* ------------------------------------------------------------------ *
   *  Pistas de sesión de esta pestaña (sin secretos) y CSRF
   * ------------------------------------------------------------------ */

  function clavePista(tipo) { return tipo === 'lider' ? CLAVES.PHP_LIDER : CLAVES.PHP_ADMIN; }

  function marcarPista(tipo, activa) {
    if (tipo !== 'lider' && tipo !== 'admin') { return; }
    if (activa) { guardarTexto(clavePista(tipo), '1'); } else { borrarClave(clavePista(tipo)); }
  }

  function haySesionGuardada(tipo) {
    if (tipo === 'lider') { return leerTexto(CLAVES.PHP_LIDER) !== null; }
    if (tipo === 'admin') { return leerTexto(CLAVES.PHP_ADMIN) !== null; }
    return haySesionGuardada('lider') || haySesionGuardada('admin');
  }

  function csrfGuardar(token) {
    if (typeof token !== 'string' || token === '') { return; }
    csrfMemoria = token;
    guardarTexto(CLAVES.PHP_CSRF, token);
  }

  function csrfLeer() {
    if (csrfMemoria) { return csrfMemoria; }
    var guardado = leerTexto(CLAVES.PHP_CSRF);
    return typeof guardado === 'string' ? guardado : '';
  }

  function csrfOlvidar() {
    csrfMemoria = '';
    borrarClave(CLAVES.PHP_CSRF);
  }

  /* ------------------------------------------------------------------ *
   *  Transporte HTTP
   * ------------------------------------------------------------------ */

  function urlAccion(accion, parametros) {
    var base = config().API_BASE || 'api/index.php';
    var url = base + '?accion=' + encodeURIComponent(accion);
    if (parametros && typeof parametros === 'object') {
      Object.keys(parametros).forEach(function (clave) {
        var valor = parametros[clave];
        if (valor === null || valor === undefined || valor === '') { return; }
        url += '&' + encodeURIComponent(clave) + '=' + encodeURIComponent(String(valor));
      });
    }
    return url;
  }

  /**
   * Realiza una petición a la API PHP.
   * Devuelve {red:true} si fetch falla, la respuesta no es JSON o el cuerpo no es un objeto.
   */
  async function peticion(accion, opciones) {
    var op = opciones || {};
    var metodo = op.metodo === 'POST' ? 'POST' : 'GET';
    var headers = { 'Accept': 'application/json' };
    var init = { method: metodo, credentials: 'same-origin', cache: 'no-store', headers: headers };
    if (metodo === 'POST') {
      headers['Content-Type'] = 'application/json';
      var token = csrfLeer();
      if (token) { headers['X-CSRF-Token'] = token; }
      init.body = JSON.stringify(op.cuerpo || {});
    }
    var respuesta;
    try {
      respuesta = await global.fetch(urlAccion(accion, op.parametros), init);
    } catch (error) {
      return { red: true, status: 0, data: null };
    }
    var data = null;
    try {
      data = await respuesta.json();
    } catch (error) {
      return { red: true, status: respuesta.status, data: null };
    }
    if (!data || typeof data !== 'object' || Array.isArray(data)) {
      return { red: true, status: respuesta.status, data: null };
    }
    if (typeof data.csrf_token === 'string' && data.csrf_token !== '') {
      csrfGuardar(data.csrf_token);
    }
    return { red: false, status: respuesta.status, data: data };
  }

  /** POST con reintento único tras refrescar el token CSRF si llega NO_AUTORIZADO. */
  async function peticionPost(accion, cuerpo) {
    var r = await peticion(accion, { metodo: 'POST', cuerpo: cuerpo || {} });
    if (!r.red && r.data && r.data.error === 'NO_AUTORIZADO') {
      var cap = await peticion('capacidades', { metodo: 'GET' });
      if (!cap.red && cap.data && cap.data.ok === true && typeof cap.data.csrf_token === 'string') {
        csrfGuardar(cap.data.csrf_token);
        r = await peticion(accion, { metodo: 'POST', cuerpo: cuerpo || {} });
      }
    }
    return r;
  }

  /**
   * Traduce la respuesta HTTP a la forma que esperan los controladores.
   * Éxito → el objeto del servidor tal cual ({ok:true, ...}).
   * Error → {ok:false, error, mensaje, campos?, intentos_restantes?, bloqueado_hasta?}.
   * El mensaje del servidor se conserva solo si es contextual (distinto del catálogo).
   */
  function resultado(r, contexto) {
    if (!r || r.red) {
      return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') };
    }
    var data = r.data || {};
    if (data.ok === true) { return data; }
    var codigo = (typeof data.error === 'string' && data.error !== '') ? data.error : 'ERROR_DESCONOCIDO';
    var m = errores().mapearError({ codigo: codigo }, contexto);
    var mensaje = m.mensaje;
    var base = errores().mensajeDe(codigo);
    if (typeof data.mensaje === 'string' && data.mensaje !== '' && data.mensaje !== base) {
      mensaje = data.mensaje;
    }
    var salida = { ok: false, error: codigo, mensaje: mensaje };
    if (data.campos && typeof data.campos === 'object') { salida.campos = data.campos; }
    if (data.intentos_restantes !== undefined) { salida.intentos_restantes = data.intentos_restantes; }
    if (data.bloqueado_hasta !== undefined) { salida.bloqueado_hasta = data.bloqueado_hasta; }
    return salida;
  }

  function errorRed() {
    return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') };
  }

  /* ------------------------------------------------------------------ *
   *  Detección de modo y capacidades
   * ------------------------------------------------------------------ */

  function normalizarCapacidades(bruto) {
    var cfg = config();
    var inicio = bruto && bruto.inicio_semana === 'domingo' ? 'domingo' : (bruto && bruto.inicio_semana === 'lunes' ? 'lunes' : (cfg.INICIO_SEMANA === 'domingo' ? 'domingo' : 'lunes'));
    return {
      modo: 'seguro',
      schema_version: Number(bruto && bruto.schema_version) || 2,
      moneda: (bruto && typeof bruto.moneda === 'string' && bruto.moneda) || cfg.MONEDA || 'Bs',
      inicio_semana: inicio,
      instalado: !!(bruto && bruto.instalado === true),
      reportes_ampliados: !!(bruto && bruto.reportes_ampliados === true),
      red_sector: !!(bruto && bruto.red_sector === true)
    };
  }

  function leerCacheModo() {
    var cache = leerJSON(CLAVES.MODO);
    if (!cache || typeof cache.ts !== 'number') { return null; }
    if ((ahoraMs() - cache.ts) > CACHE_MODO_MS) { return null; }
    if (cache.modo !== 'seguro') { return null; }
    return cache;
  }

  function guardarCacheModo(modo, capacidades) {
    guardarJSON(CLAVES.MODO, { modo: modo, capacidades: capacidades, ts: ahoraMs() });
  }

  function getModo() {
    if (modoMemoria) { return modoMemoria; }
    var cache = leerCacheModo();
    if (cache) {
      modoMemoria = cache.modo;
      capacidadesMemoria = cache.capacidades === undefined ? null : cache.capacidades;
      return modoMemoria;
    }
    return null;
  }

  function getCapacidades() {
    if (capacidadesMemoria !== undefined) { return capacidadesMemoria; }
    var cache = leerCacheModo();
    if (cache) { capacidadesMemoria = cache.capacidades === undefined ? null : cache.capacidades; return capacidadesMemoria; }
    return null;
  }

  async function detectarModo(opciones) {
    var forzar = !!(opciones && opciones.forzar);
    if (forzar) {
      modoMemoria = null;
      capacidadesMemoria = undefined;
      borrarClave(CLAVES.MODO);
    } else {
      var enMemoria = getModo();
      if (enMemoria) { return { modo: enMemoria, capacidades: enMemoria === 'seguro' ? getCapacidades() : null }; }
    }
    var r = await peticion('capacidades', { metodo: 'GET' });
    var salida;
    if (r.red) {
      salida = { modo: 'error', capacidades: null, error: { codigo: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') } };
    } else {
      var data = r.data || {};
      if (r.status === 200 && data.ok === true && data.modo === 'seguro') {
        var capacidades = normalizarCapacidades(data);
        modoMemoria = 'seguro';
        capacidadesMemoria = capacidades;
        guardarCacheModo('seguro', capacidades);
        salida = { modo: 'seguro', capacidades: capacidades };
      } else {
        var codigo = (typeof data.error === 'string' && data.error !== '') ? data.error : 'ERROR_DESCONOCIDO';
        var mensaje = (typeof data.mensaje === 'string' && data.mensaje !== '') ? data.mensaje : errores().mensajeDe(codigo);
        salida = { modo: 'error', capacidades: null, error: { codigo: codigo, mensaje: mensaje } };
      }
    }
    emitir('ebenezer:modo-detectado', { modo: salida.modo, capacidades: salida.capacidades });
    return salida;
  }

  async function asegurarModo() {
    var modo = getModo();
    if (modo) { return modo; }
    var res = await detectarModo();
    return res.modo;
  }

  /* ------------------------------------------------------------------ *
   *  Autenticación
   * ------------------------------------------------------------------ */

  async function loginLider(telefono, pin) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    var tel = normalizarTelefono(telefono);
    var textoPin = pin === null || pin === undefined ? '' : String(pin);
    var campos = {};
    if (!telefonoValido(tel)) { campos.telefono = 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).'; }
    if (!/^[0-9]{4,8}$/.test(textoPin)) { campos.pin = 'El PIN debe tener entre 4 y 8 dígitos.'; }
    if (Object.keys(campos).length > 0) { return falloValidacion(campos); }

    var r = await peticionPost('login_lider', { telefono: tel, pin: textoPin });
    if (!r.red && r.data && r.data.ok === true) {
      marcarPista('lider', true);
      if (r.data.requiere_cambio === true && r.data.perfil) {
        emitir('ebenezer:pin-requiere-cambio', { perfil_id: r.data.perfil.id });
      }
      return {
        ok: true,
        perfil: r.data.perfil,
        requiere_cambio: r.data.requiere_cambio === true,
        expira_en: r.data.expira_en
      };
    }
    return resultado(r);
  }

  async function loginAdmin(credenciales) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    var cred = credenciales || {};
    var email = String(cred.email === null || cred.email === undefined ? '' : cred.email).trim();
    var password = String(cred.password === null || cred.password === undefined ? '' : cred.password);
    var campos = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { campos['admin-email'] = 'Ingresa un correo electrónico válido.'; }
    if (password === '') { campos['admin-password'] = 'Ingresa tu contraseña.'; }
    if (Object.keys(campos).length > 0) { return falloValidacion(campos); }

    var r = await peticionPost('login_admin', { email: email, password: password });
    if (!r.red && r.data && r.data.ok === true) {
      perfilAdminMemoria = r.data.perfil;
      marcarPista('admin', true);
      return { ok: true, perfil: r.data.perfil };
    }
    return resultado(r);
  }

  /**
   * sesionActual([tipoPreferido]) → {tipo:'lider'|'admin', perfil, requiere_cambio?}|null.
   * Sin argumento el servidor prefiere la sesión de administración y luego la de líder.
   */
  async function sesionActual(tipoPreferido) {
    var parametros = null;
    if (tipoPreferido === 'lider' || tipoPreferido === 'admin') { parametros = { tipo: tipoPreferido }; }
    var r = await peticion('sesion', { metodo: 'GET', parametros: parametros });
    if (r.red) { return null; }
    var data = r.data || {};
    if (data.ok === true && data.perfil) {
      var tipo = data.tipo === 'admin' ? 'admin' : 'lider';
      if (tipoPreferido && tipo !== tipoPreferido) { return null; }
      marcarPista(tipo, true);
      if (tipo === 'admin') {
        perfilAdminMemoria = data.perfil;
        return { tipo: 'admin', perfil: data.perfil };
      }
      return { tipo: 'lider', perfil: data.perfil, requiere_cambio: data.requiere_cambio === true };
    }
    if (tipoPreferido === 'lider') {
      marcarPista('lider', false);
    } else if (tipoPreferido === 'admin') {
      marcarPista('admin', false);
      perfilAdminMemoria = null;
    } else {
      marcarPista('lider', false);
      marcarPista('admin', false);
      perfilAdminMemoria = null;
    }
    return null;
  }

  async function cerrarSesion(tipo) {
    var cerrarLider = tipo !== 'admin';
    var cerrarAdmin = tipo !== 'lider';
    try {
      await peticionPost('logout', { tipo: tipo || null });
    } catch (error) { /* se limpian las pistas igualmente */ }
    if (cerrarLider) { marcarPista('lider', false); }
    if (cerrarAdmin) {
      marcarPista('admin', false);
      perfilAdminMemoria = null;
    }
    if (cerrarLider && cerrarAdmin) { csrfOlvidar(); }
  }

  /* ------------------------------------------------------------------ *
   *  Registro de líder
   * ------------------------------------------------------------------ */

  async function registrarLider(datos) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    var d = datos || {};
    var nombre = String(d.nombre_completo === null || d.nombre_completo === undefined ? '' : d.nombre_completo).trim();
    var tel = normalizarTelefono(d.telefono);
    var categoria = d.categoria_predeterminada;
    var campos = {};
    if (nombre.length < 3 || nombre.length > 120) { campos.nombre_completo = 'Debe tener entre 3 y 120 caracteres.'; }
    if (!telefonoValido(tel)) { campos.telefono = 'Debe ser un teléfono de 7 a 15 dígitos.'; }
    if (CATEGORIAS.indexOf(categoria) < 0) { campos.categoria_predeterminada = 'Categoría no válida.'; }
    if (Object.keys(campos).length > 0) { return falloValidacion(campos); }

    var r = await peticionPost('registro', { nombre_completo: nombre, telefono: tel, categoria_predeterminada: categoria });
    if (!r.red && r.data && r.data.ok === true) { return { ok: true, id: r.data.id }; }
    return resultado(r);
  }

  /* ------------------------------------------------------------------ *
   *  Reportes del líder
   * ------------------------------------------------------------------ */

  function aEnteroONull(valor, defecto) {
    if (valor === null || valor === undefined || valor === '') { return defecto; }
    var n = Number(valor);
    return isFinite(n) ? Math.trunc(n) : defecto;
  }

  function aDecimalTexto(valor) {
    if (valor === null || valor === undefined || valor === '') { return null; }
    var texto = String(valor).trim().replace(/\s/g, '');
    if (texto.indexOf(',') >= 0 && texto.indexOf('.') < 0) { texto = texto.replace(',', '.'); }
    var n = Number(texto);
    if (!isFinite(n)) { return null; }
    return n.toFixed(2);
  }

  function sesionLiderExpirada() {
    marcarPista('lider', false);
    notificarSesionExpirada('lider');
  }

  async function crearReporte(datos) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    var d = datos || {};
    var obs = d.observaciones === null || d.observaciones === undefined ? '' : String(d.observaciones);
    var ubicacion = String(d.ubicacion === null || d.ubicacion === undefined ? '' : d.ubicacion).trim();
    var cuerpo = {
      fecha_reunion: d.fecha_reunion === null || d.fecha_reunion === undefined ? '' : String(d.fecha_reunion),
      categoria_celula: d.categoria_celula === null || d.categoria_celula === undefined ? '' : String(d.categoria_celula),
      tipo_celula: d.tipo_celula === null || d.tipo_celula === undefined ? '' : String(d.tipo_celula),
      ubicacion: ubicacion,
      hombres: aEnteroONull(d.hombres, 0),
      mujeres: aEnteroONull(d.mujeres, 0),
      jovenes: aEnteroONull(d.jovenes, 0),
      jovencitas: aEnteroONull(d.jovencitas, 0),
      ninos: aEnteroONull(d.ninos, 0),
      observaciones: obs.trim() === '' ? null : obs.trim(),
      visitantes: aEnteroONull(d.visitantes, null),
      miembros_nuevos: aEnteroONull(d.miembros_nuevos, null),
      ofrenda: aDecimalTexto(d.ofrenda)
    };
    var r = await peticionPost('reporte_crear', cuerpo);
    if (!r.red && r.data && r.data.ok === true) {
      emitir('ebenezer:datos-actualizados', { entidad: 'reportes' });
      return { ok: true, id: r.data.id };
    }
    var salida = resultado(r);
    if (salida.error === 'SESION_INVALIDA') { sesionLiderExpirada(); }
    return salida;
  }

  async function listarMisReportes(opciones) {
    var op = opciones || {};
    var limite = Math.min(Math.max(parseInt(op.limite, 10) || 20, 1), 100);
    var busqueda = op.busqueda === null || op.busqueda === undefined ? '' : String(op.busqueda).trim();
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    var r = await peticion('mis_reportes', { metodo: 'GET', parametros: { limite: limite, busqueda: busqueda } });
    if (!r.red && r.data && r.data.ok === true) {
      return { ok: true, reportes: Array.isArray(r.data.reportes) ? r.data.reportes : [] };
    }
    var salida = resultado(r);
    if (salida.error === 'SESION_INVALIDA') { sesionLiderExpirada(); }
    return salida;
  }

  async function cambiarPin(pinActual, pinNuevo) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    var cuerpo = {
      pin_actual: pinActual === null || pinActual === undefined ? '' : String(pinActual),
      pin_nuevo: pinNuevo === null || pinNuevo === undefined ? '' : String(pinNuevo)
    };
    var r = await peticionPost('cambiar_pin', cuerpo);
    if (!r.red && r.data && r.data.ok === true) { return { ok: true }; }
    var salida = resultado(r, 'cambiar_pin');
    if (salida.error === 'SESION_INVALIDA') { sesionLiderExpirada(); }
    return salida;
  }

  /* ------------------------------------------------------------------ *
   *  Administración
   * ------------------------------------------------------------------ */

  async function listarPerfiles() {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    var r = await peticion('perfiles', { metodo: 'GET' });
    if (!r.red && r.data && r.data.ok === true) {
      return { ok: true, perfiles: Array.isArray(r.data.perfiles) ? r.data.perfiles : [] };
    }
    return resultado(r);
  }

  async function listarReportes() {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    var r = await peticion('reportes', { metodo: 'GET' });
    if (!r.red && r.data && r.data.ok === true) {
      return { ok: true, reportes: Array.isArray(r.data.reportes) ? r.data.reportes : [] };
    }
    return resultado(r);
  }

  function limpiarNullable(campo, valor) {
    if (valor === null || valor === undefined) { return null; }
    if (typeof valor === 'string') {
      var t = valor.trim();
      if (t === '') { return null; }
      return (campo === 'telefono') ? normalizarTelefono(t) : t;
    }
    return valor;
  }

  async function actualizarPerfil(id, cambios) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    if (!id || !cambios || typeof cambios !== 'object') { return falloValidacion({}); }
    var cuerpo = {};
    var erroneos = {};
    CAMPOS_EDITABLES.forEach(function (campo) {
      if (!Object.prototype.hasOwnProperty.call(cambios, campo)) { return; }
      var valor = cambios[campo];
      if (campo === 'nombre_completo') {
        var nombre = String(valor === null || valor === undefined ? '' : valor).trim();
        if (nombre.length < 3 || nombre.length > 120) { erroneos.nombre_completo = 'El nombre debe tener entre 3 y 120 caracteres.'; }
        cuerpo.nombre_completo = nombre;
        return;
      }
      if (campo === 'rol') {
        if (ROLES.indexOf(valor) < 0) { erroneos.rol = 'Selecciona un rol.'; }
        cuerpo.rol = valor;
        return;
      }
      if (campo === 'categoria_predeterminada') {
        if (valor === null || valor === '') { cuerpo.categoria_predeterminada = null; }
        else if (CATEGORIAS.indexOf(valor) < 0) { erroneos.categoria_predeterminada = 'Categoría no válida.'; }
        else { cuerpo.categoria_predeterminada = valor; }
        return;
      }
      if (campo === 'telefono') {
        var tel = normalizarTelefono(valor);
        if (tel === '') { cuerpo.telefono = null; }
        else if (!telefonoValido(tel)) { erroneos.telefono = 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).'; }
        else { cuerpo.telefono = tel; }
        return;
      }
      if (campo === 'nombre_celula') {
        var celula = limpiarNullable(campo, valor);
        if (celula !== null && celula.length > 120) { erroneos.nombre_celula = 'El nombre de la célula no puede superar los 120 caracteres.'; }
        cuerpo.nombre_celula = celula;
        return;
      }
      if (campo === 'red' || campo === 'sector') {
        var v = limpiarNullable(campo, valor);
        if (v !== null && v.length > 100) { erroneos[campo] = 'El campo no puede superar los 100 caracteres.'; }
        cuerpo[campo] = v;
        return;
      }
      if (campo === 'anfitrion') {
        var a = limpiarNullable(campo, valor);
        if (a !== null && a.length > 150) { erroneos.anfitrion = 'El anfitrión no puede superar los 150 caracteres.'; }
        cuerpo.anfitrion = a;
        return;
      }
    });
    if (Object.keys(erroneos).length > 0) { return falloValidacion(erroneos); }
    if (Object.keys(cuerpo).length === 0) { return falloValidacion({}); }

    var r = await peticionPost('perfil_actualizar', { id: id, cambios: cuerpo });
    if (!r.red && r.data && r.data.ok === true) {
      emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
      return { ok: true };
    }
    return resultado(r);
  }

  async function aprobarLider(id, pin) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    if (!id) { return { ok: false, error: 'NO_ENCONTRADO', mensaje: errores().mensajeDe('NO_ENCONTRADO') }; }
    var r = await peticionPost('admin_aprobar', { id: id, pin: pin === null || pin === undefined ? '' : String(pin) });
    if (!r.red && r.data && r.data.ok === true) {
      emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
      return { ok: true };
    }
    return resultado(r);
  }

  async function suspenderLider(id) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    if (!id) { return { ok: false, error: 'NO_ENCONTRADO', mensaje: errores().mensajeDe('NO_ENCONTRADO') }; }
    var r = await peticionPost('admin_suspender', { id: id });
    if (!r.red && r.data && r.data.ok === true) {
      emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
      return { ok: true };
    }
    return resultado(r);
  }

  async function restablecerPin(id, pin) {
    var modo = await asegurarModo();
    if (modo === 'error') { return errorRed(); }
    if (!id) { return { ok: false, error: 'NO_ENCONTRADO', mensaje: errores().mensajeDe('NO_ENCONTRADO') }; }
    var r = await peticionPost('admin_restablecer_pin', { id: id, pin: pin === null || pin === undefined ? '' : String(pin) });
    if (!r.red && r.data && r.data.ok === true) {
      emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
      return { ok: true };
    }
    return resultado(r);
  }

  function getPerfilAdminMemoria() { return perfilAdminMemoria; }

  var api = {
    __backend: 'php',
    CLAVES: CLAVES,
    detectarModo: detectarModo,
    getModo: getModo,
    getCapacidades: getCapacidades,
    loginLider: loginLider,
    loginAdmin: loginAdmin,
    sesionActual: sesionActual,
    cerrarSesion: cerrarSesion,
    registrarLider: registrarLider,
    crearReporte: crearReporte,
    listarMisReportes: listarMisReportes,
    cambiarPin: cambiarPin,
    listarPerfiles: listarPerfiles,
    actualizarPerfil: actualizarPerfil,
    aprobarLider: aprobarLider,
    suspenderLider: suspenderLider,
    restablecerPin: restablecerPin,
    listarReportes: listarReportes,
    on: on,
    emitir: emitir,
    // Utilidades expuestas para la capa de UI
    haySesionGuardada: haySesionGuardada,
    getPerfilAdminMemoria: getPerfilAdminMemoria,
    normalizarTelefono: normalizarTelefono,
    telefonoValido: telefonoValido
  };

  global.EbenezerAPI = api;
})(window);
