/* ============================================================================
 * js/api.js — EbenezerAPI · Única puerta de acceso a Supabase (doble modo)
 * ----------------------------------------------------------------------------
 * Modo SEGURO (app_capacidades() responde):
 *   - Líderes: RPC security definer con token de sesión en sessionStorage
 *     (cliente anónimo `supabaseClient`).
 *   - Administración: Supabase Auth (email + contraseña) con un cliente
 *     dedicado `supabaseAuth` (sesión en sessionStorage) para consultas con JWT.
 * Modo COMPATIBILIDAD (app_capacidades() no existe: PGRST202/42883):
 *   - Acceso directo a tablas con la clave publicable; sesiones locales de 12 h.
 *     Es un puente temporal SIN garantías de seguridad; la UI lo advierte.
 * Un error de red NUNCA degrada a compatibilidad (solo PGRST202/42883).
 * Expone window.EbenezerAPI.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  root.EbenezerAPI = factory(root);
})(typeof window !== 'undefined' ? window : this, function (global) {
  'use strict';

  var CLAVES = Object.freeze({
    MODO: 'ebenezer_modo',
    SESION_LIDER: 'ebenezer_sesion_lider',
    COMPAT_LIDER: 'ebenezer_compat_lider',
    COMPAT_ADMIN: 'ebenezer_compat_admin'
  });
  var CACHE_MODO_MS = 5 * 60 * 1000;
  var DURACION_SESION_COMPAT_MS = 12 * 60 * 60 * 1000;
  var ROLES_ADMIN = ['admin', 'lider_red'];
  var CAMPOS_EDITABLES = ['nombre_completo', 'telefono', 'nombre_celula', 'categoria_predeterminada', 'rol', 'red', 'sector', 'anfitrion'];
  var CATEGORIAS = ['Adultos', 'Jóvenes', 'Niños'];
  var ROLES = ['admin', 'lider_red', 'lider_celula'];
  var PERFIL_ADMIN_COMPAT = Object.freeze({
    id: null, nombre_completo: 'Administración Red Ebenezer', rol: 'admin', nombre_celula: null,
    categoria_predeterminada: null, aprobado: true, telefono: null, created_at: null
  });

  var modoMemoria = null;
  var capacidadesMemoria; // undefined = no resuelto; null = compatibilidad
  var perfilAdminMemoria = null;
  var clienteAuthMemoria = null;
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

  function config() {
    return global.EBENEZER_CONFIG || {};
  }

  function clienteAnon() {
    return global.supabaseClient || null;
  }

  function clienteAuth() {
    if (clienteAuthMemoria) { return clienteAuthMemoria; }
    var cfg = config();
    if (!global.supabase || typeof global.supabase.createClient !== 'function' || !cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) { return null; }
    try {
      clienteAuthMemoria = global.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
        auth: {
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: false,
          storage: global.sessionStorage
        }
      });
    } catch (error) {
      clienteAuthMemoria = null;
    }
    return clienteAuthMemoria;
  }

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

  function borrarClave(clave) {
    try { global.sessionStorage.removeItem(clave); } catch (error) { /* sin sesión */ }
  }

  function esFuncionInexistente(error) {
    if (!error) { return false; }
    if (error.code === 'PGRST202' || error.code === '42883') { return true; }
    var texto = String(error.message || '');
    return /could not find the function|function .* does not exist/i.test(texto);
  }

  function mapear(error, contexto) {
    return errores().mapearError(error, contexto);
  }

  function fallo(error, contexto) {
    var m = mapear(error, contexto);
    return { ok: false, error: m.codigo, mensaje: m.mensaje, campos: m.campos };
  }

  /** Convierte una respuesta {ok:false,error,...} de RPC en resultado con mensaje seguro. */
  function falloRpc(data, contexto) {
    var codigo = (data && typeof data.error === 'string') ? data.error : 'ERROR_DESCONOCIDO';
    var m = errores().mapearError({ codigo: codigo }, contexto);
    var salida = { ok: false, error: codigo, mensaje: m.mensaje };
    if (data && data.campos) { salida.campos = data.campos; }
    if (data && data.intentos_restantes !== undefined) { salida.intentos_restantes = data.intentos_restantes; }
    if (data && data.bloqueado_hasta !== undefined) { salida.bloqueado_hasta = data.bloqueado_hasta; }
    return salida;
  }

  /* ------------------------------------------------------------------ *
   *  Eventos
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
    if (cache.modo !== 'seguro' && cache.modo !== 'compatibilidad') { return null; }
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

  /** Compatibilidad del navegador: solo PGRST202/42883 implica modo compatibilidad. */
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

    var cfg = config();
    var cliente = clienteAnon();
    var salida;
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY || !cliente) {
      salida = { modo: 'error', capacidades: null, error: { codigo: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') } };
      emitir('ebenezer:modo-detectado', { modo: salida.modo, capacidades: null });
      return salida;
    }

    var res;
    try {
      res = await cliente.rpc('app_capacidades');
    } catch (error) {
      res = { error: error };
    }

    if (res && res.error) {
      if (esFuncionInexistente(res.error)) {
        modoMemoria = 'compatibilidad';
        capacidadesMemoria = null;
        guardarCacheModo('compatibilidad', null);
        salida = { modo: 'compatibilidad', capacidades: null };
      } else {
        var m = mapear(res.error);
        salida = { modo: 'error', capacidades: null, error: { codigo: m.codigo, mensaje: m.mensaje } };
      }
      emitir('ebenezer:modo-detectado', { modo: salida.modo, capacidades: null });
      return salida;
    }

    if (res && res.data && typeof res.data === 'object' && res.data.modo === 'seguro') {
      var capacidades = normalizarCapacidades(res.data);
      modoMemoria = 'seguro';
      capacidadesMemoria = capacidades;
      guardarCacheModo('seguro', capacidades);
      salida = { modo: 'seguro', capacidades: capacidades };
    } else {
      salida = { modo: 'error', capacidades: null, error: { codigo: 'ERROR_DESCONOCIDO', mensaje: errores().mensajeDe('ERROR_DESCONOCIDO') } };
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
   *  Sesiones de líder
   * ------------------------------------------------------------------ */

  async function validarSesionLiderSegura() {
    var sesion = leerJSON(CLAVES.SESION_LIDER);
    if (!sesion || !sesion.token) { return null; }
    if (sesion.expira_en && new Date(sesion.expira_en).getTime() <= ahoraMs()) {
      borrarClave(CLAVES.SESION_LIDER);
      return null;
    }
    var cliente = clienteAnon();
    if (!cliente) { return null; }
    var res;
    try { res = await cliente.rpc('app_sesion_lider', { p_token: sesion.token }); } catch (error) { return null; }
    if (res.error) { return null; }
    var data = res.data || {};
    if (data.ok !== true) {
      if (data.error === 'SESION_INVALIDA') { borrarClave(CLAVES.SESION_LIDER); }
      return null;
    }
    var actualizada = {
      token: sesion.token,
      expira_en: data.expira_en || sesion.expira_en,
      requiere_cambio: data.requiere_cambio === true,
      perfil: data.perfil || sesion.perfil
    };
    guardarJSON(CLAVES.SESION_LIDER, actualizada);
    return actualizada;
  }

  async function validarSesionLiderCompat() {
    var sesion = leerJSON(CLAVES.COMPAT_LIDER);
    if (!sesion || !sesion.perfil_id) { return null; }
    if (!sesion.expira_en || new Date(sesion.expira_en).getTime() <= ahoraMs()) {
      borrarClave(CLAVES.COMPAT_LIDER);
      return null;
    }
    var cliente = clienteAnon();
    if (!cliente) { return null; }
    var res;
    try {
      res = await cliente.from('perfiles')
        .select('id,nombre_completo,rol,nombre_celula,categoria_predeterminada,aprobado,telefono,created_at')
        .eq('id', sesion.perfil_id).limit(1).maybeSingle();
    } catch (error) { return null; }
    if (res.error) { return null; }
    if (!res.data || res.data.aprobado !== true) {
      borrarClave(CLAVES.COMPAT_LIDER);
      return null;
    }
    return { token: null, expira_en: sesion.expira_en, requiere_cambio: false, perfil: res.data };
  }

  /** Devuelve la sesión de líder válida ({token, expira_en, requiere_cambio, perfil}) o null. */
  async function obtenerSesionLider() {
    var modo = await asegurarModo();
    if (modo === 'seguro') { return validarSesionLiderSegura(); }
    if (modo === 'compatibilidad') { return validarSesionLiderCompat(); }
    return null;
  }

  /* ------------------------------------------------------------------ *
   *  Sesiones de administración
   * ------------------------------------------------------------------ */

  async function validarSesionAdminSegura() {
    var auth = clienteAuth();
    if (!auth) { return null; }
    var sesion = null;
    try {
      var resSesion = await auth.auth.getSession();
      sesion = resSesion && resSesion.data ? resSesion.data.session : null;
    } catch (error) { return null; }
    if (!sesion || !sesion.user) { return null; }
    var res;
    try {
      res = await auth.from('perfiles').select('*').eq('auth_user_id', sesion.user.id).limit(1).maybeSingle();
    } catch (error) { return null; }
    if (res.error) { return null; }
    var perfil = res.data;
    if (!perfil || !esRolAdmin(perfil.rol) || perfil.aprobado !== true || perfil.suspendido_en) {
      try { await auth.auth.signOut(); } catch (error) { /* sesión ya inválida */ }
      perfilAdminMemoria = null;
      return null;
    }
    perfilAdminMemoria = perfil;
    return perfil;
  }

  async function validarSesionAdminCompat() {
    var sesion = leerJSON(CLAVES.COMPAT_ADMIN);
    if (!sesion) { return null; }
    if (!sesion.expira_en || new Date(sesion.expira_en).getTime() <= ahoraMs()) {
      borrarClave(CLAVES.COMPAT_ADMIN);
      return null;
    }
    if (sesion.perfil_id) {
      var cliente = clienteAnon();
      if (cliente) {
        var res;
        try {
          res = await cliente.from('perfiles').select('*').eq('id', sesion.perfil_id).limit(1).maybeSingle();
        } catch (error) { res = { error: error }; }
        if (!res.error && res.data && esRolAdmin(res.data.rol)) {
          perfilAdminMemoria = res.data;
          return res.data;
        }
      }
    }
    perfilAdminMemoria = Object.assign({}, PERFIL_ADMIN_COMPAT);
    return perfilAdminMemoria;
  }

  async function obtenerSesionAdmin() {
    var modo = await asegurarModo();
    if (modo === 'seguro') {
      var perfil = await validarSesionAdminSegura();
      return perfil ? { perfil: perfil } : null;
    }
    if (modo === 'compatibilidad') {
      var perfilCompat = await validarSesionAdminCompat();
      return perfilCompat ? { perfil: perfilCompat } : null;
    }
    return null;
  }

  /**
   * sesionActual([tipoPreferido]) → {tipo:'lider'|'admin', perfil}|null.
   * Sin argumento prefiere la sesión de administración y luego la de líder.
   * Valida expiración local y, según el modo, contra la RPC o la base.
   */
  async function sesionActual(tipoPreferido) {
    if (tipoPreferido === 'lider') {
      var sLider = await obtenerSesionLider();
      return sLider ? { tipo: 'lider', perfil: sLider.perfil, requiere_cambio: sLider.requiere_cambio === true } : null;
    }
    if (tipoPreferido === 'admin') {
      var sAdmin = await obtenerSesionAdmin();
      return sAdmin ? { tipo: 'admin', perfil: sAdmin.perfil } : null;
    }
    var admin = await obtenerSesionAdmin();
    if (admin) { return { tipo: 'admin', perfil: admin.perfil }; }
    var lider = await obtenerSesionLider();
    if (lider) { return { tipo: 'lider', perfil: lider.perfil, requiere_cambio: lider.requiere_cambio === true }; }
    return null;
  }

  /** ¿Hay alguna sesión guardada (aunque esté expirada/inválida)? Útil para distinguir expiración. */
  function haySesionGuardada(tipo) {
    if (tipo === 'lider') {
      return !!(leerJSON(CLAVES.SESION_LIDER) || leerJSON(CLAVES.COMPAT_LIDER));
    }
    if (tipo === 'admin') {
      if (leerJSON(CLAVES.COMPAT_ADMIN)) { return true; }
      try {
        for (var i = 0; i < global.sessionStorage.length; i += 1) {
          var clave = global.sessionStorage.key(i);
          if (clave && /^sb-.*-auth-token$/.test(clave)) { return true; }
        }
      } catch (error) { return false; }
      return false;
    }
    return haySesionGuardada('admin') || haySesionGuardada('lider');
  }

  /** Cierra la sesión (revoca token, signOut y limpia sessionStorage). */
  async function cerrarSesion(tipo) {
    var modo = getModo();
    var cerrarLider = tipo !== 'admin';
    var cerrarAdmin = tipo !== 'lider';
    if (cerrarLider) {
      var sesion = leerJSON(CLAVES.SESION_LIDER);
      if (sesion && sesion.token && clienteAnon()) {
        try { await clienteAnon().rpc('app_cerrar_sesion', { p_token: sesion.token }); } catch (error) { /* se limpia igualmente */ }
      }
      borrarClave(CLAVES.SESION_LIDER);
      borrarClave(CLAVES.COMPAT_LIDER);
    }
    if (cerrarAdmin) {
      borrarClave(CLAVES.COMPAT_ADMIN);
      var auth = clienteAuth();
      if (auth && modo === 'seguro') {
        try { await auth.auth.signOut(); } catch (error) { /* se limpia igualmente */ }
      } else if (auth) {
        try {
          var res = await auth.auth.getSession();
          if (res && res.data && res.data.session) { await auth.auth.signOut(); }
        } catch (error) { /* sin sesión de Auth */ }
      }
      perfilAdminMemoria = null;
    }
  }

  /* ------------------------------------------------------------------ *
   *  Autenticación
   * ------------------------------------------------------------------ */

  async function loginLider(telefono, pin) {
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    var tel = normalizarTelefono(telefono);
    var campos = {};
    if (!telefonoValido(tel)) { campos.telefono = 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).'; }
    if (modo === 'seguro') {
      var textoPin = pin === null || pin === undefined ? '' : String(pin);
      if (!/^[0-9]{4,8}$/.test(textoPin)) { campos.pin = 'El PIN debe tener entre 4 y 8 dígitos.'; }
    }
    if (Object.keys(campos).length > 0) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: campos }; }

    if (modo === 'seguro') {
      var cliente = clienteAnon();
      if (!cliente) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
      var res;
      try { res = await cliente.rpc('app_login_lider', { p_telefono: tel, p_pin: String(pin) }); } catch (error) { res = { error: error }; }
      if (res.error) { return fallo(res.error); }
      var data = res.data || {};
      if (data.ok !== true) { return falloRpc(data); }
      borrarClave(CLAVES.COMPAT_LIDER);
      guardarJSON(CLAVES.SESION_LIDER, { token: data.token, expira_en: data.expira_en, requiere_cambio: data.requiere_cambio === true, perfil: data.perfil });
      if (data.requiere_cambio === true && data.perfil) { emitir('ebenezer:pin-requiere-cambio', { perfil_id: data.perfil.id }); }
      return { ok: true, perfil: data.perfil, requiere_cambio: data.requiere_cambio === true, expira_en: data.expira_en };
    }

    // Compatibilidad: perfil por teléfono (aprobado) + sesión local de 12 h.
    var cli = clienteAnon();
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var r;
    try {
      r = await cli.from('perfiles')
        .select('id,nombre_completo,rol,nombre_celula,categoria_predeterminada,aprobado,telefono,created_at')
        .eq('telefono', tel).eq('aprobado', true).limit(1).maybeSingle();
    } catch (error) { r = { error: error }; }
    if (r.error) { return fallo(r.error); }
    if (!r.data) { return { ok: false, error: 'CREDENCIALES_INVALIDAS', mensaje: errores().mensajeDe('CREDENCIALES_INVALIDAS') }; }
    borrarClave(CLAVES.SESION_LIDER);
    guardarJSON(CLAVES.COMPAT_LIDER, { perfil_id: r.data.id, expira_en: new Date(ahoraMs() + DURACION_SESION_COMPAT_MS).toISOString() });
    return { ok: true, perfil: r.data, requiere_cambio: false };
  }

  async function sha256Hex(texto) {
    if (!global.crypto || !global.crypto.subtle || typeof global.TextEncoder !== 'function') { return null; }
    try {
      var datos = new TextEncoder().encode(String(texto));
      var buffer = await global.crypto.subtle.digest('SHA-256', datos);
      return Array.prototype.map.call(new Uint8Array(buffer), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    } catch (error) { return null; }
  }

  async function loginAdmin(credenciales) {
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    var cred = credenciales || {};
    var cfg = config();

    if (modo === 'seguro') {
      var email = String(cred.email || '').trim();
      var password = String(cred.password || '');
      var campos = {};
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { campos['admin-email'] = 'Ingresa un correo electrónico válido.'; }
      if (password === '') { campos['admin-password'] = 'Ingresa tu contraseña.'; }
      if (Object.keys(campos).length > 0) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: campos }; }
      var auth = clienteAuth();
      if (!auth) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
      var res;
      try { res = await auth.auth.signInWithPassword({ email: email, password: password }); } catch (error) { res = { error: error }; }
      if (res.error || !res.data || !res.data.user) { return fallo(res.error || { code: 'invalid_credentials' }, 'login_admin'); }
      var uid = res.data.user.id;
      var r;
      try {
        r = await auth.from('perfiles').select('*').eq('auth_user_id', uid).limit(1).maybeSingle();
      } catch (error) { r = { error: error }; }
      if (r.error) {
        try { await auth.auth.signOut(); } catch (error) { /* sin sesión */ }
        return fallo(r.error);
      }
      var perfil = r.data;
      if (!perfil || !esRolAdmin(perfil.rol) || perfil.aprobado !== true || perfil.suspendido_en) {
        try { await auth.auth.signOut(); } catch (error) { /* sin sesión */ }
        return { ok: false, error: 'SIN_PERFIL_ADMIN', mensaje: errores().mensajeDe('SIN_PERFIL_ADMIN') };
      }
      perfilAdminMemoria = perfil;
      return { ok: true, perfil: perfil };
    }

    // Compatibilidad: SHA-256(clave) contra ADMIN_COMPAT_HASH + perfil admin más antiguo.
    var clave = String(cred.clave === null || cred.clave === undefined ? '' : cred.clave);
    if (clave.trim() === '') { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: { 'admin-password': 'Ingresa la clave de administración.' } }; }
    var hashEsperado = String(cfg.ADMIN_COMPAT_HASH || '').toLowerCase();
    if (hashEsperado === '') {
      return { ok: false, error: 'NO_AUTORIZADO', mensaje: 'El acceso administrativo no está disponible: el modo compatibilidad no está configurado.' };
    }
    var hash = await sha256Hex(clave.trim());
    if (hash === null) {
      return { ok: false, error: 'NO_AUTORIZADO', mensaje: 'El acceso administrativo en modo compatibilidad requiere un contexto seguro (HTTPS o localhost).' };
    }
    if (hash !== hashEsperado) { return { ok: false, error: 'AUTH_INVALIDA', mensaje: errores().mensajeDe('AUTH_INVALIDA') }; }
    var cli = clienteAnon();
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var q;
    try {
      q = await cli.from('perfiles').select('*').in('rol', ROLES_ADMIN).order('created_at', { ascending: true }).limit(1).maybeSingle();
    } catch (error) { q = { error: error }; }
    if (q.error) { return fallo(q.error); }
    var perfilAdmin = q.data ? q.data : Object.assign({}, PERFIL_ADMIN_COMPAT);
    perfilAdminMemoria = perfilAdmin;
    guardarJSON(CLAVES.COMPAT_ADMIN, { perfil_id: perfilAdmin.id || null, expira_en: new Date(ahoraMs() + DURACION_SESION_COMPAT_MS).toISOString() });
    return { ok: true, perfil: perfilAdmin };
  }

  /* ------------------------------------------------------------------ *
   *  Registro de líder
   * ------------------------------------------------------------------ */

  async function registrarLider(datos) {
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    var d = datos || {};
    var nombre = String(d.nombre_completo === null || d.nombre_completo === undefined ? '' : d.nombre_completo).trim();
    var tel = normalizarTelefono(d.telefono);
    var categoria = d.categoria_predeterminada;
    var campos = {};
    if (nombre.length < 3 || nombre.length > 120) { campos.nombre_completo = 'Debe tener entre 3 y 120 caracteres.'; }
    if (!telefonoValido(tel)) { campos.telefono = 'Debe ser un teléfono de 7 a 15 dígitos.'; }
    if (CATEGORIAS.indexOf(categoria) < 0) { campos.categoria_predeterminada = 'Categoría no válida.'; }
    if (Object.keys(campos).length > 0) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: campos }; }

    if (modo === 'seguro') {
      var cliente = clienteAnon();
      if (!cliente) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
      var res;
      try { res = await cliente.rpc('app_registro_lider', { p_nombre: nombre, p_telefono: tel, p_categoria: categoria }); } catch (error) { res = { error: error }; }
      if (res.error) { return fallo(res.error); }
      var data = res.data || {};
      if (data.ok !== true) { return falloRpc(data); }
      return { ok: true, id: data.id };
    }

    // Compatibilidad: alta directa de perfil pendiente (sin PIN).
    var cli = clienteAnon();
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var dup;
    try {
      dup = await cli.from('perfiles').select('id').eq('telefono', tel).limit(1);
    } catch (error) { dup = { error: error }; }
    if (dup.error) { return fallo(dup.error); }
    if (Array.isArray(dup.data) && dup.data.length > 0) {
      return { ok: false, error: 'TELEFONO_REGISTRADO', mensaje: errores().mensajeDe('TELEFONO_REGISTRADO') };
    }
    var ins;
    try {
      ins = await cli.from('perfiles').insert([{
        nombre_completo: nombre, telefono: tel, rol: 'lider_celula', nombre_celula: null,
        categoria_predeterminada: categoria, aprobado: false
      }]).select('id').single();
    } catch (error) { ins = { error: error }; }
    if (ins.error) {
      if (ins.error.code === '23505') { return { ok: false, error: 'TELEFONO_REGISTRADO', mensaje: errores().mensajeDe('TELEFONO_REGISTRADO') }; }
      return fallo(ins.error);
    }
    return { ok: true, id: ins.data ? ins.data.id : undefined };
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

  async function crearReporte(datos) {
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    var d = datos || {};
    var obs = d.observaciones === null || d.observaciones === undefined ? '' : String(d.observaciones);
    var ubicacion = String(d.ubicacion === null || d.ubicacion === undefined ? '' : d.ubicacion).trim();

    var campos = {};
    if (!d.fecha_reunion) { campos.fecha_reunion = 'Selecciona la fecha de la reunión.'; }
    if (CATEGORIAS.indexOf(d.categoria_celula) < 0) { campos.categoria_celula = 'Selecciona la categoría de la célula.'; }
    if (['Oración', 'Crecimiento', 'Discipulado'].indexOf(d.tipo_celula) < 0) { campos.tipo_celula = 'Selecciona el tipo de célula.'; }
    if (ubicacion === '') { campos.ubicacion = 'Indica la ubicación de la célula.'; }
    else if (ubicacion.length > 200) { campos.ubicacion = 'La ubicación no puede superar los 200 caracteres.'; }
    if (obs.trim().length > 1000) { campos.observaciones = 'Las observaciones no pueden superar los 1000 caracteres.'; }
    var segmentos = ['hombres', 'mujeres', 'jovenes', 'jovencitas', 'ninos'];
    var suma = 0;
    segmentos.forEach(function (s) {
      var v = aEnteroONull(d[s], 0);
      if (v < 0 || v > 10000) { campos[s] = 'Ingresa un número entero entre 0 y 10000.'; }
      suma += v;
    });
    if (suma < 1) { campos.asistencia = 'Registra al menos 1 asistente en la célula.'; }
    if (Object.keys(campos).length > 0) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: campos }; }

    if (modo === 'seguro') {
      var sesion = await validarSesionLiderSegura();
      if (!sesion || !sesion.token) {
        notificarSesionExpirada('lider');
        return { ok: false, error: 'SESION_INVALIDA', mensaje: errores().mensajeDe('SESION_INVALIDA') };
      }
      var cap = getCapacidades();
      var ampliados = !!(cap && cap.reportes_ampliados);
      var params = {
        p_token: sesion.token,
        p_fecha_reunion: d.fecha_reunion,
        p_categoria: d.categoria_celula,
        p_tipo: d.tipo_celula,
        p_ubicacion: ubicacion,
        p_hombres: aEnteroONull(d.hombres, 0),
        p_mujeres: aEnteroONull(d.mujeres, 0),
        p_jovenes: aEnteroONull(d.jovenes, 0),
        p_jovencitas: aEnteroONull(d.jovencitas, 0),
        p_ninos: aEnteroONull(d.ninos, 0),
        p_observaciones: obs.trim() === '' ? null : obs.trim(),
        p_visitantes: null,
        p_miembros_nuevos: null,
        p_ofrenda: null
      };
      if (ampliados) {
        var vis = aEnteroONull(d.visitantes, null);
        var mie = aEnteroONull(d.miembros_nuevos, null);
        var ofr = aDecimalTexto(d.ofrenda);
        if (vis !== null && (vis < 0 || vis > 100000)) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: { visitantes: 'Ingresa un número entero entre 0 y 100000 o deja el campo vacío.' } }; }
        if (mie !== null && (mie < 0 || mie > 100000)) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: { miembros_nuevos: 'Ingresa un número entero entre 0 y 100000 o deja el campo vacío.' } }; }
        if (ofr !== null && (Number(ofr) < 0 || Number(ofr) > 999999999.99)) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: { ofrenda: 'Ingresa un monto entre 0 y 999.999.999,99 con hasta 2 decimales, o deja el campo vacío.' } }; }
        params.p_visitantes = vis;
        params.p_miembros_nuevos = mie;
        params.p_ofrenda = ofr;
      }
      var cliente = clienteAnon();
      if (!cliente) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
      var res;
      try { res = await cliente.rpc('app_reporte_crear', params); } catch (error) { res = { error: error }; }
      if (res.error) { return fallo(res.error); }
      var data = res.data || {};
      if (data.ok !== true) {
        if (data.error === 'SESION_INVALIDA') { await cerrarSesion('lider'); notificarSesionExpirada('lider'); }
        return falloRpc(data);
      }
      emitir('ebenezer:datos-actualizados', { entidad: 'reportes' });
      return { ok: true, id: data.id };
    }

    // Compatibilidad: INSERT directo con lider_id de la sesión local; sin columnas v3.
    var ses = leerJSON(CLAVES.COMPAT_LIDER);
    if (!ses || !ses.perfil_id || !ses.expira_en || new Date(ses.expira_en).getTime() <= ahoraMs()) {
      borrarClave(CLAVES.COMPAT_LIDER);
      return { ok: false, error: 'SESION_INVALIDA', mensaje: errores().mensajeDe('SESION_INVALIDA') };
    }
    var cli = clienteAnon();
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var dup;
    try {
      dup = await cli.from('reportes_celulas').select('id').eq('lider_id', ses.perfil_id).eq('fecha_reunion', d.fecha_reunion).limit(1);
    } catch (error) { dup = { error: error }; }
    if (dup.error) { return fallo(dup.error); }
    if (Array.isArray(dup.data) && dup.data.length > 0) {
      return { ok: false, error: 'REPORTE_DUPLICADO', mensaje: errores().mensajeDe('REPORTE_DUPLICADO') };
    }
    var cuerpo = {
      lider_id: ses.perfil_id,
      fecha_reunion: d.fecha_reunion,
      categoria_celula: d.categoria_celula,
      tipo_celula: d.tipo_celula,
      ubicacion: ubicacion, // ubicacion se persiste (corrige A-01)
      hombres: aEnteroONull(d.hombres, 0),
      mujeres: aEnteroONull(d.mujeres, 0),
      jovenes: aEnteroONull(d.jovenes, 0),
      jovencitas: aEnteroONull(d.jovencitas, 0),
      ninos: aEnteroONull(d.ninos, 0),
      observaciones: obs.trim() === '' ? null : obs.trim()
    };
    var ins;
    try {
      ins = await cli.from('reportes_celulas').insert([cuerpo]).select('id').single();
    } catch (error) { ins = { error: error }; }
    if (ins.error) {
      if (ins.error.code === '23505') { return { ok: false, error: 'REPORTE_DUPLICADO', mensaje: errores().mensajeDe('REPORTE_DUPLICADO') }; }
      return fallo(ins.error);
    }
    emitir('ebenezer:datos-actualizados', { entidad: 'reportes' });
    return { ok: true, id: ins.data ? ins.data.id : undefined };
  }

  function normalizarBusqueda(texto) {
    var s = String(texto === null || texto === undefined ? '' : texto);
    if (typeof s.normalize === 'function') { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
    return s.toLowerCase();
  }

  function filtrarHistorialCompat(reportes, busqueda) {
    var q = normalizarBusqueda(busqueda).trim();
    if (q === '') { return reportes; }
    return reportes.filter(function (r) {
      var fecha = String(r.fecha_reunion || '');
      var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(fecha);
      var fechaLarga = m ? (m[3] + '/' + m[2] + '/' + m[1]) : '';
      var texto = normalizarBusqueda([r.ubicacion, r.observaciones, r.categoria_celula, r.tipo_celula, fecha, fechaLarga].join(' '));
      return texto.indexOf(q) >= 0;
    });
  }

  async function listarMisReportes(opciones) {
    var op = opciones || {};
    var limite = Math.min(Math.max(parseInt(op.limite, 10) || 20, 1), 100);
    var busqueda = op.busqueda === null || op.busqueda === undefined ? '' : String(op.busqueda);
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }

    if (modo === 'seguro') {
      var sesion = await validarSesionLiderSegura();
      if (!sesion || !sesion.token) {
        notificarSesionExpirada('lider');
        return { ok: false, error: 'SESION_INVALIDA', mensaje: errores().mensajeDe('SESION_INVALIDA') };
      }
      var cliente = clienteAnon();
      if (!cliente) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
      var res;
      try { res = await cliente.rpc('app_reportes_mis', { p_token: sesion.token, p_limite: limite, p_busqueda: busqueda.trim() === '' ? null : busqueda.trim() }); } catch (error) { res = { error: error }; }
      if (res.error) { return fallo(res.error); }
      var data = res.data || {};
      if (data.ok !== true) {
        if (data.error === 'SESION_INVALIDA') { borrarClave(CLAVES.SESION_LIDER); notificarSesionExpirada('lider'); }
        return falloRpc(data);
      }
      return { ok: true, reportes: Array.isArray(data.reportes) ? data.reportes : [] };
    }

    var sess = leerJSON(CLAVES.COMPAT_LIDER);
    if (!sess || !sess.perfil_id || !sess.expira_en || new Date(sess.expira_en).getTime() <= ahoraMs()) {
      borrarClave(CLAVES.COMPAT_LIDER);
      return { ok: false, error: 'SESION_INVALIDA', mensaje: errores().mensajeDe('SESION_INVALIDA') };
    }
    var cli = clienteAnon();
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var q;
    try {
      q = await cli.from('reportes_celulas').select('*').eq('lider_id', sess.perfil_id)
        .order('fecha_reunion', { ascending: false }).order('created_at', { ascending: false }).limit(limite);
    } catch (error) { q = { error: error }; }
    if (q.error) { return fallo(q.error); }
    var lista = Array.isArray(q.data) ? q.data : [];
    // En compatibilidad la búsqueda se aplica en cliente sobre las filas cargadas (últimos 20).
    return { ok: true, reportes: filtrarHistorialCompat(lista, busqueda) };
  }

  async function cambiarPin(pinActual, pinNuevo) {
    var modo = await asegurarModo();
    if (modo !== 'seguro') { return { ok: false, error: 'RPC_NO_DISPONIBLE', mensaje: errores().mensajeDe('RPC_NO_DISPONIBLE') }; }
    var sesion = await validarSesionLiderSegura();
    if (!sesion || !sesion.token) {
      notificarSesionExpirada('lider');
      return { ok: false, error: 'SESION_INVALIDA', mensaje: errores().mensajeDe('SESION_INVALIDA') };
    }
    var cliente = clienteAnon();
    if (!cliente) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var res;
    try {
      res = await cliente.rpc('app_cambiar_pin', { p_token: sesion.token, p_pin_actual: String(pinActual === null || pinActual === undefined ? '' : pinActual), p_pin_nuevo: String(pinNuevo === null || pinNuevo === undefined ? '' : pinNuevo) });
    } catch (error) { res = { error: error }; }
    if (res.error) { return fallo(res.error); }
    var data = res.data || {};
    if (data.ok !== true) {
      if (data.error === 'SESION_INVALIDA') { borrarClave(CLAVES.SESION_LIDER); notificarSesionExpirada('lider'); }
      return falloRpc(data, 'cambiar_pin');
    }
    var guardada = leerJSON(CLAVES.SESION_LIDER);
    if (guardada) { guardada.requiere_cambio = false; guardarJSON(CLAVES.SESION_LIDER, guardada); }
    return { ok: true };
  }

  /* ------------------------------------------------------------------ *
   *  Administración
   * ------------------------------------------------------------------ */

  function clienteAdmin(modo) {
    return modo === 'seguro' ? clienteAuth() : clienteAnon();
  }

  async function listarPerfiles() {
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    var cli = clienteAdmin(modo);
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var res;
    try {
      res = await cli.from('perfiles').select('*').order('aprobado', { ascending: true }).order('nombre_completo', { ascending: true });
    } catch (error) { res = { error: error }; }
    if (res.error) { return fallo(res.error); }
    return { ok: true, perfiles: Array.isArray(res.data) ? res.data : [] };
  }

  async function listarReportes() {
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    var cli = clienteAdmin(modo);
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var res;
    try {
      res = await cli.from('reportes_celulas').select('*').order('fecha_reunion', { ascending: false }).order('created_at', { ascending: false });
    } catch (error) { res = { error: error }; }
    if (res.error) { return fallo(res.error); }
    return { ok: true, reportes: Array.isArray(res.data) ? res.data : [] };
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
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    if (!id || !cambios || typeof cambios !== 'object') { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: {} }; }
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
    if (Object.keys(erroneos).length > 0) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: erroneos }; }
    if (Object.keys(cuerpo).length === 0) { return { ok: false, error: 'VALIDACION', mensaje: errores().mensajeDe('VALIDACION'), campos: {} }; }

    var cli = clienteAdmin(modo);
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }

    // Compatibilidad: protección equivalente al trigger EB001 (no degradar al último admin activo).
    if (modo === 'compatibilidad' && cuerpo.rol !== undefined && !esRolAdmin(cuerpo.rol)) {
      var actual;
      try { actual = await cli.from('perfiles').select('id,rol,aprobado').eq('id', id).limit(1).maybeSingle(); } catch (error) { actual = { error: error }; }
      if (actual.error) { return fallo(actual.error); }
      if (actual.data && esRolAdmin(actual.data.rol) && actual.data.aprobado === true) {
        var otros;
        try { otros = await cli.from('perfiles').select('id').in('rol', ROLES_ADMIN).eq('aprobado', true).neq('id', id); } catch (error) { otros = { error: error }; }
        if (otros.error) { return fallo(otros.error); }
        if (!Array.isArray(otros.data) || otros.data.length === 0) {
          return { ok: false, error: 'ULTIMO_ADMIN', mensaje: errores().mensajeDe('ULTIMO_ADMIN') };
        }
      }
    }

    var res;
    try {
      res = await cli.from('perfiles').update(cuerpo).eq('id', id);
    } catch (error) { res = { error: error }; }
    if (res.error) { return fallo(res.error); }
    emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
    return { ok: true };
  }

  async function aprobarLider(id, pin) {
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    if (!id) { return { ok: false, error: 'NO_ENCONTRADO', mensaje: errores().mensajeDe('NO_ENCONTRADO') }; }
    if (modo === 'seguro') {
      var auth = clienteAuth();
      if (!auth) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
      var res;
      try { res = await auth.rpc('app_admin_aprobar_lider', { p_perfil_id: id, p_pin: String(pin === null || pin === undefined ? '' : pin) }); } catch (error) { res = { error: error }; }
      if (res.error) { return fallo(res.error); }
      var data = res.data || {};
      if (data.ok !== true) { return falloRpc(data); }
      emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
      return { ok: true };
    }
    var cli = clienteAnon();
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var r;
    try { r = await cli.from('perfiles').update({ aprobado: true }).eq('id', id); } catch (error) { r = { error: error }; }
    if (r.error) { return fallo(r.error); }
    emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
    return { ok: true };
  }

  async function suspenderLider(id) {
    var modo = await asegurarModo();
    if (modo === 'error') { return { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }; }
    if (!id) { return { ok: false, error: 'NO_ENCONTRADO', mensaje: errores().mensajeDe('NO_ENCONTRADO') }; }
    if (modo === 'seguro') {
      var auth = clienteAuth();
      if (!auth) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
      var res;
      try { res = await auth.rpc('app_admin_suspender_lider', { p_perfil_id: id }); } catch (error) { res = { error: error }; }
      if (res.error) { return fallo(res.error); }
      var data = res.data || {};
      if (data.ok !== true) { return falloRpc(data); }
      emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
      return { ok: true };
    }
    var cli = clienteAnon();
    if (!cli) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var r;
    try { r = await cli.from('perfiles').update({ aprobado: false }).eq('id', id); } catch (error) { r = { error: error }; }
    if (r.error) { return fallo(r.error); }
    emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
    return { ok: true };
  }

  async function restablecerPin(id, pin) {
    var modo = await asegurarModo();
    if (modo !== 'seguro') { return { ok: false, error: 'RPC_NO_DISPONIBLE', mensaje: errores().mensajeDe('RPC_NO_DISPONIBLE') }; }
    if (!id) { return { ok: false, error: 'NO_ENCONTRADO', mensaje: errores().mensajeDe('NO_ENCONTRADO') }; }
    var auth = clienteAuth();
    if (!auth) { return { ok: false, error: 'CONFIG_INCOMPLETA', mensaje: errores().mensajeDe('CONFIG_INCOMPLETA') }; }
    var res;
    try { res = await auth.rpc('app_admin_restablecer_pin', { p_perfil_id: id, p_pin_nuevo: String(pin === null || pin === undefined ? '' : pin) }); } catch (error) { res = { error: error }; }
    if (res.error) { return fallo(res.error); }
    var data = res.data || {};
    if (data.ok !== true) { return falloRpc(data); }
    emitir('ebenezer:datos-actualizados', { entidad: 'perfiles' });
    return { ok: true };
  }

  function getPerfilAdminMemoria() { return perfilAdminMemoria; }

  return {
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
});
