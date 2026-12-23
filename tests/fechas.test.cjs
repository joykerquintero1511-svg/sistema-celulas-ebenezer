'use strict';
// Pruebas unitarias de js/fechas.js (EbenezerFechas) — sin red, sin DOM.
const test = require('node:test');
const assert = require('node:assert/strict');
const F = require('../js/fechas.js');

test('esFechaISO / parseFechaISO validan fechas reales', () => {
  assert.equal(F.esFechaISO('2026-12-23'), true);
  assert.equal(F.esFechaISO('2024-02-29'), true, '2024 es bisiesto');
  assert.equal(F.esFechaISO('2026-02-29'), false, '2026 no es bisiesto');
  assert.equal(F.esFechaISO('2026-13-01'), false);
  assert.equal(F.esFechaISO('2026-1-1'), false);
  assert.equal(F.esFechaISO('23/12/2026'), false);
  assert.equal(F.esFechaISO(null), false);
  assert.deepEqual(F.parseFechaISO('2026-12-23'), { anio: 2026, mes: 12, dia: 23 });
  assert.equal(F.parseFechaISO('2026-02-30'), null);
  assert.equal(F.formatearFechaISO(2026, 1, 5), '2026-01-05');
  assert.equal(F.formatearFechaISO({ anio: 2026, mes: 12, dia: 23 }), '2026-12-23');
});

test('sumarDias y diferenciaDias cruzan meses, años y bisiestos', () => {
  assert.equal(F.sumarDias('2026-12-31', 1), '2027-01-01');
  assert.equal(F.sumarDias('2026-03-01', -1), '2026-02-28');
  assert.equal(F.sumarDias('2024-03-01', -1), '2024-02-29');
  assert.equal(F.sumarDias('2026-01-01', -1), '2025-12-31');
  assert.equal(F.sumarDias('2026-12-23', 0), '2026-12-23');
  assert.equal(F.diferenciaDias('2026-12-31', '2026-12-23'), 8);
  assert.equal(F.diferenciaDias('2026-01-01', '2025-12-31'), 1);
  assert.equal(F.diferenciaDias('2026-12-23', '2026-12-23'), 0);
});

test('diaSemana usa 0=domingo … 6=sábado', () => {
  assert.equal(F.diaSemana('2026-12-20'), 0, 'domingo');
  assert.equal(F.diaSemana('2026-12-21'), 1, 'lunes');
  assert.equal(F.diaSemana('2026-12-26'), 6, 'sábado');
});

test('inicioSemana / finSemana con lunes y domingo', () => {
  // 2026-12-23 es miércoles
  assert.equal(F.inicioSemana('2026-12-23', 'lunes'), '2026-12-21');
  assert.equal(F.finSemana('2026-12-23', 'lunes'), '2026-12-27');
  assert.equal(F.inicioSemana('2026-12-23', 'domingo'), '2026-12-20');
  assert.equal(F.finSemana('2026-12-23', 'domingo'), '2026-12-26');
  // domingo → lunes anterior (con inicio lunes) y él mismo (con inicio domingo)
  assert.equal(F.inicioSemana('2026-12-27', 'lunes'), '2026-12-21');
  assert.equal(F.inicioSemana('2026-12-27', 'domingo'), '2026-12-27');
  // lunes → él mismo con inicio lunes
  assert.equal(F.inicioSemana('2026-12-21', 'lunes'), '2026-12-21');
  // cambio de año: 2026-01-01 es jueves
  assert.equal(F.inicioSemana('2026-01-01', 'lunes'), '2025-12-29');
});

test('finMes y resolverPeriodo: semana, mes, año y personalizado', () => {
  assert.equal(F.finMes('2026-02-10'), '2026-02-28');
  assert.equal(F.finMes('2024-02-10'), '2024-02-29');
  assert.equal(F.finMes('2026-12-01'), '2026-12-31');

  const semana = F.resolverPeriodo({ tipo: 'semana', fechaReferencia: '2026-12-23', inicioSemana: 'lunes' });
  assert.equal(semana.inicio, '2026-12-21');
  assert.equal(semana.fin, '2026-12-27');
  assert.equal(semana.duracion_dias, 7);
  assert.equal(semana.etiqueta, 'Semana del 21/12/2026 al 27/12/2026');
  assert.deepEqual(semana.anterior, { inicio: '2026-12-14', fin: '2026-12-20' });

  const semanaDom = F.resolverPeriodo({ tipo: 'semana', fechaReferencia: '2026-12-23', inicioSemana: 'domingo' });
  assert.equal(semanaDom.inicio, '2026-12-20');
  assert.equal(semanaDom.fin, '2026-12-26');
  assert.deepEqual(semanaDom.anterior, { inicio: '2026-12-13', fin: '2026-12-19' });

  // cambio de año en semana
  const semanaAnio = F.resolverPeriodo({ tipo: 'semana', fechaReferencia: '2026-01-01', inicioSemana: 'lunes' });
  assert.equal(semanaAnio.inicio, '2025-12-29');
  assert.equal(semanaAnio.fin, '2026-01-04');
  const semanaAnioAnt = F.resolverPeriodo({ tipo: 'semana', fechaReferencia: '2025-01-01', inicioSemana: 'lunes' });
  assert.equal(semanaAnioAnt.inicio, '2024-12-30');
  assert.equal(semanaAnioAnt.fin, '2025-01-05');

  const mes = F.resolverPeriodo({ tipo: 'mes', fechaReferencia: '2026-02-15' });
  assert.equal(mes.inicio, '2026-02-01');
  assert.equal(mes.fin, '2026-02-28');
  assert.equal(mes.duracion_dias, 28);
  assert.equal(mes.etiqueta, 'Mes de febrero de 2026');
  assert.deepEqual(mes.anterior, { inicio: '2026-01-04', fin: '2026-01-31' });

  const mesBisiesto = F.resolverPeriodo({ tipo: 'mes', fechaReferencia: '2024-02-10' });
  assert.equal(mesBisiesto.fin, '2024-02-29');
  assert.equal(mesBisiesto.duracion_dias, 29);

  const anio = F.resolverPeriodo({ tipo: 'anio', fechaReferencia: '2026-12-23' });
  assert.equal(anio.inicio, '2026-01-01');
  assert.equal(anio.fin, '2026-12-31');
  assert.equal(anio.duracion_dias, 365);
  assert.equal(anio.etiqueta, 'Año 2026');
  assert.deepEqual(anio.anterior, { inicio: '2025-01-01', fin: '2025-12-31' });

  const anioBisiesto = F.resolverPeriodo({ tipo: 'anio', fechaReferencia: '2024-06-01' });
  assert.equal(anioBisiesto.duracion_dias, 366);
  // 366 días inmediatamente anteriores a 2024-01-01: del 31/12/2022 al 31/12/2023
  assert.deepEqual(anioBisiesto.anterior, { inicio: '2022-12-31', fin: '2023-12-31' });

  const personalizado = F.resolverPeriodo({ tipo: 'personalizado', desde: '2026-03-01', hasta: '2026-03-10' });
  assert.equal(personalizado.inicio, '2026-03-01');
  assert.equal(personalizado.fin, '2026-03-10');
  assert.equal(personalizado.duracion_dias, 10);
  assert.deepEqual(personalizado.anterior, { inicio: '2026-02-19', fin: '2026-02-28' });

  assert.throws(() => F.resolverPeriodo({ tipo: 'personalizado', desde: '2026-03-10', hasta: '2026-03-01' }), /inválido/i);
});

test('periodoAnterior: igual duración (7 días, marzo de 31, año bisiesto)', () => {
  assert.deepEqual(F.periodoAnterior({ inicio: '2026-12-21', fin: '2026-12-27' }), { inicio: '2026-12-14', fin: '2026-12-20', duracion_dias: 7 });
  // marzo (31 días) en año no bisiesto → 29/01 a 28/02
  assert.deepEqual(F.periodoAnterior({ inicio: '2026-03-01', fin: '2026-03-31' }), { inicio: '2026-01-29', fin: '2026-02-28', duracion_dias: 31 });
  // marzo en año bisiesto → 30/01 a 29/02
  assert.deepEqual(F.periodoAnterior({ inicio: '2024-03-01', fin: '2024-03-31' }), { inicio: '2024-01-30', fin: '2024-02-29', duracion_dias: 31 });
  // un solo día
  assert.deepEqual(F.periodoAnterior({ inicio: '2026-01-01', fin: '2026-01-01' }), { inicio: '2025-12-31', fin: '2025-12-31', duracion_dias: 1 });
});

test('validarRango: vacíos, formato, invertido y máximo de 3660 días', () => {
  let r = F.validarRango('2026-01-01', '2026-01-31');
  assert.equal(r.ok, true);
  assert.equal(r.duracion_dias, 31);

  r = F.validarRango('', '2026-01-31');
  assert.equal(r.ok, false);
  assert.equal(r.errores.desde, 'Selecciona la fecha inicial.');

  r = F.validarRango('2026-01-01', '');
  assert.equal(r.ok, false);
  assert.equal(r.errores.hasta, 'Selecciona la fecha final.');

  r = F.validarRango('2026-02-30', '2026-03-01');
  assert.equal(r.ok, false);
  assert.equal(r.errores.desde, 'Formato de fecha inválido.');

  r = F.validarRango('2026-03-02', '2026-03-01');
  assert.equal(r.ok, false);
  assert.equal(r.errores.hasta, 'La fecha inicial debe ser anterior o igual a la fecha final.');

  r = F.validarRango('2016-01-01', '2026-01-01'); // 3654 días
  assert.equal(r.ok, true);
  r = F.validarRango('2016-01-01', '2026-06-01'); // > 3660
  assert.equal(r.ok, false);
  assert.equal(r.errores.hasta, 'El rango no puede superar los 3660 días.');

  r = F.validarRango('2026-01-01', '2027-01-01'); // 366 días
  assert.equal(r.ok, true);
  r = F.validarRango('2026-01-01', '2027-01-01', 365);
  assert.equal(r.ok, false);
});

test('hoyCaracas usa America/Caracas independientemente de la zona del proceso', () => {
  // 2026-12-23T02:30:00Z = 22/12/2026 22:30 en Caracas (UTC-4)
  assert.equal(F.hoyCaracas(new Date('2026-12-23T02:30:00Z')), '2026-12-22');
  // 2026-12-23T04:00:00Z = 23/12/2026 00:00 en Caracas
  assert.equal(F.hoyCaracas(new Date('2026-12-23T04:00:00Z')), '2026-12-23');
  // 2027-01-01T03:59:59Z = 31/12/2026 23:59:59 en Caracas
  assert.equal(F.hoyCaracas(new Date('2027-01-01T03:59:59Z')), '2026-12-31');
  // cambio de año en Caracas
  assert.equal(F.hoyCaracas(new Date('2027-01-01T04:00:00Z')), '2027-01-01');
});

test('generarBuckets: día, mes y año', () => {
  const dias = F.generarBuckets({ inicio: '2026-12-21', fin: '2026-12-27' }, 'dia');
  assert.equal(dias.length, 7);
  assert.deepEqual(dias[0], { inicio: '2026-12-21', fin: '2026-12-21', etiqueta: '21/12' });
  assert.deepEqual(dias[6], { inicio: '2026-12-27', fin: '2026-12-27', etiqueta: '27/12' });

  const meses = F.generarBuckets({ inicio: '2026-01-01', fin: '2026-12-31' }, 'mes');
  assert.equal(meses.length, 12);
  assert.deepEqual(meses[0], { inicio: '2026-01-01', fin: '2026-01-31', etiqueta: '01/2026' });
  assert.deepEqual(meses[11], { inicio: '2026-12-01', fin: '2026-12-31', etiqueta: '12/2026' });

  // rango que empieza y termina a mitad de mes
  const parcial = F.generarBuckets({ inicio: '2026-03-15', fin: '2026-05-10' }, 'mes');
  assert.equal(parcial.length, 3);
  assert.deepEqual(parcial[0], { inicio: '2026-03-15', fin: '2026-03-31', etiqueta: '03/2026' });
  assert.deepEqual(parcial[2], { inicio: '2026-05-01', fin: '2026-05-10', etiqueta: '05/2026' });

  const anios = F.generarBuckets({ inicio: '2024-06-01', fin: '2026-02-15' }, 'anio');
  assert.equal(anios.length, 3);
  assert.deepEqual(anios[0], { inicio: '2024-06-01', fin: '2024-12-31', etiqueta: '2024' });
  assert.deepEqual(anios[2], { inicio: '2026-01-01', fin: '2026-02-15', etiqueta: '2026' });

  assert.deepEqual(F.generarBuckets({ inicio: '2026-12-31', fin: '2026-01-01' }, 'dia'), []);
  assert.deepEqual(F.generarBuckets({ inicio: 'x', fin: '2026-01-01' }, 'dia'), []);
});

test('granularidad por duración: 62/730 días', () => {
  assert.equal(F.granularidadParaDuracion(7), 'dia');
  assert.equal(F.granularidadParaDuracion(62), 'dia');
  assert.equal(F.granularidadParaDuracion(63), 'mes');
  assert.equal(F.granularidadParaDuracion(365), 'mes');
  assert.equal(F.granularidadParaDuracion(730), 'mes');
  assert.equal(F.granularidadParaDuracion(731), 'anio');
  assert.equal(F.granularidadParaDuracion(3660), 'anio');
});
