/* ============================================================================
 * js/admin.js — EbenezerAdmin · Panel administrativo (admin.html)
 * ----------------------------------------------------------------------------
 * Gestión de líderes (búsqueda, filtros, paginación 25, edición de metadatos,
 * aprobar/reactivar con PIN, suspender, restablecer PIN), resumen del período
 * (KPIs, gráficos, inactividad, desglose y detalle) con el mismo motor que
 * reportes.html y exportaciones CSV / Excel / PDF.
 * Solo consume EbenezerAPI y los módulos de UI; nunca llama a Supabase.
 * Expone window.EbenezerAdmin.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  root.EbenezerAdmin = factory(root);
})(typeof window !== 'undefined' ? window : this, function (global) {
  'use strict';

  var doc = global.document;
  var TAMANO_PAGINA = 25;
  var TIPOS_PERIODO = ['semana', 'mes', 'anio', 'personalizado'];
  var CATEGORIAS = ['Adultos', 'Jóvenes', 'Niños'];
  var TIPOS_CELULA = ['Oración', 'Crecimiento', 'Discipulado'];
  var ROLES = ['admin', 'lider_red', 'lider_celula'];
  var ROLES_LABEL = { admin: 'Administración', lider_red: 'Líder de red', lider_celula: 'Líder de célula' };
  var ESTADOS_LABEL = { pendiente: 'Pendiente', activo: 'Activo', suspendido: 'Suspendido' };
  var MAPA_CAMPOS_EDICION = {
    nombre_completo: 'edit-nombre', telefono: 'edit-telefono', nombre_celula: 'edit-celula', categoria_predeterminada: 'edit-categoria',
    rol: 'edit-rol', red: 'edit-red', sector: 'edit-sector', anfitrion: 'edit-anfitrion'
  };

  var estado = {
    iniciado: false,
    modo: null,
    capacidades: null,
    perfilAdmin: null,
    moneda: 'Bs',
    inicioSemanaDefecto: 'lunes',
    perfiles: [],
    reportes: [],
    perfilesOk: false,
    reportesOk: false,
    informe: null,
    filtrosInforme: {},
    paginaLideres: 1,
    paginaDetalle: 1,
    filtrosLideres: { q: '', estado: '', rol: '', red: '', sector: '', categoria: '' },
    enviando: false,
    disparadores: {}
  };

  function $(id) { return doc.getElementById(id); }
  function api() { return global.EbenezerAPI; }
  function ui() { return global.EbenezerUI; }
  function fechas() { return global.EbenezerFechas; }
  function core() { return global.EbenezerReportes; }
  function exportador() { return global.EbenezerExport; }
  function informeUI() { return global.EbenezerInformeUI; }
  function errores() { return global.EbenezerErrores; }
  function norm(texto) { return core().normalizarTexto(texto); }

  function disponibilidad() {
    var cap = estado.capacidades || {};
    var ampliados = cap.reportes_ampliados === true;
    return { visitantes: ampliados, miembros_nuevos: ampliados, ofrenda: ampliados, red_sector: cap.red_sector === true };
  }

  function valor(id) {
    var el = $(id);
    return el ? String(el.value === null || el.value === undefined ? '' : el.value).trim() : '';
  }

  function estadoPerfil(p) {
    if (p && p.aprobado === true) { return 'activo'; }
    if (p && p.suspendido_en) { return 'suspendido'; }
    return 'pendiente';
  }

  function buscarPerfil(id) {
    for (var i = 0; i < estado.perfiles.length; i += 1) {
      if (estado.perfiles[i].id === id) { return estado.perfiles[i]; }
    }
    return null;
  }

  function esAdminSeguro() { return estado.modo === 'seguro'; }

  /* ------------------------------------------------------------------ *
   *  Diálogos (<dialog>)
   * ------------------------------------------------------------------ */

  function abrirDialogo(dialog, focoInicial, disparador) {
    if (!dialog) { return; }
    estado.disparadores[dialog.id] = disparador || doc.activeElement || null;
    if (typeof dialog.showModal === 'function') {
      if (!dialog.open) { dialog.showModal(); }
    } else {
      dialog.setAttribute('open', '');
    }
    if (focoInicial && typeof focoInicial.focus === 'function') {
      try { focoInicial.focus(); } catch (error) { /* foco no disponible */ }
    }
  }

  function cerrarDialogo(dialog) {
    if (!dialog) { return; }
    if (typeof dialog.close === 'function' && dialog.open) { dialog.close(); }
    else { dialog.removeAttribute('open'); }
  }

  function configurarDialogo(dialog) {
    if (!dialog) { return; }
    dialog.addEventListener('click', function (evento) {
      if (evento.target === dialog && !estado.enviando) { cerrarDialogo(dialog); }
      var cerrar = evento.target && evento.target.closest ? evento.target.closest('[data-cerrar]') : null;
      if (cerrar && !estado.enviando) { cerrarDialogo(dialog); }
    });
    dialog.addEventListener('cancel', function (evento) {
      if (estado.enviando) { evento.preventDefault(); }
    });
    dialog.addEventListener('close', function () {
      var disparador = estado.disparadores[dialog.id];
      estado.disparadores[dialog.id] = null;
      if (disparador && doc.contains(disparador) && typeof disparador.focus === 'function') {
        disparador.focus();
      }
    });
  }

  function limpiarModal(dialogId) {
    var dialog = $(dialogId);
    if (!dialog) { return; }
    var U = ui();
    var alerta = dialog.querySelector('.alert[role="alert"]');
    if (alerta) { U.ocultarAlerta(alerta); }
    Array.prototype.forEach.call(dialog.querySelectorAll('.form-error'), function (e) { e.textContent = ''; e.hidden = true; });
    Array.prototype.forEach.call(dialog.querySelectorAll('.is-invalid'), function (e) { e.classList.remove('is-invalid'); e.removeAttribute('aria-invalid'); });
    Array.prototype.forEach.call(dialog.querySelectorAll('input[type="password"]'), function (e) { e.value = ''; });
  }

  /* ------------------------------------------------------------------ *
   *  Carga de datos
   * ------------------------------------------------------------------ */

  function mostrarCargando() {
    var U = ui();
    Array.prototype.forEach.call(doc.querySelectorAll('#kpi-grid .kpi-card, #segmentos .kpi-card'), function (card) { card.classList.add('is-loading'); });
    var grid = $('kpi-grid');
    if (grid) { grid.setAttribute('aria-busy', 'true'); }
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-skeleton'), function (s) { s.hidden = false; });
    ['grafico-serie', 'grafico-categoria', 'grafico-tipo', 'grafico-segmentos'].forEach(function (id) { var c = $(id); if (c) { c.hidden = true; } });
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-empty'), function (c) { c.hidden = true; c.textContent = 'Sin datos en el período'; });
    U.renderSkeletonFilas($('tbody-lideres'), { filas: 5, columnas: disponibilidad().red_sector ? 8 : 6 });
    U.renderSkeletonFilas($('tbody-inactivos'), { filas: 3, columnas: 7 });
    U.renderSkeletonFilas($('tbody-por-lider'), { filas: 3, columnas: 11 });
    U.renderSkeletonFilas($('tbody-admin-reportes'), { filas: 5, columnas: 18 });
    habilitarExportaciones(false);
  }

  function habilitarExportaciones(activo) {
    ['btn-exportar-csv', 'btn-exportar-excel', 'btn-exportar-pdf'].forEach(function (id) { var b = $(id); if (b) { b.disabled = !activo; } });
  }

  function mostrarErrorPerfiles(fallo) {
    var U = ui();
    var codigo = (fallo && fallo.error) || 'ERROR_RED';
    var mensaje = (fallo && fallo.mensaje) || errores().mensajeDe('ERROR_RED');
    var columnas = disponibilidad().red_sector ? 8 : 6;
    U.renderEstado($('tbody-lideres'), {
      tipo: 'error', colspan: columnas, mensaje: 'No se pudo cargar la lista de líderes.', texto: mensaje, codigo: codigo,
      accion: { texto: 'Reintentar', dataAccion: 'reintentar-lideres', onClick: function () { cargarTodo(); } }
    });
    var contador = $('contador-lideres');
    if (contador) { contador.textContent = '0 líderes'; }
    var badge = $('badge-pendientes');
    if (badge) { badge.textContent = '—'; }
    var nav = $('paginacion-lideres');
    if (nav) { nav.hidden = true; }
    U.mostrarAlerta($('alert-admin'), {
      tipo: 'error', titulo: 'No se pudo cargar la lista de líderes', mensaje: mensaje, codigo: codigo, enfocar: false,
      accion: { texto: 'Reintentar', onClick: function () { cargarTodo(); } }
    });
  }

  function mostrarErrorInforme(fallo) {
    var U = ui();
    var codigo = (fallo && fallo.error) || 'ERROR_RED';
    var mensaje = (fallo && fallo.mensaje) || errores().mensajeDe('ERROR_RED');
    U.mostrarAlerta($('alert-reportes'), {
      tipo: 'error', titulo: 'No se pudo cargar el informe', mensaje: mensaje, codigo: codigo, enfocar: true,
      accion: { texto: 'Reintentar', onClick: function () { cargarTodo(); } }
    });
    Array.prototype.forEach.call(doc.querySelectorAll('#kpi-grid .kpi-card, #segmentos .kpi-card'), function (card) {
      card.classList.remove('is-loading');
      var clave = card.getAttribute('data-kpi');
      var v = $('kpi-' + clave + '-valor');
      var t = $('kpi-' + clave + '-tendencia');
      var c = $('kpi-' + clave + '-anterior');
      if (v) { v.textContent = '—'; v.removeAttribute('data-valor'); }
      if (t) { t.hidden = true; t.textContent = ''; }
      if (c) { c.hidden = true; c.textContent = ''; }
    });
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-skeleton'), function (s) { s.hidden = true; });
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-wrapper'), function (wrapper) {
      var canvas = wrapper.querySelector('canvas');
      var vacio = wrapper.querySelector('.chart-empty');
      if (canvas) { canvas.hidden = true; }
      if (vacio) { vacio.textContent = 'No se pudo cargar el informe.'; vacio.hidden = false; }
    });
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-data'), function (d) { d.hidden = true; });
    U.renderEstado($('tbody-inactivos'), { tipo: 'error', colspan: 7, mensaje: 'No se pudo cargar el informe.', texto: mensaje, codigo: codigo });
    U.renderEstado($('tbody-por-lider'), { tipo: 'error', colspan: 11, mensaje: 'No se pudo cargar el informe.', texto: mensaje, codigo: codigo });
    U.renderEstado($('tbody-admin-reportes'), { tipo: 'error', colspan: 18, mensaje: 'No se pudo cargar el informe.', texto: mensaje, codigo: codigo });
    var contador = $('contador-detalle');
    if (contador) { contador.textContent = '0 registros'; }
    var nav = $('paginacion-detalle');
    if (nav) { nav.hidden = true; }
    habilitarExportaciones(false);
  }

  async function cargarTodo() {
    mostrarCargando();
    var res;
    try {
      res = await Promise.all([api().listarPerfiles(), api().listarReportes()]);
    } catch (error) {
      res = [{ ok: false, error: errores().mapearError(error).codigo, mensaje: errores().mapearError(error).mensaje }, { ok: false, error: 'ERROR_RED', mensaje: errores().mensajeDe('ERROR_RED') }];
    }
    var rPerfiles = res[0];
    var rReportes = res[1];
    estado.perfilesOk = !!(rPerfiles && rPerfiles.ok);
    estado.reportesOk = !!(rReportes && rReportes.ok);
    if (estado.perfilesOk) { estado.perfiles = rPerfiles.perfiles || []; }
    if (estado.reportesOk) { estado.reportes = rReportes.reportes || []; }
    poblarCatalogos();
    if (estado.perfilesOk) {
      ui().ocultarAlerta($('alert-admin'));
      renderizarPerfiles(false);
    } else {
      mostrarErrorPerfiles(rPerfiles);
    }
    if (estado.perfilesOk && estado.reportesOk) {
      ui().ocultarAlerta($('alert-reportes'));
      cargarInformeAdmin({ silencioso: true });
    } else {
      mostrarErrorInforme(estado.reportesOk ? rPerfiles : rReportes);
    }
  }

  /* ------------------------------------------------------------------ *
   *  Catálogos y chips
   * ------------------------------------------------------------------ */

  function valoresDistintos(campo) {
    var vistos = {};
    estado.perfiles.forEach(function (p) { var v = p && p[campo]; if (v !== null && v !== undefined && String(v).trim() !== '') { vistos[String(v)] = true; } });
    return Object.keys(vistos).sort(function (a, b) { return a.localeCompare(b, 'es'); });
  }

  function rellenarSelect(select, opciones, valorDeseado) {
    var U = ui();
    if (!select) { return; }
    var etiquetaVacia = select.getAttribute('data-vacio') || '';
    U.vaciar(select);
    select.appendChild(U.crearElemento('option', { value: '', text: etiquetaVacia }));
    opciones.forEach(function (op) { select.appendChild(U.crearElemento('option', { value: op.valor, text: op.etiqueta })); });
    var existe = opciones.some(function (op) { return op.valor === valorDeseado; });
    select.value = existe ? valorDeseado : '';
  }

  function poblarCatalogos() {
    var d = disponibilidad();
    var lr = $('lider-red');
    var ls = $('lider-sector');
    if (lr) { lr.setAttribute('data-vacio', 'Todas las redes'); rellenarSelect(lr, valoresDistintos('red').map(function (v) { return { valor: v, etiqueta: v }; }), lr.value); lr.disabled = !d.red_sector; }
    if (ls) { ls.setAttribute('data-vacio', 'Todos los sectores'); rellenarSelect(ls, valoresDistintos('sector').map(function (v) { return { valor: v, etiqueta: v }; }), ls.value); ls.disabled = !d.red_sector; }
    var lrh = $('lider-red-help');
    var lsh = $('lider-sector-help');
    if (lrh) { lrh.hidden = d.red_sector; }
    if (lsh) { lsh.hidden = d.red_sector; }
    Array.prototype.forEach.call(doc.querySelectorAll('th[data-col-v3]'), function (th) { th.hidden = !d.red_sector; });

    var red = $('red');
    var sector = $('sector');
    if (red) { red.setAttribute('data-vacio', 'Todas las redes'); rellenarSelect(red, valoresDistintos('red').map(function (v) { return { valor: v, etiqueta: v }; }), red.value); red.disabled = !d.red_sector; }
    if (sector) { sector.setAttribute('data-vacio', 'Todos los sectores'); rellenarSelect(sector, valoresDistintos('sector').map(function (v) { return { valor: v, etiqueta: v }; }), sector.value); sector.disabled = !d.red_sector; }
    var rh = $('red-help');
    var sh = $('sector-help');
    if (rh) { rh.hidden = d.red_sector; }
    if (sh) { sh.hidden = d.red_sector; }

    var celula = $('celula');
    if (celula) {
      var opcionesCelula = valoresDistintos('nombre_celula').map(function (v) { return { valor: v, etiqueta: v }; });
      opcionesCelula.push({ valor: core().SIN_CELULA, etiqueta: 'Sin célula' });
      celula.setAttribute('data-vacio', 'Todas las células');
      rellenarSelect(celula, opcionesCelula, celula.value);
    }
    var lider = $('lider_id');
    if (lider) {
      var enReportes = {};
      estado.reportes.forEach(function (r) { if (r && r.lider_id) { enReportes[r.lider_id] = true; } });
      var opcionesLider = estado.perfiles.filter(function (p) { return p && (p.rol === 'lider_celula' || enReportes[p.id]); }).map(function (p) {
        var sufijo = p.aprobado === true ? '' : (p.suspendido_en ? ' (Suspendido)' : ' (Pendiente)');
        return { valor: p.id, etiqueta: (p.nombre_completo || 'Líder') + ' · ' + (p.nombre_celula || 'Sin célula') + sufijo };
      }).sort(function (a, b) { return a.etiqueta.localeCompare(b.etiqueta, 'es'); });
      lider.setAttribute('data-vacio', 'Todos los líderes');
      rellenarSelect(lider, opcionesLider, lider.value);
    }
  }

  function filtrosInformeEfectivos() {
    var d = disponibilidad();
    return {
      red: d.red_sector ? valor('red') : '',
      sector: d.red_sector ? valor('sector') : '',
      celula: valor('celula'),
      lider_id: valor('lider_id'),
      categoria: CATEGORIAS.indexOf(valor('categoria')) >= 0 ? valor('categoria') : '',
      tipo: TIPOS_CELULA.indexOf(valor('tipo')) >= 0 ? valor('tipo') : '',
      q: valor('q')
    };
  }

  function construirChips() {
    var U = ui();
    var cont = $('filtros-activos');
    if (!cont) { return; }
    U.vaciar(cont);
    var f = filtrosInformeEfectivos();
    var chips = [];
    if (f.red) { chips.push({ texto: 'Red: ' + f.red, etiqueta: 'Red', id: 'red' }); }
    if (f.sector) { chips.push({ texto: 'Sector: ' + f.sector, etiqueta: 'Sector', id: 'sector' }); }
    if (f.celula) { chips.push({ texto: 'Célula: ' + (f.celula === core().SIN_CELULA ? 'Sin célula' : f.celula), etiqueta: 'Célula', id: 'celula' }); }
    if (f.lider_id) {
      var sel = $('lider_id');
      var textoLider = sel && sel.options[sel.selectedIndex] ? sel.options[sel.selectedIndex].textContent : f.lider_id;
      chips.push({ texto: 'Líder: ' + textoLider, etiqueta: 'Líder', id: 'lider_id' });
    }
    if (f.categoria) { chips.push({ texto: 'Categoría: ' + f.categoria, etiqueta: 'Categoría', id: 'categoria' }); }
    if (f.tipo) { chips.push({ texto: 'Tipo de célula: ' + f.tipo, etiqueta: 'Tipo de célula', id: 'tipo' }); }
    if (f.q) { chips.push({ texto: 'Búsqueda: “' + f.q + '”', etiqueta: 'Búsqueda', id: 'q' }); }
    if (valor('periodo') !== 'mes') {
      var selP = $('periodo');
      chips.push({ texto: 'Período: ' + (selP && selP.options[selP.selectedIndex] ? selP.options[selP.selectedIndex].textContent : valor('periodo')), etiqueta: 'Período', id: 'periodo' });
    }
    cont.hidden = chips.length === 0;
    chips.forEach(function (chip) {
      var caja = U.crearElemento('span', { class: 'filter-chip' });
      caja.appendChild(U.crearElemento('span', { text: chip.texto }));
      caja.appendChild(U.crearElemento('button', {
        type: 'button', class: 'filter-chip__remove', 'aria-label': 'Quitar filtro ' + chip.etiqueta, text: '×',
        onClick: function () {
          if (chip.id === 'periodo') { $('periodo').value = 'mes'; actualizarVisibilidadFechas(); }
          else if (chip.id === 'red' || chip.id === 'sector') { if ($(chip.id) && !$(chip.id).disabled) { $(chip.id).value = ''; } }
          else { $(chip.id).value = ''; }
          cargarInformeAdmin();
        }
      }));
      cont.appendChild(caja);
    });
  }

  /* ------------------------------------------------------------------ *
   *  Gestión de líderes: render
   * ------------------------------------------------------------------ */

  function leerFiltrosLideres() {
    estado.filtrosLideres = {
      q: valor('buscar-lider'), estado: valor('lider-estado'), rol: valor('lider-rol'),
      red: valor('lider-red'), sector: valor('lider-sector'), categoria: valor('lider-categoria')
    };
  }

  function perfilesFiltrados() {
    var f = estado.filtrosLideres;
    var d = disponibilidad();
    var q = norm(f.q);
    return estado.perfiles.filter(function (p) {
      if (!p) { return false; }
      if (q) {
        var texto = norm([p.nombre_completo, p.telefono, p.nombre_celula].join(' '));
        if (texto.indexOf(q) < 0) { return false; }
      }
      if (f.estado && estadoPerfil(p) !== f.estado) { return false; }
      if (f.rol && p.rol !== f.rol) { return false; }
      if (d.red_sector && f.red && p.red !== f.red) { return false; }
      if (d.red_sector && f.sector && p.sector !== f.sector) { return false; }
      if (f.categoria && p.categoria_predeterminada !== f.categoria) { return false; }
      return true;
    });
  }

  function botonAccion(accion, id, etiqueta, clase, ariaLabel, deshabilitado, descritoPor) {
    var U = ui();
    var boton = U.crearElemento('button', { type: 'button', class: 'btn btn--sm ' + clase, text: etiqueta });
    boton.setAttribute('data-accion', accion);
    boton.setAttribute('data-id', id);
    if (ariaLabel) { boton.setAttribute('aria-label', ariaLabel); }
    if (deshabilitado) { boton.disabled = true; }
    if (descritoPor) { boton.setAttribute('aria-describedby', descritoPor); }
    return boton;
  }

  function construirFilaLider(p) {
    var U = ui();
    var d = disponibilidad();
    var id = p.id;
    var nombre = p.nombre_completo || '—';
    var estadoP = estadoPerfil(p);
    var esPropio = estado.perfilAdmin && estado.perfilAdmin.id === id;
    var tr = U.crearElemento('tr', { 'data-id': id });

    // Nombre + teléfono
    var tdNombre = U.crearElemento('td', { 'data-label': 'Nombre', class: 'cell-main' });
    tdNombre.appendChild(U.crearElemento('span', { text: nombre }));
    tdNombre.appendChild(U.crearElemento('span', { class: 'cell-sub', text: p.telefono || 'Sin teléfono' }));
    tr.appendChild(tdNombre);
    tr.appendChild(U.crearElemento('td', { 'data-label': 'Célula', text: p.nombre_celula || '—' }));
    if (d.red_sector) {
      tr.appendChild(U.crearElemento('td', { 'data-label': 'Red', text: p.red || '—' }));
      tr.appendChild(U.crearElemento('td', { 'data-label': 'Sector', text: p.sector || '—' }));
    }
    var tdCat = U.crearElemento('td', { 'data-label': 'Categoría' });
    if (p.categoria_predeterminada) { tdCat.appendChild(U.crearElemento('span', { class: 'badge badge--categoria', text: p.categoria_predeterminada })); }
    else { tdCat.textContent = '—'; }
    tr.appendChild(tdCat);
    var tdRol = U.crearElemento('td', { 'data-label': 'Rol' });
    var badgeRol = U.crearElemento('span', { class: 'badge badge--rol', text: ROLES_LABEL[p.rol] || p.rol || '—' });
    badgeRol.setAttribute('data-valor', p.rol || '');
    badgeRol.setAttribute('title', p.rol || '');
    tdRol.appendChild(badgeRol);
    tr.appendChild(tdRol);
    var tdEstado = U.crearElemento('td', { 'data-label': 'Estado' });
    var badgeEstado = U.crearElemento('span', { class: 'badge badge--' + estadoP });
    badgeEstado.setAttribute('data-estado', estadoP);
    badgeEstado.appendChild(U.crearElemento('span', { class: 'badge__dot', 'aria-hidden': 'true' }));
    badgeEstado.appendChild(U.crearElemento('span', { text: ESTADOS_LABEL[estadoP] }));
    tdEstado.appendChild(badgeEstado);
    tr.appendChild(tdEstado);

    // Acciones según la matriz del contrato
    var tdAcciones = U.crearElemento('td', { 'data-label': 'Acciones' });
    var acciones = U.crearElemento('div', { class: 'row-actions' });
    acciones.appendChild(botonAccion('editar', id, 'Editar', 'btn--outline', 'Editar perfil de ' + nombre));
    if (p.rol !== 'admin' && !esPropio) {
      if (estadoP === 'pendiente') { acciones.appendChild(botonAccion('aprobar', id, 'Aprobar', 'btn--primary', 'Aprobar a ' + nombre)); }
      else if (estadoP === 'suspendido') { acciones.appendChild(botonAccion('aprobar', id, 'Reactivar', 'btn--primary', 'Reactivar a ' + nombre)); }
      else if (estadoP === 'activo') { acciones.appendChild(botonAccion('suspender', id, 'Suspender', 'btn--danger-outline', 'Suspender a ' + nombre)); }
      var enCompat = !esAdminSeguro();
      acciones.appendChild(botonAccion('restablecer', id, 'Restablecer PIN', 'btn--outline', 'Restablecer PIN de ' + nombre, enCompat, enCompat ? 'nota-reset-pin' : null));
    } else {
      var sinAcciones = U.crearElemento('span', { class: 'row-actions__none', 'aria-hidden': 'true', text: '—' });
      acciones.appendChild(sinAcciones);
      acciones.appendChild(U.crearElemento('span', { class: 'visually-hidden', text: 'Sin acciones de estado para este perfil' }));
    }
    tdAcciones.appendChild(acciones);
    tr.appendChild(tdAcciones);
    return tr;
  }

  function renderizarPerfiles(conservarPagina) {
    var U = ui();
    var tbody = $('tbody-lideres');
    if (!tbody) { return; }
    var todos = estado.perfiles;
    var pendientes = todos.filter(function (p) { return estadoPerfil(p) === 'pendiente'; }).length;
    var badge = $('badge-pendientes');
    if (badge) { badge.textContent = pendientes + (pendientes === 1 ? ' pendiente' : ' pendientes'); }

    leerFiltrosLideres();
    var filtrados = perfilesFiltrados();
    var contador = $('contador-lideres');
    if (contador) { contador.textContent = filtrados.length + (filtrados.length === 1 ? ' líder' : ' líderes'); }

    U.vaciar(tbody);
    if (todos.length === 0) {
      U.renderEstado(tbody, { tipo: 'empty', colspan: disponibilidad().red_sector ? 8 : 6, mensaje: 'Aún no hay líderes registrados.', texto: 'Cuando alguien solicite registro aparecerá aquí.' });
      var navVacia = $('paginacion-lideres');
      if (navVacia) { navVacia.hidden = true; }
      return;
    }
    if (filtrados.length === 0) {
      U.renderEstado(tbody, {
        tipo: 'empty', colspan: disponibilidad().red_sector ? 8 : 6, mensaje: 'No hay líderes que coincidan con los filtros.', texto: 'Prueba con otros criterios o limpia los filtros.',
        accion: { texto: 'Limpiar filtros', onClick: function () { limpiarFiltrosLideres(); } }
      });
      var navVacia2 = $('paginacion-lideres');
      if (navVacia2) { navVacia2.hidden = true; }
      return;
    }
    var totalPaginas = Math.max(1, Math.ceil(filtrados.length / TAMANO_PAGINA));
    if (!conservarPagina) { estado.paginaLideres = Math.min(Math.max(1, estado.paginaLideres || 1), totalPaginas); }
    estado.paginaLideres = Math.min(Math.max(1, estado.paginaLideres), totalPaginas);
    var desde = (estado.paginaLideres - 1) * TAMANO_PAGINA;
    var pagina = filtrados.slice(desde, desde + TAMANO_PAGINA);
    pagina.forEach(function (p) { tbody.appendChild(construirFilaLider(p)); });
    informeUI().pintarPaginacion($('paginacion-lideres'), {
      pagina: estado.paginaLideres, total: filtrados.length, tamano: TAMANO_PAGINA, ariaLabel: 'Paginación de líderes',
      onCambiar: function (nueva) { estado.paginaLideres = nueva; renderizarPerfiles(true); }
    });
  }

  function limpiarFiltrosLideres() {
    var U = ui();
    ['buscar-lider', 'lider-estado', 'lider-rol', 'lider-categoria'].forEach(function (id) { var c = $(id); if (c) { c.value = ''; } });
    if (disponibilidad().red_sector) { ['lider-red', 'lider-sector'].forEach(function (id) { var c = $(id); if (c) { c.value = ''; } }); }
    estado.paginaLideres = 1;
    renderizarPerfiles(false);
    U.revelar(doc);
  }

  function manejarAccionLider(evento) {
    var boton = evento.target && evento.target.closest ? evento.target.closest('button[data-accion]') : null;
    if (!boton) { return; }
    var accion = boton.getAttribute('data-accion');
    var id = boton.getAttribute('data-id');
    if (accion === 'editar') { abrirModalEdicion(id, boton); }
    else if (accion === 'aprobar') { abrirModalPin(id, boton); }
    else if (accion === 'suspender') { abrirModalSuspension(id, boton); }
    else if (accion === 'restablecer') { abrirModalRestablecer(id, boton); }
  }

  /* ------------------------------------------------------------------ *
   *  D1 · Editar perfil
   * ------------------------------------------------------------------ */

  function abrirModalEdicion(id, disparador) {
    var p = buscarPerfil(id);
    var dialog = $('modal-editar-perfil');
    if (!p || !dialog) { return; }
    limpiarModal('modal-editar-perfil');
    var d = disponibilidad();
    $('edit-id').value = p.id;
    $('edit-nombre').value = p.nombre_completo || '';
    $('edit-telefono').value = p.telefono || '';
    $('edit-celula').value = p.nombre_celula || '';
    $('edit-categoria').value = CATEGORIAS.indexOf(p.categoria_predeterminada) >= 0 ? p.categoria_predeterminada : '';
    $('edit-rol').value = ROLES.indexOf(p.rol) >= 0 ? p.rol : 'lider_celula';
    $('edit-red').value = p.red || '';
    $('edit-sector').value = p.sector || '';
    $('edit-anfitrion').value = p.anfitrion || '';
    Array.prototype.forEach.call(dialog.querySelectorAll('[data-v3]'), function (grupo) { grupo.hidden = !d.red_sector; });
    var sub = $('modal-editar-subtitulo');
    if (sub) { sub.textContent = 'Actualiza los metadatos de ' + (p.nombre_completo || 'el líder') + '.'; }
    abrirDialogo(dialog, $('edit-nombre'), disparador);
  }

  function validarEdicion() {
    var U = ui();
    var erroresCampo = {};
    var nombre = valor('edit-nombre');
    var telefono = valor('edit-telefono');
    var celula = valor('edit-celula');
    var rol = valor('edit-rol');
    var red = valor('edit-red');
    var sector = valor('edit-sector');
    var anfitrion = valor('edit-anfitrion');
    if (nombre === '') { erroresCampo['edit-nombre'] = 'Ingresa el nombre completo.'; }
    else if (nombre.length < 3 || nombre.length > 120) { erroresCampo['edit-nombre'] = 'El nombre debe tener entre 3 y 120 caracteres.'; }
    if (telefono !== '' && !api().telefonoValido(telefono)) { erroresCampo['edit-telefono'] = 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).'; }
    if (celula.length > 120) { erroresCampo['edit-celula'] = 'El nombre de la célula no puede superar los 120 caracteres.'; }
    if (ROLES.indexOf(rol) < 0) { erroresCampo['edit-rol'] = 'Selecciona un rol.'; }
    if (disponibilidad().red_sector) {
      if (red.length > 100) { erroresCampo['edit-red'] = 'La red no puede superar los 100 caracteres.'; }
      if (sector.length > 100) { erroresCampo['edit-sector'] = 'El sector no puede superar los 100 caracteres.'; }
      if (anfitrion.length > 150) { erroresCampo['edit-anfitrion'] = 'El anfitrión no puede superar los 150 caracteres.'; }
    }
    var primero = null;
    Object.keys(erroresCampo).forEach(function (idCampo) {
      var input = $(idCampo);
      if (input) { U.marcarError(input, erroresCampo[idCampo]); if (!primero) { primero = input; } }
    });
    if (primero) { primero.focus(); }
    return { ok: Object.keys(erroresCampo).length === 0, campos: erroresCampo };
  }

  async function guardarPerfil(evento) {
    if (evento && typeof evento.preventDefault === 'function') { evento.preventDefault(); }
    if (estado.enviando) { return; }
    var U = ui();
    var alerta = $('modal-editar-alerta');
    var boton = $('btn-guardar-perfil');
    U.ocultarAlerta(alerta);
    ['edit-nombre', 'edit-telefono', 'edit-celula', 'edit-rol', 'edit-red', 'edit-sector', 'edit-anfitrion'].forEach(function (id) { var c = $(id); if (c) { U.limpiarError(c); } });
    var validacion = validarEdicion();
    if (!validacion.ok) { return; }

    var id = valor('edit-id');
    var original = buscarPerfil(id);
    if (!original) {
      U.mostrarAlerta(alerta, { tipo: 'error', mensaje: errores().mensajeDe('NO_ENCONTRADO'), codigo: 'NO_ENCONTRADO', enfocar: true });
      cerrarDialogo($('modal-editar-perfil'));
      cargarTodo();
      return;
    }
    var d = disponibilidad();
    var deseados = {
      nombre_completo: valor('edit-nombre'),
      telefono: valor('edit-telefono'),
      nombre_celula: valor('edit-celula'),
      categoria_predeterminada: valor('edit-categoria') || null,
      rol: valor('edit-rol')
    };
    if (d.red_sector) {
      deseados.red = valor('edit-red');
      deseados.sector = valor('edit-sector');
      deseados.anfitrion = valor('edit-anfitrion');
    }
    var cambios = {};
    Object.keys(deseados).forEach(function (campo) {
      var nuevo = deseados[campo];
      var previo = original[campo];
      if (campo === 'telefono') {
        var normNuevo = nuevo === '' ? null : api().normalizarTelefono(nuevo);
        var normPrevio = previo ? api().normalizarTelefono(previo) : null;
        if (normNuevo !== normPrevio) { cambios.telefono = normNuevo; }
        return;
      }
      if (campo === 'nombre_completo') {
        if (nuevo.trim() !== String(previo || '').trim()) { cambios.nombre_completo = nuevo.trim(); }
        return;
      }
      if (campo === 'nombre_celula' || campo === 'red' || campo === 'sector' || campo === 'anfitrion') {
        var vNuevo = nuevo.trim() === '' ? null : nuevo.trim();
        var vPrevio = previo === null || previo === undefined || String(previo).trim() === '' ? null : String(previo).trim();
        if (vNuevo !== vPrevio) { cambios[campo] = vNuevo; }
        return;
      }
      if (campo === 'categoria_predeterminada') {
        var cNuevo = nuevo || null;
        var cPrevio = previo || null;
        if (cNuevo !== cPrevio) { cambios.categoria_predeterminada = cNuevo; }
        return;
      }
      if (nuevo !== previo) { cambios[campo] = nuevo; }
    });

    if (Object.keys(cambios).length === 0) {
      U.mostrarAlerta(alerta, { tipo: 'info', titulo: 'Sin cambios', mensaje: 'No hay cambios para guardar.' });
      return;
    }

    estado.enviando = true;
    U.marcarCargando(boton, true);
    var res;
    try { res = await api().actualizarPerfil(id, cambios); } catch (error) { res = errores().mapearError(error); }
    estado.enviando = false;
    U.marcarCargando(boton, false);

    if (res && res.ok) {
      cerrarDialogo($('modal-editar-perfil'));
      U.mostrarToast($('toast-region'), { tipo: 'success', texto: 'Perfil actualizado.' });
      await cargarTodo();
      return;
    }
    await manejarErrorModal(res, alerta, MAPA_CAMPOS_EDICION, 'modal-editar-perfil');
  }

  /** Tratamiento común de errores de los diálogos. */
  async function manejarErrorModal(res, alerta, mapaCampos, dialogId) {
    var U = ui();
    if (!res) { res = { error: 'ERROR_DESCONOCIDO', mensaje: errores().mensajeDe('ERROR_DESCONOCIDO') }; }
    var codigo = res.error || 'ERROR_DESCONOCIDO';
    var mensaje = res.mensaje || errores().mensajeDe(codigo);
    if (codigo === 'NO_ENCONTRADO') {
      U.mostrarAlerta(alerta, { tipo: 'error', mensaje: mensaje, codigo: codigo, enfocar: true });
      cerrarDialogo($(dialogId));
      await cargarTodo();
      return;
    }
    var primero = null;
    if (res.campos && mapaCampos) {
      Object.keys(res.campos).forEach(function (clave) {
        var idCampo = mapaCampos[clave] || clave;
        var input = $(idCampo);
        if (input) { U.marcarError(input, res.campos[clave]); if (!primero) { primero = input; } }
      });
    }
    if (!primero) {
      U.mostrarAlerta(alerta, { tipo: 'error', mensaje: mensaje, codigo: codigo, enfocar: true });
    }
  }

  /* ------------------------------------------------------------------ *
   *  D2 · Aprobar / reactivar (con PIN en modo seguro)
   * ------------------------------------------------------------------ */

  function abrirModalPin(id, disparador) {
    var p = buscarPerfil(id);
    var dialog = $('modal-aprobar');
    if (!p || !dialog) { return; }
    limpiarModal('modal-aprobar');
    var seguro = esAdminSeguro();
    var reactivar = estadoPerfil(p) === 'suspendido';
    var titulo = seguro ? (reactivar ? 'Reactivar líder' : 'Aprobar líder') : (reactivar ? 'Reactivar acceso' : 'Aprobar acceso');
    $('modal-aprobar-titulo').textContent = titulo;
    var sub = $('aprobar-subtitulo');
    if (sub) { sub.textContent = seguro ? 'El líder podrá ingresar con su PIN.' : 'El líder podrá ingresar con su teléfono.'; }
    $('aprobar-id').value = p.id;
    $('aprobar-resumen').textContent = (p.nombre_completo || 'Líder') + ' · ' + (p.telefono || 'Sin teléfono');
    $('grupo-aprobar-pin').hidden = !seguro;
    $('grupo-aprobar-confirmar').hidden = !seguro;
    $('aprobar-nota-compat').hidden = seguro;
    var etiqueta = seguro ? (reactivar ? 'Reactivar y asignar PIN' : 'Aprobar y asignar PIN') : (reactivar ? 'Reactivar acceso' : 'Aprobar acceso');
    var boton = $('btn-confirmar-aprobar');
    var label = boton ? boton.querySelector('.btn__label') : null;
    if (label) { label.textContent = etiqueta; }
    abrirDialogo(dialog, seguro ? $('aprobar-pin') : $('btn-cancelar-aprobar'), disparador);
  }

  async function aprobarLider(evento) {
    if (evento && typeof evento.preventDefault === 'function') { evento.preventDefault(); }
    if (estado.enviando) { return; }
    var U = ui();
    var alerta = $('modal-aprobar-alerta');
    var boton = $('btn-confirmar-aprobar');
    var seguro = esAdminSeguro();
    var id = valor('aprobar-id');
    var pin = $('aprobar-pin') ? $('aprobar-pin').value : '';
    U.ocultarAlerta(alerta);
    ['aprobar-pin', 'aprobar-pin-confirmar'].forEach(function (cid) { var c = $(cid); if (c) { U.limpiarError(c); } });
    if (seguro) {
      var confirmar = $('aprobar-pin-confirmar') ? $('aprobar-pin-confirmar').value : '';
      var primero = null;
      if (pin === '') { U.marcarError($('aprobar-pin'), 'Ingresa el PIN inicial del líder.'); primero = primero || $('aprobar-pin'); }
      else if (!U.esPinValido(pin)) { U.marcarError($('aprobar-pin'), errores().mensajeDe('PIN_INVALIDO')); primero = primero || $('aprobar-pin'); }
      if (confirmar === '' || confirmar !== pin) { U.marcarError($('aprobar-pin-confirmar'), 'Los PIN no coinciden.'); primero = primero || $('aprobar-pin-confirmar'); }
      if (primero) { primero.focus(); return; }
    }
    var p = buscarPerfil(id);
    var reactivar = p ? estadoPerfil(p) === 'suspendido' : false;
    estado.enviando = true;
    U.marcarCargando(boton, true);
    var res;
    try { res = await api().aprobarLider(id, seguro ? pin : undefined); } catch (error) { res = errores().mapearError(error); }
    estado.enviando = false;
    U.marcarCargando(boton, false);
    if (res && res.ok) {
      cerrarDialogo($('modal-aprobar'));
      var mensaje = seguro
        ? (reactivar ? 'Líder reactivado. Ya puede acceder con su PIN.' : 'Líder aprobado. Ya puede acceder con su PIN.')
        : (reactivar ? 'Acceso reactivado.' : 'Acceso aprobado.');
      U.mostrarToast($('toast-region'), { tipo: 'success', texto: mensaje });
      await cargarTodo();
      return;
    }
    if (res && res.error === 'PIN_INVALIDO') {
      U.marcarError($('aprobar-pin'), errores().mensajeDe('PIN_INVALIDO'));
      $('aprobar-pin').focus();
      return;
    }
    await manejarErrorModal(res, alerta, null, 'modal-aprobar');
  }

  /* ------------------------------------------------------------------ *
   *  D3 · Suspender
   * ------------------------------------------------------------------ */

  function abrirModalSuspension(id, disparador) {
    var p = buscarPerfil(id);
    var dialog = $('modal-suspender');
    if (!p || !dialog) { return; }
    limpiarModal('modal-suspender');
    $('suspender-id').value = p.id;
    $('suspender-texto').textContent = '¿Suspender a ' + (p.nombre_completo || 'este líder') + '? El líder no podrá ingresar y sus sesiones activas se cerrarán.';
    abrirDialogo(dialog, $('btn-cancelar-suspender'), disparador);
  }

  async function suspenderLider() {
    if (estado.enviando) { return; }
    var U = ui();
    var alerta = $('modal-suspender-alerta');
    var boton = $('btn-confirmar-suspension');
    var id = valor('suspender-id');
    U.ocultarAlerta(alerta);
    estado.enviando = true;
    U.marcarCargando(boton, true);
    var res;
    try { res = await api().suspenderLider(id); } catch (error) { res = errores().mapearError(error); }
    estado.enviando = false;
    U.marcarCargando(boton, false);
    if (res && res.ok) {
      cerrarDialogo($('modal-suspender'));
      U.mostrarToast($('toast-region'), { tipo: 'success', texto: esAdminSeguro() ? 'Líder suspendido. Sus sesiones activas se cerraron.' : 'Acceso suspendido.' });
      await cargarTodo();
      return;
    }
    await manejarErrorModal(res, alerta, null, 'modal-suspender');
  }

  /* ------------------------------------------------------------------ *
   *  D4 · Restablecer PIN (solo modo seguro)
   * ------------------------------------------------------------------ */

  function abrirModalRestablecer(id, disparador) {
    var dialog = $('modal-restablecer-pin');
    if (!dialog) { return; }
    if (!esAdminSeguro()) {
      ui().mostrarAlerta($('alert-admin'), { tipo: 'warning', mensaje: 'Restablecer PIN: requiere modo seguro (migraciones aplicadas).', enfocar: true });
      return;
    }
    var p = buscarPerfil(id);
    if (!p) { return; }
    limpiarModal('modal-restablecer-pin');
    $('restablecer-id').value = p.id;
    $('restablecer-resumen').textContent = (p.nombre_completo || 'Líder') + ' · ' + (p.telefono || 'Sin teléfono');
    abrirDialogo(dialog, $('restablecer-pin'), disparador);
  }

  async function restablecerPin(evento) {
    if (evento && typeof evento.preventDefault === 'function') { evento.preventDefault(); }
    if (estado.enviando) { return; }
    var U = ui();
    var alerta = $('modal-restablecer-alerta');
    var boton = $('btn-confirmar-restablecer');
    var id = valor('restablecer-id');
    var pass = $('restablecer-pin') ? $('restablecer-pin').value : '';
    var confirmar = $('restablecer-pin-confirmar') ? $('restablecer-pin-confirmar').value : '';
    U.ocultarAlerta(alerta);
    ['restablecer-pin', 'restablecer-pin-confirmar'].forEach(function (cid) { var c = $(cid); if (c) { U.limpiarError(c); } });
    var primero = null;
    if (pass === '') { U.marcarError($('restablecer-pin'), 'Ingresa el PIN inicial del líder.'); primero = primero || $('restablecer-pin'); }
    else if (!U.esPinValido(pass)) { U.marcarError($('restablecer-pin'), errores().mensajeDe('PIN_INVALIDO')); primero = primero || $('restablecer-pin'); }
    if (confirmar === '' || confirmar !== pass) { U.marcarError($('restablecer-pin-confirmar'), 'Los PIN no coinciden.'); primero = primero || $('restablecer-pin-confirmar'); }
    if (primero) { primero.focus(); return; }

    estado.enviando = true;
    U.marcarCargando(boton, true);
    var res;
    try { res = await api().restablecerPin(id, pass); } catch (error) { res = errores().mapearError(error); }
    estado.enviando = false;
    U.marcarCargando(boton, false);
    if (res && res.ok) {
      cerrarDialogo($('modal-restablecer-pin'));
      U.mostrarToast($('toast-region'), { tipo: 'success', texto: 'PIN restablecido. Las sesiones del líder se cerraron.' });
      await cargarTodo();
      return;
    }
    if (res && res.error === 'PIN_INVALIDO') {
      U.marcarError($('restablecer-pin'), errores().mensajeDe('PIN_INVALIDO'));
      $('restablecer-pin').focus();
      return;
    }
    await manejarErrorModal(res, alerta, null, 'modal-restablecer-pin');
  }

  /* ------------------------------------------------------------------ *
   *  Informe del panel (mismos controles y motor que reportes.html)
   * ------------------------------------------------------------------ */

  function actualizarVisibilidadFechas() {
    var esPersonalizado = valor('periodo') === 'personalizado';
    var grupoRef = $('grupo-fecha-referencia');
    if (grupoRef) { grupoRef.hidden = esPersonalizado; }
    var ref = $('fecha_referencia');
    if (ref) { ref.disabled = esPersonalizado; }
    ['grupo-desde', 'grupo-hasta'].forEach(function (id) { var g = $(id); if (g) { g.hidden = !esPersonalizado; } });
    ['desde', 'hasta'].forEach(function (id) { var c = $(id); if (c) { c.disabled = !esPersonalizado; } });
    if (esPersonalizado) {
      var F = fechas();
      var hoy = F.hoyCaracas();
      var refValor = F.esFechaISO(valor('fecha_referencia')) ? valor('fecha_referencia') : hoy;
      var p = F.parseFechaISO(refValor);
      if (!valor('desde')) { $('desde').value = F.formatearFechaISO(p.anio, p.mes, 1); }
      if (!valor('hasta')) { $('hasta').value = refValor > hoy ? hoy : refValor; }
    }
  }

  function ocultarErroresFiltros() {
    ['fecha_referencia-error', 'desde-error', 'hasta-error'].forEach(function (id) { var el = $(id); if (el) { el.textContent = ''; el.hidden = true; } });
    ['fecha_referencia', 'desde', 'hasta'].forEach(function (id) { var c = $(id); if (c) { c.classList.remove('is-invalid'); c.removeAttribute('aria-invalid'); } });
  }

  function validarControlesFiltros() {
    var F = fechas();
    var erroresCampo = {};
    var tipo = valor('periodo');
    if (TIPOS_PERIODO.indexOf(tipo) < 0) { tipo = 'mes'; }
    var ref = valor('fecha_referencia');
    var desde = valor('desde');
    var hasta = valor('hasta');
    var periodo = null;
    if (tipo === 'personalizado') {
      var vr = F.validarRango(desde, hasta);
      if (!vr.ok) {
        if (vr.errores.desde) { erroresCampo.desde = vr.errores.desde; }
        if (vr.errores.hasta) { erroresCampo.hasta = vr.errores.hasta; }
      } else {
        try { periodo = F.resolverPeriodo({ tipo: tipo, desde: desde, hasta: hasta, inicioSemana: valor('inicio_semana') }); } catch (error) { erroresCampo.hasta = 'El rango seleccionado no es válido.'; }
      }
    } else if (!F.esFechaISO(ref)) {
      erroresCampo.fecha_referencia = 'Selecciona una fecha de referencia válida.';
    } else {
      try { periodo = F.resolverPeriodo({ tipo: tipo, fechaReferencia: ref, inicioSemana: valor('inicio_semana') || estado.inicioSemanaDefecto }); } catch (error) { erroresCampo.fecha_referencia = 'Selecciona una fecha de referencia válida.'; }
    }
    return { ok: Object.keys(erroresCampo).length === 0, errores: erroresCampo, periodo: periodo };
  }

  function mostrarErroresFiltros(erroresCampo) {
    var U = ui();
    var primero = null;
    ['fecha_referencia', 'desde', 'hasta'].forEach(function (id) {
      var c = $(id);
      if (erroresCampo[id] && c) { U.marcarError(c, erroresCampo[id]); if (!primero) { primero = c; } }
    });
    if (primero) { primero.focus(); }
  }

  function actualizarEnlaceInforme() {
    var enlace = $('btn-ver-informe');
    if (!enlace) { return; }
    var params = new URLSearchParams();
    params.set('periodo', valor('periodo') || 'mes');
    params.set('ref', valor('fecha_referencia') || fechas().hoyCaracas());
    params.set('inicio_semana', valor('inicio_semana') || estado.inicioSemanaDefecto);
    if (valor('periodo') === 'personalizado') {
      if (valor('desde')) { params.set('desde', valor('desde')); }
      if (valor('hasta')) { params.set('hasta', valor('hasta')); }
    }
    var f = filtrosInformeEfectivos();
    ['red', 'sector', 'celula', 'lider_id', 'categoria', 'tipo', 'q'].forEach(function (k) { if (f[k]) { params.set(k, f[k]); } });
    enlace.setAttribute('href', 'reportes.html?' + params.toString());
  }

  function cargarInformeAdmin(opciones) {
    var op = opciones || {};
    var U = ui();
    var alerta = $('alert-reportes');
    ocultarErroresFiltros();
    var validacion = validarControlesFiltros();
    if (!validacion.ok) {
      mostrarErroresFiltros(validacion.errores);
      U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Revisa los filtros', mensaje: errores().mensajeDe('VALIDACION'), codigo: 'VALIDACION' });
      return false;
    }
    if (!estado.perfilesOk || !estado.reportesOk) { return false; }
    var f = filtrosInformeEfectivos();
    // Si un valor seleccionado ya no existe en el catálogo, se restablece.
    ['red', 'sector', 'celula', 'lider_id'].forEach(function (id) {
      var sel = $(id);
      if (sel && sel.value !== '' && (sel.selectedIndex < 0 || !sel.options[sel.selectedIndex] || sel.options[sel.selectedIndex].value !== sel.value)) {
        sel.value = ''; f[id] = '';
      }
    });
    estado.filtrosInforme = { red: f.red || null, sector: f.sector || null, celula: f.celula || null, lider_id: f.lider_id || null, categoria: f.categoria || null, tipo: f.tipo || null, q: f.q || null };
    estado.informe = core().construirInforme({
      reportes: estado.reportes, lideres: estado.perfiles, filtros: estado.filtrosInforme, periodo: validacion.periodo,
      disponibilidad: disponibilidad(), moneda: estado.moneda, modo: estado.modo, ahora: new Date()
    });
    estado.paginaDetalle = 1;
    renderizarInformeAdmin();
    construirChips();
    actualizarEnlaceInforme();
    if (op.explicito) { U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'Informe actualizado', mensaje: 'Informe actualizado.' }); }
    else if (!op.silencioso) { U.ocultarAlerta(alerta); }
    return true;
  }

  function renderizarInformeAdmin() {
    var U = ui();
    var inf = estado.informe;
    if (!inf) { return; }
    var periodoTexto = $('resumen-periodo-texto');
    if (periodoTexto) { periodoTexto.textContent = inf.periodo.etiqueta; }
    var generado = $('resumen-generado');
    if (generado) { generado.textContent = 'Generado el ' + U.fechaHoraCaracas(inf.generado_en); }
    renderizarKpisAdmin();
    renderizarGraficosAdmin();
    informeUI().renderInactivos(inf, 'tabla-inactivos', 'tbody-inactivos');
    informeUI().renderPorLider(inf, 'tabla-por-lider', 'tbody-por-lider');
    Array.prototype.forEach.call(doc.querySelectorAll('.chart-skeleton'), function (s) { s.hidden = true; });
    var seccionKpis = $('seccion-kpis');
    if (seccionKpis) { seccionKpis.setAttribute('aria-busy', 'false'); }
    habilitarExportaciones(true);
    aplicarBusquedaDetalle(false);
    informeUI().pintarImpresion(inf);
  }

  function renderizarKpisAdmin() { informeUI().pintarKpis(estado.informe); }

  function renderizarGraficosAdmin() { informeUI().pintarGraficos(estado.informe); }

  function detalleFiltradoPorBusqueda() {
    var inf = estado.informe;
    var filas = (inf && inf.detalle) || [];
    var q = norm(valor('buscar-detalle'));
    if (!q) { return filas; }
    return filas.filter(function (d) {
      var texto = norm([d.fecha_reunion, ui().fechaLegible(d.fecha_reunion), d.lider_nombre, d.nombre_celula, d.red, d.sector, d.ubicacion, d.categoria_celula, d.tipo_celula, d.observaciones].join(' '));
      return texto.indexOf(q) >= 0;
    });
  }

  function paginarDetalle(pagina, enfocar) {
    var inf = estado.informe;
    var U = ui();
    if (!inf) { return; }
    var filas = detalleFiltradoPorBusqueda();
    var total = filas.length;
    var totalInf = (inf.detalle || []).length;
    var totalPaginas = Math.max(1, Math.ceil(total / TAMANO_PAGINA));
    var actual = Math.min(Math.max(1, parseInt(pagina, 10) || 1), totalPaginas);
    estado.paginaDetalle = actual;
    var desde = (actual - 1) * TAMANO_PAGINA;
    var paginaFilas = filas.slice(desde, desde + TAMANO_PAGINA);
    var hayBusqueda = valor('buscar-detalle') !== '';
    informeUI().renderDetalle(inf, 'tabla-admin-reportes', 'tbody-admin-reportes', paginaFilas, hayBusqueda ? 'No hay reportes que coincidan con la búsqueda.' : 'No hay reportes para los filtros seleccionados.');
    var contador = $('contador-detalle');
    if (contador) {
      if (hayBusqueda) { contador.textContent = total + ' de ' + totalInf + ' registros'; }
      else { contador.textContent = total + (total === 1 ? ' registro' : ' registros'); }
    }
    informeUI().pintarPaginacion($('paginacion-detalle'), {
      pagina: actual, total: total, tamano: TAMANO_PAGINA, ariaLabel: 'Paginación del detalle',
      onCambiar: function (nueva) { paginarDetalle(nueva, true); }
    });
    if (enfocar) {
      var tabla = $('tabla-admin-reportes');
      if (tabla && tabla.focus) { try { tabla.focus(); } catch (error) { tabla.focus(); } }
    }
  }

  function aplicarBusquedaDetalle(enfocar) {
    estado.paginaDetalle = 1;
    paginarDetalle(1, enfocar === true);
  }

  function exportarCSV() {
    var U = ui();
    var alerta = $('alert-reportes');
    if (!estado.informe) { return { ok: false }; }
    var res;
    try { res = exportador().exportarDetalleCSV(estado.informe); } catch (error) { res = { ok: false }; }
    if (res && res.ok) { U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'Exportación completada', mensaje: 'Informe exportado en CSV.' }); }
    else { U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Exportación fallida', mensaje: 'No se pudo descargar el archivo. Intenta de nuevo.', codigo: 'ERROR_DESCONOCIDO', enfocar: true }); }
    return res;
  }

  function exportarExcel() {
    var U = ui();
    var alerta = $('alert-reportes');
    if (!estado.informe) { return { ok: false }; }
    var res;
    try { res = exportador().exportarInformeExcel(estado.informe); } catch (error) { res = { ok: false }; }
    if (res && res.ok) { U.mostrarAlerta(alerta, { tipo: 'success', titulo: 'Exportación completada', mensaje: 'Informe exportado en Excel.' }); }
    else { U.mostrarAlerta(alerta, { tipo: 'error', titulo: 'Exportación fallida', mensaje: 'No se pudo descargar el archivo. Intenta de nuevo.', codigo: 'ERROR_DESCONOCIDO', enfocar: true }); }
    return res;
  }

  function imprimirPDF() {
    if (!estado.informe) { return; }
    informeUI().imprimirInforme(estado.informe);
  }

  /* ------------------------------------------------------------------ *
   *  Eventos
   * ------------------------------------------------------------------ */

  function configurarEventos() {
    var U = ui();
    var tbody = $('tbody-lideres');
    if (tbody) { tbody.addEventListener('click', manejarAccionLider); }

    var buscarLider = $('buscar-lider');
    if (buscarLider) {
      buscarLider.addEventListener('input', U.debounce(function () { estado.paginaLideres = 1; renderizarPerfiles(false); }, 250));
    }
    ['lider-estado', 'lider-rol', 'lider-red', 'lider-sector', 'lider-categoria'].forEach(function (id) {
      var c = $(id);
      if (c) { c.addEventListener('change', function () { estado.paginaLideres = 1; renderizarPerfiles(false); }); }
    });
    var limpiarLideres = $('btn-limpiar-lideres');
    if (limpiarLideres) { limpiarLideres.addEventListener('click', limpiarFiltrosLideres); }

    var formEditar = $('form-editar-perfil');
    if (formEditar) {
      formEditar.addEventListener('submit', guardarPerfil);
      Array.prototype.forEach.call(formEditar.querySelectorAll('input, select'), function (el) {
        if (el.type === 'hidden') { return; }
        var limpiar = function () { U.limpiarError(el); };
        el.addEventListener('input', limpiar);
        el.addEventListener('change', limpiar);
      });
    }
    var formAprobar = $('form-aprobar');
    if (formAprobar) {
      formAprobar.addEventListener('submit', aprobarLider);
      ['aprobar-pin', 'aprobar-pin-confirmar'].forEach(function (id) { var c = $(id); if (c) { c.addEventListener('input', function () { U.limpiarError(c); }); } });
    }
    var btnSuspender = $('btn-confirmar-suspension');
    if (btnSuspender) { btnSuspender.addEventListener('click', suspenderLider); }
    var formRestablecer = $('form-restablecer');
    if (formRestablecer) {
      formRestablecer.addEventListener('submit', restablecerPin);
      ['restablecer-pin', 'restablecer-pin-confirmar'].forEach(function (id) { var c = $(id); if (c) { c.addEventListener('input', function () { U.limpiarError(c); }); } });
    }
    ['modal-editar-perfil', 'modal-aprobar', 'modal-suspender', 'modal-restablecer-pin'].forEach(function (id) { configurarDialogo($(id)); });

    // Filtros del informe
    var formFiltros = $('form-filtros');
    if (formFiltros) {
      formFiltros.addEventListener('submit', function (evento) { evento.preventDefault(); cargarInformeAdmin({ explicito: true }); });
    }
    ['periodo', 'fecha_referencia', 'desde', 'hasta', 'inicio_semana', 'red', 'sector', 'celula', 'lider_id', 'categoria', 'tipo'].forEach(function (id) {
      var c = $(id);
      if (!c) { return; }
      c.addEventListener('change', function () {
        if (id === 'periodo') { actualizarVisibilidadFechas(); }
        if (id === 'fecha_referencia' || id === 'desde' || id === 'hasta') { ocultarErroresFiltros(); }
        cargarInformeAdmin();
      });
    });
    var q = $('q');
    if (q) { q.addEventListener('input', U.debounce(function () { cargarInformeAdmin(); }, 250)); }
    var limpiar = $('btn-limpiar');
    if (limpiar) {
      limpiar.addEventListener('click', function () {
        var F = fechas();
        var hoy = F.hoyCaracas();
        $('periodo').value = 'mes';
        $('fecha_referencia').value = hoy;
        $('inicio_semana').value = estado.inicioSemanaDefecto;
        $('desde').value = '';
        $('hasta').value = '';
        ['red', 'sector', 'celula', 'lider_id', 'categoria', 'tipo', 'q'].forEach(function (id) {
          var c = $(id);
          if (!c) { return; }
          if (c.tagName === 'INPUT' || !c.disabled) { c.value = ''; }
        });
        ocultarErroresFiltros();
        actualizarVisibilidadFechas();
        cargarInformeAdmin();
      });
    }
    var csv = $('btn-exportar-csv');
    if (csv) { csv.addEventListener('click', exportarCSV); }
    var xls = $('btn-exportar-excel');
    if (xls) { xls.addEventListener('click', exportarExcel); }
    var pdf = $('btn-exportar-pdf');
    if (pdf) { pdf.addEventListener('click', imprimirPDF); }

    var buscarDetalle = $('buscar-detalle');
    if (buscarDetalle) {
      buscarDetalle.addEventListener('input', U.debounce(function () { aplicarBusquedaDetalle(false); }, 250));
    }
  }

  /* ------------------------------------------------------------------ *
   *  Inicio
   * ------------------------------------------------------------------ */

  /**
   * Prioriza el resumen ejecutivo en el panel: filtros, período, KPIs, gráficos
   * y detalle primero; la gestión de líderes queda al final con su ancla.
   * Solo reordena nodos existentes: no crea, elimina ni renombra IDs.
   */
  function ordenarDashboard() {
    var contenedor = doc.querySelector('main.container');
    var lideres = $('seccion-lideres');
    if (!contenedor || !lideres || lideres.parentNode !== contenedor) { return; }
    var orden = [
      'seccion-filtros',
      'seccion-resumen',
      'seccion-kpis',
      'seccion-graficos',
      'seccion-alertas',
      'seccion-desglose',
      'seccion-detalle'
    ];
    orden.forEach(function (id) {
      var nodo = $(id);
      if (nodo && nodo.parentNode === contenedor) { contenedor.insertBefore(nodo, lideres); }
    });
  }

  async function inicializarPanelAdmin() {
    if (estado.iniciado) { return; }
    var ctx = await global.EbenezerAuth.requerirSesionAdmin();
    if (!ctx) { return; }
    estado.iniciado = true;
    ordenarDashboard();
    var U = ui();
    var cfg = global.EBENEZER_CONFIG || {};
    estado.modo = ctx.modo;
    estado.capacidades = ctx.capacidades;
    estado.perfilAdmin = ctx.perfil;
    estado.moneda = (ctx.capacidades && ctx.capacidades.moneda) || cfg.MONEDA || 'Bs';
    estado.inicioSemanaDefecto = (ctx.capacidades && ctx.capacidades.inicio_semana) || cfg.INICIO_SEMANA || 'lunes';
    if (estado.inicioSemanaDefecto !== 'lunes' && estado.inicioSemanaDefecto !== 'domingo') { estado.inicioSemanaDefecto = 'lunes'; }

    var nombre = $('nav-user-name');
    if (nombre) { nombre.textContent = (ctx.perfil && ctx.perfil.nombre_completo) || 'Administración'; }

    // ADR-19: «+ Reportar Célula» solo en compatibilidad o con sesión de líder válida.
    var btnReportar = $('btn-reportar');
    if (btnReportar) {
      var mostrarReportar = estado.modo === 'compatibilidad';
      if (!mostrarReportar) {
        try { mostrarReportar = !!(await api().sesionActual('lider')); } catch (error) { mostrarReportar = false; }
      }
      btnReportar.hidden = !mostrarReportar;
    }

    var d = disponibilidad();
    var aviso = $('aviso-campos');
    if (aviso) { aviso.hidden = d.ofrenda && d.red_sector; }
    var notaReset = $('nota-reset-pin');
    if (notaReset) { notaReset.hidden = esAdminSeguro(); }

    // Filtros del informe: valores por defecto (mes en curso)
    var F = fechas();
    var hoy = F.hoyCaracas();
    $('periodo').value = 'mes';
    $('fecha_referencia').value = hoy;
    $('inicio_semana').value = estado.inicioSemanaDefecto;
    $('desde').value = '';
    $('hasta').value = '';
    actualizarVisibilidadFechas();

    configurarEventos();
    await cargarTodo();
    U.revelar(doc);
  }

  if (doc) {
    if (doc.readyState === 'loading') { doc.addEventListener('DOMContentLoaded', inicializarPanelAdmin); }
    else { inicializarPanelAdmin(); }
  }

  return {
    inicializarPanelAdmin: inicializarPanelAdmin,
    cargarPerfiles: cargarTodo,
    renderizarPerfiles: renderizarPerfiles,
    abrirModalEdicion: abrirModalEdicion,
    guardarPerfil: guardarPerfil,
    abrirModalPin: abrirModalPin,
    aprobarLider: aprobarLider,
    abrirModalSuspension: abrirModalSuspension,
    suspenderLider: suspenderLider,
    abrirModalRestablecer: abrirModalRestablecer,
    restablecerPin: restablecerPin,
    cargarInformeAdmin: cargarInformeAdmin,
    renderizarKpisAdmin: renderizarKpisAdmin,
    renderizarGraficosAdmin: renderizarGraficosAdmin,
    paginarDetalle: paginarDetalle,
    exportarCSV: exportarCSV,
    exportarExcel: exportarExcel,
    imprimirPDF: imprimirPDF,
    obtenerEstado: function () { return estado; }
  };
});
