'use strict';
// Pruebas unitarias de js/reportes-core.js (EbenezerReportes) — sin red, sin DOM.
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../js/fechas.js');
const R = require('../js/reportes-core.js');

/* ------------------------------------------------------------------ */
/*  Fixture                                                            */
/* ------------------------------------------------------------------ */
const lideres = [
  { id: 'L1', nombre_completo: 'Ana Pérez', rol: 'lider_celula', aprobado: true, suspendido_en: null, nombre_celula: 'Célula Alfa', red: 'Norte', sector: 'Este', telefono: '+584120000001', created_at: '2025-01-10T12:00:00Z' },
  { id: 'L2', nombre_completo: 'Luis Gómez', rol: 'lider_celula', aprobado: true, suspendido_en: null, nombre_celula: 'Célula Beta', red: 'Norte', sector: 'Oeste', telefono: '+584120000002', created_at: '2025-02-01T12:00:00Z' },
  { id: 'L3', nombre_completo: 'María Núñez', rol: 'lider_celula', aprobado: true, suspendido_en: null, nombre_celula: null, red: 'Sur', sector: null, telefono: '+584120000003', created_at: '2026-12-10T12:00:00Z' },
  { id: 'L4', nombre_completo: 'Pedro Pendiente', rol: 'lider_celula', aprobado: false, suspendido_en: null, nombre_celula: 'Célula Alfa', red: 'Norte', sector: 'Este', telefono: '+584120000004', created_at: '2025-03-01T12:00:00Z' },
  { id: 'L5', nombre_completo: 'Sara Suspendida', rol: 'lider_celula', aprobado: false, suspendido_en: '2026-11-01T12:00:00Z', nombre_celula: 'Célula Alfa', red: 'Norte', sector: 'Este', telefono: '+584120000005', created_at: '2025-03-01T12:00:00Z' },
  { id: 'L6', nombre_completo: 'Admin Red', rol: 'admin', aprobado: true, suspendido_en: null, nombre_celula: null, red: null, sector: null, telefono: null, created_at: '2025-01-01T12:00:00Z' },
  { id: 'L7', nombre_completo: 'José Inactivo', rol: 'lider_celula', aprobado: true, suspendido_en: null, nombre_celula: 'Célula Gamma', red: 'Norte', sector: 'Este', telefono: '+584120000007', created_at: '2025-04-01T12:00:00Z' },
  { id: 'L8', nombre_completo: 'Rosa Sin Reportes', rol: 'lider_celula', aprobado: true, suspendido_en: null, nombre_celula: 'Célula Delta', red: 'Norte', sector: 'Oeste', telefono: null, created_at: '2025-05-01T12:00:00Z' },
  { id: 'L9', nombre_completo: 'Líder de Red', rol: 'lider_red', aprobado: true, suspendido_en: null, nombre_celula: null, red: null, sector: null, telefono: null, created_at: '2025-01-01T12:00:00Z' }
];

function reporte(extra) {
  return Object.assign({
    id: 0, lider_id: 'L1', fecha_reunion: '2026-12-21', categoria_celula: 'Adultos', tipo_celula: 'Oración',
    hombres: 0, mujeres: 0, jovenes: 0, jovencitas: 0, ninos: 0, observaciones: null, ubicacion: 'Casa',
    visitantes: null, miembros_nuevos: null, ofrenda: null, red: 'Norte', sector: 'Este', created_at: '2026-12-21T15:00:00Z'
  }, extra || {});
}

const reportes = [
  reporte({ id: 1, lider_id: 'L1', fecha_reunion: '2026-12-21', categoria_celula: 'Adultos', tipo_celula: 'Oración', hombres: 3, mujeres: 4, jovenes: 2, jovencitas: 1, ninos: 0, ubicacion: 'Casa Pérez', observaciones: 'Oración por sanidad', visitantes: 2, miembros_nuevos: 1, ofrenda: 125.5, red: 'Norte', sector: 'Este', created_at: '2026-12-21T15:00:00Z' }),
  reporte({ id: 2, lider_id: 'L2', fecha_reunion: '2026-12-23', categoria_celula: 'Jóvenes', tipo_celula: 'Crecimiento', hombres: 0, mujeres: 5, jovenes: 8, jovencitas: 4, ninos: 0, ubicacion: 'Parque Central', observaciones: '', visitantes: null, miembros_nuevos: 0, ofrenda: 0, red: 'Norte', sector: 'Oeste', created_at: '2026-12-23T15:00:00Z' }),
  reporte({ id: 3, lider_id: 'L1', fecha_reunion: '2026-12-14', hombres: 2, mujeres: 2, jovenes: 1, jovencitas: 1, ninos: 0, visitantes: 1, miembros_nuevos: 0, ofrenda: 50.25, sector: 'Este', created_at: '2026-12-14T15:00:00Z' }),
  reporte({ id: 4, lider_id: 'L2', fecha_reunion: '2026-12-16', categoria_celula: 'Jóvenes', tipo_celula: 'Crecimiento', hombres: 1, mujeres: 2, jovenes: 3, jovencitas: 0, ninos: 0, visitantes: 0, miembros_nuevos: 0, ofrenda: 10, sector: 'Oeste', created_at: '2026-12-16T15:00:00Z' }),
  reporte({ id: 5, lider_id: 'L3', fecha_reunion: '2026-12-22', categoria_celula: 'Niños', tipo_celula: 'Discipulado', ninos: 4, ubicacion: 'Sector Sur', visitantes: 0, miembros_nuevos: 0, ofrenda: 0, red: 'Sur', sector: null, created_at: '2026-12-22T15:00:00Z' }),
  reporte({ id: 6, lider_id: 'L7', fecha_reunion: '2026-11-01', hombres: 1, mujeres: 1, visitantes: 0, miembros_nuevos: 0, ofrenda: 0, created_at: '2026-11-01T15:00:00Z' }),
  reporte({ id: 7, lider_id: 'L7', fecha_reunion: '2026-11-20', hombres: 2, mujeres: 2, visitantes: 0, miembros_nuevos: 0, ofrenda: 5, created_at: '2026-11-20T15:00:00Z' })
];

const DISP_TODO = { visitantes: true, miembros_nuevos: true, ofrenda: true, red_sector: true };
const DISP_COMPAT = { visitantes: false, miembros_nuevos: false, ofrenda: false, red_sector: false };
const AHORA = new Date('2026-12-23T14:45:00Z');

/* ------------------------------------------------------------------ */
test('normalizarTexto ignora mayúsculas y acentos', () => {
  assert.equal(R.normalizarTexto('  ORACIÓN Jóvenes  '), 'oracion jovenes');
  assert.equal(R.normalizarTexto(null), '');
});

test('calcularVariacion: B>0, B=0/A=0, B=0/A>0, A=0/B>0, signo y redondeo a 1 decimal', () => {
  assert.deepEqual(R.calcularVariacion(112.5, 100), { delta: 12.5, porcentaje: 12.5, tendencia: 'sube' });
  assert.deepEqual(R.calcularVariacion(0, 0), { delta: 0, porcentaje: 0, tendencia: 'igual' });
  assert.deepEqual(R.calcularVariacion(5, 0), { delta: 5, porcentaje: null, tendencia: 'nuevo' });
  assert.deepEqual(R.calcularVariacion(0, 8), { delta: -8, porcentaje: -100, tendencia: 'baja' });
  assert.deepEqual(R.calcularVariacion(9, 10), { delta: -1, porcentaje: -10, tendencia: 'baja' });
  // redondeo a 1 decimal: 2/3 → 66.7
  assert.equal(R.calcularVariacion(5, 3).porcentaje, 66.7);
  // tendencia por signo de delta, no por el porcentaje redondeado
  const casi = R.calcularVariacion(100.01, 100);
  assert.equal(casi.tendencia, 'sube');
  assert.equal(casi.porcentaje, 0);
  // valores no finitos se tratan como 0
  assert.deepEqual(R.calcularVariacion(null, undefined), { delta: 0, porcentaje: 0, tendencia: 'igual' });
});

test('calcularKpi: disponible=false devuelve KpiValor no disponible', () => {
  const k = R.calcularKpi(null, null, false);
  assert.deepEqual(k, { actual: null, anterior: null, delta: null, porcentaje: null, tendencia: 'igual', disponible: false });
  const k2 = R.calcularKpi(10, 8);
  assert.deepEqual(k2, { actual: 10, anterior: 8, delta: 2, porcentaje: 25, tendencia: 'sube', disponible: true });
});

test('redondearMonto / aCentavos: half-up decimal (no binario)', () => {
  assert.equal(R.redondearMonto(0.005), 0.01);
  assert.equal(R.redondearMonto(1.005), 1.01);
  assert.equal(R.redondearMonto(2.675), 2.68);
  assert.equal(R.redondearMonto('125.505'), 125.51);
  assert.equal(R.redondearMonto('125,505'), 125.51);
  assert.equal(R.redondearMonto(125.5), 125.5);
  assert.equal(R.redondearMonto(0), 0);
  assert.equal(R.redondearMonto(null), null);
  assert.equal(R.aCentavos(125.5), 12550);
  assert.equal(R.aCentavos('1234.50'), 123450);
  assert.equal(R.aCentavos('0.005'), 1);
  assert.equal(R.aCentavos(999999999.99), 99999999999);
  assert.equal(R.aCentavos('abc'), null);
});

test('filtrarReportes: red, sector, célula, __sin_celula__, líder, categoría, tipo y q con acentos', () => {
  const porLider = Object.fromEntries(lideres.map(l => [l.id, l]));
  assert.equal(R.filtrarReportes(reportes, { red: 'Norte', porLider }).length, 6, 'r1, r2, r3, r4, r6 y r7');
  assert.deepEqual(R.filtrarReportes(reportes, { red: 'Sur', porLider }).map(r => r.id), [5]);
  assert.deepEqual(R.filtrarReportes(reportes, { sector: 'Oeste', porLider }).map(r => r.id), [2, 4]);
  assert.deepEqual(R.filtrarReportes(reportes, { celula: 'Célula Beta', porLider }).map(r => r.id), [2, 4]);
  assert.deepEqual(R.filtrarReportes(reportes, { celula: '__sin_celula__', porLider }).map(r => r.id), [5]);
  assert.deepEqual(R.filtrarReportes(reportes, { lider_id: 'L1', porLider }).map(r => r.id), [1, 3]);
  assert.deepEqual(R.filtrarReportes(reportes, { categoria: 'Jóvenes', porLider }).map(r => r.id), [2, 4]);
  assert.deepEqual(R.filtrarReportes(reportes, { tipo: 'Discipulado', porLider }).map(r => r.id), [5]);
  // q sin acentos ni mayúsculas → observaciones
  assert.deepEqual(R.filtrarReportes(reportes, { q: 'ORACION', porLider }).map(r => r.id), [1]);
  // q por nombre del líder (con acento escrito sin acento)
  assert.deepEqual(R.filtrarReportes(reportes, { q: 'perez', porLider }).map(r => r.id), [1, 3]);
  // q por ubicación
  assert.deepEqual(R.filtrarReportes(reportes, { q: 'parque', porLider }).map(r => r.id), [2]);
  // combinación
  assert.deepEqual(R.filtrarReportes(reportes, { red: 'Norte', categoria: 'Jóvenes', q: 'gomez', porLider }).map(r => r.id), [2, 4]);
  // valores inválidos de enum se ignoran
  assert.equal(R.filtrarReportes(reportes, { categoria: 'Inventada', porLider }).length, reportes.length);
  // no muta la entrada
  assert.equal(reportes.length, 7);
});

test('calcularMetricas: bucket actual/anterior con y sin campos ampliados', () => {
  const actuales = reportes.filter(r => r.fecha_reunion >= '2026-12-21' && r.fecha_reunion <= '2026-12-27');
  assert.deepEqual(R.calcularMetricas(actuales, DISP_TODO), { celulas: 3, asistentes: 31, visitantes: 2, miembros_nuevos: 1, ofrenda_centavos: 12550 });
  assert.deepEqual(R.calcularMetricas(actuales, DISP_COMPAT), { celulas: 3, asistentes: 31, visitantes: null, miembros_nuevos: null, ofrenda_centavos: null });
  // null suma 0 y 0 explícito suma 0; sin reportes → ceros
  assert.deepEqual(R.calcularMetricas([], DISP_TODO), { celulas: 0, asistentes: 0, visitantes: 0, miembros_nuevos: 0, ofrenda_centavos: 0 });
});

test('construirInforme (semana con datos v3): estructura, KPIs, segmentos y desgloses', () => {
  const periodo = F.resolverPeriodo({ tipo: 'semana', fechaReferencia: '2026-12-23', inicioSemana: 'lunes' });
  const inf = R.construirInforme({ reportes, lideres, filtros: {}, periodo, disponibilidad: DISP_TODO, moneda: 'Bs', modo: 'seguro', ahora: AHORA });

  assert.deepEqual(Object.keys(inf), ['generado_en', 'modo', 'moneda', 'disponible', 'periodo', 'filtros', 'kpis', 'segmentos', 'series', 'desgloses', 'alertas', 'detalle', 'total_registros']);
  assert.equal(inf.generado_en, '2026-12-23T14:45:00.000Z');
  assert.equal(inf.modo, 'seguro');
  assert.equal(inf.moneda, 'Bs');
  assert.deepEqual(inf.disponible, DISP_TODO);
  assert.equal(inf.periodo.etiqueta, 'Semana del 21/12/2026 al 27/12/2026');
  assert.deepEqual(inf.periodo.anterior, { inicio: '2026-12-14', fin: '2026-12-20' });
  assert.deepEqual(inf.filtros, { red: null, sector: null, celula: null, lider_id: null, categoria: null, tipo: null, q: null });

  // KPIs
  assert.deepEqual(inf.kpis.celulas, { actual: 3, anterior: 2, delta: 1, porcentaje: 50, tendencia: 'sube', disponible: true });
  assert.deepEqual(inf.kpis.asistentes, { actual: 31, anterior: 12, delta: 19, porcentaje: 158.3, tendencia: 'sube', disponible: true });
  assert.equal(inf.kpis.promedio_asistentes.actual, 10.33);
  assert.equal(inf.kpis.promedio_asistentes.anterior, 6);
  assert.equal(inf.kpis.promedio_asistentes.delta, 4.33);
  assert.equal(inf.kpis.promedio_asistentes.porcentaje, 72.2);
  assert.equal(inf.kpis.promedio_asistentes.tendencia, 'sube');
  assert.deepEqual(inf.kpis.visitantes, { actual: 2, anterior: 1, delta: 1, porcentaje: 100, tendencia: 'sube', disponible: true });
  assert.deepEqual(inf.kpis.miembros_nuevos, { actual: 1, anterior: 0, delta: 1, porcentaje: null, tendencia: 'nuevo', disponible: true });
  assert.deepEqual(inf.kpis.ofrenda, { actual: 12550, anterior: 6025, delta: 6525, porcentaje: 108.3, tendencia: 'sube', disponible: true });
  assert.deepEqual(inf.kpis.lideres_activos, { actual: 3, anterior: 2, delta: 1, porcentaje: 50, tendencia: 'sube', disponible: true });
  // inactivos al 27/12: L7 (último 20/11) y L8 (sin reportes); L3 es reciente
  assert.deepEqual(inf.kpis.lideres_inactivos, { actual: 2, anterior: 2, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });

  // Segmentos
  assert.deepEqual(inf.segmentos.hombres, { actual: 3, anterior: 3, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
  assert.deepEqual(inf.segmentos.mujeres, { actual: 9, anterior: 4, delta: 5, porcentaje: 125, tendencia: 'sube', disponible: true });
  assert.deepEqual(inf.segmentos.jovenes, { actual: 10, anterior: 4, delta: 6, porcentaje: 150, tendencia: 'sube', disponible: true });
  assert.deepEqual(inf.segmentos.jovencitas, { actual: 5, anterior: 1, delta: 4, porcentaje: 400, tendencia: 'sube', disponible: true });
  assert.deepEqual(inf.segmentos.ninos, { actual: 4, anterior: 0, delta: 4, porcentaje: null, tendencia: 'nuevo', disponible: true });

  // Serie: 7 buckets diarios; actual/anterior alineados por índice
  assert.equal(inf.series.granularidad, 'dia');
  assert.equal(inf.series.puntos.length, 7);
  assert.deepEqual(inf.series.puntos[0], { inicio: '2026-12-21', fin: '2026-12-21', etiqueta: '21/12', actual: { celulas: 1, asistentes: 10, visitantes: 2, miembros_nuevos: 1, ofrenda_centavos: 12550 }, anterior: { celulas: 1, asistentes: 6, visitantes: 1, miembros_nuevos: 0, ofrenda_centavos: 5025 } });
  assert.deepEqual(inf.series.puntos[1].actual, { celulas: 1, asistentes: 4, visitantes: 0, miembros_nuevos: 0, ofrenda_centavos: 0 });
  assert.deepEqual(inf.series.puntos[1].anterior, { celulas: 0, asistentes: 0, visitantes: 0, miembros_nuevos: 0, ofrenda_centavos: 0 }, '15/12 no tiene reportes');
  assert.deepEqual(inf.series.puntos[2].actual, { celulas: 1, asistentes: 17, visitantes: 0, miembros_nuevos: 0, ofrenda_centavos: 0 });
  assert.deepEqual(inf.series.puntos[2].anterior, { celulas: 1, asistentes: 6, visitantes: 0, miembros_nuevos: 0, ofrenda_centavos: 1000 }, '16/12: r4');
  assert.deepEqual(inf.series.puntos[3].actual, { celulas: 0, asistentes: 0, visitantes: 0, miembros_nuevos: 0, ofrenda_centavos: 0 });
  assert.equal(inf.series.puntos[6].etiqueta, '27/12');

  // Desglose por líder: asistentes desc, luego nombre; participación 1 decimal
  assert.deepEqual(inf.desgloses.por_lider.map(f => f.clave), ['L2', 'L1', 'L3']);
  const fL2 = inf.desgloses.por_lider[0];
  assert.equal(fL2.etiqueta, 'Luis Gómez');
  assert.equal(fL2.nombre_celula, 'Célula Beta');
  assert.equal(fL2.red, 'Norte');
  assert.equal(fL2.sector, 'Oeste');
  assert.equal(fL2.celulas, 1);
  assert.equal(fL2.asistentes, 17);
  assert.equal(fL2.promedio, 17);
  assert.equal(fL2.participacion_pct, 54.8);
  assert.equal(fL2.visitantes, 0);
  assert.equal(fL2.miembros_nuevos, 0);
  assert.equal(fL2.ofrenda_centavos, 0);
  const fL1 = inf.desgloses.por_lider[1];
  assert.equal(fL1.participacion_pct, 32.3);
  assert.equal(fL1.visitantes, 2);
  assert.equal(fL1.miembros_nuevos, 1);
  assert.equal(fL1.ofrenda_centavos, 12550);
  assert.equal(inf.desgloses.por_lider[2].participacion_pct, 12.9);
  assert.equal(inf.desgloses.por_lider[2].nombre_celula, null);

  // Por célula: clave especial __sin_celula__ y etiqueta 'Sin célula'
  assert.deepEqual(inf.desgloses.por_celula.map(f => f.clave), ['Célula Beta', 'Célula Alfa', '__sin_celula__']);
  assert.equal(inf.desgloses.por_celula[2].etiqueta, 'Sin célula');
  assert.equal(inf.desgloses.por_celula[2].lideres, 1);
  assert.equal(inf.desgloses.por_celula[1].lideres, 1);
  assert.equal(inf.desgloses.por_celula[0].promedio, 17);

  // Por categoría y tipo: orden del enum, con ceros si faltan
  assert.deepEqual(inf.desgloses.por_categoria.map(f => [f.clave, f.celulas, f.asistentes, f.participacion_pct]), [
    ['Adultos', 1, 10, 32.3], ['Jóvenes', 1, 17, 54.8], ['Niños', 1, 4, 12.9]
  ]);
  assert.deepEqual(inf.desgloses.por_tipo.map(f => [f.clave, f.celulas, f.asistentes]), [
    ['Oración', 1, 10], ['Crecimiento', 1, 17], ['Discipulado', 1, 4]
  ]);

  // Alertas de inactividad
  assert.equal(inf.alertas.dias_ventana, 30);
  assert.deepEqual(inf.alertas.lideres_inactivos.map(l => l.id), ['L8', 'L7']);
  assert.equal(inf.alertas.lideres_inactivos[0].ultimo_reporte, null);
  assert.equal(inf.alertas.lideres_inactivos[0].dias_sin_reporte, null);
  assert.equal(inf.alertas.lideres_inactivos[1].ultimo_reporte, '2026-11-20');
  assert.equal(inf.alertas.lideres_inactivos[1].dias_sin_reporte, 37);
  assert.equal(inf.alertas.lideres_inactivos[1].telefono, '+584120000007');

  // Detalle: orden fecha desc, created_at desc, id desc; enriquecido
  assert.equal(inf.total_registros, 3);
  assert.deepEqual(inf.detalle.map(d => d.id), [2, 5, 1]);
  const d0 = inf.detalle[0];
  assert.equal(d0.lider_nombre, 'Luis Gómez');
  assert.equal(d0.nombre_celula, 'Célula Beta');
  assert.equal(d0.total_asistentes, 17);
  assert.equal(d0.red, 'Norte');
  assert.equal(d0.sector, 'Oeste');
  assert.equal(d0.visitantes, null, 'r2 no informó visitantes');
  assert.equal(d0.miembros_nuevos, 0, 'r2 informó 0 miembros nuevos');
  assert.equal(d0.ofrenda, 0, 'r2 informó ofrenda 0');
  const d2 = inf.detalle[2];
  assert.equal(d2.visitantes, 2);
  assert.equal(d2.miembros_nuevos, 1);
  assert.equal(d2.ofrenda, 125.5);
  assert.equal(d2.total_asistentes, 10);
  assert.equal(d2.observaciones, 'Oración por sanidad');
});

test('construirInforme con filtros: red, célula sin célula, líder y búsqueda', () => {
  const periodo = F.resolverPeriodo({ tipo: 'semana', fechaReferencia: '2026-12-23' });
  const base = { reportes, lideres, periodo, disponibilidad: DISP_TODO, moneda: 'Bs', modo: 'compatibilidad', ahora: AHORA };

  const norte = R.construirInforme(Object.assign({}, base, { filtros: { red: 'Norte' } }));
  assert.equal(norte.kpis.celulas.actual, 2);
  assert.equal(norte.kpis.asistentes.actual, 27);
  assert.deepEqual(norte.detalle.map(d => d.id), [2, 1]);
  assert.equal(norte.filtros.red, 'Norte');
  // inactivos con alcance red Norte: L7 y L8 (ambos Norte)
  assert.equal(norte.alertas.lideres_inactivos.length, 2);

  const sinCelula = R.construirInforme(Object.assign({}, base, { filtros: { celula: '__sin_celula__' } }));
  assert.equal(sinCelula.kpis.celulas.actual, 1);
  assert.equal(sinCelula.kpis.asistentes.actual, 4);
  assert.equal(sinCelula.filtros.celula, '__sin_celula__');

  const deLider = R.construirInforme(Object.assign({}, base, { filtros: { lider_id: 'L1' } }));
  assert.equal(deLider.kpis.celulas.actual, 1);
  assert.equal(deLider.kpis.asistentes.actual, 10);
  assert.equal(deLider.kpis.lideres_activos.actual, 1);
  // inactivos con alcance lider_id L1: ninguno
  assert.equal(deLider.alertas.lideres_inactivos.length, 0);
  assert.equal(deLider.kpis.lideres_inactivos.actual, 0);
  assert.equal(deLider.kpis.lideres_inactivos.anterior, 0);

  const busqueda = R.construirInforme(Object.assign({}, base, { filtros: { q: 'oracion' } }));
  assert.equal(busqueda.kpis.celulas.actual, 1);
  assert.deepEqual(busqueda.detalle.map(d => d.id), [1]);

  // La categoría/tipo/q NO restringen el universo de inactivos
  const jovenes = R.construirInforme(Object.assign({}, base, { filtros: { categoria: 'Jóvenes' } }));
  assert.equal(jovenes.kpis.celulas.actual, 1);
  assert.equal(jovenes.alertas.lideres_inactivos.length, 2);
});

test('construirInforme sin campos ampliados (compatibilidad): KPIs no disponibles y sin red/sector', () => {
  const periodo = F.resolverPeriodo({ tipo: 'semana', fechaReferencia: '2026-12-23' });
  const inf = R.construirInforme({
    reportes, lideres, filtros: { red: 'Norte', sector: 'Este' }, periodo, disponibilidad: DISP_COMPAT, moneda: 'Bs', modo: 'compatibilidad', ahora: AHORA
  });
  assert.equal(inf.kpis.celulas.actual, 3);
  assert.equal(inf.kpis.asistentes.actual, 31);
  for (const clave of ['visitantes', 'miembros_nuevos', 'ofrenda']) {
    assert.deepEqual(inf.kpis[clave], { actual: null, anterior: null, delta: null, porcentaje: null, tendencia: 'igual', disponible: false });
  }
  // red/sector ignorados aunque lleguen en filtros
  assert.equal(inf.filtros.red, null);
  assert.equal(inf.filtros.sector, null);
  assert.equal(inf.total_registros, 3);
  assert.deepEqual(inf.series.puntos[0].actual, { celulas: 1, asistentes: 10, visitantes: null, miembros_nuevos: null, ofrenda_centavos: null });
  assert.equal(inf.desgloses.por_lider[0].visitantes, null);
  assert.equal(inf.desgloses.por_lider[0].ofrenda_centavos, null);
  assert.equal(inf.detalle[0].visitantes, null);
  assert.equal(inf.detalle[0].miembros_nuevos, null);
  assert.equal(inf.detalle[0].ofrenda, null);
  assert.equal(inf.detalle[0].red, null);
  // los reportes sin columnas v3 tampoco rompen
  const sinV3 = reportes.map(r => { const c = Object.assign({}, r); delete c.visitantes; delete c.miembros_nuevos; delete c.ofrenda; delete c.red; delete c.sector; return c; });
  const inf2 = R.construirInforme({ reportes: sinV3, lideres, filtros: {}, periodo, disponibilidad: DISP_TODO, moneda: 'Bs', modo: 'seguro', ahora: AHORA });
  assert.equal(inf2.kpis.celulas.actual, 3);
  assert.equal(inf2.kpis.ofrenda.actual, 0);
  assert.equal(inf2.kpis.visitantes.actual, 0);
  assert.deepEqual(inf2.kpis.lideres_activos, { actual: 3, anterior: 2, delta: 1, porcentaje: 50, tendencia: 'sube', disponible: true });
});

test('construirInforme vacío: ceros reales, sin NaN', () => {
  const periodo = F.resolverPeriodo({ tipo: 'mes', fechaReferencia: '2026-12-23' });
  const inf = R.construirInforme({ reportes: [], lideres: [], filtros: {}, periodo, disponibilidad: DISP_TODO, moneda: 'Bs', modo: 'compatibilidad', ahora: AHORA });
  assert.deepEqual(inf.kpis.celulas, { actual: 0, anterior: 0, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
  assert.deepEqual(inf.kpis.asistentes, { actual: 0, anterior: 0, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
  assert.deepEqual(inf.kpis.promedio_asistentes, { actual: 0, anterior: 0, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
  assert.deepEqual(inf.kpis.visitantes, { actual: 0, anterior: 0, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
  assert.deepEqual(inf.kpis.ofrenda, { actual: 0, anterior: 0, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
  assert.deepEqual(inf.kpis.lideres_activos, { actual: 0, anterior: 0, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
  assert.equal(inf.total_registros, 0);
  assert.deepEqual(inf.detalle, []);
  assert.equal(inf.series.puntos.length, 31, 'diciembre tiene 31 buckets diarios');
  assert.deepEqual(inf.series.puntos[0].actual, { celulas: 0, asistentes: 0, visitantes: 0, miembros_nuevos: 0, ofrenda_centavos: 0 });
  assert.equal(inf.series.puntos[0].anterior.celulas, 0);
  // categorías y tipos presentes con ceros
  assert.deepEqual(inf.desgloses.por_categoria.map(f => [f.clave, f.celulas, f.participacion_pct]), [['Adultos', 0, 0], ['Jóvenes', 0, 0], ['Niños', 0, 0]]);
  assert.deepEqual(inf.desgloses.por_tipo.map(f => f.clave), ['Oración', 'Crecimiento', 'Discipulado']);
  assert.deepEqual(inf.desgloses.por_lider, []);
  assert.deepEqual(inf.desgloses.por_celula, []);
  for (const v of Object.values(inf.kpis)) {
    assert.ok(!Number.isNaN(v.actual) && !Number.isNaN(v.anterior));
  }
});

test('series: año → 12 buckets mensuales; rango de 3 años → buckets anuales; emparejamiento por índice', () => {
  const anio = F.resolverPeriodo({ tipo: 'anio', fechaReferencia: '2026-06-15' });
  const infAnio = R.construirInforme({ reportes, lideres, filtros: {}, periodo: anio, disponibilidad: DISP_TODO, moneda: 'Bs', modo: 'seguro', ahora: AHORA });
  assert.equal(infAnio.series.granularidad, 'mes');
  assert.equal(infAnio.series.puntos.length, 12);
  assert.equal(infAnio.series.puntos[0].etiqueta, '01/2026');
  assert.equal(infAnio.series.puntos[11].etiqueta, '12/2026');
  // año 2026: los 7 reportes del fixture (5 en diciembre y 2 en noviembre)
  assert.equal(infAnio.kpis.celulas.actual, 7);
  assert.equal(infAnio.kpis.celulas.anterior, 0);
  assert.equal(infAnio.series.puntos[11].actual.celulas, 5, 'diciembre: r1..r5');
  assert.equal(infAnio.series.puntos[10].actual.celulas, 2, 'noviembre: L7 con 2 reportes');
  assert.equal(infAnio.series.puntos[10].anterior.celulas, 0, 'noviembre de 2025 no tiene reportes');

  const rango3 = F.resolverPeriodo({ tipo: 'personalizado', desde: '2024-01-01', hasta: '2026-12-31' });
  assert.equal(rango3.duracion_dias, 1096);
  const inf3 = R.construirInforme({ reportes, lideres, filtros: {}, periodo: rango3, disponibilidad: DISP_TODO, moneda: 'Bs', modo: 'seguro', ahora: AHORA });
  assert.equal(inf3.series.granularidad, 'anio');
  assert.deepEqual(inf3.series.puntos.map(p => p.etiqueta), ['2024', '2025', '2026']);
  assert.equal(inf3.series.puntos[2].actual.celulas, 7);
  assert.equal(inf3.series.puntos[2].anterior.celulas, 0, '2023 no tiene reportes');

  // Si el período anterior produce menos buckets, los sobrantes quedan null
  const periodoCorto = { tipo: 'personalizado', inicio: '2026-12-21', fin: '2026-12-27', duracion_dias: 7, anterior: { inicio: '2026-12-20', fin: '2026-12-20' }, etiqueta: 'x' };
  const serie = R.construirSerieTemporal(reportes, reportes, periodoCorto, DISP_TODO);
  assert.equal(serie.granularidad, 'dia');
  assert.equal(serie.puntos.length, 7);
  assert.ok(serie.puntos[0].anterior !== null);
  assert.equal(serie.puntos[1].anterior, null);
  assert.equal(serie.puntos[6].anterior, null);
});

test('calcularInactivos: ventana de 30 días, exclusión de recientes, último reporte y alcance', () => {
  const inactivos = R.calcularInactivos(lideres, reportes, { fin: '2026-12-27', dias: 30 });
  assert.deepEqual(inactivos.map(l => l.id), ['L8', 'L7']);
  const l7 = inactivos[1];
  assert.deepEqual(l7, {
    id: 'L7', nombre_completo: 'José Inactivo', nombre_celula: 'Célula Gamma', telefono: '+584120000007',
    red: 'Norte', sector: 'Este', ultimo_reporte: '2026-11-20', dias_sin_reporte: 37
  });
  // con fin 05/12 la ventana [06/11..05/12] contiene el reporte de L7 (20/11) → L7 no es inactivo
  assert.deepEqual(R.calcularInactivos(lideres, reportes, { fin: '2026-12-05', dias: 30, alcance: { lider_id: 'L7' } }), []);
  assert.deepEqual(R.calcularInactivos(lideres, reportes, { fin: '2026-12-05', dias: 30, alcance: { lider_id: 'L8' } }).map(l => l.id), ['L8']);
  // alcances
  assert.deepEqual(R.calcularInactivos(lideres, reportes, { fin: '2026-12-27', alcance: { red: 'Sur' } }), []);
  assert.deepEqual(R.calcularInactivos(lideres, reportes, { fin: '2026-12-27', alcance: { sector: 'Este' } }).map(l => l.id), ['L7']);
  assert.deepEqual(R.calcularInactivos(lideres, reportes, { fin: '2026-12-27', alcance: { celula: 'Célula Delta' } }).map(l => l.id), ['L8']);
  assert.deepEqual(R.calcularInactivos(lideres, reportes, { fin: '2026-12-27', alcance: { lider_id: 'L8' } }).map(l => l.id), ['L8']);
  // un líder justo en el límite de antigüedad (30 días) ya es evaluable
  const limite = [{ id: 'LX', nombre_completo: 'Límite', rol: 'lider_celula', aprobado: true, suspendido_en: null, nombre_celula: null, red: null, sector: null, telefono: null, created_at: '2026-11-27T10:00:00Z' }];
  assert.equal(R.calcularInactivos(limite, [], { fin: '2026-12-27', dias: 30 }).length, 1);
  const reciente = [{ id: 'LY', nombre_completo: 'Reciente', rol: 'lider_celula', aprobado: true, suspendido_en: null, nombre_celula: null, red: null, sector: null, telefono: null, created_at: '2026-11-28T10:00:00Z' }];
  assert.equal(R.calcularInactivos(reciente, [], { fin: '2026-12-27', dias: 30 }).length, 0);
  // un reporte futuro respecto a fin no cuenta como último reporte
  const futuros = [{ id: 'LF', nombre_completo: 'Futuro', rol: 'lider_celula', aprobado: true, suspendido_en: null, nombre_celula: null, red: null, sector: null, telefono: null, created_at: '2025-01-01T00:00:00Z' }];
  const repFuturo = [reporte({ id: 99, lider_id: 'LF', fecha_reunion: '2026-12-30', visitantes: 0, miembros_nuevos: 0, ofrenda: 0 })];
  const r = R.calcularInactivos(futuros, repFuturo, { fin: '2026-12-27', dias: 30 });
  assert.equal(r.length, 1);
  assert.equal(r[0].ultimo_reporte, null);
});

test('calcularSegmentos no muta y devuelve KpiValor por segmento', () => {
  const seg = R.calcularSegmentos([reporte({ hombres: 2, mujeres: 1 })], [reporte({ hombres: 1, mujeres: 1 })]);
  assert.deepEqual(seg.hombres, { actual: 2, anterior: 1, delta: 1, porcentaje: 100, tendencia: 'sube', disponible: true });
  assert.deepEqual(seg.mujeres, { actual: 1, anterior: 1, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
  assert.deepEqual(seg.ninos, { actual: 0, anterior: 0, delta: 0, porcentaje: 0, tendencia: 'igual', disponible: true });
});

test('agruparPor: orden por asistentes descendente y luego nombre; categorías sin datos con ceros', () => {
  const porLider = Object.fromEntries(lideres.map(l => [l.id, l]));
  const filas = R.agruparPor([
    reporte({ id: 1, lider_id: 'L2', hombres: 5 }),
    reporte({ id: 2, lider_id: 'L1', hombres: 5 }),
    reporte({ id: 3, lider_id: 'L7', hombres: 9 })
  ], 'lider', { porLider, disponibilidad: DISP_COMPAT });
  assert.deepEqual(filas.map(f => [f.etiqueta, f.asistentes]), [['José Inactivo', 9], ['Ana Pérez', 5], ['Luis Gómez', 5]]);
  const cats = R.agruparPor([reporte({ id: 1, categoria_celula: 'Jóvenes', hombres: 4 })], 'categoria', { disponibilidad: DISP_COMPAT });
  assert.deepEqual(cats.map(f => [f.clave, f.celulas, f.asistentes, f.promedio, f.participacion_pct]), [['Adultos', 0, 0, 0, 0], ['Jóvenes', 1, 4, 4, 100], ['Niños', 0, 0, 0, 0]]);
  assert.deepEqual(R.agruparPor([reporte({ id: 1, categoria_celula: 'Jóvenes', hombres: 4 })], 'categoria', { disponibilidad: DISP_COMPAT, incluirVacios: false }).map(f => f.clave), ['Jóvenes']);
});
