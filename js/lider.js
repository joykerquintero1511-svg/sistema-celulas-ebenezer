/* ============================================================================
 * js/lider.js — EbenezerLider · Panel del líder celular (lider.html)
 * ----------------------------------------------------------------------------
 * Formulario de reporte (ubicación persistida + campos v3 condicionales),
 * historial con búsqueda y estados, y cambio de PIN en modo seguro.
 * Solo consume EbenezerAPI / EbenezerUI / EbenezerFechas / EbenezerAuth.
 * Expone window.EbenezerLider.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  root.EbenezerLider = factory(root);
})(typeof window !== 'undefined' ? window : this, function (global) {
  'use strict';

  var doc = global.document;
  var SEGMENTOS = ['hombres', 'mujeres', 'jovenes', 'jovencitas', 'ninos'];
  var CATEGORIAS = ['Adultos', 'Jóvenes', 'Niños'];
  var TIPOS = ['Oración', 'Crecimiento', 'Discipulado'];
  var LIMITE_HISTORIAL = 20;

  var estado = {
    iniciado: false,
    perfil: null,
    modo: null,
    capacidades: null,
    ampliados: false,
    moneda: 'Bs',
    requiereCambio: false,
    enviando: false,
    cambiandoPin: false,
    cargandoHistorial: false,
    busqueda: ''
  };

  function $(id) { return doc.getElementById(id); }
  function api() { return global.EbenezerAPI; }
  function ui() { return global.EbenezerUI; }
  function fechas() { return global.EbenezerFechas; }
  function auth() { return global.EbenezerAuth; }
  function errores() { return global.EbenezerErrores; }

  /* ------------------------------------------------------------------ *
   *  Contadores de asistencia
   * ------------------------------------------------------------------ */

  function valorEntero(input) {
    if (!input) { return 0; }
    var texto = String(input.value === null || input.value === undefined ? '' : input.value).trim();
    if (!/^\d+$/.test(texto)) { return NaN; }
    return Number(texto);
  }

  function actualizarBotonesContador() {
    SEGMENTOS.forEach(function (campo) {
      var input = $(campo);
      if (!input) { return; }
      var valor = valorEntero(input);
      var caja = input.closest ? input.closest('.demo-box') : null;
      if (!caja) { return; }
      var menos = caja.querySelector('[data-accion="menos"]');
      var mas = caja.querySelector('[data-accion="mas"]');
      if (menos) { menos.disabled = isNaN(valor) ? false : valor <= 0; }
      if (mas) { mas.disabled = isNaN(valor) ? false : valor >= 10000; }
    });
  }

  function actualizarTotal() {
    var U = ui();
    var total = 0;
    SEGMENTOS.forEach(function (campo) {
      var v = valorEntero($(campo));
      if (!isNaN(v)) { total += v; }
    });
    var salida = $('total-asistentes');
    var hint = $('total-hint');
    if (salida) {
      var anterior = salida.getAttribute('data-valor');
      salida.textContent = U.formatearNumero(total, 0);
      salida.setAttribute('data-valor', String(total));
      if (anterior !== null && anterior !== String(total)) {
        salida.classList.remove('is-flash');
        // reinicia la animación de destello sin estilos inline
        void salida.offsetWidth;
        salida.classList.add('is-flash');
      }
    }
    if (hint) { hint.hidden = total > 0; }
    actualizarBotonesContador();
    return total;
  }

  function cambiarConteo(campo, delta) {
    var input = $(campo);
    if (!input) { return; }
    var U = ui();
    var actual = valorEntero(input);
    if (isNaN(actual)) { actual = 0; }
    var nuevo = Math.min(10000, Math.max(0, actual + (Number(delta) || 0)));
    input.value = String(nuevo);
    U.limpiarError(input, campo + '-error');
    ocultarErrorTotal();
    actualizarTotal();
  }

  function ocultarErrorTotal() {
    var el = $('total-error');
    if (el) { el.textContent = ''; el.hidden = true; }
  }

  /* ------------------------------------------------------------------ *
   *  Contadores de caracteres
   * ------------------------------------------------------------------ */

  function actualizarContadorCaracteres(inputId, contadorId, maximo) {
    var input = $(inputId);
    var contador = $(contadorId);
    if (!input || !contador) { return; }
    var largo = input.value.length;
    contador.textContent = largo + '/' + maximo;
    contador.classList.toggle('is-warning', largo >= maximo * 0.9 && largo < maximo);
    contador.classList.toggle('is-danger', largo >= maximo);
  }

  /* ------------------------------------------------------------------ *
   *  Validación del formulario de reporte
   * ------------------------------------------------------------------ */

  function parsearMonto(texto) {
    var t = String(texto === null || texto === undefined ? '' : texto).trim().replace(/\s/g, '');
    if (t === '') { return { vacio: true, valido: true, valor: null }; }
    if (!/^\d{1,9}([.,]\d{1,2})?$/.test(t)) { return { vacio: false, valido: false, valor: null }; }
    var n = Number(t.replace(',', '.'));
    if (!isFinite(n) || n < 0 || n > 999999999.99) { return { vacio: false, valido: false, valor: null }; }
    return { vacio: false, valido: true, valor: n };
  }

  /** Valida el formulario y devuelve {ok, campos, datos}. No pinta errores. */
  function validarFormularioReporte() {
    var F = fechas();
    var campos = {};
    var hoy = F.hoyCaracas();
    var datos = {};

    var fecha = ($('fecha_reunion') && $('fecha_reunion').value) || '';
    if (fecha === '') { campos.fecha_reunion = 'Selecciona la fecha de la reunión.'; }
    else if (!F.esFechaISO(fecha)) { campos.fecha_reunion = 'Selecciona una fecha válida.'; }
    else if (fecha > hoy) { campos.fecha_reunion = 'La fecha no puede ser futura.'; }
    else if (fecha < '2020-01-01') { campos.fecha_reunion = 'La fecha no puede ser anterior al 01/01/2020.'; }
    datos.fecha_reunion = fecha;

    var categoria = ($('categoria_celula') && $('categoria_celula').value) || '';
    if (categoria === '') { campos.categoria_celula = 'Selecciona la categoría de la célula.'; }
    else if (CATEGORIAS.indexOf(categoria) < 0) { campos.categoria_celula = 'Categoría no válida.'; }
    datos.categoria_celula = categoria;

    var tipo = ($('tipo_celula') && $('tipo_celula').value) || '';
    if (tipo === '') { campos.tipo_celula = 'Selecciona el tipo de célula.'; }
    else if (TIPOS.indexOf(tipo) < 0) { campos.tipo_celula = 'Tipo de célula no válido.'; }
    datos.tipo_celula = tipo;

    var ubicacion = (($('ubicacion') && $('ubicacion').value) || '').trim();
    if (ubicacion === '') { campos.ubicacion = 'Indica la ubicación de la célula.'; }
    else if (ubicacion.length > 200) { campos.ubicacion = 'La ubicación no puede superar los 200 caracteres.'; }
    datos.ubicacion = ubicacion;

    var total = 0;
    SEGMENTOS.forEach(function (segmento) {
      var input = $(segmento);
      var texto = input ? String(input.value).trim() : '0';
      if (texto === '') { texto = '0'; }
      if (!/^\d+$/.test(texto) || Number(texto) > 10000) {
        campos[segmento] = 'Ingresa un número entero entre 0 y 10000.';
        datos[segmento] = 0;
      } else {
        datos[segmento] = Number(texto);
        total += Number(texto);
      }
    });
    if (total < 1) { campos.asistencia = 'Registra al menos 1 asistente en la célula.'; }

    var observaciones = (($('observaciones') && $('observaciones').value) || '').trim();
    if (observaciones.length > 1000) { campos.observaciones = 'Las observaciones no pueden superar los 1000 caracteres.'; }
    datos.observaciones = observaciones;

    if (estado.ampliados) {
      ['visitantes', 'miembros_nuevos'].forEach(function (campo) {
        var input = $(campo);
        var texto = input ? String(input.value).trim() : '';
        if (texto === '') { datos[campo] = null; return; }
        if (!/^\d+$/.test(texto) || Number(texto) > 100000) {
          campos[campo] = 'Ingresa un número entero entre 0 y 100000 o deja el campo vacío.';
          datos[campo] = null;
        } else {
          datos[campo] = Number(texto);
        }
      });
      var monto = parsearMonto($('ofrenda') ? $('ofrenda').value : '');
      if (!monto.valido) {
        campos.ofrenda = 'Ingresa un monto entre 0 y 999.999.999,99 con hasta 2 decimales, o deja el campo vacío.';
        datos.ofrenda = null;
      } else {
        datos.ofrenda = monto.vacio ? null : monto.valor.toFixed(2);
      }
    }

    return { ok: Object.keys(campos).length === 0, campos: campos, datos: datos };
  }

  function pintarErroresReporte(campos) {
    var U = ui();
    var primero = null;
    Object.keys(campos || {}).forEach(function (clave) {
      if (clave === 'asistencia') {
        var totalError = $('total-error');
        if (totalError) { totalError.textContent = campos[clave]; totalError.hidden = false; }
        if (!primero) { primero = $('hombres'); }
        return;
      }
      var input = $(clave);
      if (input) {
        U.marcarError(input, campos[clave]);
        if (!primero) { primero = input; }
      }
    });
    if (primero && primero.focus) { primero.focus(); }
  }

  /* ------------------------------------------------------------------ *
   *  Guardar reporte (F-06)
   * ------------------------------------------------------------------ */

  async function guardarReporte(evento) {
    if (evento && typeof evento.preventDefault === 'function') { evento.preventDefault(); }
    if (estado.enviando) { return; }
    var U = ui();
    var alerta = $('alert-box');
    var boton = $('btn-guardar');
    var form = $('reporte-form');
    U.limpiarErrores(form);
    ocultarErrorTotal();
    U.ocultarAlerta(alerta);

    var validacion = validarFormularioReporte();
    if (!validacion.ok) {
      pintarErroresReporte(validacion.campos);
      U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Revisa el formulario', mensaje: errores().mensajeDe('VALIDACION'), codigo: 'VALIDACION' });
      return;
    }

    estado.enviando = true;
    U.marcarCargando(boton, true);
    var res;
    try {
      res = await api().crearReporte(validacion.datos);
    } catch (error) { res = errores().mapearError(error); }
    estado.enviando = false;
    U.marcarCargando(boton, false);

    if (res && res.ok) {
      U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'Reporte enviado', mensaje: '¡Reporte enviado con éxito! Dios te bendiga.', enfocar: true });
      SEGMENTOS.forEach(function (campo) { var input = $(campo); if (input) { input.value = '0'; } });
      ['observaciones', 'visitantes', 'miembros_nuevos', 'ofrenda'].forEach(function (id) { var input = $(id); if (input) { input.value = ''; } });
      actualizarTotal();
      actualizarContadorCaracteres('observaciones', 'observaciones-contador', 1000);
      await cargarMisReportes();
      return;
    }

    if (!res) { res = { error: 'ERROR_DESCONOCIDO', mensaje: errores().mensajeDe('ERROR_DESCONOCIDO') }; }
    var codigo = res.error || 'ERROR_DESCONOCIDO';
    var mensaje = res.mensaje || errores().mensajeDe(codigo);
    if (codigo === 'SESION_INVALIDA') { return; } // EbenezerAPI ya emitió ebenezer:sesion-expirada
    if (codigo === 'VALIDACION' && res.campos) { pintarErroresReporte(res.campos); }
    if (codigo === 'REPORTE_DUPLICADO') {
      var fechaInput = $('fecha_reunion');
      if (fechaInput) { U.marcarError(fechaInput, mensaje); fechaInput.focus(); }
    }
    U.mostrarAlerta(alerta, {
      tipo: 'error', mensaje: mensaje, codigo: codigo, enfocar: codigo !== 'REPORTE_DUPLICADO',
      accion: codigo === 'ERROR_RED' ? { texto: 'Reintentar', onClick: function () { guardarReporte(); } } : null
    });
  }

  /* ------------------------------------------------------------------ *
   *  Historial (F-07)
   * ------------------------------------------------------------------ */

  function columnasHistorial() { return estado.ampliados ? 13 : 10; }

  function sumarAsistentes(r) {
    return SEGMENTOS.reduce(function (s, k) { return s + (Number(r && r[k]) || 0); }, 0);
  }

  /** Monto decimal (p. ej. 125.5 o "125.50") → centavos enteros con redondeo half-up. */
  function aCentavosLocal(valor) {
    if (valor === null || valor === undefined || valor === '') { return null; }
    var n = Number(String(valor).replace(',', '.'));
    if (!isFinite(n)) { return null; }
    return Math.round(n * 100 + (n >= 0 ? 1e-7 : -1e-7));
  }

  function celda(etiqueta, contenido, clase) {
    var U = ui();
    var td = U.crearElemento('td', { 'data-label': etiqueta, class: clase || '' });
    if (contenido instanceof Node) { td.appendChild(contenido); }
    else if (contenido !== null && contenido !== undefined) { td.textContent = String(contenido); }
    return td;
  }

  function renderizarHistorial(reportes) {
    var U = ui();
    var tbody = $('tbody-mis-reportes');
    var contador = $('contador-historial');
    var tabla = $('tabla-mis-reportes');
    if (!tbody) { return; }
    U.vaciar(tbody);
    if (tabla) { tabla.setAttribute('aria-busy', 'false'); }
    if (contador) { contador.textContent = reportes.length + (reportes.length === 1 ? ' reporte' : ' reportes'); }
    if (reportes.length === 0) {
      if (estado.busqueda) {
        U.renderEstado(tbody, {
          tipo: 'empty', colspan: columnasHistorial(), mensaje: 'No hay reportes que coincidan con la búsqueda.',
          texto: 'Prueba con otra palabra o limpia la búsqueda.',
          accion: { texto: 'Limpiar búsqueda', onClick: function () { var b = $('buscar-reportes'); if (b) { b.value = ''; } estado.busqueda = ''; cargarMisReportes(); } }
        });
      } else {
        U.renderEstado(tbody, {
          tipo: 'empty', colspan: columnasHistorial(), mensaje: 'Aún no has enviado reportes',
          texto: 'Cuando envíes tu primer reporte aparecerá aquí.',
          accion: {
            texto: 'Redactar mi primer reporte', primario: true, onClick: function () {
              var f = $('fecha_reunion');
              if (f) { f.focus(); f.scrollIntoView({ block: 'center' }); }
            }
          }
        });
      }
      return;
    }
    reportes.forEach(function (r) {
      var tr = U.crearElemento('tr');
      tr.appendChild(celda('Fecha', U.fechaLegible(r.fecha_reunion), 'cell-nowrap'));
      tr.appendChild(celda('Ubicación', r.ubicacion ? r.ubicacion : '—', 'cell-wrap'));
      var tdCat = celda('Categoría', null, 'cell-nowrap');
      if (r.categoria_celula) { tdCat.appendChild(U.crearElemento('span', { class: 'badge badge--categoria', text: r.categoria_celula })); }
      else { tdCat.textContent = '—'; }
      tr.appendChild(tdCat);
      tr.appendChild(celda('Tipo', r.tipo_celula || '—'));
      SEGMENTOS.forEach(function (segmento) {
        var etiquetas = { hombres: 'H', mujeres: 'M', jovenes: 'Jóv', jovencitas: 'Jovtas', ninos: 'Niños' };
        tr.appendChild(celda(etiquetas[segmento], U.formatearNumero(Number(r[segmento]) || 0, 0), 'num'));
      });
      var total = sumarAsistentes(r);
      tr.appendChild(celda('Total', U.formatearNumero(total, 0), 'num cell-strong'));
      if (estado.ampliados) {
        tr.appendChild(celda('Visitantes', r.visitantes === null || r.visitantes === undefined ? '—' : U.formatearNumero(r.visitantes, 0), 'num'));
        tr.appendChild(celda('Miembros nuevos', r.miembros_nuevos === null || r.miembros_nuevos === undefined ? '—' : U.formatearNumero(r.miembros_nuevos, 0), 'num'));
        var textoOfrenda = '—';
        if (r.ofrenda !== null && r.ofrenda !== undefined) {
          var centavos = aCentavosLocal(r.ofrenda);
          textoOfrenda = centavos === null ? '—' : U.formatearMoneda(centavos, estado.moneda);
        }
        tr.appendChild(celda('Ofrenda', textoOfrenda, 'num cell-nowrap'));
      }
      tbody.appendChild(tr);
    });
  }

  async function cargarMisReportes() {
    if (!estado.perfil) { return; }
    var U = ui();
    var tbody = $('tbody-mis-reportes');
    var contador = $('contador-historial');
    var tabla = $('tabla-mis-reportes');
    var busqueda = ($('buscar-reportes') && $('buscar-reportes').value) || '';
    estado.busqueda = busqueda.trim();
    estado.cargandoHistorial = true;
    if (tabla) { tabla.setAttribute('aria-busy', 'true'); }
    if (contador) { contador.textContent = estado.busqueda ? 'Buscando…' : 'Cargando…'; }
    U.renderSkeletonFilas(tbody, { filas: 5, columnas: columnasHistorial() });
    var res;
    try {
      res = await api().listarMisReportes({ limite: LIMITE_HISTORIAL, busqueda: estado.busqueda });
    } catch (error) { res = errores().mapearError(error); }
    estado.cargandoHistorial = false;
    if (tabla) { tabla.setAttribute('aria-busy', 'false'); }
    if (!res || !res.ok) {
      var codigo = (res && res.error) || 'ERROR_DESCONOCIDO';
      if (codigo === 'SESION_INVALIDA') { return; } // redirección gestionada por el evento de sesión expirada
      if (contador) { contador.textContent = '0 reportes'; }
      U.renderEstado(tbody, {
        tipo: 'error', colspan: columnasHistorial(), mensaje: 'No se pudo cargar el historial.',
        texto: (res && res.mensaje) || errores().mensajeDe('ERROR_RED'), codigo: codigo,
        accion: { texto: 'Reintentar', dataAccion: 'reintentar-historial', onClick: function () { cargarMisReportes(); } }
      });
      return;
    }
    renderizarHistorial(res.reportes || []);
  }

  /* ------------------------------------------------------------------ *
   *  Cambio de PIN (solo modo seguro)
   * ------------------------------------------------------------------ */

  function mostrarPinBanner(visible) {
    var banner = $('pin-banner');
    if (banner) { banner.hidden = !visible; }
  }

  function limpiarUrlPin() {
    try {
      var params = new URLSearchParams(global.location.search);
      if (params.get('pin') === '1' && global.history && typeof global.history.replaceState === 'function') {
        global.history.replaceState(null, '', global.location.pathname);
      }
    } catch (error) { /* sin historial */ }
  }

  async function enviarCambioPin(evento) {
    if (evento && typeof evento.preventDefault === 'function') { evento.preventDefault(); }
    if (estado.cambiandoPin) { return; }
    var U = ui();
    var form = $('pin-form');
    var alerta = $('pin-msg');
    var boton = $('btn-cambiar-pin');
    var actual = $('pin-actual');
    var nuevo = $('pin-nuevo');
    var confirmar = $('pin-confirmar');
    if (!form || !actual || !nuevo || !confirmar) { return; }
    U.limpiarErrores(form);
    U.ocultarAlerta(alerta);

    var vActual = actual.value;
    var vNuevo = nuevo.value;
    var vConfirmar = confirmar.value;
    var campos = {};
    if (vActual === '') { campos['pin-actual'] = 'Ingresa tu PIN actual.'; }
    else if (!/^[0-9]{4,8}$/.test(vActual)) { campos['pin-actual'] = 'El PIN debe tener entre 4 y 8 dígitos.'; }
    if (vNuevo === '') { campos['pin-nuevo'] = 'Ingresa un PIN nuevo.'; }
    else if (!U.esPinValido(vNuevo)) { campos['pin-nuevo'] = 'El PIN debe tener entre 4 y 8 dígitos, sin secuencias ni dígitos repetidos.'; }
    else if (vNuevo === vActual) { campos['pin-nuevo'] = 'El PIN nuevo debe ser distinto del actual.'; }
    if (vConfirmar === '') { campos['pin-confirmar'] = 'Confirma el PIN nuevo.'; }
    else if (vConfirmar !== vNuevo) { campos['pin-confirmar'] = 'Los PIN no coinciden.'; }
    if (Object.keys(campos).length > 0) {
      var primero = null;
      Object.keys(campos).forEach(function (id) {
        var input = $(id);
        if (input) { U.marcarError(input, campos[id]); if (!primero) { primero = input; } }
      });
      U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Revisa el formulario', mensaje: errores().mensajeDe('VALIDACION'), codigo: 'VALIDACION' });
      if (primero) { primero.focus(); }
      return;
    }

    estado.cambiandoPin = true;
    U.marcarCargando(boton, true);
    var res;
    try { res = await api().cambiarPin(vActual, vNuevo); } catch (error) { res = errores().mapearError(error, 'cambiar_pin'); }
    estado.cambiandoPin = false;
    U.marcarCargando(boton, false);

    if (res && res.ok) {
      estado.requiereCambio = false;
      form.reset();
      mostrarPinBanner(false);
      limpiarUrlPin();
      U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'PIN actualizado', mensaje: 'PIN actualizado. Las demás sesiones se cerraron.', enfocar: true });
      return;
    }
    if (!res) { res = { error: 'ERROR_DESCONOCIDO', mensaje: errores().mensajeDe('ERROR_DESCONOCIDO') }; }
    var codigo = res.error || 'ERROR_DESCONOCIDO';
    if (codigo === 'SESION_INVALIDA') { return; }
    if (codigo === 'PIN_INVALIDO') {
      U.marcarError(nuevo, errores().mensajeDe('PIN_INVALIDO'));
      nuevo.focus();
      return;
    }
    if (codigo === 'CREDENCIALES_INVALIDAS') {
      var texto = 'PIN actual incorrecto.';
      if (res.intentos_restantes !== undefined) { texto += ' Intentos restantes: ' + res.intentos_restantes + '.'; }
      U.marcarError(actual, texto);
      actual.focus();
      return;
    }
    U.mostrarAlerta(alerta, {
      tipo: 'error', mensaje: res.mensaje || errores().mensajeDe(codigo), codigo: codigo, enfocar: true,
      meta: codigo === 'CUENTA_BLOQUEADA' && res.bloqueado_hasta ? (function () { var h = U.horaCaracas(res.bloqueado_hasta); return h ? 'Podrás intentar de nuevo a las ' + h + '.' : ''; })() : '',
      accion: codigo === 'ERROR_RED' ? { texto: 'Reintentar', onClick: function () { enviarCambioPin(); } } : null
    });
  }

  function inicializarCambioPin() {
    var form = $('pin-form');
    if (!form) { return; }
    ['pin-actual', 'pin-nuevo', 'pin-confirmar'].forEach(function (id) {
      var input = $(id);
      if (!input) { return; }
      input.addEventListener('input', function () { ui().limpiarError(input); });
    });
    form.addEventListener('submit', enviarCambioPin);
  }

  /* ------------------------------------------------------------------ *
   *  Inicio del panel
   * ------------------------------------------------------------------ */

  function aplicarCapacidades() {
    var ampliados = estado.ampliados;
    var grupo = $('grupo-v3');
    if (grupo) { grupo.hidden = !ampliados; }
    var aviso = $('aviso-v3');
    if (aviso) { aviso.hidden = ampliados; }
    Array.prototype.forEach.call(doc.querySelectorAll('th[data-v3]'), function (th) { th.hidden = !ampliados; });
    var moneda = $('ofrenda-moneda');
    if (moneda) { moneda.textContent = estado.moneda; }
  }

  async function inicializarPanelLider() {
    if (estado.iniciado) { return; }
    var ctx = await auth().requerirSesionLider();
    if (!ctx) { return; }
    estado.iniciado = true;
    var U = ui();
    var F = fechas();
    estado.perfil = ctx.perfil;
    estado.modo = ctx.modo;
    estado.capacidades = ctx.capacidades;
    estado.ampliados = !!(ctx.capacidades && ctx.capacidades.reportes_ampliados);
    estado.moneda = (ctx.capacidades && ctx.capacidades.moneda) || (global.EBENEZER_CONFIG && global.EBENEZER_CONFIG.MONEDA) || 'Bs';
    estado.requiereCambio = ctx.requiere_cambio === true;

    // Cabecera
    var nombre = $('nav-user-name');
    if (nombre) { nombre.textContent = estado.perfil.nombre_completo || 'Líder'; }
    var celda = $('nav-celula-nombre');
    if (celda) {
      var textoCelda = estado.perfil.nombre_celula || 'Iglesia de Dios en Casa';
      celda.textContent = textoCelda;
      celda.setAttribute('title', textoCelda);
    }

    // Valores iniciales del formulario
    var hoy = F.hoyCaracas();
    var fechaInput = $('fecha_reunion');
    if (fechaInput) { fechaInput.value = hoy; fechaInput.max = hoy; }
    var categoria = $('categoria_celula');
    if (categoria && estado.perfil.categoria_predeterminada && CATEGORIAS.indexOf(estado.perfil.categoria_predeterminada) >= 0) {
      categoria.value = estado.perfil.categoria_predeterminada;
    }
    aplicarCapacidades();
    actualizarTotal();
    actualizarContadorCaracteres('ubicacion', 'ubicacion-contador', 200);
    actualizarContadorCaracteres('observaciones', 'observaciones-contador', 1000);

    // Sección de PIN: solo existe en modo seguro
    var seccionPin = $('seccion-pin');
    if (estado.modo === 'seguro') {
      if (seccionPin) { seccionPin.hidden = false; }
      var pideCambio = estado.requiereCambio;
      try { pideCambio = pideCambio || new URLSearchParams(global.location.search).get('pin') === '1'; } catch (error) { /* sin query */ }
      mostrarPinBanner(pideCambio);
      inicializarCambioPin();
    } else if (seccionPin && seccionPin.parentNode) {
      seccionPin.parentNode.removeChild(seccionPin); // en compatibilidad no hay PIN
    }
    var notaCompat = $('nota-busqueda-compat');
    if (notaCompat) { notaCompat.hidden = estado.modo !== 'compatibilidad'; }

    // Eventos del formulario de reporte
    var form = $('reporte-form');
    if (form) {
      form.addEventListener('submit', guardarReporte);
      Array.prototype.forEach.call(form.querySelectorAll('.counter-btn'), function (boton) {
        boton.addEventListener('click', function () {
          cambiarConteo(boton.getAttribute('data-campo'), boton.getAttribute('data-accion') === 'mas' ? 1 : -1);
        });
      });
      SEGMENTOS.forEach(function (campo) {
        var input = $(campo);
        if (!input) { return; }
        input.addEventListener('input', function () {
          U.limpiarError(input);
          ocultarErrorTotal();
          actualizarTotal();
        });
        input.addEventListener('blur', function () {
          if (input.value !== '' && valorEntero(input) < 0) { input.value = '0'; actualizarTotal(); }
        });
      });
      ['visitantes', 'miembros_nuevos', 'ofrenda'].forEach(function (campo) {
        var input = $(campo);
        if (input) { input.addEventListener('input', function () { U.limpiarError(input); }); }
      });
      ['fecha_reunion', 'categoria_celula', 'tipo_celula', 'ubicacion', 'observaciones'].forEach(function (id) {
        var input = $(id);
        if (input) {
          input.addEventListener('input', function () { U.limpiarError(input); });
          input.addEventListener('change', function () { U.limpiarError(input); });
        }
      });
      var ubicacion = $('ubicacion');
      if (ubicacion) { ubicacion.addEventListener('input', function () { actualizarContadorCaracteres('ubicacion', 'ubicacion-contador', 200); }); }
      var observaciones = $('observaciones');
      if (observaciones) { observaciones.addEventListener('input', function () { actualizarContadorCaracteres('observaciones', 'observaciones-contador', 1000); }); }
      form.addEventListener('keydown', function (evento) {
        if (evento.key === 'Enter' && evento.target && evento.target.tagName === 'INPUT' && evento.target.type !== 'submit') {
          // Enter en un campo envía el reporte (comportamiento nativo del form)
        }
      });
    }

    // Búsqueda en el historial (debounce 250 ms)
    var buscador = $('buscar-reportes');
    if (buscador) {
      var buscarDiferido = U.debounce(function () { cargarMisReportes(); }, 250);
      buscador.addEventListener('input', buscarDiferido);
    }

    await cargarMisReportes();
    U.revelar(doc);
  }

  if (doc) {
    if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', inicializarPanelLider); }
    else { inicializarPanelLider(); }
  }

  return {
    inicializarPanelLider: inicializarPanelLider,
    cambiarConteo: cambiarConteo,
    actualizarTotal: actualizarTotal,
    validarFormularioReporte: validarFormularioReporte,
    guardarReporte: guardarReporte,
    cargarMisReportes: cargarMisReportes,
    inicializarCambioPin: inicializarCambioPin,
    obtenerEstado: function () { return estado; }
  };
});
