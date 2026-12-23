/* ============================================================================
 * js/auth.js — EbenezerAuth · Puente UI ↔ EbenezerAPI (acceso, registro, sesión)
 * ----------------------------------------------------------------------------
 * Responsabilidades:
 *   - Pintar el modo detectado (#modo-banner, #mode-pill) y ajustar la UI.
 *   - Login de líder y de administración (seguro o compatibilidad).
 *   - Registro de líder (solicitud pendiente).
 *   - Proteger páginas internas (requerirSesionLider / requerirSesionAdmin).
 *   - Cerrar sesión y gestionar la redirección por sesión expirada.
 * Expone window.EbenezerAuth.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  root.EbenezerAuth = factory(root);
})(typeof window !== 'undefined' ? window : this, function (global) {
  'use strict';

  var doc = global.document;
  var TEXTO_COMPAT = 'Modo compatibilidad temporal: los datos no están protegidos. Aplica las migraciones con el instalador.';
  var CLAVES_SESION = ['ebenezer_sesion_lider', 'ebenezer_compat_lider', 'ebenezer_compat_admin'];
  var redirigiendo = false;
  var oyenteExpiracionRegistrado = false;

  function $(id) { return doc.getElementById(id); }
  function api() { return global.EbenezerAPI; }
  function ui() { return global.EbenezerUI; }
  function errores() { return global.EbenezerErrores; }
  function cfg() { return global.EBENEZER_CONFIG || {}; }
  function esPaginaAcceso() { return !!(doc.body && doc.body.classList.contains('auth-body')); }
  function version() { return cfg().APP_VERSION || '3.0.0'; }

  function navegar(url) { global.location.href = url; }

  function limpiarSesionesLocales() {
    try {
      CLAVES_SESION.forEach(function (clave) { global.sessionStorage.removeItem(clave); });
      for (var i = global.sessionStorage.length - 1; i >= 0; i -= 1) {
        var k = global.sessionStorage.key(i);
        if (k && /^sb-.*-auth-token$/.test(k)) { global.sessionStorage.removeItem(k); }
      }
    } catch (error) { /* almacenamiento no disponible */ }
  }

  function manejarSesionExpirada() {
    if (redirigiendo) { return; }
    redirigiendo = true;
    limpiarSesionesLocales();
    if (esPaginaAcceso()) {
      // Ya estamos en la pantalla de acceso: solo mostrar el aviso sin recargar.
      redirigiendo = false;
      mostrarAvisoUrl();
      return;
    }
    navegar('index.html?sesion=expirada');
  }

  function registrarOyenteExpiracion() {
    if (oyenteExpiracionRegistrado || !api()) { return; }
    oyenteExpiracionRegistrado = true;
    api().on('ebenezer:sesion-expirada', manejarSesionExpirada);
  }

  /* ------------------------------------------------------------------ *
   *  Banner de modo y píldora de modo
   * ------------------------------------------------------------------ */

  function actualizarPildora(modo) {
    var pill = $('mode-pill');
    if (!pill) { return; }
    var conVersion = !esPaginaAcceso();
    var texto;
    if (modo === 'seguro') { texto = 'Modo seguro' + (conVersion ? ' · v' + version() : ''); }
    else if (modo === 'compatibilidad') { texto = 'Modo compatibilidad' + (conVersion ? ' · v' + version() : ''); }
    else { texto = 'Modo no disponible'; }
    pill.textContent = texto;
    pill.setAttribute('data-modo', modo || 'error');
  }

  /** Muestra en #modo-banner el estado de detección, compatibilidad o error. */
  function pintarBanner(modo, detalle) {
    var banner = $('modo-banner');
    actualizarPildora(modo);
    if (!banner) { return; }
    var U = ui();
    if (!U) { return; }
    U.vaciar(banner);
    banner.removeAttribute('role');
    banner.setAttribute('aria-live', 'polite');
    if (modo === 'seguro') {
      banner.hidden = true;
      banner.className = 'mode-banner';
      banner.removeAttribute('data-accion');
      return;
    }
    if (modo === 'compatibilidad') {
      banner.hidden = false;
      banner.className = 'mode-banner mode-banner--compat';
      banner.setAttribute('role', 'status');
      banner.appendChild(U.crearElemento('span', { class: 'mode-banner__icon', 'aria-hidden': 'true', text: '!' }));
      banner.appendChild(U.crearElemento('p', { class: 'mode-banner__text', text: TEXTO_COMPAT }));
      return;
    }
    if (modo === 'error') {
      var info = detalle && detalle.error ? detalle.error : { codigo: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') };
      banner.hidden = false;
      banner.className = 'mode-banner mode-banner--error';
      banner.setAttribute('role', 'alert');
      banner.appendChild(U.crearElemento('span', { class: 'mode-banner__icon', 'aria-hidden': 'true', text: '!' }));
      banner.appendChild(U.crearElemento('p', { class: 'mode-banner__text', text: info.mensaje || errores().mensajeDe('ERROR_RED') }));
      banner.appendChild(U.crearElemento('button', {
        type: 'button', class: 'btn btn--outline btn--sm mode-banner__action', text: 'Reintentar', 'data-accion': 'reintentar-modo',
        onClick: function () { reintentarDeteccion(); }
      }));
      return;
    }
    // 'detectando'
    banner.hidden = false;
    banner.className = 'mode-banner mode-banner--loading';
    banner.setAttribute('aria-busy', 'true');
    banner.appendChild(U.crearElemento('span', { class: 'skeleton skeleton--text mode-banner__skeleton', 'aria-hidden': 'true' }));
    banner.appendChild(U.crearElemento('span', { class: 'visually-hidden', text: 'Detectando modo de operación…' }));
  }

  var alCambiarModo = null; // callback opcional de la página

  function reintentarDeteccion() {
    pintarBanner('detectando');
    api().detectarModo({ forzar: true }).then(function (res) {
      pintarBanner(res.modo, res);
      if (typeof alCambiarModo === 'function') { alCambiarModo(res); }
    });
  }

  /**
   * Detecta el modo, pinta banner/píldora y devuelve el resultado.
   * @param {function} [callback] se invoca con el resultado (modo, capacidades, error)
   */
  async function detectarYAplicar(callback) {
    pintarBanner('detectando');
    var res = await api().detectarModo();
    pintarBanner(res.modo, res);
    if (typeof callback === 'function') { callback(res); }
    return res;
  }

  /* ------------------------------------------------------------------ *
   *  Avisos de URL (index.html)
   * ------------------------------------------------------------------ */

  function limpiarParametrosUrl() {
    try {
      if (global.history && typeof global.history.replaceState === 'function') {
        global.history.replaceState(null, '', global.location.pathname + global.location.hash);
      }
    } catch (error) { /* sin historial */ }
  }

  function mostrarAvisoUrl() {
    var alerta = $('auth-msg');
    if (!alerta) { return; }
    var U = ui();
    var params;
    try { params = new URLSearchParams(global.location.search); } catch (error) { return; }
    if (params.get('registrado') === '1') {
      U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'Solicitud enviada', mensaje: '¡Solicitud enviada! Tu cuenta quedó pendiente de aprobación por el administrador.', enfocar: true });
      limpiarParametrosUrl();
    } else if (params.get('sesion') === 'expirada') {
      U.mostrarAlerta(alerta, { tipo: 'info', titulo: 'Sesión expirada', mensaje: errores().mensajeDe('SESION_INVALIDA'), enfocar: true });
      limpiarParametrosUrl();
    } else if (params.get('sesion') === 'sin-perfil') {
      U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Acceso no disponible', mensaje: errores().mensajeDe('SIN_PERFIL_ADMIN'), enfocar: true });
      limpiarParametrosUrl();
    }
  }

  /* ------------------------------------------------------------------ *
   *  Helpers de formulario
   * ------------------------------------------------------------------ */

  function campo(id) { return $(id); }

  function habilitarBoton(boton, activo) {
    if (!boton) { return; }
    boton.disabled = !activo;
    if (activo) { boton.removeAttribute('aria-disabled'); } else { boton.setAttribute('aria-disabled', 'true'); }
  }

  function enfocarPrimerInvalido(form) {
    if (!form) { return; }
    var invalido = form.querySelector('.is-invalid');
    if (invalido && typeof invalido.focus === 'function') { invalido.focus(); }
  }

  function pintarCampos(campos, mapa) {
    var U = ui();
    var primero = null;
    Object.keys(campos || {}).forEach(function (clave) {
      var idCampo = (mapa && mapa[clave]) || clave;
      var input = campo(idCampo);
      if (!input) { return; }
      U.marcarError(input, campos[clave]);
      if (!primero) { primero = input; }
    });
    if (primero) { primero.focus(); }
    return !!primero;
  }

  function limpiarFormulario(form) {
    var U = ui();
    U.limpiarErrores(form);
  }

  function metaBloqueo(res) {
    if (res && res.bloqueado_hasta) {
      var hora = ui().horaCaracas(res.bloqueado_hasta);
      if (hora) { return 'Podrás intentar de nuevo a las ' + hora + '.'; }
    }
    return '';
  }

  /* ------------------------------------------------------------------ *
   *  SCR-01 · Acceso (index.html)
   * ------------------------------------------------------------------ */

  function aplicarVisibilidadAcceso(modo, capacidades) {
    var grupoPin = $('grupo-pin');
    var grupoEmail = $('grupo-admin-email');
    var etiquetaClave = $('admin-password-label');
    var ayudaTelefono = $('telefono-help');
    var ayudaClave = $('admin-password-help');
    var esSeguro = modo === 'seguro';
    if (grupoPin) { grupoPin.hidden = !esSeguro; }
    if (grupoEmail) { grupoEmail.hidden = !esSeguro; }
    var inputPin = $('pin');
    if (inputPin) { inputPin.disabled = !esSeguro; }
    var inputEmail = $('admin-email');
    if (inputEmail) { inputEmail.disabled = !esSeguro; }
    if (etiquetaClave) {
      if (esSeguro) {
        etiquetaClave.textContent = 'Contraseña';
        if (ayudaClave) { ayudaClave.textContent = 'Contraseña de tu cuenta de administración.'; }
      } else {
        etiquetaClave.textContent = 'Clave de administración';
        if (ayudaClave) { ayudaClave.textContent = 'Clave administrativa legada. Este modo no es seguro.'; }
      }
    }
    if (ayudaTelefono) {
      ayudaTelefono.textContent = esSeguro
        ? 'Ej.: 0412-1234567. Se guarda sin espacios, guiones ni paréntesis.'
        : 'En modo compatibilidad solo necesitas tu teléfono. Se guarda sin espacios, guiones ni paréntesis.';
    }
    var inputClave = $('admin-password');
    if (inputClave) {
      if (esSeguro) { inputClave.setAttribute('autocomplete', 'current-password'); inputClave.placeholder = 'Tu contraseña'; }
      else { inputClave.setAttribute('autocomplete', 'off'); inputClave.placeholder = 'Clave administrativa'; }
    }
    // Acceso admin legado deshabilitado si no hay hash configurado o falta crypto.subtle.
    var botonAdmin = $('btn-admin-login');
    var avisoCompat = $('admin-compat-aviso');
    if (!esSeguro && modo === 'compatibilidad' && botonAdmin) {
      var tieneHash = String(cfg().ADMIN_COMPAT_HASH || '') !== '';
      var tieneSubtle = !!(global.crypto && global.crypto.subtle && typeof global.TextEncoder === 'function');
      if (!tieneHash || !tieneSubtle) {
        habilitarBoton(botonAdmin, false);
        if (avisoCompat) {
          avisoCompat.hidden = false;
          avisoCompat.textContent = !tieneHash
            ? 'El acceso administrativo no está disponible: el modo compatibilidad no está configurado.'
            : 'El acceso administrativo en modo compatibilidad requiere un contexto seguro (HTTPS o localhost).';
        }
      } else {
        habilitarBoton(botonAdmin, true);
        if (avisoCompat) { avisoCompat.hidden = true; avisoCompat.textContent = ''; }
      }
    } else if (botonAdmin) {
      if (avisoCompat) { avisoCompat.hidden = true; avisoCompat.textContent = ''; }
    }
  }

  function inicializarAcceso() {
    registrarOyenteExpiracion();
    var U = ui();
    if (!U || !api()) { return; }
    var formLider = $('login-form');
    var formAdmin = $('admin-login-form');
    var alerta = $('auth-msg');
    var toggle = $('admin-toggle');
    var cajaAdmin = $('admin-login-box');
    var btnLogin = $('btn-login');
    var btnAdmin = $('btn-admin-login');
    var estado = { modo: null, capacidades: null, enviando: false };

    mostrarAvisoUrl();

    function bloquearFormularios(activo) {
      habilitarBoton(btnLogin, activo);
      habilitarBoton(btnAdmin, activo);
      if (formLider) { formLider.setAttribute('aria-busy', activo ? 'false' : 'true'); }
      if (formAdmin) { formAdmin.setAttribute('aria-busy', activo ? 'false' : 'true'); }
    }

    function aplicarResultado(res) {
      estado.modo = res.modo;
      estado.capacidades = res.capacidades || null;
      aplicarVisibilidadAcceso(res.modo, res.capacidades);
      var hayModo = res.modo === 'seguro' || res.modo === 'compatibilidad';
      bloquearFormularios(hayModo);
      if (res.modo === 'seguro' || res.modo === 'compatibilidad') {
        if ($('admin-password') && $('admin-password').value === '') { habilitarBoton(btnAdmin, true); }
      }
    }

    function irSegunSesion(sesion) {
      if (!sesion) { return; }
      if (sesion.tipo === 'admin') { navegar('admin.html'); }
      else if (sesion.tipo === 'lider') { navegar(sesion.requiere_cambio ? 'lider.html?pin=1' : 'lider.html'); }
    }

    (async function iniciar() {
      bloquearFormularios(false);
      if (formLider) { formLider.setAttribute('aria-busy', 'true'); }
      if (formAdmin) { formAdmin.setAttribute('aria-busy', 'true'); }
      var res = await detectarYAplicar(aplicarResultado);
      if (res.modo === 'seguro' || res.modo === 'compatibilidad') {
        try { irSegunSesion(await api().sesionActual()); } catch (error) { /* sin sesión */ }
      }
      U.revelar(doc);
    })();

    /* --- Toggle del panel de administración --- */
    if (toggle && cajaAdmin) {
      toggle.addEventListener('click', function () {
        var abierto = toggle.getAttribute('aria-expanded') === 'true';
        var nuevo = !abierto;
        toggle.setAttribute('aria-expanded', nuevo ? 'true' : 'false');
        toggle.classList.toggle('is-active', nuevo);
        cajaAdmin.hidden = !nuevo;
        if (nuevo) {
          var primero = (estado.modo === 'seguro') ? $('admin-email') : $('admin-password');
          if (primero && !primero.disabled) { primero.focus(); }
        } else {
          toggle.focus();
        }
      });
    }

    /* --- Login de líder --- */
    if (formLider) {
      var limpiarErrorLider = function (evento) {
        var objetivo = evento.target;
        if (objetivo && objetivo.id) { U.limpiarError(objetivo); }
      };
      var tel = $('telefono');
      var pin = $('pin');
      if (tel) { tel.addEventListener('input', limpiarErrorLider); }
      if (pin) { pin.addEventListener('input', limpiarErrorLider); }

      formLider.addEventListener('submit', async function (evento) {
        evento.preventDefault();
        if (estado.enviando) { return; }
        if (estado.modo !== 'seguro' && estado.modo !== 'compatibilidad') { return; }
        limpiarFormulario(formLider);
        U.ocultarAlerta(alerta);
        var telefono = tel ? tel.value : '';
        var valorPin = pin ? pin.value : '';
        var erroresCampo = {};
        if (String(telefono).trim() === '') { erroresCampo.telefono = 'Ingresa tu número de teléfono.'; }
        else if (!api().telefonoValido(telefono)) { erroresCampo.telefono = 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).'; }
        if (estado.modo === 'seguro') {
          if (String(valorPin) === '') { erroresCampo.pin = 'Ingresa tu PIN.'; }
          else if (!/^[0-9]{4,8}$/.test(String(valorPin))) { erroresCampo.pin = 'El PIN debe tener entre 4 y 8 dígitos.'; }
        }
        if (Object.keys(erroresCampo).length > 0) { pintarCampos(erroresCampo); return; }

        estado.enviando = true;
        U.marcarCargando(btnLogin, true);
        var res;
        try { res = await api().loginLider(telefono, valorPin); } catch (error) { res = errores().mapearError(error); }
        estado.enviando = false;
        U.marcarCargando(btnLogin, false);
        if (res && res.ok) { navegar(res.requiere_cambio ? 'lider.html?pin=1' : 'lider.html'); return; }
        if (!res) { res = { error: 'ERROR_DESCONOCIDO', mensaje: errores().mensajeDe('ERROR_DESCONOCIDO') }; }
        if (res.campos) { pintarCampos(res.campos); }
        var codigo = res.error || 'ERROR_DESCONOCIDO';
        var mensaje = res.mensaje || errores().mensajeDe(codigo);
        var meta = '';
        if (codigo === 'CREDENCIALES_INVALIDAS' && res.intentos_restantes !== undefined) { meta = 'Intentos restantes: ' + res.intentos_restantes + '.'; }
        if (codigo === 'CUENTA_BLOQUEADA') { meta = metaBloqueo(res); }
        var tipo = codigo === 'PENDIENTE_APROBACION' ? 'warning' : 'error';
        U.mostrarAlerta(alerta, {
          tipo: tipo, mensaje: mensaje, codigo: codigo, meta: meta, enfocar: true,
          accion: codigo === 'ERROR_RED' ? { texto: 'Reintentar', onClick: function () { if (formLider.requestSubmit) { formLider.requestSubmit(); } } } : null
        });
        if (codigo === 'CREDENCIALES_INVALIDAS') {
          var foco = (estado.modo === 'seguro' && pin) ? pin : alerta;
          if (foco && foco.focus) { foco.focus(); }
        }
      });
    }

    /* --- Login de administración --- */
    if (formAdmin) {
      var limpiarErrorAdmin = function (evento) {
        var objetivo = evento.target;
        if (objetivo && objetivo.id) { U.limpiarError(objetivo); }
      };
      var email = $('admin-email');
      var clave = $('admin-password');
      if (email) { email.addEventListener('input', limpiarErrorAdmin); }
      if (clave) { clave.addEventListener('input', limpiarErrorAdmin); }

      formAdmin.addEventListener('submit', async function (evento) {
        evento.preventDefault();
        if (estado.enviando) { return; }
        if (estado.modo !== 'seguro' && estado.modo !== 'compatibilidad') { return; }
        limpiarFormulario(formAdmin);
        U.ocultarAlerta(alerta);
        var seguro = estado.modo === 'seguro';
        var correo = email ? email.value.trim() : '';
        var secreto = clave ? clave.value : '';
        var erroresCampo = {};
        if (seguro) {
          if (correo === '') { erroresCampo['admin-email'] = 'Ingresa tu correo electrónico.'; }
          else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) { erroresCampo['admin-email'] = 'Ingresa un correo electrónico válido.'; }
          if (secreto === '') { erroresCampo['admin-password'] = 'Ingresa tu contraseña.'; }
        } else if (secreto.trim() === '') {
          erroresCampo['admin-password'] = 'Ingresa la clave de administración.';
        }
        if (Object.keys(erroresCampo).length > 0) { pintarCampos(erroresCampo); return; }

        estado.enviando = true;
        U.marcarCargando(btnAdmin, true);
        var res;
        try {
          res = await api().loginAdmin(seguro ? { email: correo, password: secreto } : { clave: secreto });
        } catch (error) { res = errores().mapearError(error); }
        estado.enviando = false;
        U.marcarCargando(btnAdmin, false);
        if (!seguro) { aplicarVisibilidadAcceso(estado.modo, estado.capacidades); }
        if (res && res.ok) { navegar('admin.html'); return; }
        if (!res) { res = { error: 'ERROR_DESCONOCIDO', mensaje: errores().mensajeDe('ERROR_DESCONOCIDO') }; }
        if (res.campos) { pintarCampos(res.campos); }
        var codigo = res.error || 'ERROR_DESCONOCIDO';
        var mensaje = res.mensaje || errores().mensajeDe(codigo);
        var soloAviso = (codigo === 'NO_AUTORIZADO' && !seguro);
        U.mostrarAlerta(alerta, {
          tipo: soloAviso ? 'warning' : 'error', mensaje: mensaje, codigo: codigo, enfocar: true,
          accion: codigo === 'ERROR_RED' ? { texto: 'Reintentar', onClick: function () { if (formAdmin.requestSubmit) { formAdmin.requestSubmit(); } } } : null
        });
        if (!res.campos && clave && codigo === 'AUTH_INVALIDA') { clave.focus(); }
      });
    }
  }

  /* ------------------------------------------------------------------ *
   *  SCR-02 · Registro (registro.html)
   * ------------------------------------------------------------------ */

  function inicializarRegistro() {
    registrarOyenteExpiracion();
    var U = ui();
    if (!U || !api()) { return; }
    var form = $('registro-form');
    var alerta = $('auth-msg');
    var btn = $('btn-registro');
    var nota = $('registro-nota');
    var nombre = $('reg-nombre');
    var telefono = $('reg-telefono');
    var categoria = $('reg-categoria');
    var estado = { modo: null, enviando: false };
    var mapaCampos = { nombre_completo: 'reg-nombre', telefono: 'reg-telefono', categoria_predeterminada: 'reg-categoria' };

    function aplicarResultado(res) {
      estado.modo = res.modo;
      var seguro = res.modo === 'seguro';
      if (nota) {
        nota.textContent = seguro
          ? 'Tu solicitud quedará pendiente hasta que la administración la apruebe y te asigne un PIN.'
          : 'Tu solicitud quedará pendiente de aprobación por la administración.';
      }
      var activo = res.modo === 'seguro' || res.modo === 'compatibilidad';
      habilitarBoton(btn, activo);
      if (form) { form.setAttribute('aria-busy', activo ? 'false' : 'true'); }
    }

    (async function iniciar() {
      habilitarBoton(btn, false);
      if (form) { form.setAttribute('aria-busy', 'true'); }
      var res = await detectarYAplicar(aplicarResultado);
      if (res.modo === 'seguro' || res.modo === 'compatibilidad') {
        try {
          var sesion = await api().sesionActual();
          if (sesion) { navegar(sesion.tipo === 'admin' ? 'admin.html' : (sesion.requiere_cambio ? 'lider.html?pin=1' : 'lider.html')); }
        } catch (error) { /* sin sesión */ }
      }
      U.revelar(doc);
    })();

    if (!form) { return; }
    [nombre, telefono, categoria].forEach(function (el) {
      if (!el) { return; }
      var limpiar = function () { U.limpiarError(el); };
      el.addEventListener('input', limpiar);
      el.addEventListener('change', limpiar);
    });

    form.addEventListener('submit', async function (evento) {
      evento.preventDefault();
      if (estado.enviando) { return; }
      if (estado.modo !== 'seguro' && estado.modo !== 'compatibilidad') { return; }
      limpiarFormulario(form);
      U.ocultarAlerta(alerta);
      var valorNombre = nombre ? nombre.value.trim() : '';
      var valorTel = telefono ? telefono.value : '';
      var valorCat = categoria ? categoria.value : '';
      var erroresCampo = {};
      if (valorNombre === '') { erroresCampo.nombre_completo = 'Ingresa tu nombre y apellido.'; }
      else if (valorNombre.length < 3 || valorNombre.length > 120) { erroresCampo.nombre_completo = 'El nombre debe tener entre 3 y 120 caracteres.'; }
      if (String(valorTel).trim() === '') { erroresCampo.telefono = 'Ingresa tu número de teléfono.'; }
      else if (!api().telefonoValido(valorTel)) { erroresCampo.telefono = 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).'; }
      if (!valorCat) { erroresCampo.categoria_predeterminada = 'Selecciona la categoría principal de tu célula.'; }
      if (Object.keys(erroresCampo).length > 0) { pintarCampos(erroresCampo, mapaCampos); return; }

      estado.enviando = true;
      U.marcarCargando(btn, true);
      var res;
      try {
        res = await api().registrarLider({ nombre_completo: valorNombre, telefono: valorTel, categoria_predeterminada: valorCat });
      } catch (error) { res = errores().mapearError(error); }
      estado.enviando = false;
      U.marcarCargando(btn, false);
      if (res && res.ok) { navegar('index.html?registrado=1'); return; }
      if (!res) { res = { error: 'ERROR_DESCONOCIDO', mensaje: errores().mensajeDe('ERROR_DESCONOCIDO') }; }
      var codigo = res.error || 'ERROR_DESCONOCIDO';
      var mensaje = res.mensaje || errores().mensajeDe(codigo);
      if (codigo === 'TELEFONO_REGISTRADO') {
        if (telefono) { U.marcarError(telefono, mensaje); telefono.focus(); }
        U.mostrarAlerta(alerta, {
          tipo: 'error', mensaje: mensaje, codigo: codigo, enfocar: false,
          accion: { texto: 'Inicia sesión', onClick: function () { navegar('index.html'); } }
        });
        return;
      }
      if (res.campos) { pintarCampos(res.campos, mapaCampos); }
      U.mostrarAlerta(alerta, {
        tipo: 'error', mensaje: mensaje, codigo: codigo, enfocar: true,
        accion: codigo === 'ERROR_RED' ? { texto: 'Reintentar', onClick: function () { if (form.requestSubmit) { form.requestSubmit(); } } } : null
      });
    });
  }

  /* ------------------------------------------------------------------ *
   *  Páginas internas
   * ------------------------------------------------------------------ */

  function configurarBotonSalir() {
    var boton = $('btn-salir');
    if (!boton || boton.getAttribute('data-salir-listo') === '1') { return; }
    boton.setAttribute('data-salir-listo', '1');
    boton.addEventListener('click', function () { cerrarSesion(); });
  }

  async function cerrarSesion() {
    var boton = $('btn-salir');
    if (boton) { boton.disabled = true; }
    try { await api().cerrarSesion(); } catch (error) { limpiarSesionesLocales(); }
    limpiarSesionesLocales();
    navegar('index.html');
  }

  /**
   * Protege lider.html: exige sesión de líder válida (token en seguro; sesión
   * local + perfil aprobado en compatibilidad). Redirige si no la hay.
   */
  async function requerirSesionLider(opciones) {
    registrarOyenteExpiracion();
    var op = opciones || {};
    var redirigir = op.redirigir !== false;
    var res = await detectarYAplicar(null);
    if (res.modo !== 'seguro' && res.modo !== 'compatibilidad') {
      if (redirigir) { navegar('index.html'); }
      return null;
    }
    var habia = api().haySesionGuardada('lider');
    var sesion = null;
    try { sesion = await api().sesionActual('lider'); } catch (error) { sesion = null; }
    if (!sesion) {
      if (redirigir) { navegar(habia ? 'index.html?sesion=expirada' : 'index.html'); }
      return null;
    }
    configurarBotonSalir();
    return { perfil: sesion.perfil, requiere_cambio: sesion.requiere_cambio === true, modo: res.modo, capacidades: res.capacidades || null };
  }

  /**
   * Protege admin.html y reportes.html: exige sesión de administración válida.
   */
  async function requerirSesionAdmin(opciones) {
    registrarOyenteExpiracion();
    var op = opciones || {};
    var redirigir = op.redirigir !== false;
    var res = await detectarYAplicar(null);
    if (res.modo !== 'seguro' && res.modo !== 'compatibilidad') {
      if (redirigir) { navegar('index.html'); }
      return null;
    }
    var habia = api().haySesionGuardada('admin');
    var sesion = null;
    try { sesion = await api().sesionActual('admin'); } catch (error) { sesion = null; }
    if (!sesion) {
      if (redirigir) { navegar(habia ? 'index.html?sesion=expirada' : 'index.html'); }
      return null;
    }
    configurarBotonSalir();
    return { perfil: sesion.perfil, modo: res.modo, capacidades: res.capacidades || null };
  }

  /* ------------------------------------------------------------------ *
   *  Arranque automático de las pantallas de acceso y registro
   * ------------------------------------------------------------------ */
  function autoIniciar() {
    if (!doc || !api() || !ui()) { return; }
    if (doc.getElementById('login-form')) { inicializarAcceso(); }
    else if (doc.getElementById('registro-form')) { inicializarRegistro(); }
  }
  if (doc) {
    if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', autoIniciar); }
    else { autoIniciar(); }
  }

  return {
    TEXTO_COMPAT: TEXTO_COMPAT,
    detectarYAplicar: detectarYAplicar,
    pintarBanner: pintarBanner,
    inicializarAcceso: inicializarAcceso,
    inicializarRegistro: inicializarRegistro,
    requerirSesionLider: requerirSesionLider,
    requerirSesionAdmin: requerirSesionAdmin,
    cerrarSesion: cerrarSesion,
    configurarBotonSalir: configurarBotonSalir
  };
});
