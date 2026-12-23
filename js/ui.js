/* ============================================================================
 * js/ui.js — EbenezerUI · Utilidades de UI seguras (DOM, formato, estados)
 * ----------------------------------------------------------------------------
 * Todo dato dinámico se inserta con textContent o crearElemento; nunca se usa
 * innerHTML con datos de BD, URL o entrada del usuario.
 * Expone window.EbenezerUI (y module.exports para pruebas en Node).
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  root.EbenezerUI = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var MAPA_ESCAPE = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

  // Marca el documento como "con JS" para habilitar el revelado progresivo por CSS
  // (sin JS, todo el contenido es visible por defecto).
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.classList.add('js');
  }

  /* ------------------------------------------------------------------ *
   *  Escapado y creación segura de nodos
   * ------------------------------------------------------------------ */

  function escaparHtml(valor) {
    if (valor === null || valor === undefined) { return ''; }
    return String(valor).replace(/[&<>"']/g, function (c) { return MAPA_ESCAPE[c]; });
  }

  function agregarHijos(elemento, hijos) {
    if (hijos === null || hijos === undefined || hijos === false) { return; }
    if (Array.isArray(hijos)) {
      hijos.forEach(function (h) { agregarHijos(elemento, h); });
      return;
    }
    if (typeof hijos === 'string' || typeof hijos === 'number') {
      elemento.appendChild(document.createTextNode(String(hijos)));
      return;
    }
    if (hijos instanceof Node) { elemento.appendChild(hijos); }
  }

  /**
   * Crea un elemento del DOM de forma segura.
   * atributos: { class, text, dataset, onClick, value, checked, disabled, hidden, ... }
   * Se ignoran atributos style y manejadores inline (on*); los eventos se pasan como funciones onClick/onInput/onChange.
   */
  function crearElemento(etiqueta, atributos, hijos) {
    var el = document.createElement(etiqueta);
    var attrs = atributos || {};
    Object.keys(attrs).forEach(function (clave) {
      var valor = attrs[clave];
      if (valor === null || valor === undefined || valor === false) { return; }
      if (clave === 'class' || clave === 'className') { el.className = String(valor); return; }
      if (clave === 'text' || clave === 'textContent') { el.textContent = String(valor); return; }
      if (clave === 'dataset') {
        Object.keys(valor).forEach(function (k) { el.dataset[k] = String(valor[k]); });
        return;
      }
      if (clave === 'style' || clave === 'innerHTML' || clave === 'html') { return; } // prohibido
      if (/^on[A-Z]/.test(clave)) {
        if (typeof valor === 'function') { el.addEventListener(clave.slice(2).toLowerCase(), valor); }
        return;
      }
      if (clave === 'checked' || clave === 'disabled' || clave === 'hidden' || clave === 'selected' || clave === 'required' || clave === 'readOnly') {
        el[clave] = Boolean(valor);
        if (clave === 'disabled' || clave === 'hidden' || clave === 'required') { el.setAttribute(clave === 'readOnly' ? 'readonly' : clave.toLowerCase(), ''); }
        return;
      }
      if (clave === 'value') { el.value = valor === null ? '' : String(valor); return; }
      el.setAttribute(clave, valor === true ? '' : String(valor));
    });
    agregarHijos(el, hijos);
    return el;
  }

  function vaciar(elemento) {
    if (!elemento) { return; }
    while (elemento.firstChild) { elemento.removeChild(elemento.firstChild); }
  }

  /* ------------------------------------------------------------------ *
   *  Alertas accesibles (contenedores persistentes)
   * ------------------------------------------------------------------ */

  var TITULOS_ALERTA = {
    success: 'Operación completada',
    error: 'No se pudo completar la acción',
    warning: 'Aviso',
    info: 'Información',
    compat: 'Modo compatibilidad'
  };
  var ICONOS_ALERTA = { success: '✓', error: '!', warning: '!', info: 'i', compat: '!' };

  /**
   * Muestra una alerta segura dentro de un contenedor persistente.
   * opciones: { tipo, mensaje, titulo, codigo, meta, accion: {texto, onClick, dataAccion}, enfocar }
   */
  function mostrarAlerta(elemento, opciones) {
    if (!elemento) { return null; }
    var op = opciones || {};
    var tipo = Object.prototype.hasOwnProperty.call(ICONOS_ALERTA, op.tipo) ? op.tipo : 'error';
    var mensaje = op.mensaje === null || op.mensaje === undefined ? '' : String(op.mensaje);
    vaciar(elemento);
    elemento.className = 'alert alert--' + tipo;
    elemento.hidden = false;
    elemento.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
    elemento.setAttribute('aria-live', tipo === 'error' ? 'assertive' : 'polite');
    elemento.setAttribute('aria-atomic', 'true');
    if (op.codigo) { elemento.setAttribute('data-codigo', String(op.codigo)); } else { elemento.removeAttribute('data-codigo'); }
    if (!elemento.hasAttribute('tabindex')) { elemento.setAttribute('tabindex', '-1'); }

    elemento.appendChild(crearElemento('span', { class: 'alert__icon', 'aria-hidden': 'true', text: ICONOS_ALERTA[tipo] }));
    var cuerpo = crearElemento('div', { class: 'alert__body' });
    var titulo = op.titulo === null ? '' : (op.titulo || TITULOS_ALERTA[tipo]);
    if (titulo) { cuerpo.appendChild(crearElemento('p', { class: 'alert__title', text: titulo })); }
    if (mensaje) {
      var p = crearElemento('p', { class: 'alert__text', text: mensaje });
      if (tipo === 'error' && op.codigo) { p.appendChild(crearElemento('span', { class: 'alert__code', text: ' (Código: ' + op.codigo + ')' })); }
      cuerpo.appendChild(p);
    }
    if (op.meta) { cuerpo.appendChild(crearElemento('p', { class: 'alert__meta', text: String(op.meta) })); }
    elemento.appendChild(cuerpo);

    if (op.accion && op.accion.texto) {
      var boton = crearElemento('button', {
        type: 'button', class: 'btn btn--ghost btn--sm alert__action', text: String(op.accion.texto), onClick: op.accion.onClick
      });
      if (op.accion.dataAccion) { boton.setAttribute('data-accion', String(op.accion.dataAccion)); }
      elemento.appendChild(boton);
    }
    if (op.enfocar && typeof elemento.focus === 'function') {
      try { elemento.focus({ preventScroll: false }); } catch (e) { elemento.focus(); }
    }
    return elemento;
  }

  function ocultarAlerta(elemento) {
    if (!elemento) { return; }
    vaciar(elemento);
    elemento.hidden = true;
    elemento.removeAttribute('data-codigo');
  }

  /* ------------------------------------------------------------------ *
   *  Estados de tabla y skeletons
   * ------------------------------------------------------------------ */

  function textoBotonAccion(accion) {
    return typeof accion === 'string' ? accion : (accion && accion.texto) || '';
  }

  /**
   * Pinta una fila de estado en el tbody de una tabla con colspan calculado.
   * opciones: { tipo: 'empty'|'error'|'forbidden'|'unavailable', mensaje, texto, colspan, codigo, accion }
   */
  function renderEstado(tbody, opciones) {
    if (!tbody) { return null; }
    var op = opciones || {};
    var tipo = op.tipo || 'empty';
    var colspan = Math.max(1, parseInt(op.colspan, 10) || 1);
    var iconos = { empty: '▤', error: '⚠', forbidden: '🔒', unavailable: 'ℹ' };
    vaciar(tbody);
    var tr = crearElemento('tr', { class: 'table-state' });
    var td = crearElemento('td', { colspan: String(colspan) });
    var rol = (tipo === 'error' || tipo === 'forbidden') ? 'alert' : 'status';
    var caja = crearElemento('div', { class: 'state state--' + tipo + ' state--compact', role: rol });
    caja.appendChild(crearElemento('span', { class: 'state__icon', 'aria-hidden': 'true', text: iconos[tipo] || iconos.empty }));
    caja.appendChild(crearElemento('h3', { class: 'state__title', text: String(op.mensaje || 'Sin datos') }));
    if (op.texto) { caja.appendChild(crearElemento('p', { class: 'state__text', text: String(op.texto) })); }
    if (op.codigo) { caja.appendChild(crearElemento('p', { class: 'state__code', text: 'Código: ' + op.codigo })); }
    if (op.accion) {
      var acciones = crearElemento('div', { class: 'state__actions' });
      var boton = crearElemento('button', {
        type: 'button',
        class: 'btn ' + ((tipo === 'empty' && op.accion.primario) ? 'btn--primary' : 'btn--outline') + ' btn--sm',
        text: textoBotonAccion(op.accion),
        onClick: op.accion.onClick
      });
      if (op.accion.dataAccion) { boton.setAttribute('data-accion', String(op.accion.dataAccion)); }
      acciones.appendChild(boton);
      caja.appendChild(acciones);
    }
    td.appendChild(caja);
    tr.appendChild(td);
    tbody.appendChild(tr);
    return tr;
  }

  function renderSkeletonFilas(tbody, opciones) {
    if (!tbody) { return null; }
    var op = opciones || {};
    var filas = Math.max(1, parseInt(op.filas, 10) || 3);
    var columnas = Math.max(1, parseInt(op.columnas, 10) || 1);
    vaciar(tbody);
    var tr = crearElemento('tr', { class: 'table-state table-state--loading' });
    var td = crearElemento('td', { colspan: String(columnas) });
    var region = crearElemento('div', { class: 'skeleton-region', role: 'status', 'aria-busy': 'true' });
    region.appendChild(crearElemento('span', { class: 'visually-hidden', text: 'Cargando…' }));
    var caja = crearElemento('div', { 'aria-hidden': 'true' });
    for (var i = 0; i < filas; i += 1) { caja.appendChild(crearElemento('div', { class: 'skeleton skeleton--row' })); }
    region.appendChild(caja);
    td.appendChild(region);
    tr.appendChild(td);
    tbody.appendChild(tr);
    return tr;
  }

  /* ------------------------------------------------------------------ *
   *  Formularios: errores de campo y estado de carga
   * ------------------------------------------------------------------ */

  function idErrorDe(campo, idError) {
    return idError || (campo && campo.id ? campo.id + '-error' : null);
  }

  function marcarError(campo, mensaje, idError) {
    if (!campo) { return; }
    campo.classList.add('is-invalid');
    campo.setAttribute('aria-invalid', 'true');
    var elError = idErrorDe(campo, idError) ? document.getElementById(idError || (campo.id + '-error')) : null;
    if (elError) { elError.textContent = String(mensaje || ''); elError.hidden = false; }
  }

  function limpiarError(campo, idError) {
    if (!campo) { return; }
    campo.classList.remove('is-invalid');
    campo.removeAttribute('aria-invalid');
    var elError = idErrorDe(campo, idError) ? document.getElementById(idError || (campo.id + '-error')) : null;
    if (elError) { elError.textContent = ''; elError.hidden = true; }
  }

  function limpiarErrores(form) {
    if (!form) { return; }
    Array.prototype.forEach.call(form.querySelectorAll('.is-invalid'), function (el) {
      el.classList.remove('is-invalid'); el.removeAttribute('aria-invalid');
    });
    Array.prototype.forEach.call(form.querySelectorAll('.form-error'), function (el) {
      el.textContent = ''; el.hidden = true;
    });
  }

  /** Marca/desmarca un botón como en carga (conserva su texto y ancho). */
  function marcarCargando(boton, cargando) {
    if (!boton) { return; }
    boton.classList.toggle('is-loading', Boolean(cargando));
    boton.disabled = Boolean(cargando);
    if (cargando) { boton.setAttribute('aria-busy', 'true'); } else { boton.removeAttribute('aria-busy'); }
  }

  /* ------------------------------------------------------------------ *
   *  Utilidades generales
   * ------------------------------------------------------------------ */

  function debounce(fn, ms) {
    var temporizador = null;
    var espera = typeof ms === 'number' ? ms : 250;
    return function () {
      var contexto = this;
      var args = arguments;
      if (temporizador) { clearTimeout(temporizador); }
      temporizador = setTimeout(function () { temporizador = null; fn.apply(contexto, args); }, espera);
    };
  }

  function descargarBlob(nombre, blob) {
    try {
      var url = URL.createObjectURL(blob);
      var enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = String(nombre || 'archivo');
      enlace.rel = 'noopener';
      enlace.hidden = true;
      document.body.appendChild(enlace);
      enlace.click();
      setTimeout(function () {
        if (enlace.parentNode) { enlace.parentNode.removeChild(enlace); }
        URL.revokeObjectURL(url);
      }, 500);
      return true;
    } catch (error) {
      return false;
    }
  }

  var FORMATO_ENTERO = null;
  var FORMATO_DECIMAL = {};
  function formatearNumero(n, decimales) {
    if (n === null || n === undefined || n === '' || !isFinite(Number(n))) { return '—'; }
    var d = Number(decimales) || 0;
    var formato;
    if (d === 0) {
      if (!FORMATO_ENTERO) { FORMATO_ENTERO = new Intl.NumberFormat('es-VE', { minimumFractionDigits: 0, maximumFractionDigits: 0 }); }
      formato = FORMATO_ENTERO;
    } else {
      if (!FORMATO_DECIMAL[d]) { FORMATO_DECIMAL[d] = new Intl.NumberFormat('es-VE', { minimumFractionDigits: d, maximumFractionDigits: d }); }
      formato = FORMATO_DECIMAL[d];
    }
    return formato.format(Number(n));
  }

  /** Formatea centavos enteros como «Bs 1.234,56». */
  function formatearMoneda(centavos, moneda) {
    if (centavos === null || centavos === undefined || centavos === '' || !isFinite(Number(centavos))) { return '—'; }
    return (moneda || 'Bs') + ' ' + formatearNumero(Number(centavos) / 100, 2);
  }

  /** 'YYYY-MM-DD' (o ISO con fecha al inicio) → 'DD/MM/YYYY'. */
  function fechaLegible(iso) {
    if (!iso) { return ''; }
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) { return String(iso); }
    return m[3] + '/' + m[2] + '/' + m[1];
  }

  /** Marca de tiempo ISO → fecha y hora en America/Caracas: 'DD/MM/YYYY a las HH:MM'. */
  function fechaHoraCaracas(iso) {
    if (!iso) { return ''; }
    var fecha = (iso instanceof Date) ? iso : new Date(iso);
    if (isNaN(fecha.getTime())) { return ''; }
    try {
      var partes = new Intl.DateTimeFormat('es-VE', {
        timeZone: 'America/Caracas', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false
      }).formatToParts(fecha);
      var mapa = {};
      partes.forEach(function (p) { mapa[p.type] = p.value; });
      var hora = mapa.hour === '24' ? '00' : mapa.hour;
      return mapa.day + '/' + mapa.month + '/' + mapa.year + ' a las ' + hora + ':' + mapa.minute;
    } catch (error) {
      return fecha.toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  /** Hora 'HH:MM' en America/Caracas para marcas de tiempo (p. ej. bloqueado_hasta). */
  function horaCaracas(iso) {
    if (!iso) { return ''; }
    var fecha = (iso instanceof Date) ? iso : new Date(iso);
    if (isNaN(fecha.getTime())) { return ''; }
    try {
      var partes = new Intl.DateTimeFormat('es-VE', { timeZone: 'America/Caracas', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(fecha);
      var mapa = {};
      partes.forEach(function (p) { mapa[p.type] = p.value; });
      return (mapa.hour === '24' ? '00' : mapa.hour) + ':' + mapa.minute;
    } catch (error) { return ''; }
  }

  /* ------------------------------------------------------------------ *
   *  Validaciones de cliente compartidas (el servidor manda)
   * ------------------------------------------------------------------ */

  function normalizarTelefono(telefono) {
    return String(telefono === null || telefono === undefined ? '' : telefono).replace(/[\s\-().]/g, '');
  }

  function telefonoValido(telefono) {
    return /^\+?[0-9]{7,15}$/.test(normalizarTelefono(telefono));
  }

  /** Reglas del contrato: 4–8 dígitos, sin dígitos repetidos ni secuencia asc/desc. */
  function esPinValido(pin) {
    var texto = String(pin === null || pin === undefined ? '' : pin);
    if (!/^[0-9]{4,8}$/.test(texto)) { return false; }
    var ascendente = true;
    var descendente = true;
    var igual = true;
    for (var i = 1; i < texto.length; i += 1) {
      var actual = texto.charCodeAt(i);
      var previo = texto.charCodeAt(i - 1);
      if (actual !== previo + 1) { ascendente = false; }
      if (actual !== previo - 1) { descendente = false; }
      if (actual !== previo) { igual = false; }
    }
    return !(igual || ascendente || descendente);
  }

  /* ------------------------------------------------------------------ *
   *  Movimiento: revelado, contadores y toasts
   * ------------------------------------------------------------------ */

  function prefiereMovimientoReducido() {
    return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  /** Revela con retardo escalonado los elementos [data-reveal] (el contenido es visible por defecto). */
  function revelar(raiz) {
    var contenedor = raiz || document;
    var nodos = Array.prototype.slice.call(contenedor.querySelectorAll('[data-reveal]'));
    if (nodos.length === 0) { return; }
    var inmediato = prefiereMovimientoReducido() || typeof IntersectionObserver !== 'function';
    if (inmediato) {
      nodos.forEach(function (n) { n.classList.add('is-revealed'); });
      return;
    }
    var observador = new IntersectionObserver(function (entradas) {
      entradas.forEach(function (entrada) {
        if (!entrada.isIntersecting) { return; }
        var el = entrada.target;
        // El retardo escalonado (60 ms por índice, máx. 6) se aplica por CSS con :nth-child; sin estilos inline.
        el.classList.add('is-revealed');
        observador.unobserve(el);
      });
    }, { threshold: 0.12 });
    nodos.forEach(function (n) { if (!n.classList.contains('is-revealed')) { observador.observe(n); } });
  }

  /** Contador ascendente de 0 al valor final (700 ms, easeOutCubic); con reduced-motion es inmediato. */
  function animarContador(elemento, valorFinal, formateador) {
    if (!elemento || typeof valorFinal !== 'number' || !isFinite(valorFinal)) { return; }
    var fmt = typeof formateador === 'function' ? formateador : function (v) { return formatearNumero(v, 0); };
    var previo = elemento.getAttribute('data-valor');
    elemento.setAttribute('data-valor', String(valorFinal));
    if (prefiereMovimientoReducido() || previo === String(valorFinal) || typeof requestAnimationFrame !== 'function') {
      elemento.textContent = fmt(valorFinal);
      return;
    }
    var inicio = null;
    var duracion = 700;
    function paso(ts) {
      if (inicio === null) { inicio = ts; }
      var p = Math.min(1, (ts - inicio) / duracion);
      var suave = 1 - Math.pow(1 - p, 3);
      elemento.textContent = fmt(valorFinal * suave);
      if (p < 1) { requestAnimationFrame(paso); } else { elemento.textContent = fmt(valorFinal); }
    }
    requestAnimationFrame(paso);
  }

  /** Toast accesible (máx. 3 visibles). tipo: success | error | info. */
  function mostrarToast(region, opciones) {
    if (!region) { return null; }
    var op = opciones || {};
    var tipo = (op.tipo === 'error' || op.tipo === 'info') ? op.tipo : 'success';
    var duracion = typeof op.duracion === 'number' ? op.duracion : (tipo === 'error' ? 8000 : 5000);
    while (region.children.length >= 3) { region.removeChild(region.firstChild); }
    var iconos = { success: '✓', error: '!', info: 'i' };
    var toast = crearElemento('div', { class: 'toast toast--' + tipo, role: 'status' });
    toast.appendChild(crearElemento('span', { class: 'toast__icon', 'aria-hidden': 'true', text: iconos[tipo] }));
    var cuerpo = crearElemento('div', { class: 'toast__body' });
    if (op.titulo) { cuerpo.appendChild(crearElemento('p', { class: 'toast__title', text: String(op.titulo) })); }
    cuerpo.appendChild(crearElemento('p', { class: 'toast__text', text: String(op.texto || '') }));
    toast.appendChild(cuerpo);
    var cerrado = false;
    var temporizador = null;
    function cerrar() {
      if (cerrado) { return; }
      cerrado = true;
      if (temporizador) { clearTimeout(temporizador); }
      if (toast.parentNode) { toast.parentNode.removeChild(toast); }
    }
    function programar() { if (duracion > 0) { temporizador = setTimeout(cerrar, duracion); } }
    var boton = crearElemento('button', { type: 'button', class: 'toast__close', 'aria-label': 'Cerrar notificación', text: '×', onClick: cerrar });
    toast.appendChild(boton);
    toast.addEventListener('mouseenter', function () { if (temporizador) { clearTimeout(temporizador); temporizador = null; } });
    toast.addEventListener('mouseleave', function () { if (!cerrado) { programar(); } });
    toast.addEventListener('focusin', function () { if (temporizador) { clearTimeout(temporizador); temporizador = null; } });
    toast.addEventListener('focusout', function () { if (!cerrado) { programar(); } });
    region.appendChild(toast);
    programar();
    return toast;
  }

  return {
    escaparHtml: escaparHtml,
    crearElemento: crearElemento,
    vaciar: vaciar,
    mostrarAlerta: mostrarAlerta,
    ocultarAlerta: ocultarAlerta,
    renderEstado: renderEstado,
    renderSkeletonFilas: renderSkeletonFilas,
    debounce: debounce,
    descargarBlob: descargarBlob,
    formatearNumero: formatearNumero,
    formatearMoneda: formatearMoneda,
    fechaLegible: fechaLegible,
    fechaHoraCaracas: fechaHoraCaracas,
    horaCaracas: horaCaracas,
    // Utilidades adicionales compartidas por las pantallas
    marcarError: marcarError,
    limpiarError: limpiarError,
    limpiarErrores: limpiarErrores,
    marcarCargando: marcarCargando,
    normalizarTelefono: normalizarTelefono,
    telefonoValido: telefonoValido,
    esPinValido: esPinValido,
    prefiereMovimientoReducido: prefiereMovimientoReducido,
    revelar: revelar,
    animarContador: animarContador,
    mostrarToast: mostrarToast
  };
});
