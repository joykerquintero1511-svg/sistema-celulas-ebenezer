/* ============================================================================
 * js/exportacion.js — EbenezerExport · CSV, Excel (SpreadsheetML) y descargas
 * ----------------------------------------------------------------------------
 * Generadores puros (generarCSV / generarExcelXML) y descargas en el navegador
 * (descargarCSV / descargarExcel). El PDF se produce por impresión (print.css).
 * CSV: UTF-8 con BOM, separador ';', fin de línea CRLF, comillas solo cuando
 * el valor contiene ';', comilla doble o salto de línea.
 * Expone window.EbenezerExport y module.exports.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  var esNode = typeof module === 'object' && module.exports;
  var fechas = esNode ? require('./fechas.js') : root.EbenezerFechas;
  var reportes = esNode ? require('./reportes-core.js') : root.EbenezerReportes;
  var ui = esNode ? null : (root.EbenezerUI || null);
  var api = factory(fechas, reportes, ui);
  if (esNode) { module.exports = api; }
  root.EbenezerExport = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (Fechas, Reportes, UI) {
  'use strict';

  var BOM = '\uFEFF';
  var CRLF = '\r\n';

  function formatearFecha(iso) {
    if (!iso) { return ''; }
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    return m ? (m[3] + '/' + m[2] + '/' + m[1]) : String(iso);
  }

  function centavosATextoCsv(centavos) {
    if (centavos === null || centavos === undefined) { return ''; }
    var n = Number(centavos);
    if (!isFinite(n)) { return ''; }
    var signo = n < 0 ? '-' : '';
    var abs = Math.abs(Math.round(n));
    var entero = Math.floor(abs / 100);
    var dec = abs % 100;
    return signo + String(entero) + ',' + (dec < 10 ? '0' : '') + dec;
  }

  /* ------------------------------------------------------------------ *
   *  CSV
   * ------------------------------------------------------------------ */

  function escaparCampoCSV(valor, separador) {
    if (valor === null || valor === undefined) { return ''; }
    var texto = String(valor);
    var necesitaComillas = texto.indexOf(separador) >= 0 || texto.indexOf('"') >= 0 || texto.indexOf('\n') >= 0 || texto.indexOf('\r') >= 0;
    if (!necesitaComillas) { return texto; }
    return '"' + texto.replace(/"/g, '""') + '"';
  }

  function normalizarColumnas(columnas) {
    return (Array.isArray(columnas) ? columnas : []).map(function (c) {
      if (c && typeof c === 'object') { return { clave: c.clave, etiqueta: c.etiqueta !== undefined ? c.etiqueta : c.clave }; }
      return { clave: c, etiqueta: c };
    });
  }

  /**
   * Genera el texto CSV completo (incluye BOM al inicio).
   * columnas: ['A','B'] o [{clave, etiqueta}]; filas: arrays o, si las columnas
   * son objetos, también arrays de objetos {clave: valor}.
   * opciones: {separador=';', bom=true, finLinea='\r\n'}
   */
  function generarCSV(columnas, filas, opciones) {
    var op = opciones || {};
    var separador = typeof op.separador === 'string' && op.separador !== '' ? op.separador : ';';
    var finLinea = op.finLinea || CRLF;
    var conBom = op.bom !== false;
    var cols = normalizarColumnas(columnas);
    var lineas = [];
    lineas.push(cols.map(function (c) { return escaparCampoCSV(c.etiqueta, separador); }).join(separador));
    (Array.isArray(filas) ? filas : []).forEach(function (fila) {
      var celdas;
      if (Array.isArray(fila)) {
        celdas = cols.map(function (c, i) { return fila[i]; });
      } else if (fila && typeof fila === 'object') {
        celdas = cols.map(function (c) { return fila[c.clave]; });
      } else {
        celdas = cols.map(function () { return ''; });
      }
      lineas.push(celdas.map(function (v) { return escaparCampoCSV(v, separador); }).join(separador));
    });
    return (conBom ? BOM : '') + lineas.join(finLinea) + finLinea;
  }

  function nombreArchivo(prefijo, periodo, extension) {
    var p = periodo || {};
    var tipo = String(p.tipo || 'periodo').toLowerCase();
    var inicio = p.inicio || '';
    var fin = p.fin || '';
    var ext = String(extension || 'csv').replace(/^\./, '');
    return String(prefijo || 'ebenezer_informe') + '_' + tipo + '_' + inicio + '_' + fin + '.' + ext;
  }

  function descargarCSV(nombre, contenido) {
    var texto = String(contenido === null || contenido === undefined ? '' : contenido);
    if (texto.charAt(0) !== BOM) { texto = BOM + texto; }
    var blob = new Blob([texto], { type: 'text/csv;charset=utf-8' });
    if (UI && typeof UI.descargarBlob === 'function') { return UI.descargarBlob(nombre, blob); }
    return false;
  }

  /* ------------------------------------------------------------------ *
   *  Columnas del detalle (contrato exports.csv.columnas_detalle)
   * ------------------------------------------------------------------ */

  function columnasDetalle(informe) {
    var d = (informe && informe.disponible) || {};
    var moneda = (informe && informe.moneda) || 'Bs';
    var cols = [
      { clave: 'fecha_reunion', etiqueta: 'Fecha', tipo: 'fecha' },
      { clave: 'lider_nombre', etiqueta: 'Líder', tipo: 'texto' },
      { clave: 'nombre_celula', etiqueta: 'Célula', tipo: 'texto' }
    ];
    if (d.red_sector) {
      cols.push({ clave: 'red', etiqueta: 'Red', tipo: 'texto' });
      cols.push({ clave: 'sector', etiqueta: 'Sector', tipo: 'texto' });
    }
    cols.push({ clave: 'ubicacion', etiqueta: 'Ubicación', tipo: 'texto' });
    cols.push({ clave: 'categoria_celula', etiqueta: 'Categoría', tipo: 'texto' });
    cols.push({ clave: 'tipo_celula', etiqueta: 'Tipo', tipo: 'texto' });
    cols.push({ clave: 'hombres', etiqueta: 'Hombres', tipo: 'entero' });
    cols.push({ clave: 'mujeres', etiqueta: 'Mujeres', tipo: 'entero' });
    cols.push({ clave: 'jovenes', etiqueta: 'Jóvenes', tipo: 'entero' });
    cols.push({ clave: 'jovencitas', etiqueta: 'Jovencitas', tipo: 'entero' });
    cols.push({ clave: 'ninos', etiqueta: 'Niños', tipo: 'entero' });
    cols.push({ clave: 'total_asistentes', etiqueta: 'Total asistentes', tipo: 'entero' });
    if (d.visitantes) { cols.push({ clave: 'visitantes', etiqueta: 'Visitantes', tipo: 'entero' }); }
    if (d.miembros_nuevos) { cols.push({ clave: 'miembros_nuevos', etiqueta: 'Miembros nuevos', tipo: 'entero' }); }
    if (d.ofrenda) { cols.push({ clave: 'ofrenda', etiqueta: 'Ofrenda (' + moneda + ')', tipo: 'ofrenda' }); }
    cols.push({ clave: 'observaciones', etiqueta: 'Observaciones', tipo: 'texto' });
    return cols;
  }

  function filaDetalleCSV(fila, cols) {
    return cols.map(function (c) {
      var v = fila ? fila[c.clave] : null;
      if (c.tipo === 'fecha') { return formatearFecha(v); }
      if (c.tipo === 'ofrenda') {
        if (v === null || v === undefined) { return ''; }
        return centavosATextoCsv(Reportes.aCentavos(v));
      }
      if (v === null || v === undefined) { return ''; }
      return v;
    });
  }

  /** Descarga el detalle en CSV y devuelve {ok, nombre}. */
  function exportarDetalleCSV(informe) {
    var inf = informe || {};
    var cols = columnasDetalle(inf);
    var filas = (inf.detalle || []).map(function (f) { return filaDetalleCSV(f, cols); });
    var contenido = generarCSV(cols.map(function (c) { return c.etiqueta; }), filas, { separador: ';', bom: true });
    var nombre = nombreArchivo('ebenezer_informe', inf.periodo, 'csv');
    var ok = descargarCSV(nombre, contenido);
    return { ok: ok, nombre: nombre, contenido: contenido };
  }

  /* ------------------------------------------------------------------ *
   *  Excel SpreadsheetML 2003 (.xls)
   * ------------------------------------------------------------------ */

  function escaparXML(valor) {
    if (valor === null || valor === undefined) { return ''; }
    return String(valor)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function nombreHojaValido(nombre) {
    var n = String(nombre || 'Hoja').replace(/[\[\]\*\/\\\?:]/g, ' ').trim();
    return n.slice(0, 31) || 'Hoja';
  }

  function celdaXML(celda) {
    if (celda === null || celda === undefined) { return '<Cell/>'; }
    var valor = celda;
    var tipo = 'String';
    var estilo = '';
    if (typeof celda === 'object' && !(celda instanceof Date)) {
      valor = celda.valor;
      tipo = celda.tipo || (typeof valor === 'number' ? 'Number' : 'String');
      estilo = celda.estilo || '';
    } else if (typeof celda === 'number') {
      tipo = 'Number';
    } else if (typeof celda === 'boolean') {
      tipo = 'Boolean';
      valor = celda ? '1' : '0';
    }
    if (valor === null || valor === undefined) { return estilo ? '<Cell ss:StyleID="' + estilo + '"/>' : '<Cell/>'; }
    var attrs = estilo ? ' ss:StyleID="' + estilo + '"' : '';
    if (tipo === 'Number') {
      var num = Number(valor);
      if (!isFinite(num)) { return '<Cell' + attrs + '/>'; }
      return '<Cell' + attrs + '><Data ss:Type="Number">' + String(num) + '</Data></Cell>';
    }
    if (tipo === 'Boolean') {
      return '<Cell' + attrs + '><Data ss:Type="Boolean">' + (valor === true || valor === '1' || valor === 1 ? '1' : '0') + '</Data></Cell>';
    }
    return '<Cell' + attrs + '><Data ss:Type="String">' + escaparXML(valor) + '</Data></Cell>';
  }

  /**
   * Genera un Workbook SpreadsheetML 2003.
   * hojas: [{nombre, filas: [[celda, ...], ...]}]; celda = primitivo o {valor, tipo:'String'|'Number'|'Boolean', estilo:'sHeader'|'sTitle'|'sNum'|'sNum2'}
   */
  function generarExcelXML(hojas) {
    var partes = [];
    partes.push('<?xml version="1.0" encoding="UTF-8"?>');
    partes.push('<?mso-application progid="Excel.Sheet"?>');
    partes.push('<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:html="http://www.w3.org/TR/REC-html40">');
    partes.push('<Styles>');
    partes.push('<Style ss:ID="Default" ss:Name="Normal"><Alignment ss:Vertical="Top"/><Font ss:FontName="Segoe UI" ss:Size="10" ss:Color="#1C1917"/></Style>');
    partes.push('<Style ss:ID="sTitle"><Font ss:FontName="Segoe UI" ss:Size="13" ss:Bold="1" ss:Color="#141210"/></Style>');
    partes.push('<Style ss:ID="sHeader"><Font ss:FontName="Segoe UI" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#141210" ss:Pattern="Solid"/><Alignment ss:Vertical="Center" ss:WrapText="1"/></Style>');
    partes.push('<Style ss:ID="sHeaderNum"><Font ss:FontName="Segoe UI" ss:Size="10" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#141210" ss:Pattern="Solid"/><Alignment ss:Horizontal="Right" ss:Vertical="Center" ss:WrapText="1"/></Style>');
    partes.push('<Style ss:ID="sLabel"><Font ss:FontName="Segoe UI" ss:Size="10" ss:Bold="1" ss:Color="#57534E"/></Style>');
    partes.push('<Style ss:ID="sNum"><NumberFormat ss:Format="#,##0"/><Alignment ss:Horizontal="Right"/></Style>');
    partes.push('<Style ss:ID="sNum2"><NumberFormat ss:Format="#,##0.00"/><Alignment ss:Horizontal="Right"/></Style>');
    partes.push('<Style ss:ID="sMoney"><NumberFormat ss:Format="#,##0.00"/><Alignment ss:Horizontal="Right"/></Style>');
    partes.push('<Style ss:ID="sText"><Alignment ss:Vertical="Top" ss:WrapText="1"/></Style>');
    partes.push('</Styles>');

    (Array.isArray(hojas) ? hojas : []).forEach(function (hoja) {
      var filas = hoja && Array.isArray(hoja.filas) ? hoja.filas : [];
      partes.push('<Worksheet ss:Name="' + escaparXML(nombreHojaValido(hoja && hoja.nombre)) + '"><Table>');
      filas.forEach(function (fila) {
        if (!Array.isArray(fila) || fila.length === 0) { partes.push('<Row/>'); return; }
        partes.push('<Row>' + fila.map(celdaXML).join('') + '</Row>');
      });
      partes.push('</Table></Worksheet>');
    });
    partes.push('</Workbook>');
    return partes.join('\n');
  }

  function descargarExcel(nombre, xml) {
    var blob = new Blob([String(xml || '')], { type: 'application/vnd.ms-excel;charset=utf-8' });
    if (UI && typeof UI.descargarBlob === 'function') { return UI.descargarBlob(nombre, blob); }
    return false;
  }

  /* ------------------------------------------------------------------ *
   *  Informe Excel (6 hojas)
   * ------------------------------------------------------------------ */

  function encabezado(etiqueta, numerica) {
    return { valor: etiqueta, estilo: numerica ? 'sHeaderNum' : 'sHeader' };
  }

  function etiquetaKpi(clave) {
    var etiquetas = {
      celulas: 'Células', asistentes: 'Asistentes', promedio_asistentes: 'Promedio por célula',
      visitantes: 'Visitantes', miembros_nuevos: 'Miembros nuevos', ofrenda: 'Ofrenda',
      lideres_activos: 'Líderes activos', lideres_inactivos: 'Líderes inactivos'
    };
    return etiquetas[clave] || clave;
  }

  function etiquetaTendencia(tendencia) {
    if (tendencia === 'sube') { return 'Sube'; }
    if (tendencia === 'baja') { return 'Baja'; }
    if (tendencia === 'nuevo') { return 'Nuevo'; }
    return 'Igual';
  }

  function filaKpiExcel(etiqueta, kpi, esMoneda) {
    if (!kpi || kpi.disponible === false) {
      return [etiqueta, 'No disponible en el esquema actual', '', '', '', ''];
    }
    var factor = esMoneda ? 100 : 1;
    var decimales = etiqueta === 'Promedio por célula';
    var estilo = esMoneda || decimales ? 'sNum2' : 'sNum';
    return [
      etiqueta,
      { valor: kpi.actual / factor, tipo: 'Number', estilo: estilo },
      { valor: kpi.anterior / factor, tipo: 'Number', estilo: estilo },
      { valor: kpi.delta / factor, tipo: 'Number', estilo: estilo },
      kpi.porcentaje === null || kpi.porcentaje === undefined ? '' : { valor: kpi.porcentaje, tipo: 'Number', estilo: 'sNum2' },
      etiquetaTendencia(kpi.tendencia)
    ];
  }

  function textoFiltro(valor) {
    if (valor === null || valor === undefined || valor === '') { return 'Todos'; }
    if (valor === Reportes.SIN_CELULA) { return 'Sin célula'; }
    return String(valor);
  }

  function hojasInforme(inf) {
    var disp = inf.disponible || {};
    var periodo = inf.periodo || {};
    var filtros = inf.filtros || {};
    var hojas = [];

    /* --- Resumen --- */
    var resumen = [];
    resumen.push([{ valor: 'Reporte de Células — Red Ebenezer', estilo: 'sTitle' }]);
    resumen.push([]);
    resumen.push([{ valor: 'Período', estilo: 'sLabel' }, periodo.etiqueta || '']);
    resumen.push([{ valor: 'Desde', estilo: 'sLabel' }, formatearFecha(periodo.inicio)]);
    resumen.push([{ valor: 'Hasta', estilo: 'sLabel' }, formatearFecha(periodo.fin)]);
    if (periodo.anterior) {
      resumen.push([{ valor: 'Período anterior', estilo: 'sLabel' }, 'Del ' + formatearFecha(periodo.anterior.inicio) + ' al ' + formatearFecha(periodo.anterior.fin)]);
    }
    resumen.push([{ valor: 'Generado', estilo: 'sLabel' }, (UI && UI.fechaHoraCaracas) ? UI.fechaHoraCaracas(inf.generado_en) : String(inf.generado_en || '')]);
    resumen.push([{ valor: 'Modo', estilo: 'sLabel' }, inf.modo === 'seguro' ? 'Seguro' : 'Compatibilidad']);
    resumen.push([{ valor: 'Moneda', estilo: 'sLabel' }, inf.moneda || 'Bs']);
    resumen.push([]);
    resumen.push([{ valor: 'Filtros aplicados', estilo: 'sLabel' }]);
    resumen.push(['Red', textoFiltro(filtros.red)]);
    resumen.push(['Sector', textoFiltro(filtros.sector)]);
    resumen.push(['Célula', textoFiltro(filtros.celula)]);
    resumen.push(['Líder', textoFiltro(filtros.lider_id)]);
    resumen.push(['Categoría', textoFiltro(filtros.categoria)]);
    resumen.push(['Tipo de célula', textoFiltro(filtros.tipo)]);
    resumen.push(['Búsqueda', textoFiltro(filtros.q)]);
    resumen.push([]);
    resumen.push([encabezado('Indicador'), encabezado('Actual', true), encabezado('Anterior', true), encabezado('Diferencia', true), encabezado('Variación %', true), encabezado('Tendencia')]);
    var ordenKpis = ['celulas', 'asistentes', 'promedio_asistentes', 'visitantes', 'miembros_nuevos', 'ofrenda', 'lideres_activos', 'lideres_inactivos'];
    ordenKpis.forEach(function (clave) {
      resumen.push(filaKpiExcel(etiquetaKpi(clave), inf.kpis ? inf.kpis[clave] : null, clave === 'ofrenda'));
    });
    ['hombres', 'mujeres', 'jovenes', 'jovencitas', 'ninos'].forEach(function (clave) {
      resumen.push(filaKpiExcel('Segmento: ' + clave.charAt(0).toUpperCase() + clave.slice(1), inf.segmentos ? inf.segmentos[clave] : null, false));
    });
    resumen.push([]);
    resumen.push([{ valor: 'Total de registros en el detalle', estilo: 'sLabel' }, { valor: Number(inf.total_registros) || 0, tipo: 'Number', estilo: 'sNum' }]);
    hojas.push({ nombre: 'Resumen', filas: resumen });

    /* --- Por líder --- */
    var lideresFilas = [[encabezado('Líder'), encabezado('Célula')]];
    if (disp.red_sector) { lideresFilas[0].push(encabezado('Red'), encabezado('Sector')); }
    lideresFilas[0].push(encabezado('Células', true), encabezado('Asistentes', true), encabezado('Promedio', true), encabezado('Participación %', true));
    if (disp.visitantes) { lideresFilas[0].push(encabezado('Visitantes', true)); }
    if (disp.miembros_nuevos) { lideresFilas[0].push(encabezado('Miembros nuevos', true)); }
    if (disp.ofrenda) { lideresFilas[0].push(encabezado('Ofrenda (' + (inf.moneda || 'Bs') + ')', true)); }
    ((inf.desgloses && inf.desgloses.por_lider) || []).forEach(function (f) {
      var fila = [f.etiqueta || '', f.nombre_celula || ''];
      if (disp.red_sector) { fila.push(f.red || '', f.sector || ''); }
      fila.push({ valor: f.celulas, tipo: 'Number', estilo: 'sNum' }, { valor: f.asistentes, tipo: 'Number', estilo: 'sNum' },
        { valor: f.promedio, tipo: 'Number', estilo: 'sNum2' }, { valor: f.participacion_pct, tipo: 'Number', estilo: 'sNum2' });
      if (disp.visitantes) { fila.push(f.visitantes === null || f.visitantes === undefined ? '' : { valor: f.visitantes, tipo: 'Number', estilo: 'sNum' }); }
      if (disp.miembros_nuevos) { fila.push(f.miembros_nuevos === null || f.miembros_nuevos === undefined ? '' : { valor: f.miembros_nuevos, tipo: 'Number', estilo: 'sNum' }); }
      if (disp.ofrenda) { fila.push(f.ofrenda_centavos === null || f.ofrenda_centavos === undefined ? '' : { valor: f.ofrenda_centavos / 100, tipo: 'Number', estilo: 'sMoney' }); }
      lideresFilas.push(fila);
    });
    hojas.push({ nombre: 'Por líder', filas: lideresFilas });

    /* --- Por célula --- */
    var celulaFilas = [[encabezado('Célula'), encabezado('Líderes', true), encabezado('Células', true), encabezado('Asistentes', true), encabezado('Promedio', true), encabezado('Participación %', true)]];
    ((inf.desgloses && inf.desgloses.por_celula) || []).forEach(function (f) {
      celulaFilas.push([f.etiqueta || '', { valor: f.lideres, tipo: 'Number', estilo: 'sNum' }, { valor: f.celulas, tipo: 'Number', estilo: 'sNum' },
        { valor: f.asistentes, tipo: 'Number', estilo: 'sNum' }, { valor: f.promedio, tipo: 'Number', estilo: 'sNum2' }, { valor: f.participacion_pct, tipo: 'Number', estilo: 'sNum2' }]);
    });
    hojas.push({ nombre: 'Por célula', filas: celulaFilas });

    /* --- Por categoría y por tipo --- */
    [['categoria', 'Por categoría', 'Categoría'], ['tipo', 'Por tipo', 'Tipo de célula']].forEach(function (def) {
      var filas = [[encabezado(def[2]), encabezado('Células', true), encabezado('Asistentes', true), encabezado('Promedio', true), encabezado('Participación %', true)]];
      ((inf.desgloses && inf.desgloses['por_' + def[0]]) || []).forEach(function (f) {
        filas.push([f.etiqueta || '', { valor: f.celulas, tipo: 'Number', estilo: 'sNum' }, { valor: f.asistentes, tipo: 'Number', estilo: 'sNum' },
          { valor: f.promedio, tipo: 'Number', estilo: 'sNum2' }, { valor: f.participacion_pct, tipo: 'Number', estilo: 'sNum2' }]);
      });
      hojas.push({ nombre: def[1], filas: filas });
    });

    /* --- Detalle --- */
    var cols = columnasDetalle(inf);
    var detalle = [cols.map(function (c) { return encabezado(c.etiqueta, c.tipo === 'entero' || c.tipo === 'ofrenda'); })];
    (inf.detalle || []).forEach(function (fila) {
      detalle.push(cols.map(function (c) {
        var v = fila ? fila[c.clave] : null;
        if (c.tipo === 'fecha') { return formatearFecha(v); }
        if (c.tipo === 'ofrenda') {
          if (v === null || v === undefined) { return ''; }
          return { valor: (Reportes.aCentavos(v) || 0) / 100, tipo: 'Number', estilo: 'sMoney' };
        }
        if (c.tipo === 'entero') { return { valor: Number(v) || 0, tipo: 'Number', estilo: 'sNum' }; }
        return v === null || v === undefined ? '' : String(v);
      }));
    });
    hojas.push({ nombre: 'Detalle', filas: detalle });

    return hojas;
  }

  /** Descarga el informe en Excel (.xls SpreadsheetML, 6 hojas) y devuelve {ok, nombre}. */
  function exportarInformeExcel(informe) {
    var inf = informe || {};
    var xml = generarExcelXML(hojasInforme(inf));
    var nombre = nombreArchivo('ebenezer_informe', inf.periodo, 'xls');
    var ok = descargarExcel(nombre, xml);
    return { ok: ok, nombre: nombre, xml: xml };
  }

  return {
    BOM: BOM,
    generarCSV: generarCSV,
    descargarCSV: descargarCSV,
    generarExcelXML: generarExcelXML,
    descargarExcel: descargarExcel,
    nombreArchivo: nombreArchivo,
    columnasDetalle: columnasDetalle,
    exportarDetalleCSV: exportarDetalleCSV,
    exportarInformeExcel: exportarInformeExcel,
    hojasInforme: hojasInforme
  };
});
