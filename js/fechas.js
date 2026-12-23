/* ============================================================================
 * js/fechas.js — EbenezerFechas · Fechas locales YYYY-MM-DD y períodos
 * ----------------------------------------------------------------------------
 * Aritmética con Date.UTC sobre las partes (año, mes, día) y lectura con
 * getUTC*; nunca se usa new Date('YYYY-MM-DD') ni toISOString() sobre fechas
 * locales. "Hoy" se calcula en America/Caracas con Intl.
 * Módulo puro. Expone window.EbenezerFechas y module.exports.
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  root.EbenezerFechas = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function () {
  'use strict';

  var MS_DIA = 86400000;
  var ZONA = 'America/Caracas';
  var MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  var TIPOS_PERIODO = ['semana', 'mes', 'anio', 'personalizado'];
  var MAX_DIAS_PERSONALIZADO = 3660;

  function dosDigitos(n) { return (n < 10 ? '0' : '') + n; }

  /** Devuelve {anio, mes, dia} si el texto es una fecha ISO válida; si no, null. */
  function parseFechaISO(texto) {
    if (typeof texto !== 'string') { return null; }
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto.trim());
    if (!m) { return null; }
    var anio = Number(m[1]);
    var mes = Number(m[2]);
    var dia = Number(m[3]);
    if (anio < 1 || mes < 1 || mes > 12 || dia < 1 || dia > 31) { return null; }
    var fecha = new Date(Date.UTC(anio, mes - 1, dia));
    fecha.setUTCFullYear(anio);
    if (fecha.getUTCFullYear() !== anio || fecha.getUTCMonth() !== mes - 1 || fecha.getUTCDate() !== dia) { return null; }
    return { anio: anio, mes: mes, dia: dia };
  }

  function esFechaISO(texto) {
    return parseFechaISO(texto) !== null;
  }

  /** formatearFechaISO(anio, mes, dia) o formatearFechaISO({anio, mes, dia}) → 'YYYY-MM-DD'. */
  function formatearFechaISO(anio, mes, dia) {
    var partes = (anio && typeof anio === 'object') ? anio : { anio: anio, mes: mes, dia: dia };
    var a = Number(partes.anio);
    var m = Number(partes.mes);
    var d = Number(partes.dia);
    return String(a).padStart(4, '0') + '-' + dosDigitos(m) + '-' + dosDigitos(d);
  }

  function aMs(fechaISO) {
    var p = parseFechaISO(fechaISO);
    if (!p) { throw new Error('Fecha ISO inválida: ' + fechaISO); }
    var fecha = new Date(Date.UTC(p.anio, p.mes - 1, p.dia));
    fecha.setUTCFullYear(p.anio);
    return fecha.getTime();
  }

  function deMs(ms) {
    var fecha = new Date(ms);
    return formatearFechaISO(fecha.getUTCFullYear(), fecha.getUTCMonth() + 1, fecha.getUTCDate());
  }

  /** Fecha de hoy en America/Caracas como 'YYYY-MM-DD' (ahora inyectable para pruebas). */
  function hoyCaracas(ahora) {
    var fecha = ahora instanceof Date ? ahora : (ahora ? new Date(ahora) : new Date());
    try {
      var partes = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(fecha);
      var mapa = {};
      partes.forEach(function (p) { mapa[p.type] = p.value; });
      return mapa.year + '-' + mapa.month + '-' + mapa.day;
    } catch (error) {
      return deMs(fecha.getTime());
    }
  }

  function sumarDias(fechaISO, n) {
    var dias = Number(n) || 0;
    return deMs(aMs(fechaISO) + dias * MS_DIA);
  }

  /** Días de (a - b): positivo si 'a' es posterior a 'b'. */
  function diferenciaDias(a, b) {
    return Math.round((aMs(a) - aMs(b)) / MS_DIA);
  }

  /** 0 = domingo … 6 = sábado. */
  function diaSemana(fechaISO) {
    return new Date(aMs(fechaISO)).getUTCDay();
  }

  function normalizarInicioSemana(valor) {
    return valor === 'domingo' ? 'domingo' : 'lunes';
  }

  function inicioSemana(fechaISO, inicio) {
    var dia = diaSemana(fechaISO);
    var offset = normalizarInicioSemana(inicio) === 'domingo' ? dia : (dia + 6) % 7;
    return sumarDias(fechaISO, -offset);
  }

  function finSemana(fechaISO, inicio) {
    return sumarDias(inicioSemana(fechaISO, inicio), 6);
  }

  /** Último día del mes de la fecha dada. */
  function finMes(fechaISO) {
    var p = parseFechaISO(fechaISO);
    if (!p) { throw new Error('Fecha ISO inválida: ' + fechaISO); }
    var ultimo = new Date(Date.UTC(p.anio, p.mes, 0)).getUTCDate();
    return formatearFechaISO(p.anio, p.mes, ultimo);
  }

  function etiquetaCorta(fechaISO) {
    var p = parseFechaISO(fechaISO);
    return dosDigitos(p.dia) + '/' + dosDigitos(p.mes) + '/' + p.anio;
  }

  /** Período inmediatamente anterior de igual duración (en días). */
  function periodoAnterior(rango) {
    var inicio = rango && rango.inicio;
    var fin = rango && rango.fin;
    if (!esFechaISO(inicio) || !esFechaISO(fin) || diferenciaDias(fin, inicio) < 0) {
      throw new Error('Rango inválido para período anterior');
    }
    var duracion = diferenciaDias(fin, inicio) + 1;
    var finAnterior = sumarDias(inicio, -1);
    var inicioAnterior = sumarDias(finAnterior, -(duracion - 1));
    return { inicio: inicioAnterior, fin: finAnterior, duracion_dias: duracion };
  }

  /** Valida un rango personalizado. Devuelve {ok, errores:{desde?, hasta?}, duracion_dias?}. */
  function validarRango(desde, hasta, maxDias) {
    var maximo = typeof maxDias === 'number' && maxDias > 0 ? maxDias : MAX_DIAS_PERSONALIZADO;
    var errores = {};
    var textoDesde = desde === null || desde === undefined ? '' : String(desde).trim();
    var textoHasta = hasta === null || hasta === undefined ? '' : String(hasta).trim();
    if (textoDesde === '') { errores.desde = 'Selecciona la fecha inicial.'; } else if (!esFechaISO(textoDesde)) { errores.desde = 'Formato de fecha inválido.'; }
    if (textoHasta === '') { errores.hasta = 'Selecciona la fecha final.'; } else if (!esFechaISO(textoHasta)) { errores.hasta = 'Formato de fecha inválido.'; }
    var duracion;
    if (!errores.desde && !errores.hasta) {
      if (diferenciaDias(textoHasta, textoDesde) < 0) {
        errores.hasta = 'La fecha inicial debe ser anterior o igual a la fecha final.';
      } else {
        duracion = diferenciaDias(textoHasta, textoDesde) + 1;
        if (duracion > maximo) { errores.hasta = 'El rango no puede superar los ' + maximo + ' días.'; }
      }
    }
    var ok = Object.keys(errores).length === 0;
    var salida = { ok: ok, errores: errores };
    if (ok) { salida.duracion_dias = duracion; }
    return salida;
  }

  function etiquetaPeriodo(periodo) {
    var p = periodo || {};
    var inicio = p.inicio;
    var fin = p.fin;
    if (!esFechaISO(inicio) || !esFechaISO(fin)) { return ''; }
    var tipo = p.tipo || 'personalizado';
    if (tipo === 'semana') { return 'Semana del ' + etiquetaCorta(inicio) + ' al ' + etiquetaCorta(fin); }
    if (tipo === 'mes') {
      var pm = parseFechaISO(inicio);
      return 'Mes de ' + MESES[pm.mes - 1] + ' de ' + pm.anio;
    }
    if (tipo === 'anio') {
      var pa = parseFechaISO(inicio);
      return 'Año ' + pa.anio;
    }
    if (inicio === fin) { return etiquetaCorta(inicio); }
    return 'Del ' + etiquetaCorta(inicio) + ' al ' + etiquetaCorta(fin);
  }

  /**
   * Resuelve un período. Lanza Error con .codigo='VALIDACION' si los datos no son válidos.
   * @param {{tipo?:string, fechaReferencia?:string, inicioSemana?:string, desde?:string, hasta?:string}} opciones
   */
  function resolverPeriodo(opciones) {
    var op = opciones || {};
    var tipo = TIPOS_PERIODO.indexOf(op.tipo) >= 0 ? op.tipo : 'mes';
    var inicio;
    var fin;
    if (tipo === 'personalizado') {
      var validacion = validarRango(op.desde, op.hasta, MAX_DIAS_PERSONALIZADO);
      if (!validacion.ok) {
        var error = new Error('Rango personalizado inválido');
        error.codigo = 'VALIDACION';
        error.campos = validacion.errores;
        throw error;
      }
      inicio = String(op.desde).trim();
      fin = String(op.hasta).trim();
    } else {
      var referencia = esFechaISO(op.fechaReferencia) ? op.fechaReferencia : hoyCaracas();
      if (tipo === 'semana') {
        inicio = inicioSemana(referencia, op.inicioSemana);
        fin = sumarDias(inicio, 6);
      } else if (tipo === 'anio') {
        var pref = parseFechaISO(referencia);
        inicio = formatearFechaISO(pref.anio, 1, 1);
        fin = formatearFechaISO(pref.anio, 12, 31);
      } else {
        var prefMes = parseFechaISO(referencia);
        inicio = formatearFechaISO(prefMes.anio, prefMes.mes, 1);
        fin = finMes(inicio);
      }
    }
    var duracion = diferenciaDias(fin, inicio) + 1;
    var anterior = periodoAnterior({ inicio: inicio, fin: fin });
    return {
      tipo: tipo,
      inicio: inicio,
      fin: fin,
      duracion_dias: duracion,
      anterior: { inicio: anterior.inicio, fin: anterior.fin },
      etiqueta: etiquetaPeriodo({ tipo: tipo, inicio: inicio, fin: fin })
    };
  }

  function granularidadParaDuracion(duracionDias) {
    if (duracionDias <= 62) { return 'dia'; }
    if (duracionDias <= 730) { return 'mes'; }
    return 'anio';
  }

  /** Buckets de una granularidad sobre un rango: [{inicio, fin, etiqueta}]. */
  function generarBuckets(rango, granularidad) {
    var inicio = rango && rango.inicio;
    var fin = rango && rango.fin;
    if (!esFechaISO(inicio) || !esFechaISO(fin) || diferenciaDias(fin, inicio) < 0) { return []; }
    var buckets = [];
    if (granularidad === 'mes') {
      var cursor = parseFechaISO(inicio);
      var anio = cursor.anio;
      var mes = cursor.mes;
      while (true) {
        var primerDia = formatearFechaISO(anio, mes, 1);
        if (diferenciaDias(primerDia, fin) > 0) { break; }
        var ultimoDia = finMes(primerDia);
        buckets.push({
          inicio: diferenciaDias(primerDia, inicio) > 0 ? primerDia : inicio,
          fin: diferenciaDias(ultimoDia, fin) < 0 ? ultimoDia : fin,
          etiqueta: dosDigitos(mes) + '/' + anio
        });
        mes += 1;
        if (mes > 12) { mes = 1; anio += 1; }
      }
      return buckets;
    }
    if (granularidad === 'anio') {
      var p = parseFechaISO(inicio);
      var anioActual = p.anio;
      var anioFin = parseFechaISO(fin).anio;
      while (anioActual <= anioFin) {
        var iniAnio = formatearFechaISO(anioActual, 1, 1);
        var finAnio = formatearFechaISO(anioActual, 12, 31);
        buckets.push({
          inicio: diferenciaDias(iniAnio, inicio) > 0 ? iniAnio : inicio,
          fin: diferenciaDias(finAnio, fin) < 0 ? finAnio : fin,
          etiqueta: String(anioActual)
        });
        anioActual += 1;
      }
      return buckets;
    }
    // 'dia' (por defecto)
    var total = diferenciaDias(fin, inicio);
    for (var i = 0; i <= total; i += 1) {
      var fecha = sumarDias(inicio, i);
      var pf = parseFechaISO(fecha);
      buckets.push({ inicio: fecha, fin: fecha, etiqueta: dosDigitos(pf.dia) + '/' + dosDigitos(pf.mes) });
    }
    return buckets;
  }

  return {
    ZONA: ZONA,
    MAX_DIAS_PERSONALIZADO: MAX_DIAS_PERSONALIZADO,
    esFechaISO: esFechaISO,
    parseFechaISO: parseFechaISO,
    formatearFechaISO: formatearFechaISO,
    hoyCaracas: hoyCaracas,
    sumarDias: sumarDias,
    diferenciaDias: diferenciaDias,
    diaSemana: diaSemana,
    inicioSemana: inicioSemana,
    finSemana: finSemana,
    finMes: finMes,
    resolverPeriodo: resolverPeriodo,
    periodoAnterior: periodoAnterior,
    etiquetaPeriodo: etiquetaPeriodo,
    validarRango: validarRango,
    generarBuckets: generarBuckets,
    granularidadParaDuracion: granularidadParaDuracion
  };
});
