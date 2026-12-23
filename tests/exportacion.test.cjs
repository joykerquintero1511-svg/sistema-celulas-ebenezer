'use strict';
// Pruebas unitarias de js/exportacion.js (EbenezerExport) — sin red, sin DOM.
const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/exportacion.js');
const R = require('../js/reportes-core.js');

function informeBase(disponible) {
  return {
    generado_en: '2026-12-23T14:45:00.000Z',
    modo: 'seguro',
    moneda: 'Bs',
    disponible: disponible || { visitantes: true, miembros_nuevos: true, ofrenda: true, red_sector: true },
    periodo: { tipo: 'semana', inicio: '2026-12-21', fin: '2026-12-27', duracion_dias: 7, etiqueta: 'Semana del 21/12/2026 al 27/12/2026', anterior: { inicio: '2026-12-14', fin: '2026-12-20' } },
    filtros: { red: 'Norte', sector: null, celula: null, lider_id: null, categoria: null, tipo: null, q: null },
    kpis: {
      celulas: { actual: 3, anterior: 2, delta: 1, porcentaje: 50, tendencia: 'sube', disponible: true },
      asistentes: { actual: 31, anterior: 12, delta: 19, porcentaje: 158.3, tendencia: 'sube', disponible: true },
      promedio_asistentes: { actual: 10.33, anterior: 6, delta: 4.33, porcentaje: 72.2, tendencia: 'sube', disponible: true },
      visitantes: { actual: 2, anterior: 1, delta: 1, porcentaje: 100, tendencia: 'sube', disponible: true },
      miembros_nuevos: { actual: 1, anterior: 0, delta: 1, porcentaje: null, tendencia: 'nuevo', disponible: true },
      ofrenda: { actual: 12550, anterior: 6025, delta: 6525, porcentaje: 108.3, tendencia: 'sube', disponible: true },
      lideres_activos: { actual: 3, anterior: 2, delta: 1, porcentaje: 50, tendencia: 'sube', disponible: true },
      lideres_inactivos: { actual: 2, anterior: 2, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true }
    },
    segmentos: {
      hombres: { actual: 3, anterior: 3, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true },
      mujeres: { actual: 9, anterior: 4, delta: 5, porcentaje: 125, tendencia: 'sube', disponible: true },
      jovenes: { actual: 10, anterior: 4, delta: 6, porcentaje: 150, tendencia: 'sube', disponible: true },
      jovencitas: { actual: 5, anterior: 1, delta: 4, porcentaje: 400, tendencia: 'sube', disponible: true },
      ninos: { actual: 4, anterior: 0, delta: 4, porcentaje: null, tendencia: 'nuevo', disponible: true }
    },
    series: { granularidad: 'dia', puntos: [] },
    desgloses: {
      por_lider: [
        { clave: 'L2', etiqueta: 'Luis & "Gómez" <Test> \'X\'', nombre_celula: 'Célula Beta', red: 'Norte', sector: 'Oeste', celulas: 1, asistentes: 17, promedio: 17, visitantes: 0, miembros_nuevos: 0, ofrenda_centavos: 0, participacion_pct: 54.8 },
        { clave: 'L1', etiqueta: 'Ana Pérez', nombre_celula: 'Célula Alfa', red: 'Norte', sector: 'Este', celulas: 2, asistentes: 10, promedio: 5, visitantes: 2, miembros_nuevos: 1, ofrenda_centavos: 12550, participacion_pct: 32.3 }
      ],
      por_celula: [{ clave: 'Célula Beta', etiqueta: 'Célula Beta', celulas: 1, asistentes: 17, promedio: 17, lideres: 1, participacion_pct: 54.8 }],
      por_categoria: [{ clave: 'Adultos', etiqueta: 'Adultos', celulas: 1, asistentes: 10, promedio: 10, participacion_pct: 32.3 }, { clave: 'Jóvenes', etiqueta: 'Jóvenes', celulas: 1, asistentes: 17, promedio: 17, participacion_pct: 54.8 }, { clave: 'Niños', etiqueta: 'Niños', celulas: 1, asistentes: 4, promedio: 4, participacion_pct: 12.9 }],
      por_tipo: [{ clave: 'Oración', etiqueta: 'Oración', celulas: 1, asistentes: 10, promedio: 10, participacion_pct: 32.3 }, { clave: 'Crecimiento', etiqueta: 'Crecimiento', celulas: 1, asistentes: 17, promedio: 17, participacion_pct: 54.8 }, { clave: 'Discipulado', etiqueta: 'Discipulado', celulas: 1, asistentes: 4, promedio: 4, participacion_pct: 12.9 }]
    },
    alertas: { dias_ventana: 30, lideres_inactivos: [] },
    detalle: [
      {
        fecha_reunion: '2026-12-21', lider_id: 'L1', lider_nombre: 'Ana Pérez', nombre_celula: 'Célula Alfa', red: 'Norte', sector: 'Este',
        ubicacion: 'Casa de la familia; "sector" norte', categoria_celula: 'Adultos', tipo_celula: 'Oración',
        hombres: 3, mujeres: 4, jovenes: 2, jovencitas: 1, ninos: 0, total_asistentes: 10,
        visitantes: 2, miembros_nuevos: 1, ofrenda: 1234.5, observaciones: 'Línea 1\nLínea 2 con "comillas"'
      },
      {
        fecha_reunion: '2026-12-22', lider_id: 'L3', lider_nombre: 'María Núñez', nombre_celula: null, red: 'Sur', sector: null,
        ubicacion: 'Sector Sur', categoria_celula: 'Niños', tipo_celula: 'Discipulado',
        hombres: 0, mujeres: 0, jovenes: 0, jovencitas: 0, ninos: 4, total_asistentes: 4,
        visitantes: null, miembros_nuevos: null, ofrenda: null, observaciones: null
      }
    ],
    total_registros: 2
  };
}

test('generarCSV: BOM, separador ;, CRLF y comillas solo cuando corresponde', () => {
  const csv = E.generarCSV(['Nombre', 'Nota'], [
    ['Simple', '123'],
    ['Con ; punto y coma', 'dice "hola"'],
    ['Multilínea', 'a\nb'],
    [null, undefined]
  ]);
  assert.equal(csv.charCodeAt(0), 0xFEFF, 'empieza con BOM');
  assert.ok(csv.includes('\r\n'), 'usa CRLF');
  const lineas = csv.slice(1).split('\r\n');
  assert.equal(lineas[0], 'Nombre;Nota');
  assert.equal(lineas[1], 'Simple;123', 'sin comillas cuando no hacen falta');
  assert.equal(lineas[2], '"Con ; punto y coma";"dice ""hola"""', 'comillas y comillas internas duplicadas');
  assert.equal(lineas[3], 'Multilínea;"a\nb"', 'salto de línea entre comillas');
  assert.equal(lineas[4], ';');
  assert.ok(csv.endsWith('\r\n'));

  // columnas como objetos {clave, etiqueta} y filas como objetos
  const csv2 = E.generarCSV([{ clave: 'a', etiqueta: 'Alfa' }, { clave: 'b', etiqueta: 'Beta' }], [{ a: 1, b: 'x;y' }]);
  assert.equal(csv2.slice(1), 'Alfa;Beta\r\n1;"x;y"\r\n');

  // opciones: sin BOM, otro separador
  const csv3 = E.generarCSV(['A', 'B'], [[1, 2]], { bom: false, separador: ',' });
  assert.equal(csv3, 'A,B\r\n1,2\r\n');
});

test('columnasDetalle respeta el contrato y omite las no disponibles', () => {
  const todas = E.columnasDetalle(informeBase()).map(c => c.etiqueta);
  assert.deepEqual(todas, ['Fecha', 'Líder', 'Célula', 'Red', 'Sector', 'Ubicación', 'Categoría', 'Tipo', 'Hombres', 'Mujeres', 'Jóvenes', 'Jovencitas', 'Niños', 'Total asistentes', 'Visitantes', 'Miembros nuevos', 'Ofrenda (Bs)', 'Observaciones']);
  const compat = E.columnasDetalle(informeBase({ visitantes: false, miembros_nuevos: false, ofrenda: false, red_sector: false })).map(c => c.etiqueta);
  assert.deepEqual(compat, ['Fecha', 'Líder', 'Célula', 'Ubicación', 'Categoría', 'Tipo', 'Hombres', 'Mujeres', 'Jóvenes', 'Jovencitas', 'Niños', 'Total asistentes', 'Observaciones']);
  const usd = E.columnasDetalle(Object.assign(informeBase(), { moneda: 'USD' })).map(c => c.etiqueta);
  assert.ok(usd.includes('Ofrenda (USD)'));
});

test('exportarDetalleCSV: BOM, ofrenda con coma decimal, fechas DD/MM/YYYY y escape de texto', () => {
  const inf = informeBase();
  const res = E.exportarDetalleCSV(inf);
  assert.equal(res.nombre, 'ebenezer_informe_semana_2026-12-21_2026-12-27.csv');
  const csv = res.contenido;
  assert.equal(csv.charCodeAt(0), 0xFEFF);
  const lineas = csv.slice(1).split('\r\n');
  assert.equal(lineas[0].split(';').length, 18);
  // fila 1: ofrenda 1234,50; ubicación y observaciones entre comillas por contener ; / " / salto de línea
  const fila1 = lineas[1];
  assert.ok(fila1.startsWith('21/12/2026;Ana Pérez;Célula Alfa;Norte;Este;"Casa de la familia; ""sector"" norte";Adultos;Oración;3;4;2;1;0;10;2;1;1234,50;'), fila1);
  assert.ok(fila1.endsWith('"Línea 1\nLínea 2 con ""comillas"""'), 'observaciones multilínea escapadas');
  // fila 2: valores null → vacíos
  const fila2 = lineas.slice(2).join('\r\n');
  assert.ok(fila2.startsWith('22/12/2026;María Núñez;;Sur;;Sector Sur;Niños;Discipulado;0;0;0;0;4;4;;;;'), fila2);
  assert.ok(csv.includes('\r\n22/12/2026;María Núñez;'), 'el segundo registro empieza tras un CRLF');
  // sin campos v3 se omiten columnas y celdas
  const compat = E.exportarDetalleCSV(informeBase({ visitantes: false, miembros_nuevos: false, ofrenda: false, red_sector: false }));
  const cabecera = compat.contenido.slice(1).split('\r\n')[0].split(';');
  assert.equal(cabecera.length, 13);
  assert.ok(!cabecera.includes('Red') && !cabecera.includes('Ofrenda (Bs)'));
  assert.ok(compat.contenido.split('\r\n')[1].startsWith('21/12/2026;Ana Pérez;Célula Alfa;"Casa de la familia'));
});

test('generarExcelXML: SpreadsheetML bien formado, 6 hojas y escapes & < > " \'', () => {
  const hojas = E.hojasInforme(informeBase());
  assert.deepEqual(hojas.map(h => h.nombre), ['Resumen', 'Por líder', 'Por célula', 'Por categoría', 'Por tipo', 'Detalle']);
  const xml = E.generarExcelXML(hojas);
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(xml.includes('<?mso-application progid="Excel.Sheet"?>'));
  assert.ok(xml.includes('<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"'));
  assert.equal((xml.match(/<Worksheet /g) || []).length, 6);
  assert.ok(xml.includes('<Worksheet ss:Name="Resumen">'));
  assert.ok(xml.includes('<Worksheet ss:Name="Por líder">'));
  assert.ok(xml.includes('<Worksheet ss:Name="Por tipo">'));
  // escapes
  assert.ok(xml.includes('Luis &amp; &quot;Gómez&quot; &lt;Test&gt; &apos;X&apos;'));
  assert.ok(xml.includes('Casa de la familia; &quot;sector&quot; norte'));
  assert.ok(xml.includes('Línea 1\nLínea 2 con &quot;comillas&quot;'));
  assert.ok(!/&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(xml.replace(/<\?[^>]*\?>/g, '')), 'no hay & sin escapar');
  // números y fechas
  assert.ok(xml.includes('<Data ss:Type="Number">1234.5</Data>'));
  assert.ok(xml.includes('>21/12/2026<'), 'fechas como texto DD/MM/YYYY');
  assert.ok(xml.includes('>No disponible en el esquema actual<') === false, 'con todos los campos disponibles no aparece el texto');
  // el XML está bien formado (balance de etiquetas)
  assert.equal(comprobarXML(xml), true);

  // sin campos ampliados: KPIs no disponibles y columnas omitidas
  const compat = E.generarExcelXML(E.hojasInforme(informeCompat()));
  assert.ok(compat.includes('>No disponible en el esquema actual<'));
  const detalle = compat.split('<Worksheet ss:Name="Detalle">')[1];
  assert.ok(!detalle.includes('>Red<') && !detalle.includes('>Ofrenda (Bs)<') && !detalle.includes('>Visitantes<'));
  assert.equal(comprobarXML(compat), true);

  // el nombre de hoja se sanea y se limita a 31 caracteres
  const raro = E.generarExcelXML([{ nombre: 'Hoja/[rara]:*?\\con un nombre muy largamente extenso', filas: [[1, 'x']] }]);
  assert.equal(comprobarXML(raro), true);
  const nombre = /<Worksheet ss:Name="([^"]+)">/.exec(raro)[1];
  assert.ok(nombre.length <= 31 && !/[\[\]\*\/\\\?:]/.test(nombre));
});

test('nombreArchivo: ebenezer_informe_<tipo>_<inicio>_<fin>.<ext>', () => {
  const periodo = { tipo: 'mes', inicio: '2026-12-01', fin: '2026-12-31' };
  assert.equal(E.nombreArchivo('ebenezer_informe', periodo, 'csv'), 'ebenezer_informe_mes_2026-12-01_2026-12-31.csv');
  assert.equal(E.nombreArchivo('ebenezer_informe', periodo, '.xls'), 'ebenezer_informe_mes_2026-12-01_2026-12-31.xls');
});

test('hojas del Excel: Resumen incluye KPIs actual/anterior/variación y tendencia', () => {
  const hojas = E.hojasInforme(informeBase());
  const resumen = hojas[0].filas;
  const etiqueta = (c) => (c && typeof c === 'object' ? c.valor : c);
  const filaCelulas = resumen.find(f => Array.isArray(f) && etiqueta(f[0]) === 'Células');
  assert.ok(filaCelulas, 'existe la fila Células');
  assert.deepEqual(filaCelulas.slice(1).map(c => (c && typeof c === 'object' ? c.valor : c)), [3, 2, 1, 50, 'Sube']);
  const filaMiembros = resumen.find(f => Array.isArray(f) && etiqueta(f[0]) === 'Miembros nuevos');
  assert.deepEqual(filaMiembros.slice(1).map(c => (c && typeof c === 'object' ? c.valor : c)), [1, 0, 1, '', 'Nuevo']);
  const filaOfrenda = resumen.find(f => Array.isArray(f) && etiqueta(f[0]) === 'Ofrenda');
  assert.deepEqual(filaOfrenda.slice(1).map(c => (c && typeof c === 'object' ? c.valor : c)), [125.5, 60.25, 65.25, 108.3, 'Sube']);
  // coherencia con el motor: un informe real produce las mismas hojas
  const real = R.construirInforme({ reportes: [], lideres: [], filtros: {}, periodo: { tipo: 'mes', fechaReferencia: '2026-12-23' }, disponibilidad: { visitantes: false, miembros_nuevos: false, ofrenda: false, red_sector: false }, moneda: 'Bs', modo: 'compatibilidad' });
  assert.equal(comprobarXML(E.generarExcelXML(E.hojasInforme(real))), true);
});

function informeCompat() {
  const inf = informeBase({ visitantes: false, miembros_nuevos: false, ofrenda: false, red_sector: false });
  const noDisp = { actual: null, anterior: null, delta: null, porcentaje: null, tendencia: 'igual', disponible: false };
  inf.kpis.visitantes = Object.assign({}, noDisp);
  inf.kpis.miembros_nuevos = Object.assign({}, noDisp);
  inf.kpis.ofrenda = Object.assign({}, noDisp);
  inf.detalle = inf.detalle.map(d => Object.assign({}, d, { red: null, sector: null, visitantes: null, miembros_nuevos: null, ofrenda: null }));
  return inf;
}

/* Comprobador XML mínimo: balance de etiquetas y ausencia de '<' sueltos en texto. */
function comprobarXML(xml) {
  const limpio = xml.replace(/<\?[\s\S]*?\?>/g, '');
  const pila = [];
  const re = /<(\/?)([A-Za-z_][\w:.-]*)((?:"[^"]*"|'[^']*'|[^"'>])*?)(\/?)>/g;
  let m;
  let ultimo = 0;
  while ((m = re.exec(limpio)) !== null) {
    const texto = limpio.slice(ultimo, m.index);
    if (texto.indexOf('<') >= 0) { return false; }
    ultimo = re.lastIndex;
    if (m[1] === '/') {
      if (pila.pop() !== m[2]) { return false; }
    } else if (m[4] !== '/') {
      pila.push(m[2]);
    }
  }
  if (limpio.slice(ultimo).indexOf('<') >= 0) { return false; }
  return pila.length === 0;
}
