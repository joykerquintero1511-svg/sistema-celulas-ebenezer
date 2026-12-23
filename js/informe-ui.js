/* ============================================================================
 * js/informe-ui.js — EbenezerInformeUI · Render compartido del informe
 * ----------------------------------------------------------------------------
 * Pinta el modelo `informe` (EbenezerReportes.construirInforme) en:
 *   - KPIs (#kpi-grid y #segmentos), gráficos Chart.js (#grafico-*) con sus
 *     tablas alternativas (#datos-*), tablas de desglose, alertas de
 *     inactividad y detalle; y el bloque de impresión (#print-informe).
 * Lo usan admin.js y reportes.js para no duplicar el render.
 * Todos los datos se insertan con textContent / crearElemento.
 * Expone window.EbenezerInformeUI.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  root.EbenezerInformeUI = factory(root);
})(typeof window !== 'undefined' ? window : this, function (global) {
  'use strict';

  var doc = global.document;
  var graficos = {};          // idCanvas → instancia Chart
  var graficosConDatos = {};  // idCanvas → boolean
  var TEXTO_NO_DISPONIBLE = 'No disponible en el esquema actual';

  var KPI_DEFS = [
    { clave: 'celulas', etiqueta: 'Células', formato: 'entero' },
    { clave: 'asistentes', etiqueta: 'Asistentes', formato: 'entero' },
    { clave: 'promedio_asistentes', etiqueta: 'Promedio por célula', formato: 'promedio' },
    { clave: 'visitantes', etiqueta: 'Visitantes', formato: 'entero' },
    { clave: 'miembros_nuevos', etiqueta: 'Miembros nuevos', formato: 'entero' },
    { clave: 'ofrenda', etiqueta: 'Ofrenda', formato: 'moneda' },
    { clave: 'lideres_activos', etiqueta: 'Líderes activos', formato: 'entero' },
    { clave: 'lideres_inactivos', etiqueta: 'Líderes inactivos', formato: 'entero', invertida: true }
  ];
  var SEGMENTOS_DEF = [
    { clave: 'hombres', etiqueta: 'Hombres' },
    { clave: 'mujeres', etiqueta: 'Mujeres' },
    { clave: 'jovenes', etiqueta: 'Jóvenes' },
    { clave: 'jovencitas', etiqueta: 'Jovencitas' },
    { clave: 'ninos', etiqueta: 'Niños' }
  ];

  function $(id) { return doc.getElementById(id); }
  function ui() { return global.EbenezerUI; }
  function rep() { return global.EbenezerReportes; }
  function fechas() { return global.EbenezerFechas; }
  function reducido() { return ui().prefiereMovimientoReducido(); }

  /* ------------------------------------------------------------------ *
   *  KPIs
   * ------------------------------------------------------------------ */

  function formatearValorKpi(valor, formato, moneda) {
    var U = ui();
    if (formato === 'moneda') { return U.formatearMoneda(valor, moneda); }
    if (formato === 'promedio') { return U.formatearNumero(valor, 2); }
    return U.formatearNumero(valor, 0);
  }

  function formateadorKpi(formato, moneda) {
    var U = ui();
    if (formato === 'moneda') { return function (v) { return U.formatearMoneda(v, moneda); }; }
    if (formato === 'promedio') { return function (v) { return U.formatearNumero(v, 2); }; }
    return function (v) { return U.formatearNumero(Math.round(v), 0); };
  }

  function textoVariacion(kpi) {
    var U = ui();
    if (!kpi) { return ''; }
    if (kpi.tendencia === 'nuevo') { return 'nuevo'; }
    if (kpi.tendencia === 'igual' || kpi.porcentaje === null || kpi.porcentaje === undefined) { return 'Sin cambios'; }
    var abs = Math.abs(kpi.porcentaje);
    return (kpi.tendencia === 'sube' ? '+' : '−') + U.formatearNumero(abs, 1) + ' %';
  }

  function ariaVariacion(kpi) {
    var U = ui();
    if (!kpi) { return ''; }
    if (kpi.tendencia === 'nuevo') { return 'Nuevo en este período: no había datos en el período anterior'; }
    if (kpi.tendencia === 'igual' || kpi.porcentaje === null || kpi.porcentaje === undefined) { return 'Sin cambios respecto al período anterior'; }
    if (kpi.tendencia === 'sube') { return 'Aumentó ' + U.formatearNumero(kpi.porcentaje, 1) + ' % respecto al período anterior'; }
    return 'Disminuyó ' + U.formatearNumero(Math.abs(kpi.porcentaje), 1) + ' % respecto al período anterior';
  }

  var FLECHAS = { sube: '▲', baja: '▼', igual: '—', nuevo: '✦' };

  function pintarTarjetaKpi(card, def, kpi, moneda, esSegmento) {
    var U = ui();
    var valor = $('kpi-' + def.clave + '-valor');
    var trend = $('kpi-' + def.clave + '-tendencia');
    var comp = $('kpi-' + def.clave + '-anterior');
    if (!card || !valor || !trend || !comp) { return; }
    card.classList.remove('is-loading');
    card.removeAttribute('aria-busy');
    var disponible = !!(kpi && kpi.disponible !== false);
    if (!disponible) {
      card.classList.add('kpi-card--no-disponible');
      valor.textContent = TEXTO_NO_DISPONIBLE;
      valor.classList.add('kpi-card__unavailable');
      valor.removeAttribute('data-valor');
      trend.hidden = true;
      trend.textContent = '';
      trend.removeAttribute('aria-label');
      comp.hidden = true;
      comp.textContent = '';
      return;
    }
    card.classList.remove('kpi-card--no-disponible');
    valor.classList.remove('kpi-card__unavailable');
    var tendencia = kpi.tendencia || 'igual';
    trend.hidden = false;
    comp.hidden = false;
    trend.className = 'kpi-card__trend kpi-card__trend--' + tendencia + (def.invertida ? ' kpi-card__trend--invertida' : '');
    U.vaciar(trend);
    trend.appendChild(U.crearElemento('span', { class: 'kpi-card__arrow', 'aria-hidden': 'true', text: FLECHAS[tendencia] || '—' }));
    trend.appendChild(U.crearElemento('span', { text: textoVariacion(kpi) }));
    trend.setAttribute('aria-label', ariaVariacion(kpi));
    comp.textContent = 'Anterior: ' + formatearValorKpi(kpi.anterior, def.formato, moneda);
    if (esSegmento) {
      valor.textContent = formatearValorKpi(kpi.actual, 'entero', moneda);
    } else {
      U.animarContador(valor, kpi.actual, formateadorKpi(def.formato, moneda));
    }
  }

  /** Pinta los 8 KPIs y los 5 segmentos a partir de informe.kpis / informe.segmentos. */
  function pintarKpis(inf) {
    if (!inf) { return; }
    KPI_DEFS.forEach(function (def) {
      pintarTarjetaKpi($('kpi-' + def.clave), def, inf.kpis[def.clave], inf.moneda, false);
    });
    SEGMENTOS_DEF.forEach(function (def) {
      pintarTarjetaKpi($('kpi-' + def.clave), { clave: def.clave, etiqueta: def.etiqueta, formato: 'entero' }, inf.segmentos[def.clave], inf.moneda, true);
    });
    var grid = $('kpi-grid');
    if (grid) { grid.setAttribute('aria-busy', 'false'); }
  }

  /* ------------------------------------------------------------------ *
   *  Tablas: utilidades comunes
   * ------------------------------------------------------------------ */

  function crearTh(etiqueta, opciones) {
    var op = opciones || {};
    var th = ui().crearElemento('th', { scope: op.scope || 'col', class: op.numerica ? 'num' : '', text: etiqueta });
    if (op.colspan) { th.setAttribute('colspan', String(op.colspan)); }
    if (op.rowspan) { th.setAttribute('rowspan', String(op.rowspan)); }
    return th;
  }

  function crearTd(contenido, etiqueta, clase) {
    var U = ui();
    var td = U.crearElemento('td', { 'data-label': etiqueta || '', class: clase || '' });
    if (contenido instanceof Node) { td.appendChild(contenido); }
    else if (contenido !== null && contenido !== undefined) { td.textContent = String(contenido); }
    return td;
  }

  function filaVacia(tbody, columnas, mensaje, tipo) {
    ui().renderEstado(tbody, { tipo: tipo || 'empty', colspan: columnas, mensaje: mensaje, texto: '' });
  }

  /** Tabla simple (impresión y tablas alternativas de gráficos): columnas [{etiqueta, numerica}], filas [[...]]. */
  function pintarTablaSimple(tabla, columnas, filas, opciones) {
    var U = ui();
    if (!tabla) { return; }
    var op = opciones || {};
    var thead = tabla.querySelector('thead');
    var tbody = tabla.querySelector('tbody');
    if (!thead || !tbody) { return; }
    U.vaciar(thead);
    var trh = U.crearElemento('tr');
    columnas.forEach(function (c) { trh.appendChild(crearTh(c.etiqueta, { numerica: c.numerica })); });
    thead.appendChild(trh);
    U.vaciar(tbody);
    if (!filas || filas.length === 0) {
      var trv = U.crearElemento('tr', { class: 'table-state' });
      var tdv = U.crearElemento('td', { colspan: String(columnas.length), class: 'num', text: op.textoVacio || 'Sin datos en el período' });
      trv.appendChild(tdv);
      tbody.appendChild(trv);
      return;
    }
    filas.forEach(function (fila) {
      var tr = U.crearElemento('tr');
      fila.forEach(function (valor, i) {
        var col = columnas[i] || {};
        var td = U.crearElemento('td', { class: col.numerica ? 'num' : '' });
        if (valor instanceof Node) { td.appendChild(valor); }
        else if (valor !== null && valor !== undefined) { td.textContent = String(valor); }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------ *
   *  Columnas del detalle (18 con campos ampliados; 13 sin ellos)
   * ------------------------------------------------------------------ */

  function columnasDetalle(inf) {
    var d = (inf && inf.disponible) || {};
    var cols = [
      { clave: 'fecha_reunion', etiqueta: 'Fecha', tipo: 'fecha' },
      { clave: 'lider_nombre', etiqueta: 'Líder', tipo: 'texto' },
      { clave: 'nombre_celula', etiqueta: 'Célula', tipo: 'texto' }
    ];
    if (d.red_sector) {
      cols.push({ clave: 'red', etiqueta: 'Red', tipo: 'texto' });
      cols.push({ clave: 'sector', etiqueta: 'Sector', tipo: 'texto' });
    }
    cols.push({ clave: 'ubicacion', etiqueta: 'Ubicación', tipo: 'texto', clase: 'cell-wrap' });
    cols.push({ clave: 'categoria_celula', etiqueta: 'Categoría', tipo: 'badge' });
    cols.push({ clave: 'tipo_celula', etiqueta: 'Tipo', tipo: 'texto' });
    [['hombres', 'H'], ['mujeres', 'M'], ['jovenes', 'Jóv'], ['jovencitas', 'Jovtas'], ['ninos', 'Niños']].forEach(function (p) {
      cols.push({ clave: p[0], etiqueta: p[1], tipo: 'entero', numerica: true });
    });
    cols.push({ clave: 'total_asistentes', etiqueta: 'Total', tipo: 'total', numerica: true });
    if (d.visitantes) { cols.push({ clave: 'visitantes', etiqueta: 'Visitantes', tipo: 'entero-null', numerica: true }); }
    if (d.miembros_nuevos) { cols.push({ clave: 'miembros_nuevos', etiqueta: 'Miembros nuevos', tipo: 'entero-null', numerica: true }); }
    if (d.ofrenda) { cols.push({ clave: 'ofrenda', etiqueta: 'Ofrenda', tipo: 'ofrenda', numerica: true }); }
    cols.push({ clave: 'observaciones', etiqueta: 'Observaciones', tipo: 'texto', clase: 'cell-wrap' });
    return cols;
  }

  function valorCeldaDetalle(fila, col, inf) {
    var U = ui();
    var v = fila ? fila[col.clave] : null;
    if (col.tipo === 'fecha') { return U.fechaLegible(v); }
    if (col.tipo === 'badge') {
      if (!v) { return '—'; }
      return U.crearElemento('span', { class: 'badge badge--categoria', text: v });
    }
    if (col.tipo === 'entero') { return U.formatearNumero(Number(v) || 0, 0); }
    if (col.tipo === 'total') { return U.formatearNumero(Number(v) || 0, 0); }
    if (col.tipo === 'entero-null') { return v === null || v === undefined ? '—' : U.formatearNumero(v, 0); }
    if (col.tipo === 'ofrenda') {
      if (v === null || v === undefined) { return '—'; }
      var c = rep().aCentavos(v);
      return c === null ? '—' : U.formatearMoneda(c, inf.moneda);
    }
    if (v === null || v === undefined || v === '') { return '—'; }
    return String(v);
  }

  /** Detalle en pantalla: escribe thead y tbody de la tabla indicada. */
  function renderDetalle(inf, tablaId, tbodyId, filas, mensajeVacio) {
    var U = ui();
    var tabla = $(tablaId);
    var tbody = $(tbodyId);
    if (!tabla || !tbody) { return 0; }
    var cols = columnasDetalle(inf);
    var thead = tabla.querySelector('thead');
    if (thead) {
      U.vaciar(thead);
      var trh = U.crearElemento('tr');
      cols.forEach(function (c) { trh.appendChild(crearTh(c.etiqueta, { numerica: c.numerica })); });
      thead.appendChild(trh);
    }
    U.vaciar(tbody);
    if (!filas || filas.length === 0) {
      filaVacia(tbody, cols.length, mensajeVacio || 'No hay reportes para los filtros seleccionados.');
      return 0;
    }
    filas.forEach(function (fila) {
      var tr = U.crearElemento('tr');
      cols.forEach(function (c) {
        var td = crearTd(valorCeldaDetalle(fila, c, inf), c.etiqueta, (c.clase || '') + (c.numerica ? ' num' : '') + (c.tipo === 'total' ? ' cell-strong' : ''));
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
    return cols.length;
  }

  function filasDetalleSimples(inf, filas) {
    var cols = columnasDetalle(inf);
    return filas.map(function (f) {
      return cols.map(function (c) {
        var v = valorCeldaDetalle(f, c, inf);
        return (v instanceof Node) ? (v.textContent || '') : v;
      });
    });
  }

  /* ------------------------------------------------------------------ *
   *  Tablas de desglose
   * ------------------------------------------------------------------ */

  function textoPorcentaje(valor) {
    return ui().formatearNumero(Number(valor) || 0, 1) + ' %';
  }

  /** Por líder: columnas según disponibilidad (red/sector y campos v3). */
  function renderPorLider(inf, tablaId, tbodyId) {
    var U = ui();
    var tabla = $(tablaId);
    var tbody = $(tbodyId);
    if (!tabla || !tbody) { return; }
    var d = inf.disponible || {};
    var cols = [
      { clave: 'etiqueta', etiqueta: 'Líder', tipo: 'lider' },
      { clave: 'nombre_celula', etiqueta: 'Célula', tipo: 'celula' }
    ];
    if (d.red_sector) { cols.push({ clave: 'red', etiqueta: 'Red', tipo: 'texto' }); cols.push({ clave: 'sector', etiqueta: 'Sector', tipo: 'texto' }); }
    cols.push({ clave: 'celulas', etiqueta: 'Células', tipo: 'entero' });
    cols.push({ clave: 'asistentes', etiqueta: 'Asistentes', tipo: 'entero' });
    cols.push({ clave: 'promedio', etiqueta: 'Promedio', tipo: 'promedio' });
    cols.push({ clave: 'participacion_pct', etiqueta: 'Participación', tipo: 'porcentaje' });
    if (d.visitantes) { cols.push({ clave: 'visitantes', etiqueta: 'Visitantes', tipo: 'entero-null' }); }
    if (d.miembros_nuevos) { cols.push({ clave: 'miembros_nuevos', etiqueta: 'Miembros nuevos', tipo: 'entero-null' }); }
    if (d.ofrenda) { cols.push({ clave: 'ofrenda_centavos', etiqueta: 'Ofrenda', tipo: 'moneda' }); }

    var thead = tabla.querySelector('thead');
    if (thead) {
      U.vaciar(thead);
      var trh = U.crearElemento('tr');
      cols.forEach(function (c) { trh.appendChild(crearTh(c.etiqueta, { numerica: ['entero', 'entero-null', 'promedio', 'porcentaje', 'moneda'].indexOf(c.tipo) >= 0 })); });
      thead.appendChild(trh);
    }
    U.vaciar(tbody);
    var filas = (inf.desgloses && inf.desgloses.por_lider) || [];
    if (filas.length === 0) { filaVacia(tbody, cols.length, 'No hay reportes para los filtros seleccionados.'); return; }
    filas.forEach(function (f) {
      var tr = U.crearElemento('tr');
      cols.forEach(function (c) {
        var td;
        if (c.tipo === 'lider') {
          td = crearTd(null, 'Líder', 'cell-main');
          td.appendChild(U.crearElemento('span', { text: f.etiqueta || '—' }));
          if (f.nombre_celula) { td.appendChild(U.crearElemento('span', { class: 'cell-sub', text: f.nombre_celula })); }
        } else if (c.tipo === 'celula') {
          td = crearTd(f.nombre_celula || 'Sin célula', 'Célula');
        } else if (c.tipo === 'entero') {
          td = crearTd(U.formatearNumero(f[c.clave], 0), c.etiqueta, 'num');
        } else if (c.tipo === 'entero-null') {
          td = crearTd(f[c.clave] === null || f[c.clave] === undefined ? '—' : U.formatearNumero(f[c.clave], 0), c.etiqueta, 'num');
        } else if (c.tipo === 'promedio') {
          td = crearTd(U.formatearNumero(f[c.clave], 2), c.etiqueta, 'num');
        } else if (c.tipo === 'porcentaje') {
          td = crearTd(textoPorcentaje(f[c.clave]), c.etiqueta, 'num');
        } else if (c.tipo === 'moneda') {
          td = crearTd(f[c.clave] === null || f[c.clave] === undefined ? '—' : U.formatearMoneda(f[c.clave], inf.moneda), c.etiqueta, 'num cell-nowrap');
        } else {
          td = crearTd(f[c.clave] === null || f[c.clave] === undefined || f[c.clave] === '' ? '—' : f[c.clave], c.etiqueta);
        }
        tr.appendChild(td);
      });
      tbody.appendChild(tr);
    });
  }

  function renderPorCelula(inf, tablaId, tbodyId) {
    var U = ui();
    var tabla = $(tablaId);
    var tbody = $(tbodyId);
    if (!tabla || !tbody) { return; }
    var cols = [
      { clave: 'etiqueta', etiqueta: 'Célula', tipo: 'texto' },
      { clave: 'lideres', etiqueta: 'Líderes', tipo: 'entero' },
      { clave: 'celulas', etiqueta: 'Células', tipo: 'entero' },
      { clave: 'asistentes', etiqueta: 'Asistentes', tipo: 'entero' },
      { clave: 'promedio', etiqueta: 'Promedio', tipo: 'promedio' },
      { clave: 'participacion_pct', etiqueta: 'Participación', tipo: 'porcentaje' }
    ];
    var thead = tabla.querySelector('thead');
    if (thead) {
      U.vaciar(thead);
      var trh = U.crearElemento('tr');
      cols.forEach(function (c) { trh.appendChild(crearTh(c.etiqueta, { numerica: c.tipo !== 'texto' })); });
      thead.appendChild(trh);
    }
    U.vaciar(tbody);
    var filas = (inf.desgloses && inf.desgloses.por_celula) || [];
    if (filas.length === 0) { filaVacia(tbody, cols.length, 'No hay reportes para los filtros seleccionados.'); return; }
    filas.forEach(function (f) {
      var tr = U.crearElemento('tr');
      tr.appendChild(crearTd(f.etiqueta || '—', 'Célula', 'cell-main'));
      tr.appendChild(crearTd(U.formatearNumero(f.lideres, 0), 'Líderes', 'num'));
      tr.appendChild(crearTd(U.formatearNumero(f.celulas, 0), 'Células', 'num'));
      tr.appendChild(crearTd(U.formatearNumero(f.asistentes, 0), 'Asistentes', 'num'));
      tr.appendChild(crearTd(U.formatearNumero(f.promedio, 2), 'Promedio', 'num'));
      tr.appendChild(crearTd(textoPorcentaje(f.participacion_pct), 'Participación', 'num'));
      tbody.appendChild(tr);
    });
  }

  /** Por categoría ('categoria') o por tipo ('tipo'); siempre con ceros para el enum completo. */
  function renderPorCategoriaTipo(inf, clave, tablaId, tbodyId, tituloPrimera) {
    var U = ui();
    var tabla = $(tablaId);
    var tbody = $(tbodyId);
    if (!tabla || !tbody) { return; }
    var cols = [tituloPrimera, 'Células', 'Asistentes', 'Promedio', 'Participación'];
    var thead = tabla.querySelector('thead');
    if (thead) {
      U.vaciar(thead);
      var trh = U.crearElemento('tr');
      cols.forEach(function (c, i) { trh.appendChild(crearTh(c, { numerica: i > 0 })); });
      thead.appendChild(trh);
    }
    U.vaciar(tbody);
    var filas = (inf.desgloses && inf.desgloses['por_' + clave]) || [];
    filas.forEach(function (f) {
      var tr = U.crearElemento('tr');
      tr.appendChild(crearTd(f.etiqueta || f.clave || '—', tituloPrimera, 'cell-main'));
      tr.appendChild(crearTd(U.formatearNumero(f.celulas, 0), 'Células', 'num'));
      tr.appendChild(crearTd(U.formatearNumero(f.asistentes, 0), 'Asistentes', 'num'));
      tr.appendChild(crearTd(U.formatearNumero(f.promedio, 2), 'Promedio', 'num'));
      tr.appendChild(crearTd(textoPorcentaje(f.participacion_pct), 'Participación', 'num'));
      tbody.appendChild(tr);
    });
  }

  /** Por período: encabezado agrupado Actual/Anterior y buckets de la serie. */
  function renderPorPeriodo(inf, tablaId, tbodyId) {
    var U = ui();
    var tabla = $(tablaId);
    var tbody = $(tbodyId);
    if (!tabla || !tbody) { return; }
    var d = inf.disponible || {};
    var metricas = [{ clave: 'celulas', etiqueta: 'Células', tipo: 'entero' }, { clave: 'asistentes', etiqueta: 'Asistentes', tipo: 'entero' }];
    if (d.visitantes) { metricas.push({ clave: 'visitantes', etiqueta: 'Visitantes', tipo: 'entero-null' }); }
    if (d.miembros_nuevos) { metricas.push({ clave: 'miembros_nuevos', etiqueta: 'Miembros nuevos', tipo: 'entero-null' }); }
    if (d.ofrenda) { metricas.push({ clave: 'ofrenda_centavos', etiqueta: 'Ofrenda', tipo: 'moneda' }); }
    var thead = tabla.querySelector('thead');
    if (thead) {
      U.vaciar(thead);
      var tr1 = U.crearElemento('tr');
      tr1.appendChild(crearTh('Período', { scope: 'col', rowspan: 2 }));
      tr1.appendChild(crearTh('Actual', { scope: 'colgroup', colspan: metricas.length, numerica: true }));
      tr1.appendChild(crearTh('Anterior', { scope: 'colgroup', colspan: metricas.length, numerica: true }));
      var tr2 = U.crearElemento('tr');
      metricas.forEach(function (m) { tr2.appendChild(crearTh(m.etiqueta + ' (actual)', { numerica: true })); });
      metricas.forEach(function (m) { tr2.appendChild(crearTh(m.etiqueta + ' (anterior)', { numerica: true })); });
      thead.appendChild(tr1);
      thead.appendChild(tr2);
    }
    U.vaciar(tbody);
    var puntos = (inf.series && inf.series.puntos) || [];
    if (puntos.length === 0) { filaVacia(tbody, 1 + metricas.length * 2, 'Sin datos en el período'); return; }
    puntos.forEach(function (p) {
      var tr = U.crearElemento('tr');
      var tdPeriodo = crearTd(null, 'Período', 'cell-nowrap');
      tdPeriodo.appendChild(U.crearElemento('span', { class: 'cell-main', text: p.etiqueta }));
      tdPeriodo.appendChild(U.crearElemento('span', { class: 'cell-sub', text: U.fechaLegible(p.inicio) + ' – ' + U.fechaLegible(p.fin) }));
      tr.appendChild(tdPeriodo);
      metricas.forEach(function (m) {
        var v = p.actual ? p.actual[m.clave] : 0;
        var texto = (v === null || v === undefined) ? '—' : (m.tipo === 'moneda' ? U.formatearMoneda(v, inf.moneda) : U.formatearNumero(v, 0));
        tr.appendChild(crearTd(texto, m.etiqueta + ' (actual)', 'num' + (m.tipo === 'moneda' ? ' cell-nowrap' : '')));
      });
      metricas.forEach(function (m) {
        var v = p.anterior ? p.anterior[m.clave] : null;
        var texto = (v === null || v === undefined) ? '—' : (m.tipo === 'moneda' ? U.formatearMoneda(v, inf.moneda) : U.formatearNumero(v, 0));
        tr.appendChild(crearTd(texto, m.etiqueta + ' (anterior)', 'num' + (m.tipo === 'moneda' ? ' cell-nowrap' : '')));
      });
      tbody.appendChild(tr);
    });
  }

  /** Alertas de inactividad. */
  function renderInactivos(inf, tablaId, tbodyId) {
    var U = ui();
    var tabla = $(tablaId);
    var tbody = $(tbodyId);
    if (!tabla || !tbody) { return; }
    var d = inf.disponible || {};
    var cols = [{ etiqueta: 'Líder' }, { etiqueta: 'Célula' }];
    if (d.red_sector) { cols.push({ etiqueta: 'Red' }); cols.push({ etiqueta: 'Sector' }); }
    cols.push({ etiqueta: 'Teléfono' });
    cols.push({ etiqueta: 'Último reporte' });
    cols.push({ etiqueta: 'Días sin reporte', numerica: true });
    var thead = tabla.querySelector('thead');
    if (thead) {
      U.vaciar(thead);
      var trh = U.crearElemento('tr');
      cols.forEach(function (c) { trh.appendChild(crearTh(c.etiqueta, { numerica: c.numerica })); });
      thead.appendChild(trh);
    }
    U.vaciar(tbody);
    var filas = (inf.alertas && inf.alertas.lideres_inactivos) || [];
    if (filas.length === 0) {
      filaVacia(tbody, cols.length, 'Sin líderes inactivos en la ventana de 30 días');
      return;
    }
    filas.forEach(function (f) {
      var tr = U.crearElemento('tr');
      tr.appendChild(crearTd(f.nombre_completo || '—', 'Líder', 'cell-main'));
      tr.appendChild(crearTd(f.nombre_celula || '—', 'Célula'));
      if (d.red_sector) {
        tr.appendChild(crearTd(f.red || '—', 'Red'));
        tr.appendChild(crearTd(f.sector || '—', 'Sector'));
      }
      tr.appendChild(crearTd(f.telefono || '—', 'Teléfono', 'cell-nowrap'));
      tr.appendChild(crearTd(f.ultimo_reporte ? U.fechaLegible(f.ultimo_reporte) : 'Sin reportes', 'Último reporte', 'cell-nowrap'));
      tr.appendChild(crearTd(f.dias_sin_reporte === null || f.dias_sin_reporte === undefined ? '—' : U.formatearNumero(f.dias_sin_reporte, 0), 'Días sin reporte', 'num'));
      tbody.appendChild(tr);
    });
  }

  /* ------------------------------------------------------------------ *
   *  Gráficos (Chart.js) y tablas alternativas
   * ------------------------------------------------------------------ */

  function variableCss(nombre, alternativa) {
    try {
      var valor = global.getComputedStyle(doc.documentElement).getPropertyValue(nombre);
      if (valor && valor.trim() !== '') { return valor.trim(); }
    } catch (error) { /* sin estilos */ }
    return alternativa;
  }

  function coloresGraficos() {
    return {
      asistentes: variableCss('--chart-series-asistentes', '#b8824a'),
      anterior: variableCss('--chart-anterior', '#78716c'),
      celulas: variableCss('--chart-series-celulas', '#141210'),
      ofrenda: variableCss('--chart-series-ofrenda', '#8c4a2f'),
      fill: variableCss('--chart-fill', 'rgba(184, 130, 74, 0.16)'),
      grid: variableCss('--chart-grid', '#e7e5e4'),
      tick: variableCss('--chart-tick', '#57534e'),
      texto: variableCss('--chart-text', '#1c1917'),
      tooltipBg: variableCss('--chart-tooltip-bg', '#141210'),
      tooltipTexto: variableCss('--chart-tooltip-text', '#ffffff'),
      tooltipBorde: variableCss('--chart-tooltip-border', '#b8824a'),
      blanco: variableCss('--white', '#ffffff'),
      categorias: { 'Adultos': variableCss('--chart-cat-adultos', '#141210'), 'Jóvenes': variableCss('--chart-cat-jovenes', '#8c4a2f'), 'Niños': variableCss('--chart-cat-ninos', '#b8824a') },
      tipos: { 'Oración': variableCss('--chart-tipo-oracion', '#b8824a'), 'Crecimiento': variableCss('--chart-tipo-crecimiento', '#141210'), 'Discipulado': variableCss('--chart-tipo-discipulado', '#78716c') },
      segmentos: {
        hombres: variableCss('--chart-seg-hombres', '#141210'), mujeres: variableCss('--chart-seg-mujeres', '#78350f'),
        jovenes: variableCss('--chart-seg-jovenes', '#8c4a2f'), jovencitas: variableCss('--chart-seg-jovencitas', '#b8824a'), ninos: variableCss('--chart-seg-ninos', '#78716c')
      }
    };
  }

  function opcionesBase(c) {
    var animacion = reducido() ? false : { duration: 600, easing: 'easeOutQuart' };
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: animacion,
      plugins: {
        legend: { position: 'bottom', labels: { color: c.texto, usePointStyle: true, boxWidth: 8, padding: 14, font: { family: "'Manrope', 'Segoe UI', system-ui, sans-serif", size: 12 } } },
        tooltip: { backgroundColor: c.tooltipBg, titleColor: c.tooltipTexto, bodyColor: c.tooltipTexto, borderColor: c.tooltipBorde, borderWidth: 1, padding: 10, cornerRadius: 6 }
      },
      scales: {
        x: { grid: { display: false }, ticks: { color: c.tick, font: { family: "'Manrope', 'Segoe UI', system-ui, sans-serif", size: 11 } }, border: { color: c.grid } },
        y: { beginAtZero: true, grid: { color: c.grid }, ticks: { color: c.tick, precision: 0, font: { family: "'Manrope', 'Segoe UI', system-ui, sans-serif", size: 11 } }, border: { display: false } }
      }
    };
  }

  function mostrarErrorGrafico(idCanvas, mensaje) {
    var canvas = $(idCanvas);
    if (!canvas) { return; }
    var wrapper = canvas.closest ? canvas.closest('.chart-wrapper') : canvas.parentNode;
    if (!wrapper) { return; }
    canvas.hidden = true;
    var caja = wrapper.querySelector('.chart-empty');
    if (caja) { caja.hidden = true; }
    var existente = wrapper.querySelector('.chart-error');
    if (existente) { existente.parentNode.removeChild(existente); }
    var U = ui();
    var estado = U.crearElemento('div', { class: 'state state--error state--compact chart-error', role: 'alert' });
    estado.appendChild(U.crearElemento('span', { class: 'state__icon', 'aria-hidden': 'true', text: '⚠' }));
    estado.appendChild(U.crearElemento('h3', { class: 'state__title', text: 'No se pudo cargar la biblioteca de gráficos.' }));
    estado.appendChild(U.crearElemento('p', { class: 'state__text', text: mensaje || 'Las tablas del informe siguen disponibles.' }));
    wrapper.appendChild(estado);
    graficosConDatos[idCanvas] = false;
  }

  function aplicarEstadoCanvas(idCanvas, tieneDatos, mantenerCanvasVacio) {
    var canvas = $(idCanvas);
    if (!canvas) { return; }
    var wrapper = canvas.closest ? canvas.closest('.chart-wrapper') : canvas.parentNode;
    if (!wrapper) { return; }
    var caja = wrapper.querySelector('.chart-empty');
    var mostrarCanvas = tieneDatos || mantenerCanvasVacio === true;
    canvas.hidden = !mostrarCanvas;
    if (caja) { caja.hidden = mostrarCanvas; }
    var detalle = $(idCanvas.replace('grafico-', 'datos-'));
    if (detalle) { detalle.hidden = !tieneDatos && mantenerCanvasVacio !== true; }
    graficosConDatos[idCanvas] = mostrarCanvas;
  }

  function crearOActualizar(idCanvas, config) {
    var canvas = $(idCanvas);
    if (!canvas) { return null; }
    var existente = graficos[idCanvas];
    if (existente) {
      existente.data = config.data;
      existente.options = config.options;
      existente.update(reducido() ? 'none' : undefined);
      return existente;
    }
    graficos[idCanvas] = new global.Chart(canvas.getContext('2d'), config);
    return graficos[idCanvas];
  }

  function pintarSerie(inf, c) {
    var U = ui();
    var puntos = (inf.series && inf.series.puntos) || [];
    var etiquetas = puntos.map(function (p) { return p.etiqueta; });
    var base = opcionesBase(c);
    base.scales.y.title = { display: true, text: 'Asistentes', color: c.tick };
    base.scales.y1 = { position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { color: c.tick, precision: 0 }, title: { display: true, text: 'Células', color: c.tick } };
    var datasets = [
      {
        type: 'bar', label: 'Asistentes', data: puntos.map(function (p) { return p.actual.asistentes; }), backgroundColor: c.asistentes,
        borderRadius: 6, maxBarThickness: 42, yAxisID: 'y', order: 3
      },
      {
        type: 'line', label: 'Asistentes período anterior', data: puntos.map(function (p) { return p.anterior ? p.anterior.asistentes : null; }),
        borderColor: c.anterior, backgroundColor: c.anterior, borderDash: [6, 4], borderWidth: 2, pointRadius: 2, pointStyle: 'circle', tension: 0.25, fill: false, yAxisID: 'y', order: 2
      },
      {
        type: 'line', label: 'Células', data: puntos.map(function (p) { return p.actual.celulas; }),
        borderColor: c.celulas, backgroundColor: c.celulas, borderWidth: 2, pointRadius: 3, tension: 0.25, fill: false, yAxisID: 'y1', order: 1
      }
    ];
    if (inf.disponible && inf.disponible.ofrenda) {
      base.scales.y2 = { position: 'right', beginAtZero: true, display: false, grid: { drawOnChartArea: false } };
      datasets.push({
        type: 'line', label: 'Ofrenda (' + inf.moneda + ')', data: puntos.map(function (p) { return p.actual.ofrenda_centavos === null ? null : p.actual.ofrenda_centavos / 100; }),
        borderColor: c.ofrenda, backgroundColor: c.ofrenda, borderWidth: 2, pointRadius: 2, tension: 0.25, fill: false, yAxisID: 'y2', order: 0
      });
    }
    base.plugins.tooltip.callbacks = {
      label: function (ctx) {
        var sufijo = (ctx.dataset.yAxisID === 'y2' && inf.moneda) ? ' ' + inf.moneda : '';
        return ctx.dataset.label + ': ' + U.formatearNumero(ctx.parsed.y, ctx.dataset.yAxisID === 'y2' ? 2 : 0) + sufijo;
      }
    };
    crearOActualizar('grafico-serie', { type: 'bar', data: { labels: etiquetas, datasets: datasets }, options: base });
    aplicarEstadoCanvas('grafico-serie', puntos.length > 0, true);

    var canvas = $('grafico-serie');
    if (canvas) {
      var maximo = 0; var etiquetaMax = '';
      puntos.forEach(function (p) { if (p.actual.asistentes > maximo) { maximo = p.actual.asistentes; etiquetaMax = p.etiqueta; } });
      var texto = 'Serie temporal de asistentes y células del ' + U.fechaLegible(inf.periodo.inicio) + ' al ' + U.fechaLegible(inf.periodo.fin) + '.';
      if (maximo > 0) { texto += ' Máximo de asistentes: ' + maximo + ' el ' + etiquetaMax + '.'; }
      canvas.setAttribute('aria-label', texto);
      var subtitulo = $('subtitulo-serie');
      var badge = $('badge-granularidad');
      var nombreGran = (inf.series && inf.series.granularidad) === 'dia' ? 'Por día' : ((inf.series && inf.series.granularidad) === 'mes' ? 'Por mes' : 'Por año');
      if (subtitulo) { subtitulo.textContent = 'Asistentes, células' + (inf.disponible && inf.disponible.ofrenda ? ' y ofrenda' : '') + ' · ' + nombreGran.toLowerCase(); }
      if (badge) { badge.textContent = nombreGran; }
    }
  }

  function pintarCategoria(inf, c) {
    var U = ui();
    var filas = (inf.desgloses && inf.desgloses.por_categoria) || [];
    var etiquetas = filas.map(function (f) { return f.etiqueta; });
    var datos = filas.map(function (f) { return f.asistentes; });
    var tieneDatos = datos.some(function (v) { return v > 0; });
    if (!tieneDatos) { aplicarEstadoCanvas('grafico-categoria', false); return; }
    var base = opcionesBase(c);
    base.scales.y.title = { display: true, text: 'Asistentes', color: c.tick };
    base.plugins.legend.display = false;
    base.plugins.tooltip.callbacks = {
      label: function (ctx) {
        var f = filas[ctx.dataIndex] || {};
        return 'Asistentes: ' + U.formatearNumero(ctx.parsed.y, 0) + ' · Participación: ' + U.formatearNumero(f.participacion_pct || 0, 1) + ' %';
      }
    };
    crearOActualizar('grafico-categoria', {
      type: 'bar',
      data: { labels: etiquetas, datasets: [{ label: 'Asistentes', data: datos, backgroundColor: filas.map(function (f) { return c.categorias[f.clave] || c.asistentes; }), borderRadius: 6, maxBarThickness: 42 }] },
      options: base
    });
    aplicarEstadoCanvas('grafico-categoria', true);
    var canvas = $('grafico-categoria');
    if (canvas) { canvas.setAttribute('aria-label', 'Asistentes por categoría del ' + U.fechaLegible(inf.periodo.inicio) + ' al ' + U.fechaLegible(inf.periodo.fin) + ': ' + filas.map(function (f) { return f.etiqueta + ' ' + f.asistentes; }).join(', ') + '.'); }
  }

  function pintarTipo(inf, c) {
    var U = ui();
    var filas = (inf.desgloses && inf.desgloses.por_tipo) || [];
    var etiquetas = filas.map(function (f) { return f.etiqueta; });
    var datos = filas.map(function (f) { return f.celulas; });
    var total = datos.reduce(function (s, v) { return s + v; }, 0);
    if (total <= 0) { aplicarEstadoCanvas('grafico-tipo', false); return; }
    var base = opcionesBase(c);
    delete base.scales;
    base.cutout = '62%';
    base.plugins.legend.labels.generateLabels = function (chart) {
      var items = global.Chart.overrides.doughnut.plugins.legend.labels.generateLabels(chart);
      items.forEach(function (item) { item.text = item.text + ' (' + U.formatearNumero(datos[item.index] || 0, 0) + ')'; });
      return items;
    };
    base.plugins.tooltip.callbacks = {
      label: function (ctx) {
        var v = Number(ctx.parsed) || 0;
        var pct = total > 0 ? (v / total) * 100 : 0;
        return ctx.label + ': ' + U.formatearNumero(v, 0) + (v === 1 ? ' célula' : ' células') + ' (' + U.formatearNumero(pct, 1) + ' %)';
      }
    };
    crearOActualizar('grafico-tipo', {
      type: 'doughnut',
      data: { labels: etiquetas, datasets: [{ data: datos, backgroundColor: filas.map(function (f) { return c.tipos[f.clave] || c.asistentes; }), borderColor: c.blanco, borderWidth: 2, hoverOffset: 4 }] },
      options: base
    });
    aplicarEstadoCanvas('grafico-tipo', true);
    var canvas = $('grafico-tipo');
    if (canvas) { canvas.setAttribute('aria-label', 'Células por tipo del ' + U.fechaLegible(inf.periodo.inicio) + ' al ' + U.fechaLegible(inf.periodo.fin) + ': ' + filas.map(function (f) { return f.etiqueta + ' ' + f.celulas; }).join(', ') + '.'); }
  }

  function pintarSegmentos(inf, c) {
    var U = ui();
    var defs = SEGMENTOS_DEF;
    var datos = defs.map(function (d) { return inf.segmentos[d.clave] ? inf.segmentos[d.clave].actual : 0; });
    var tieneDatos = datos.some(function (v) { return v > 0; });
    if (!tieneDatos) { aplicarEstadoCanvas('grafico-segmentos', false); return; }
    var base = opcionesBase(c);
    delete base.scales;
    base.indexAxis = 'y';
    base.scales = {
      x: { beginAtZero: true, grid: { color: c.grid }, ticks: { color: c.tick, precision: 0 }, border: { display: false } },
      y: { grid: { display: false }, ticks: { color: c.texto }, border: { color: c.grid } }
    };
    base.plugins.legend.display = false;
    base.plugins.tooltip.callbacks = {
      label: function (ctx) {
        var total = datos.reduce(function (s, v) { return s + v; }, 0);
        return 'Asistentes: ' + U.formatearNumero(ctx.parsed.x, 0) + ' · ' + U.formatearNumero(total > 0 ? (ctx.parsed.x / total) * 100 : 0, 1) + ' %';
      }
    };
    crearOActualizar('grafico-segmentos', {
      type: 'bar',
      data: { labels: defs.map(function (d) { return d.etiqueta; }), datasets: [{ label: 'Asistentes', data: datos, backgroundColor: defs.map(function (d) { return c.segmentos[d.clave]; }), borderRadius: 6, maxBarThickness: 30 }] },
      options: base
    });
    aplicarEstadoCanvas('grafico-segmentos', true);
    var canvas = $('grafico-segmentos');
    if (canvas) { canvas.setAttribute('aria-label', 'Distribución por segmento del ' + U.fechaLegible(inf.periodo.inicio) + ' al ' + U.fechaLegible(inf.periodo.fin) + ': ' + defs.map(function (d, i) { return d.etiqueta + ' ' + datos[i]; }).join(', ') + '.'); }
  }

  function pintarTablasAlternativas(inf) {
    var U = ui();
    // Serie
    var tablaSerie = $('tabla-datos-serie');
    if (tablaSerie) {
      var d = inf.disponible || {};
      var cols = [{ etiqueta: 'Período' }, { etiqueta: 'Células (actual)', numerica: true }, { etiqueta: 'Células (anterior)', numerica: true }, { etiqueta: 'Asistentes (actual)', numerica: true }, { etiqueta: 'Asistentes (anterior)', numerica: true }];
      if (d.ofrenda) { cols.push({ etiqueta: 'Ofrenda (actual)', numerica: true }); cols.push({ etiqueta: 'Ofrenda (anterior)', numerica: true }); }
      var filas = ((inf.series && inf.series.puntos) || []).map(function (p) {
        var f = [p.etiqueta, U.formatearNumero(p.actual.celulas, 0), p.anterior ? U.formatearNumero(p.anterior.celulas, 0) : '—', U.formatearNumero(p.actual.asistentes, 0), p.anterior ? U.formatearNumero(p.anterior.asistentes, 0) : '—'];
        if (d.ofrenda) {
          f.push(p.actual.ofrenda_centavos === null ? '—' : U.formatearMoneda(p.actual.ofrenda_centavos, inf.moneda));
          f.push(p.anterior && p.anterior.ofrenda_centavos !== null ? U.formatearMoneda(p.anterior.ofrenda_centavos, inf.moneda) : '—');
        }
        return f;
      });
      pintarTablaSimple(tablaSerie, cols, filas, { textoVacio: 'Sin datos en el período' });
    }
    var pares = [
      ['categoria', 'tabla-datos-categoria', 'Asistentes'],
      ['tipo', 'tabla-datos-tipo', 'Células']
    ];
    pares.forEach(function (par) {
      var tabla = $(par[1]);
      if (!tabla) { return; }
      var fuente = (inf.desgloses && inf.desgloses['por_' + par[0]]) || [];
      pintarTablaSimple(tabla, [{ etiqueta: 'Categoría' }, { etiqueta: par[2], numerica: true }, { etiqueta: 'Participación', numerica: true }],
        fuente.map(function (f) { return [f.etiqueta, U.formatearNumero(par[0] === 'categoria' ? f.asistentes : f.celulas, 0), U.formatearNumero(f.participacion_pct, 1) + ' %']; }),
        { textoVacio: 'Sin datos en el período' });
    });
    var tablaSeg = $('tabla-datos-segmentos');
    if (tablaSeg) {
      pintarTablaSimple(tablaSeg, [{ etiqueta: 'Segmento' }, { etiqueta: 'Actual', numerica: true }, { etiqueta: 'Anterior', numerica: true }, { etiqueta: 'Variación', numerica: true }],
        SEGMENTOS_DEF.map(function (def) {
          var k = inf.segmentos[def.clave] || {};
          return [def.etiqueta, U.formatearNumero(k.actual, 0), U.formatearNumero(k.anterior, 0), textoVariacion(k)];
        }), { textoVacio: 'Sin datos en el período' });
    }
  }

  /** Pinta los cuatro gráficos, sus estados vacíos y sus tablas alternativas. */
  function pintarGraficos(inf) {
    if (!inf) { return; }
    var c = coloresGraficos();
    if (!global.Chart || typeof global.Chart !== 'function') {
      mostrarErrorGrafico('grafico-serie');
      mostrarErrorGrafico('grafico-categoria');
      mostrarErrorGrafico('grafico-tipo');
      mostrarErrorGrafico('grafico-segmentos');
      pintarTablasAlternativas(inf);
      return;
    }
    try { global.Chart.defaults.font.family = "'Manrope', 'Segoe UI', system-ui, sans-serif"; } catch (error) { /* opcional */ }
    try {
      pintarSerie(inf, c);
      pintarCategoria(inf, c);
      pintarTipo(inf, c);
      pintarSegmentos(inf, c);
    } catch (error) {
      mostrarErrorGrafico('grafico-serie');
      mostrarErrorGrafico('grafico-categoria');
      mostrarErrorGrafico('grafico-tipo');
      mostrarErrorGrafico('grafico-segmentos');
    }
    pintarTablasAlternativas(inf);
  }

  /* ------------------------------------------------------------------ *
   *  Impresión / PDF
   * ------------------------------------------------------------------ */

  function textoFiltrosImpresion(inf) {
    var f = inf.filtros || {};
    var partes = [];
    if (f.red) { partes.push('Red: ' + f.red); }
    if (f.sector) { partes.push('Sector: ' + f.sector); }
    if (f.celula) { partes.push('Célula: ' + (f.celula === rep().SIN_CELULA ? 'Sin célula' : f.celula)); }
    if (f.lider_id) {
      var nombre = '—';
      var filas = (inf.desgloses && inf.desgloses.por_lider) || [];
      // El nombre del líder filtrado puede no aparecer en el desglose si no tuvo reportes; se muestra el id abreviado.
      filas.forEach(function (x) { if (x.clave === f.lider_id) { nombre = x.etiqueta; } });
      partes.push('Líder: ' + nombre);
    }
    if (f.categoria) { partes.push('Categoría: ' + f.categoria); }
    if (f.tipo) { partes.push('Tipo: ' + f.tipo); }
    if (f.q) { partes.push('Búsqueda: “' + f.q + '”'); }
    return partes.length > 0 ? 'Filtros aplicados — ' + partes.join(' · ') : 'Sin filtros adicionales.';
  }

  function tablaImpresionPorPeriodo(inf) {
    var U = ui();
    var d = inf.disponible || {};
    var cols = [{ etiqueta: 'Período' }, { etiqueta: 'Células', numerica: true }, { etiqueta: 'Asistentes', numerica: true }, { etiqueta: 'Asistentes (anterior)', numerica: true }];
    if (d.ofrenda) { cols.push({ etiqueta: 'Ofrenda', numerica: true }); }
    var filas = ((inf.series && inf.series.puntos) || []).map(function (p) {
      var f = [p.etiqueta, U.formatearNumero(p.actual.celulas, 0), U.formatearNumero(p.actual.asistentes, 0), p.anterior ? U.formatearNumero(p.anterior.asistentes, 0) : '—'];
      if (d.ofrenda) { f.push(p.actual.ofrenda_centavos === null ? '—' : U.formatearMoneda(p.actual.ofrenda_centavos, inf.moneda)); }
      return f;
    });
    return { columnas: cols, filas: filas };
  }

  function tablaImpresionPorLider(inf) {
    var U = ui();
    var d = inf.disponible || {};
    var cols = [{ etiqueta: 'Líder' }, { etiqueta: 'Célula' }, { etiqueta: 'Células', numerica: true }, { etiqueta: 'Asistentes', numerica: true }, { etiqueta: 'Promedio', numerica: true }, { etiqueta: 'Participación', numerica: true }];
    if (d.ofrenda) { cols.push({ etiqueta: 'Ofrenda', numerica: true }); }
    var filas = ((inf.desgloses && inf.desgloses.por_lider) || []).map(function (f) {
      var fila = [f.etiqueta, f.nombre_celula || 'Sin célula', U.formatearNumero(f.celulas, 0), U.formatearNumero(f.asistentes, 0), U.formatearNumero(f.promedio, 2), U.formatearNumero(f.participacion_pct, 1) + ' %'];
      if (d.ofrenda) { fila.push(f.ofrenda_centavos === null ? '—' : U.formatearMoneda(f.ofrenda_centavos, inf.moneda)); }
      return fila;
    });
    return { columnas: cols, filas: filas };
  }

  function tablaImpresionInactivos(inf) {
    var U = ui();
    var cols = [{ etiqueta: 'Líder' }, { etiqueta: 'Célula' }, { etiqueta: 'Teléfono' }, { etiqueta: 'Último reporte' }, { etiqueta: 'Días sin reporte', numerica: true }];
    var filas = ((inf.alertas && inf.alertas.lideres_inactivos) || []).map(function (f) {
      return [f.nombre_completo || '—', f.nombre_celula || '—', f.telefono || '—', f.ultimo_reporte ? U.fechaLegible(f.ultimo_reporte) : 'Sin reportes', f.dias_sin_reporte === null ? '—' : U.formatearNumero(f.dias_sin_reporte, 0)];
    });
    return { columnas: cols, filas: filas };
  }

  function tablaImpresionSimple(inf, clave) {
    var U = ui();
    var filas = ((inf.desgloses && inf.desgloses['por_' + clave]) || []).map(function (f) {
      var base = [f.etiqueta, U.formatearNumero(f.celulas, 0), U.formatearNumero(f.asistentes, 0), U.formatearNumero(f.promedio, 2), U.formatearNumero(f.participacion_pct, 1) + ' %'];
      if (clave === 'celula') { base.splice(1, 0, U.formatearNumero(f.lideres, 0)); }
      return base;
    });
    var cols = [{ etiqueta: clave === 'celula' ? 'Célula' : (clave === 'categoria' ? 'Categoría' : 'Tipo de célula') }];
    if (clave === 'celula') { cols.push({ etiqueta: 'Líderes', numerica: true }); }
    cols.push({ etiqueta: 'Células', numerica: true }, { etiqueta: 'Asistentes', numerica: true }, { etiqueta: 'Promedio', numerica: true }, { etiqueta: 'Participación', numerica: true });
    return { columnas: cols, filas: filas };
  }

  /** Rellena el bloque .print-only (#print-informe) con los datos del informe. */
  function pintarImpresion(inf) {
    var U = ui();
    if (!inf) { return; }
    var periodo = $('print-periodo-texto');
    if (periodo) { periodo.textContent = 'Período: ' + inf.periodo.etiqueta + ' (del ' + U.fechaLegible(inf.periodo.inicio) + ' al ' + U.fechaLegible(inf.periodo.fin) + ')'; }
    var generado = $('print-generado');
    if (generado) { generado.textContent = 'Generado el ' + U.fechaHoraCaracas(inf.generado_en) + ' · Modo ' + (inf.modo === 'seguro' ? 'seguro' : 'compatibilidad'); }
    var filtros = $('print-filtros');
    if (filtros) { filtros.textContent = textoFiltrosImpresion(inf); }

    var kpis = $('print-kpis');
    if (kpis) {
      U.vaciar(kpis);
      KPI_DEFS.forEach(function (def) {
        var kpi = inf.kpis[def.clave];
        var caja = U.crearElemento('div', { class: 'print-kpi' });
        caja.appendChild(U.crearElemento('span', { class: 'print-kpi__label', text: def.etiqueta }));
        var disponible = !!(kpi && kpi.disponible !== false);
        caja.appendChild(U.crearElemento('span', { class: 'print-kpi__value' + (disponible ? '' : ' print-kpi__value--na'), text: disponible ? formatearValorKpi(kpi.actual, def.formato, inf.moneda) : TEXTO_NO_DISPONIBLE }));
        if (disponible) { caja.appendChild(U.crearElemento('span', { class: 'print-kpi__trend', text: textoVariacion(kpi) + ' · ant. ' + formatearValorKpi(kpi.anterior, def.formato, inf.moneda) })); }
        kpis.appendChild(caja);
      });
      SEGMENTOS_DEF.forEach(function (def) {
        var kpi = inf.segmentos[def.clave] || {};
        var caja = U.crearElemento('div', { class: 'print-kpi print-kpi--segment' });
        caja.appendChild(U.crearElemento('span', { class: 'print-kpi__label', text: def.etiqueta }));
        caja.appendChild(U.crearElemento('span', { class: 'print-kpi__value', text: formatearValorKpi(kpi.actual || 0, 'entero', inf.moneda) }));
        caja.appendChild(U.crearElemento('span', { class: 'print-kpi__trend', text: textoVariacion(kpi) }));
        kpis.appendChild(caja);
      });
    }

    // Imágenes de los gráficos
    ['serie', 'categoria', 'tipo', 'segmentos'].forEach(function (nombre) {
      var img = $('print-img-' + nombre);
      if (!img) { return; }
      var caja = img.parentNode;
      var canvas = $('grafico-' + nombre);
      var tiene = graficosConDatos['grafico-' + nombre] === true && canvas && !canvas.hidden;
      if (!tiene) {
        if (caja) { caja.classList.add('print-exclude'); }
        img.removeAttribute('src');
        return;
      }
      if (caja) { caja.classList.remove('print-exclude'); }
      try { img.src = canvas.toDataURL('image/png'); } catch (error) { if (caja) { caja.classList.add('print-exclude'); } }
    });

    // Tablas
    var tPeriodo = $('print-tabla-por-periodo');
    if (tPeriodo) { var tp = tablaImpresionPorPeriodo(inf); pintarTablaSimple(tPeriodo, tp.columnas, tp.filas, { textoVacio: 'Sin datos en el período' }); }
    var tLider = $('print-tabla-por-lider') || $('print-tabla-lideres');
    if (tLider) { var tl = tablaImpresionPorLider(inf); pintarTablaSimple(tLider, tl.columnas, tl.filas, { textoVacio: 'No hay reportes para los filtros seleccionados.' }); }
    var tCelula = $('print-tabla-por-celula');
    if (tCelula) { var tc = tablaImpresionSimple(inf, 'celula'); pintarTablaSimple(tCelula, tc.columnas, tc.filas, { textoVacio: 'No hay reportes para los filtros seleccionados.' }); }
    var tCat = $('print-tabla-por-categoria');
    if (tCat) { var tca = tablaImpresionSimple(inf, 'categoria'); pintarTablaSimple(tCat, tca.columnas, tca.filas, { textoVacio: 'Sin datos en el período' }); }
    var tTipo = $('print-tabla-por-tipo');
    if (tTipo) { var tti = tablaImpresionSimple(inf, 'tipo'); pintarTablaSimple(tTipo, tti.columnas, tti.filas, { textoVacio: 'Sin datos en el período' }); }
    var tDetalle = $('print-tabla-detalle');
    if (tDetalle) {
      var cols = columnasDetalle(inf).map(function (c) { return { etiqueta: c.etiqueta, numerica: c.numerica }; });
      pintarTablaSimple(tDetalle, cols, filasDetalleSimples(inf, inf.detalle || []), { textoVacio: 'No hay reportes para los filtros seleccionados.' });
    }
    var tInactivos = $('print-tabla-inactivos');
    if (tInactivos) { var ti = tablaImpresionInactivos(inf); pintarTablaSimple(tInactivos, ti.columnas, ti.filas, { textoVacio: 'Sin líderes inactivos en la ventana de 30 días' }); }
  }

  var tituloPrevio = null;
  var afterprintRegistrado = false;
  function imprimirInforme(inf, opciones) {
    if (!inf) { return; }
    pintarImpresion(inf);
    var op = opciones || {};
    var titulo = op.titulo || ('Reports_Red_Ebenezer_' + inf.periodo.inicio + '_' + inf.periodo.fin);
    try {
      if (tituloPrevio === null) { tituloPrevio = doc.title; }
      doc.title = titulo;
      if (!afterprintRegistrado) {
        afterprintRegistrado = true;
        global.addEventListener('afterprint', function () {
          if (tituloPrevio !== null) { doc.title = tituloPrevio; }
          tituloPrevio = null;
        });
      }
      global.print();
    } catch (error) { /* impresión no disponible */ }
    // Restauración de respaldo si el navegador no dispara afterprint
    global.setTimeout(function () { if (tituloPrevio !== null) { doc.title = tituloPrevio; tituloPrevio = null; } }, 1500);
  }

  /* ------------------------------------------------------------------ *
   *  Paginación reutilizable (25 filas)
   * ------------------------------------------------------------------ */

  /**
   * Pinta la paginación dentro de `contenedor` (nav.pagination).
   * datos: {pagina (1..n), total, tamano, onCambiar(nuevaPagina), ariaLabel, textoInfo}
   */
  function pintarPaginacion(contenedor, datos) {
    var U = ui();
    if (!contenedor) { return; }
    var d = datos || {};
    var tamano = d.tamano || 25;
    var total = Math.max(0, Number(d.total) || 0);
    var totalPaginas = Math.max(1, Math.ceil(total / tamano));
    var pagina = Math.min(Math.max(1, Number(d.pagina) || 1), totalPaginas);
    U.vaciar(contenedor);
    contenedor.setAttribute('aria-label', d.ariaLabel || 'Paginación');
    if (d.ariaLabel) { contenedor.setAttribute('aria-label', d.ariaLabel); }
    if (total <= tamano) {
      contenedor.hidden = true;
      return;
    }
    contenedor.hidden = false;
    var desde = total === 0 ? 0 : (pagina - 1) * tamano + 1;
    var hasta = Math.min(total, pagina * tamano);
    var info = U.crearElemento('span', { class: 'pagination__info', 'aria-live': 'polite' });
    info.textContent = (d.textoInfo ? d.textoInfo(desde, hasta, total) : ('Mostrando ' + desde + '–' + hasta + ' de ' + total)) + ' · Página ' + pagina + ' de ' + totalPaginas;
    contenedor.appendChild(info);

    var nav = U.crearElemento('div', { class: 'pagination__controls' });
    function boton(etiqueta, destino, opciones) {
      var op = opciones || {};
      var b = U.crearElemento('button', { type: 'button', class: 'btn btn--outline btn--sm pagination__btn' + (op.actual ? ' is-current' : ''), text: etiqueta });
      b.setAttribute('data-pagina', String(destino));
      if (op.actual) { b.setAttribute('aria-current', 'page'); }
      if (op.deshabilitado) { b.disabled = true; }
      if (!op.deshabilitado) {
        b.addEventListener('click', function () { if (typeof d.onCambiar === 'function') { d.onCambiar(destino); } });
      }
      return b;
    }
    nav.appendChild(boton('Anterior', pagina - 1, { deshabilitado: pagina <= 1 }));
    var paginas = [];
    if (totalPaginas <= 7) { for (var i = 1; i <= totalPaginas; i += 1) { paginas.push(i); } }
    else {
      var inicio = Math.max(2, pagina - 2);
      var fin = Math.min(totalPaginas - 1, pagina + 2);
      paginas.push(1);
      if (inicio > 2) { paginas.push('...'); }
      for (var j = inicio; j <= fin; j += 1) { paginas.push(j); }
      if (fin < totalPaginas - 1) { paginas.push('...'); }
      paginas.push(totalPaginas);
    }
    paginas.forEach(function (p) {
      if (p === '...') { nav.appendChild(U.crearElemento('span', { class: 'pagination__ellipsis', 'aria-hidden': 'true', text: '…' })); return; }
      nav.appendChild(boton(String(p), p, { actual: p === pagina }));
    });
    nav.appendChild(boton('Siguiente', pagina + 1, { deshabilitado: pagina >= totalPaginas }));
    contenedor.appendChild(nav);
  }

  return {
    KPI_DEFS: KPI_DEFS,
    SEGMENTOS_DEF: SEGMENTOS_DEF,
    TEXTO_NO_DISPONIBLE: TEXTO_NO_DISPONIBLE,
    pintarKpis: pintarKpis,
    columnasDetalle: columnasDetalle,
    renderDetalle: renderDetalle,
    renderPorLider: renderPorLider,
    renderPorPeriodo: renderPorPeriodo,
    renderPorCelula: renderPorCelula,
    renderPorCategoriaTipo: renderPorCategoriaTipo,
    renderInactivos: renderInactivos,
    pintarGraficos: pintarGraficos,
    pintarTablasAlternativas: pintarTablasAlternativas,
    pintarImpresion: pintarImpresion,
    imprimirInforme: imprimirInforme,
    pintarPaginacion: pintarPaginacion,
    pintarTablaSimple: pintarTablaSimple,
    graficosConDatos: graficosConDatos
  };
});
