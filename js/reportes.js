/* ============================================================================
 * js/reportes.js — EbenezerReportesUI · Controlador del motor de reportes
 * ----------------------------------------------------------------------------
 * reportes.html: lee filtros de la URL (validados), carga reportes y perfiles
 * en paralelo, construye el informe con EbenezerReportes.construirInforme y lo
 * pinta con EbenezerInformeUI. Exporta CSV / Excel / PDF (impresión).
 * Expone window.EbenezerReportesUI.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  root.EbenezerReportesUI = factory(root);
})(typeof window !== 'undefined' ? window : this, function (global) {
  'use strict';

  var doc = global.document;
  var TAMANO_PAGINA = 25;
  var TIPOS_PERIODO = ['semana', 'mes', 'anio', 'personalizado'];
  var CATEGORIAS = ['Adultos', 'Jóvenes', 'Niños'];
  var TIPOS_CELULA = ['Oración', 'Crecimiento', 'Discipulado'];
  var INICIOS_SEMANA = ['lunes', 'domingo'];
  var CONTROL_IDS = ['periodo', 'fecha_referencia', 'desde', 'hasta', 'inicio_semana', 'red', 'sector', 'celula', 'lider_id', 'categoria', 'tipo', 'q'];

  var estado = {
    iniciado: false,
    modo: null,
    capacidades: null,
    perfil: null,
    moneda: 'Bs',
    inicioSemanaDefecto: 'lunes',
    reportes: [],
    lideres: [],
    cargado: false,
    cargando: false,
    informe: null,
    paginaDetalle: 1,
    filtros: { red: null, sector: null, celula: null, lider_id: null, categoria: null, tipo: null, q: null }
  };

  function $(id) { return doc.getElementById(id); }
  function api() { return global.EbenezerAPI; }
  function ui() { return global.EbenezerUI; }
  function fechas() { return global.EbenezerFechas; }
  function core() { return global.EbenezerReportes; }
  function exportador() { return global.EbenezerExport; }
  function informeUI() { return global.EbenezerInformeUI; }
  function errores() { return global.EbenezerErrores; }

  function disponibilidad() {
    var cap = estado.capacidades || {};
    var ampliados = cap.reportes_ampliados === true;
    return { visitantes: ampliados, miembros_nuevos: ampliados, ofrenda: ampliados, red_sector: cap.red_sector === true };
  }

  function control(id) { return $(id); }

  function valorControl(id) {
    var el = control(id);
    return el ? String(el.value === null || el.value === undefined ? '' : el.value).trim() : '';
  }

  /* ------------------------------------------------------------------ *
   *  URL y filtros
   * ------------------------------------------------------------------ */

  function primerDiaMes(fechaISO) {
    var p = fechas().parseFechaISO(fechaISO);
    return p ? fechas().formatearFechaISO(p.anio, p.mes, 1) : fechaISO;
  }

  /** Lee y valida los filtros de la URL; devuelve solo valores válidos. */
  function leerFiltrosDeURL() {
    var salida = {};
    var params;
    try { params = new URLSearchParams(global.location.search); } catch (error) { return salida; }
    var F = fechas();
    var hoy = F.hoyCaracas();
    var periodo = params.get('periodo');
    if (TIPOS_PERIODO.indexOf(periodo) >= 0) { salida.periodo = periodo; }
    var ref = params.get('ref');
    if (F.esFechaISO(ref)) { salida.fecha_referencia = ref; }
    var inicio = params.get('inicio_semana');
    if (INICIOS_SEMANA.indexOf(inicio) >= 0) { salida.inicio_semana = inicio; }
    var red = params.get('red');
    if (red && red.length <= 100) { salida.red = red; }
    var sector = params.get('sector');
    if (sector && sector.length <= 100) { salida.sector = sector; }
    var celula = params.get('celula');
    if (celula && celula.length <= 120) { salida.celula = celula; }
    var lider = params.get('lider_id');
    if (lider && lider.length <= 64) { salida.lider_id = lider; }
    var categoria = params.get('categoria');
    if (CATEGORIAS.indexOf(categoria) >= 0) { salida.categoria = categoria; }
    var tipo = params.get('tipo');
    if (TIPOS_CELULA.indexOf(tipo) >= 0) { salida.tipo = tipo; }
    var q = params.get('q');
    if (q && q.trim() !== '' && q.length <= 120) { salida.q = q.trim(); }
    // Rango personalizado: solo se acepta si es válido; si no, se usan los valores por defecto.
    var refEfectiva = salida.fecha_referencia || hoy;
    var desde = params.get('desde');
    var hasta = params.get('hasta');
    if (desde !== null || hasta !== null) {
      var validacion = F.validarRango(desde || '', hasta || '');
      if (validacion.ok) { salida.desde = desde; salida.hasta = hasta; }
    }
    if (salida.periodo === 'personalizado' && (!salida.desde || !salida.hasta)) {
      salida.desde = primerDiaMes(refEfectiva);
      salida.hasta = refEfectiva > hoy ? hoy : refEfectiva;
    }
    return salida;
  }

  function filtrosEfectivosDeControles() {
    var d = disponibilidad();
    var f = {
      red: d.red_sector ? valorControl('red') : '',
      sector: d.red_sector ? valorControl('sector') : '',
      celula: valorControl('celula'),
      lider_id: valorControl('lider_id'),
      categoria: CATEGORIAS.indexOf(valorControl('categoria')) >= 0 ? valorControl('categoria') : '',
      tipo: TIPOS_CELULA.indexOf(valorControl('tipo')) >= 0 ? valorControl('tipo') : '',
      q: valorControl('q')
    };
    return f;
  }

  /** Escribe los filtros aplicados en la URL con history.replaceState. */
  function escribirFiltrosEnURL(filtros) {
    var f = filtros || filtrosEfectivosDeControles();
    var params = new URLSearchParams();
    params.set('periodo', f.periodo || valorControl('periodo') || 'mes');
    params.set('ref', f.fecha_referencia || valorControl('fecha_referencia') || fechas().hoyCaracas());
    params.set('inicio_semana', f.inicio_semana || valorControl('inicio_semana') || estado.inicioSemanaDefecto);
    if (params.get('periodo') === 'personalizado') {
      if (f.desde || valorControl('desde')) { params.set('desde', f.desde || valorControl('desde')); }
      if (f.hasta || valorControl('hasta')) { params.set('hasta', f.hasta || valorControl('hasta')); }
    }
    ['red', 'sector', 'celula', 'lider_id', 'categoria', 'tipo', 'q'].forEach(function (k) {
      var v = f[k] === null || f[k] === undefined ? '' : String(f[k]);
      if (v !== '') { params.set(k, v); }
    });
    try {
      if (global.history && typeof global.history.replaceState === 'function') {
        global.history.replaceState(null, '', global.location.pathname + '?' + params.toString());
      }
    } catch (error) { /* sin historial */ }
  }

  function actualizarVisibilidadFechas() {
    var esPersonalizado = valorControl('periodo') === 'personalizado';
    var grupoRef = $('grupo-fecha-referencia');
    var ref = control('fecha_referencia');
    if (grupoRef) { grupoRef.hidden = esPersonalizado; }
    if (ref) { ref.disabled = esPersonalizado; }
    ['grupo-desde', 'grupo-hasta'].forEach(function (id) { var g = $(id); if (g) { g.hidden = !esPersonalizado; } });
    ['desde', 'hasta'].forEach(function (id) { var c = control(id); if (c) { c.disabled = !esPersonalizado; } });
    if (esPersonalizado) {
      var hoy = fechas().hoyCaracas();
      var refValor = fechas().esFechaISO(valorControl('fecha_referencia')) ? valorControl('fecha_referencia') : hoy;
      if (!valorControl('desde')) { control('desde').value = primerDiaMes(refValor); }
      if (!valorControl('hasta')) { control('hasta').value = refValor > hoy ? hoy : refValor; }
    }
  }

  function ocultarErroresFiltros() {
    ['fecha_referencia-error', 'desde-error', 'hasta-error'].forEach(function (id) {
      var el = $(id);
      if (el) { el.textContent = ''; el.hidden = true; }
    });
    ['fecha_referencia', 'desde', 'hasta'].forEach(function (id) { var c = control(id); if (c) { c.classList.remove('is-invalid'); c.removeAttribute('aria-invalid'); } });
  }

  function validarControles() {
    var F = fechas();
    var erroresCampo = {};
    var tipo = valorControl('periodo');
    if (TIPOS_PERIODO.indexOf(tipo) < 0) { tipo = 'mes'; }
    var ref = valorControl('fecha_referencia');
    var desde = valorControl('desde');
    var hasta = valorControl('hasta');
    var periodo = null;
    if (tipo === 'personalizado') {
      var validacion = F.validarRango(desde, hasta);
      if (!validacion.ok) {
        if (validacion.errores.desde) { erroresCampo.desde = validacion.errores.desde; }
        if (validacion.errores.hasta) { erroresCampo.hasta = validacion.errores.hasta; }
      } else {
        try { periodo = F.resolverPeriodo({ tipo: tipo, desde: desde, hasta: hasta, inicioSemana: valorControl('inicio_semana') }); } catch (error) { erroresCampo.hasta = 'El rango seleccionado no es válido.'; }
      }
    } else {
      if (!F.esFechaISO(ref)) {
        erroresCampo.fecha_referencia = 'Selecciona una fecha de referencia válida.';
      } else {
        try { periodo = F.resolverPeriodo({ tipo: tipo, fechaReferencia: ref, inicioSemana: valorControl('inicio_semana') || estado.inicioSemanaDefecto }); } catch (error) { erroresCampo.fecha_referencia = 'Selecciona una fecha de referencia válida.'; }
      }
    }
    return { ok: Object.keys(erroresCampo).length === 0, errores: erroresCampo, periodo: periodo };
  }

  function mostrarErroresFiltros(erroresCampo) {
    var U = ui();
    var primero = null;
    ['fecha_referencia', 'desde', 'hasta'].forEach(function (id) {
      var c = control(id);
      if (erroresCampo[id] && c) {
        U.marcarError(c, erroresCampo[id]);
        if (!primero) { primero = c; }
      }
    });
    if (primero) { primero.focus(); }
  }

  /* ------------------------------------------------------------------ *
   *  Catálogo de filtros y chips
   * ------------------------------------------------------------------ */

  function valoresDistintos(campo) {
    var vistos = {};
    estado.lideres.forEach(function (l) { var v = l && l[campo]; if (v !== null && v !== undefined && String(v).trim() !== '') { vistos[String(v)] = true; } });
    return Object.keys(vistos).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  }

  function rellenarSelect(select, opciones, valorActual) {
    var U = ui();
    if (!select) { return; }
    var etiquetaVacia = select.getAttribute('data-vacio') || '';
    var doc = global.document;
    U.vaciar(select);
    select.appendChild(U.crearElemento('option', { value: '', text: etiquetaVacia }));
    opciones.forEach(function (op) { select.appendChild(U.crearElemento('option', { value: op.valor, text: op.etiqueta })); });
    var existe = opciones.some(function (op) { return op.valor === valorActual; });
    select.value = existe ? valorActual : '';
  }

  function poblarCatalogo() {
    var red = control('red');
    var sector = control('sector');
    var d = disponibilidad();
    if (red) { red.setAttribute('data-vacio', 'Todas las redes'); rellenarSelect(red, valoresDistintos('red').map(function (v) { return { valor: v, etiqueta: v }; }), valorControl('red')); red.disabled = !d.red_sector; }
    if (sector) { sector.setAttribute('data-vacio', 'Todos los sectores'); rellenarSelect(sector, valoresDistintos('sector').map(function (v) { return { valor: v, etiqueta: v }; }), valorControl('sector')); sector.disabled = !d.red_sector; }
    var redHelp = $('red-help');
    var sectorHelp = $('sector-help');
    if (redHelp) { redHelp.hidden = d.red_sector; }
    if (sectorHelp) { sectorHelp.hidden = d.red_sector; }

    var celula = control('celula');
    if (celula) {
      var opcionesCelula = valoresDistintos('nombre_celula').map(function (v) { return { valor: v, etiqueta: v }; });
      opcionesCelula.push({ valor: core().SIN_CELULA, etiqueta: 'Sin célula' });
      celula.setAttribute('data-vacio', 'Todas las células');
      rellenarSelect(celula, opcionesCelula, valorControl('celula'));
    }

    var lider = control('lider_id');
    if (lider) {
      var enReportes = {};
      (estado.reportes || []).forEach(function (r) { if (r && r.lider_id) { enReportes[r.lider_id] = true; } });
      var opcionesLider = (estado.lideres || []).filter(function (l) {
        return l && (l.rol === 'lider_celula' || enReportes[l.id]);
      }).map(function (l) {
        var etiquetaEstado = l.aprobado === true ? '' : (l.suspendido_en ? ' (Suspendido)' : ' (Pendiente)');
        return { valor: l.id, etiqueta: (l.nombre_completo || 'Líder') + ' · ' + (l.nombre_celula || 'Sin célula') + etiquetaEstado };
      }).sort(function (a, b) { return a.etiqueta.localeCompare(b.etiqueta, 'es'); });
      lider.setAttribute('data-vacio', 'Todos los líderes');
      rellenarSelect(lider, opcionesLider, valorControl('lider_id'));
    }
  }

  function construirChips() {
    var U = ui();
    var cont = $('filtros-activos');
    if (!cont) { return; }
    U.vaciar(cont);
    var f = filtrosEfectivosDeControles();
    var chips = [];
    if (f.red) { chips.push({ texto: 'Red: ' + f.red, etiqueta: 'Red', id: 'red' }); }
    if (f.sector) { chips.push({ texto: 'Sector: ' + f.sector, etiqueta: 'Sector', id: 'sector' }); }
    if (f.celula) { chips.push({ texto: 'Célula: ' + (f.celula === core().SIN_CELULA ? 'Sin célula' : f.celula), etiqueta: 'Célula', id: 'celula' }); }
    if (f.lider_id) {
      var sel = control('lider_id');
      var textoLider = sel && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : f.lider_id;
      chips.push({ texto: 'Líder: ' + textoLider, etiqueta: 'Líder', id: 'lider_id' });
    }
    if (f.categoria) { chips.push({ texto: 'Categoría: ' + f.categoria, etiqueta: 'Categoría', id: 'categoria' }); }
    if (f.tipo) { chips.push({ texto: 'Tipo de célula: ' + f.tipo, etiqueta: 'Tipo de célula', id: 'tipo' }); }
    if (f.q) { chips.push({ texto: 'Búsqueda: “' + f.q + '”', etiqueta: 'Búsqueda', id: 'q' }); }
    if (valorControl('periodo') !== 'mes') {
      var selP = control('periodo');
      chips.push({ texto: 'Período: ' + (selP && selP.options[selP.selectedIndex] ? selP.options[selP.selectedIndex].textContent : valorControl('periodo')), etiqueta: 'Período', id: 'periodo' });
    }
    cont.hidden = chips.length === 0;
    chips.forEach(function (chip) {
      var caja = U.crearElemento('span', { class: 'filter-chip' });
      caja.appendChild(U.crearElemento('span', { text: chip.texto }));
      var quitar = U.crearElemento('button', {
        type: 'button', class: 'filter-chip__remove', 'aria-label': 'Quitar filtro ' + chip.etiqueta, text: '×',
        onClick: function () { quitarFiltro(chip.id); }
      });
      caja.appendChild(quitar);
      cont.appendChild(caja);
    });
  }

  function quitarFiltro(id) {
    if (id === 'periodo') {
      control('periodo').value = 'mes';
      actualizarVisibilidadFechas();
    } else if (id === 'red' || id === 'sector') {
      if (control(id) && !control(id).disabled) { control(id).value = ''; }
    } else {
      var c = control(id);
      if (c) { c.value = ''; }
    }
    aplicarFiltros();
  }

  /* ------------------------------------------------------------------ *
   *  Aplicar filtros y renderizar
   * ------------------------------------------------------------------ */

  function aplicarFiltros(opciones) {
    var op = opciones || {};
    var U = ui();
    var alerta = $('alert-reportes');
    ocultarErroresFiltros();
    var validacion = validarControles();
    if (!validacion.ok) {
      mostrarErroresFiltros(validacion.errores);
      U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Revisa los filtros', mensaje: errores().mensajeDe('VALIDACION'), codigo: 'VALIDACION' });
      return false;
    }
    if (!estado.cargado) { return false; }

    var f = filtrosEfectivosDeControles();
    // Si un valor seleccionado ya no existe en el catálogo, se restablece a vacío.
    ['red', 'sector', 'celula', 'lider_id'].forEach(function (id) {
      var sel = control(id);
      if (sel && sel.value !== '' && sel.selectedIndex < 0) { sel.value = ''; f[id] = ''; }
      if (sel && sel.value !== '' && sel.options[sel.selectedIndex] && sel.options[sel.selectedIndex].value !== sel.value) { sel.value = ''; f[id] = ''; }
    });
    estado.filtros = { red: f.red || null, sector: f.sector || null, celula: f.celula || null, lider_id: f.lider_id || null, categoria: f.categoria || null, tipo: f.tipo || null, q: f.q || null };

    estado.informe = core().construirInforme({
      reportes: estado.reportes,
      lideres: estado.lideres,
      filtros: estado.filtros,
      periodo: validacion.periodo,
      disponibilidad: disponibilidad(),
      moneda: estado.moneda,
      modo: estado.modo,
      ahora: new Date()
    });
    estado.paginaDetalle = 1;
    escribirFiltrosEnURL({
      periodo: valorControl('periodo'), fecha_referencia: valorControl('fecha_referencia'), inicio_semana: valorControl('inicio_semana'),
      desde: valorControl('desde'), hasta: valorControl('hasta'), red: f.red || '', sector: f.sector || '', celula: f.celula || '', lider_id: f.lider_id || '',
      categoria: f.categoria || '', tipo: f.tipo || '', q: f.q || ''
    });
    renderizarInforme();
    construirChips();
    if (op.explicito) {
      U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'Informe actualizado', mensaje: 'Informe actualizado.' });
    } else {
      U.ocultarAlerta(alerta);
    }
    return true;
  }

  function renderizarInforme() {
    var inf = estado.informe;
    var U = ui();
    if (!inf) { return; }
    var per = $('reporte-periodo');
    if (per) { per.textContent = inf.periodo.etiqueta; }
    var gen = $('reporte-generado');
    if (gen) { gen.textContent = 'Generado el ' + U.fechaHoraCaracas(inf.generado_en); }
    renderizarKpis();
    renderizarSeries();
    renderizarAlertas();
    renderizarDesgloses();
    renderizarDetalle();
    // Ocultar skeletons de gráficos
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-skeleton'), function (s) { s.hidden = true; });
    habilitarExportaciones(true);
    informeUI().pintarImpresion(inf);
  }

  function renderizarKpis() { informeUI().pintarKpis(estado.informe); }

  function renderizarSeries() { informeUI().pintarGraficos(estado.informe); }

  function renderizarAlertas() { informeUI().renderInactivos(estado.informe, 'tabla-inactivos', 'tbody-inactivos'); }

  function renderizarDesgloses() {
    var inf = estado.informe;
    var I = informeUI();
    I.renderPorPeriodo(inf, 'tabla-por-periodo', 'tbody-por-periodo');
    I.renderPorLider(inf, 'tabla-por-lider', 'tbody-por-lider');
    I.renderPorCelula(inf, 'tabla-por-celula', 'tbody-por-celula');
    I.renderPorCategoriaTipo(inf, 'categoria', 'tabla-por-categoria', 'tbody-por-categoria', 'Categoría');
    I.renderPorCategoriaTipo(inf, 'tipo', 'tabla-por-tipo', 'tbody-por-tipo', 'Tipo de célula');
  }

  function paginarDetalle(pagina, enfocar) {
    var inf = estado.informe;
    var U = ui();
    if (!inf) { return; }
    var filas = inf.detalle || [];
    var total = filas.length;
    var totalPaginas = Math.max(1, Math.ceil(total / TAMANO_PAGINA));
    var actual = Math.min(Math.max(1, parseInt(pagina, 10) || 1), totalPaginas);
    estado.paginaDetalle = actual;
    var desde = (actual - 1) * TAMANO_PAGINA;
    var pagina = filas.slice(desde, desde + TAMANO_PAGINA);
    informeUI().renderDetalle(inf, 'tabla-detalle', 'tbody-detalle', pagina, 'No hay reportes para los filtros seleccionados.');
    var contador = $('contador-detalle');
    if (contador) {
      contador.textContent = total === 0 ? '0 reportes' : ('Mostrando ' + (desde + 1) + '–' + Math.min(total, desde + TAMANO_PAGINA) + ' de ' + total);
    }
    var nav = $('paginacion-detalle');
    informeUI().pintarPaginacion(nav, {
      pagina: actual, total: total, tamano: TAMANO_PAGINA, ariaLabel: 'Paginación del detalle',
      onCambiar: function (nueva) { paginarDetalle(nueva, true); }
    });
    if (enfocar) {
      var tabla = $('tabla-detalle');
      if (tabla && tabla.focus) { try { tabla.focus({ preventScroll: false }); } catch (error) { tabla.focus(); } }
    }
  }

  function renderizarDetalle() { paginarDetalle(estado.paginaDetalle, false); }

  function habilitarExportaciones(activo) {
    ['btn-exportar-csv', 'btn-exportar-excel', 'btn-exportar-pdf'].forEach(function (id) {
      var b = $(id);
      if (b) { b.disabled = !activo; }
    });
  }

  /* ------------------------------------------------------------------ *
   *  Exportaciones
   * ------------------------------------------------------------------ */

  function exportarCSV() {
    var U = ui();
    var alerta = $('alert-reportes');
    if (!estado.informe) { return { ok: false }; }
    var res;
    try { res = exportador().exportarDetalleCSV(estado.informe); } catch (error) { res = { ok: false }; }
    if (res && res.ok) {
      U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'Exportación completada', mensaje: 'Informe exportado en CSV.' });
    } else {
      U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Exportación fallida', mensaje: 'No se pudo descargar el archivo. Intenta de nuevo.', codigo: 'ERROR_DESCONOCIDO', enfocar: true });
    }
    return res;
  }

  function exportarExcel() {
    var U = ui();
    var alerta = $('alert-reportes');
    if (!estado.informe) { return { ok: false }; }
    var res;
    try { res = exportador().exportarInformeExcel(estado.informe); } catch (error) { res = { ok: false }; }
    if (res && res.ok) {
      U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'Exportación completada', mensaje: 'Informe exportado en Excel.' });
    } else {
      U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Exportación fallida', mensaje: 'No se pudo descargar el archivo. Intenta de nuevo.', codigo: 'ERROR_DESCONOCIDO', enfocar: true });
    }
    return res;
  }

  function imprimirInforme() {
    if (!estado.informe) { return; }
    informeUI().imprimirInforme(estado.informe);
  }

  /* ------------------------------------------------------------------ *
   *  Carga de datos y estados
   * ------------------------------------------------------------------ */

  function mostrarCargando() {
    var U = ui();
    Array.prototype.forEach.call(doc.querySelectorAll('#kpi-grid .kpi-card, #segmentos .kpi-card'), function (card) {
      card.classList.add('is-loading');
    });
    var grid = $('kpi-grid');
    if (grid) { grid.setAttribute('aria-busy', 'true'); }
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-skeleton'), function (s) { s.hidden = false; });
    ['grafico-serie', 'grafico-categoria', 'grafico-tipo', 'grafico-segmentos'].forEach(function (id) { var c = $(id); if (c) { c.hidden = true; } });
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-empty'), function (c) { c.hidden = true; c.textContent = 'Sin datos en el período'; });
    var tbodies = ['tbody-inactivos', 'tbody-por-periodo', 'tbody-por-lider', 'tbody-por-celula', 'tbody-por-categoria', 'tbody-por-tipo', 'tbody-detalle'];
    tbodies.forEach(function (id) { U.renderSkeletonFilas($(id), { filas: 4, columnas: id === 'tbody-detalle' ? 13 : 8 }); });
    habilitarExportaciones(false);
  }

  function mostrarErrorCarga(fallo) {
    var U = ui();
    var alerta = $('alert-reportes');
    var codigo = (fallo && fallo.error) || 'ERROR_RED';
    var mensaje = (fallo && fallo.mensaje) || errores().mensajeDe('ERROR_RED');
    U.mostrarAlerta(alerta, {
      tipo: 'error', titulo: 'No se pudo cargar el informe', mensaje: mensaje, codigo: codigo, enfocar: true,
      accion: { texto: 'Reintentar', onClick: function () { reintentarCarga(); } }
    });
    // KPIs en estado de error
    Array.prototype.forEach.call(doc.querySelectorAll('#kpi-grid .kpi-card, #segmentos .kpi-card'), function (card) {
      card.classList.remove('is-loading');
      var clave = card.getAttribute('data-kpi');
      var valor = $('kpi-' + clave + '-valor');
      var trend = $('kpi-' + clave + '-tendencia');
      var comp = $('kpi-' + clave + '-anterior');
      if (valor) { valor.textContent = '—'; valor.removeAttribute('data-valor'); }
      if (trend) { trend.hidden = true; trend.textContent = ''; }
      if (comp) { comp.hidden = true; comp.textContent = ''; }
    });
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-skeleton'), function (s) { s.hidden = true; });
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-wrapper'), function (wrapper) {
      var canvas = wrapper.querySelector('canvas');
      var vacio = wrapper.querySelector('.chart-empty');
      if (canvas) { canvas.hidden = true; }
      if (vacio) { vacio.textContent = 'No se pudo cargar el informe.'; vacio.hidden = false; }
    });
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-data'), function (d) { d.hidden = true; });
    var tbodies = [{ id: 'tbody-inactivos', colspan: 7 }, { id: 'tbody-por-periodo', colspan: 12 }, { id: 'tbody-por-lider', colspan: 11 }, { id: 'tbody-por-celula', colspan: 6 }, { id: 'tbody-por-categoria', colspan: 5 }, { id: 'tbody-por-tipo', colspan: 5 }, { id: 'tbody-detalle', colspan: 18 }];
    tbodies.forEach(function (t) {
      U.renderEstado($(t.id), { tipo: 'error', colspan: t.colspan, mensaje: 'No se pudo cargar el informe.', texto: mensaje, codigo: codigo });
    });
    var contador = $('contador-detalle');
    if (contador) { contador.textContent = '0 reportes'; }
    var nav = $('paginacion-detalle');
    if (nav) { nav.hidden = true; }
    habilitarExportaciones(false);
  }

  function bloquearControles(bloquear) {
    var form = $('form-filtros');
    if (!form) { return; }
    Array.prototype.forEach.call(form.querySelectorAll('input, select, button'), function (el) {
      if (bloquear) { el.disabled = true; }
    });
    if (!bloquear) {
      Array.prototype.forEach.call(form.querySelectorAll('input, select, button'), function (el) { el.disabled = false; });
      var d = disponibilidad();
      if (control('red')) { control('red').disabled = !d.red_sector; }
      if (control('sector')) { control('sector').disabled = !d.red_sector; }
      actualizarVisibilidadFechas();
    }
  }

  async function reintentarCarga() {
    bloquearControles(true);
    mostrarCargando();
    var ok = await cargarDatos();
    bloquearControles(false);
    if (ok) {
      poblarCatalogo();
      aplicarFiltros();
    }
  }

  async function cargarDatos() {
    estado.cargando = true;
    var resultados;
    try {
      resultados = await Promise.all([api().listarReportes(), api().listarPerfiles()]);
    } catch (error) {
      resultados = [{ ok: false, error: errores().mapearError(error).codigo, mensaje: errores().mapearError(error).mensaje }, null];
    }
    estado.cargando = false;
    var rReportes = resultados[0];
    var rPerfiles = resultados[1];
    if (!rReportes || !rReportes.ok || !rPerfiles || !rPerfiles.ok) {
      estado.cargado = false;
      mostrarErrorCarga((rReportes && !rReportes.ok) ? rReportes : rPerfiles);
      return false;
    }
    estado.reportes = rReportes.reportes || [];
    estado.lideres = rPerfiles.perfiles || [];
    estado.cargado = true;
    return true;
  }

  function aplicarFiltrosIniciales() {
    var F = fechas();
    var hoy = F.hoyCaracas();
    var deUrl = leerFiltrosDeURL();
    control('periodo').value = deUrl.periodo || 'mes';
    control('fecha_referencia').value = deUrl.fecha_referencia || hoy;
    control('fecha_referencia').max = '2100-12-31';
    control('inicio_semana').value = deUrl.inicio_semana || estado.inicioSemanaDefecto;
    if (control('inicio_semana').value !== 'lunes' && control('inicio_semana').value !== 'domingo') { control('inicio_semana').value = estado.inicioSemanaDefecto; }
    control('desde').value = deUrl.desde || '';
    control('hasta').value = deUrl.hasta || '';
    control('categoria').value = deUrl.categoria || '';
    control('tipo').value = deUrl.tipo || '';
    control('q').value = deUrl.q || '';
    control('red').dataset.deseado = deUrl.red || '';
    control('sector').dataset.deseado = deUrl.sector || '';
    control('celula').dataset.deseado = deUrl.celula || '';
    control('lider_id').dataset.deseado = deUrl.lider_id || '';
    actualizarVisibilidadFechas();
  }

  function seleccionarSegunUrlODeseado() {
    ['red', 'sector', 'celula', 'lider_id'].forEach(function (id) {
      var sel = control(id);
      if (!sel) { return; }
      var deseado = sel.dataset.deseado || '';
      var existe = deseado !== '' && Array.prototype.some.call(sel.options, function (o) { return o.value === deseado; });
      sel.value = existe ? deseado : '';
      delete sel.dataset.deseado;
    });
  }

  function configurarEventos() {
    var U = ui();
    var form = $('form-filtros');
    if (form) {
      form.addEventListener('submit', function (evento) {
        evento.preventDefault();
        aplicarFiltros({ explicito: true });
      });
    }
    ['periodo', 'fecha_referencia', 'desde', 'hasta', 'inicio_semana', 'red', 'sector', 'celula', 'lider_id', 'categoria', 'tipo'].forEach(function (id) {
      var c = control(id);
      if (!c) { return; }
      c.addEventListener('change', function () {
        if (id === 'periodo') { actualizarVisibilidadFechas(); }
        if (id === 'fecha_referencia' || id === 'desde' || id === 'hasta') { ocultarErroresFiltros(); }
        aplicarFiltros();
      });
    });
    var q = control('q');
    if (q) {
      var aplicarQ = U.debounce(function () { aplicarFiltros(); }, 250);
      q.addEventListener('input', aplicarQ);
    }
    var limpiar = $('btn-limpiar');
    if (limpiar) {
      limpiar.addEventListener('click', function () {
        var F = fechas();
        var hoy = F.hoyCaracas();
        control('periodo').value = 'mes';
        control('fecha_referencia').value = hoy;
        control('inicio_semana').value = estado.inicioSemanaDefecto;
        control('desde').value = '';
        control('hasta').value = '';
        ['red', 'sector', 'celula', 'lider_id', 'categoria', 'tipo', 'q'].forEach(function (id) { var c = control(id); if (c && !c.disabled) { c.value = ''; } else if (c && c.tagName === 'INPUT') { c.value = ''; } });
        ocultarErroresFiltros();
        actualizarVisibilidadFechas();
        aplicarFiltros();
      });
    }
    var csv = $('btn-exportar-csv');
    if (csv) { csv.addEventListener('click', exportarCSV); }
    var xls = $('btn-exportar-excel');
    if (xls) { xls.addEventListener('click', exportarExcel); }
    var pdf = $('btn-exportar-pdf');
    if (pdf) { pdf.addEventListener('click', imprimirInforme); }
  }

  async function inicializarReportes() {
    if (estado.iniciado) { return; }
    var ctx = await global.EbenezerAuth.requerirSesionAdmin();
    if (!ctx) { return; }
    estado.iniciado = true;
    var U = ui();
    var cfg = global.EBENEZER_CONFIG || {};
    estado.modo = ctx.modo;
    estado.capacidades = ctx.capacidades;
    estado.perfil = ctx.perfil;
    estado.moneda = (ctx.capacidades && ctx.capacidades.moneda) || cfg.MONEDA || 'Bs';
    estado.inicioSemanaDefecto = (ctx.capacidades && ctx.capacidades.inicio_semana) || cfg.INICIO_SEMANA || 'lunes';
    if (estado.inicioSemanaDefecto !== 'lunes' && estado.inicioSemanaDefecto !== 'domingo') { estado.inicioSemanaDefecto = 'lunes'; }

    var nombre = $('nav-user-name');
    if (nombre) { nombre.textContent = (ctx.perfil && ctx.perfil.nombre_completo) || 'Administración'; }

    var d = disponibilidad();
    var aviso = $('aviso-campos');
    if (aviso) { aviso.hidden = d.ofrenda && d.red_sector; }

    aplicarFiltrosIniciales();
    configurarEventos();
    bloquearControles(true);
    mostrarCargando();
    var ok = await cargarDatos();
    bloquearControles(false);
    if (ok) {
      poblarCatalogo();
      seleccionarSegunUrlODeseado();
      aplicarFiltros();
    }
    U.revelar(doc);
  }

  if (doc) {
    if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', inicializarReportes); }
    else { inicializarReportes(); }
  }

  return {
    inicializarReportes: inicializarReportes,
    leerFiltrosDeURL: leerFiltrosDeURL,
    escribirFiltrosEnURL: escribirFiltrosEnURL,
    aplicarFiltros: aplicarFiltros,
    renderizarInforme: renderizarInforme,
    renderizarKpis: renderizarKpis,
    renderizarSeries: renderizarSeries,
    renderizarDesgloses: renderizarDesgloses,
    renderizarAlertas: renderizarAlertas,
    renderizarDetalle: renderizarDetalle,
    paginarDetalle: paginarDetalle,
    exportarCSV: exportarCSV,
    exportarExcel: exportarExcel,
    imprimirInforme: imprimirInforme,
    obtenerEstado: function () { return estado; }
  };
});
