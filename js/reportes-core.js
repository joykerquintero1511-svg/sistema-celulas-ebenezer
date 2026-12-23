/* ============================================================================
 * js/reportes-core.js — EbenezerReportes · Motor de cálculo de informes
 * ----------------------------------------------------------------------------
 * Módulo puro (sin DOM). Implementa filtros, KPIs, variación/tendencia,
 * segmentos, series por bucket, desgloses, inactividad y el modelo `informe`
 * del contrato (API_CONTRACT.yaml → informe).
 * Depende de EbenezerFechas (global en navegador; require en Node).
 * ========================================================================== */
(function (root, factory) {
  'use strict';
  var fechas = (typeof module === 'object' && module.exports) ? require('./fechas.js') : root.EbenezerFechas;
  var api = factory(fechas);
  if (typeof module === 'object' && module.exports) { module.exports = api; }
  root.EbenezerReportes = api;
})(typeof window !== 'undefined' ? window : (typeof globalThis !== 'undefined' ? globalThis : this), function (Fechas) {
  'use strict';

  var CATEGORIAS = Object.freeze(['Adultos', 'Jóvenes', 'Niños']);
  var TIPOS = Object.freeze(['Oración', 'Crecimiento', 'Discipulado']);
  var SEGMENTOS = Object.freeze(['hombres', 'mujeres', 'jovenes', 'jovencitas', 'ninos']);
  var SIN_CELULA = '__sin_celula__';
  var DIAS_INACTIVIDAD = 30;
  var TEXTO_NO_DISPONIBLE = 'No disponible en el esquema actual';

  /* ------------------------------------------------------------------ *
   *  Utilidades numéricas y de texto
   * ------------------------------------------------------------------ */

  function numero(valor) {
    var n = Number(valor);
    return isFinite(n) ? n : 0;
  }

  function redondear1(valor) {
    var r = Math.round(valor * 10) / 10;
    return r === 0 ? 0 : r;
  }

  function redondear2(valor) {
    var r = Math.round(valor * 100) / 100;
    return r === 0 ? 0 : r;
  }

  /** Minúsculas, sin acentos y sin espacios extremos (para búsqueda q). */
  function normalizarTexto(texto) {
    if (texto === null || texto === undefined) { return ''; }
    var s = String(texto);
    if (typeof s.normalize === 'function') { s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); }
    return s.toLowerCase().trim();
  }

  /**
   * Convierte un monto decimal (número o cadena con punto o coma decimal) a
   * centavos enteros con redondeo half-up decimal (no binario).
   * Devuelve null si el valor no es un decimal válido.
   */
  function aCentavos(valor) {
    if (valor === null || valor === undefined || valor === '') { return null; }
    var texto;
    if (typeof valor === 'number') {
      if (!isFinite(valor)) { return null; }
      texto = valor.toFixed(10);
    } else {
      texto = String(valor).trim().replace(/\s/g, '');
      if (texto.indexOf(',') >= 0 && texto.indexOf('.') < 0) { texto = texto.replace(',', '.'); }
    }
    var m = /^([+-]?)(\d+)(?:\.(\d*))?$/.exec(texto);
    if (!m) { return null; }
    var signo = m[1] === '-' ? -1 : 1;
    var entero = m[2];
    var fraccion = m[3] || '';
    var dos = (fraccion + '00').slice(0, 2);
    var tercero = fraccion.length > 2 ? fraccion.charCodeAt(2) - 48 : 0;
    var centavos = Number(entero) * 100 + Number(dos);
    if (tercero >= 5) { centavos += 1; }
    return signo * centavos;
  }

  /** Redondea un monto a 2 decimales con half-up decimal. */
  function redondearMonto(valor) {
    var centavos = aCentavos(valor);
    return centavos === null ? null : centavos / 100;
  }

  function asistentesDe(reporte) {
    if (!reporte) { return 0; }
    var total = 0;
    for (var i = 0; i < SEGMENTOS.length; i += 1) { total += numero(reporte[SEGMENTOS[i]]); }
    return total;
  }

  /** Disponibilidad de un campo: solo un false explícito lo deshabilita. */
  function campoDisponible(disponibilidad, campo) {
    if (!disponibilidad) { return true; }
    if (disponibilidad[campo] === undefined) { return true; }
    return disponibilidad[campo] !== false;
  }

  /* ------------------------------------------------------------------ *
   *  Variación, tendencia y KPI
   * ------------------------------------------------------------------ */

  /**
   * Variación porcentual y tendencia entre dos valores.
   * B > 0 → (A-B)/B*100 a 1 decimal; B=0 y A=0 → 0/'igual'; B=0 y A>0 → null/'nuevo'.
   */
  function calcularVariacion(actual, anterior) {
    var A = numero(actual);
    var B = numero(anterior);
    var delta = A - B;
    var tendencia;
    if (delta > 0) { tendencia = 'sube'; } else if (delta < 0) { tendencia = 'baja'; } else { tendencia = 'igual'; }
    var porcentaje;
    if (B > 0) {
      porcentaje = redondear1(((A - B) / B) * 100);
    } else if (B === 0 && A === 0) {
      porcentaje = 0;
    } else {
      porcentaje = null;
      tendencia = A > 0 ? 'nuevo' : 'baja';
    }
    return { delta: delta === 0 ? 0 : delta, porcentaje: porcentaje, tendencia: tendencia };
  }

  /** KpiValor = {actual, anterior, delta, porcentaje, tendencia, disponible}. */
  function calcularKpi(actual, anterior, disponible) {
    if (disponible === false) {
      return { actual: null, anterior: null, delta: null, porcentaje: null, tendencia: 'igual', disponible: false };
    }
    var A = numero(actual);
    var B = numero(anterior);
    var v = calcularVariacion(A, B);
    return { actual: A, anterior: B, delta: v.delta, porcentaje: v.porcentaje, tendencia: v.tendencia, disponible: true };
  }

  /* ------------------------------------------------------------------ *
   *  Filtros
   * ------------------------------------------------------------------ */

  function mapaDeLideres(filtros) {
    if (filtros && filtros.porLider && typeof filtros.porLider === 'object') { return filtros.porLider; }
    var mapa = {};
    if (filtros && Array.isArray(filtros.lideres)) {
      filtros.lideres.forEach(function (l) { if (l && l.id) { mapa[l.id] = l; } });
    }
    return mapa;
  }

  function coincideCelula(perfil, celula) {
    var nombre = perfil && perfil.nombre_celula ? String(perfil.nombre_celula) : '';
    if (celula === SIN_CELULA) { return nombre === ''; }
    return nombre === celula;
  }

  function textoReporte(r, perfil) {
    var partes = [
      perfil ? perfil.nombre_completo : '',
      perfil ? perfil.nombre_celula : '',
      r.ubicacion, r.observaciones, r.red, r.sector
    ];
    return normalizarTexto(partes.join(' \u0001 '));
  }

  /**
   * Filtra reportes sin mutar la entrada. filtros: {red, sector, celula,
   * lider_id, categoria, tipo, q} y opcionalmente porLider (mapa id→perfil)
   * o lideres (array). No aplica ventana temporal.
   */
  function filtrarReportes(reportes, filtros) {
    var lista = Array.isArray(reportes) ? reportes : [];
    var f = filtros || {};
    var porLider = mapaDeLideres(f);
    var red = f.red ? String(f.red) : '';
    var sector = f.sector ? String(f.sector) : '';
    var celula = f.celula ? String(f.celula) : '';
    var liderId = f.lider_id ? String(f.lider_id) : '';
    var categoria = CATEGORIAS.indexOf(f.categoria) >= 0 ? f.categoria : '';
    var tipo = TIPOS.indexOf(f.tipo) >= 0 ? f.tipo : '';
    var q = normalizarTexto(f.q);
    return lista.filter(function (r) {
      if (!r) { return false; }
      var perfil = porLider[r.lider_id] || null;
      if (red && r.red !== red) { return false; }
      if (sector && r.sector !== sector) { return false; }
      if (liderId && r.lider_id !== liderId) { return false; }
      if (celula && !coincideCelula(perfil, celula)) { return false; }
      if (categoria && r.categoria_celula !== categoria) { return false; }
      if (tipo && r.tipo_celula !== tipo) { return false; }
      if (q && textoReporte(r, perfil).indexOf(q) < 0) { return false; }
      return true;
    });
  }

  function dentroDeVentana(reporte, inicio, fin) {
    var fecha = reporte && reporte.fecha_reunion ? String(reporte.fecha_reunion).slice(0, 10) : '';
    return fecha >= inicio && fecha <= fin;
  }

  /* ------------------------------------------------------------------ *
   *  Métricas agregadas
   * ------------------------------------------------------------------ */

  /** MetricsBucket {celulas, asistentes, visitantes|null, miembros_nuevos|null, ofrenda_centavos|null}. */
  function calcularMetricas(reportes, disponibilidad) {
    var lista = Array.isArray(reportes) ? reportes : [];
    var dispVisitantes = campoDisponible(disponibilidad, 'visitantes');
    var dispMiembros = campoDisponible(disponibilidad, 'miembros_nuevos');
    var dispOfrenda = campoDisponible(disponibilidad, 'ofrenda');
    var asistentes = 0;
    var visitantes = 0;
    var miembros = 0;
    var ofrenda = 0;
    for (var i = 0; i < lista.length; i += 1) {
      var r = lista[i];
      asistentes += asistentesDe(r);
      if (dispVisitantes) { visitantes += numero(r.visitantes); }
      if (dispMiembros) { miembros += numero(r.miembros_nuevos); }
      if (dispOfrenda) { var c = aCentavos(r.ofrenda); ofrenda += c === null ? 0 : c; }
    }
    return {
      celulas: lista.length,
      asistentes: asistentes,
      visitantes: dispVisitantes ? visitantes : null,
      miembros_nuevos: dispMiembros ? miembros : null,
      ofrenda_centavos: dispOfrenda ? ofrenda : null
    };
  }

  /** KpiValor por cada segmento de asistencia (actual vs anterior). */
  function calcularSegmentos(reportesActual, reportesAnterior) {
    var actuales = Array.isArray(reportesActual) ? reportesActual : [];
    var anteriores = Array.isArray(reportesAnterior) ? reportesAnterior : [];
    var salida = {};
    SEGMENTOS.forEach(function (segmento) {
      var a = 0;
      var b = 0;
      actuales.forEach(function (r) { a += numero(r[segmento]); });
      anteriores.forEach(function (r) { b += numero(r[segmento]); });
      salida[segmento] = calcularKpi(a, b, true);
    });
    return salida;
  }

  /* ------------------------------------------------------------------ *
   *  Desgloses
   * ------------------------------------------------------------------ */

  function filaBase(clave, etiqueta, celulas, asistentes, extra, totalAsistentes) {
    var fila = { clave: clave, etiqueta: etiqueta };
    if (extra) { Object.keys(extra).forEach(function (k) { fila[k] = extra[k]; }); }
    fila.celulas = celulas;
    fila.asistentes = asistentes;
    fila.promedio = celulas > 0 ? redondear2(asistentes / celulas) : 0;
    fila.participacion_pct = totalAsistentes > 0 ? redondear1((asistentes / totalAsistentes) * 100) : 0;
    return fila;
  }

  function metricasV3(reportes, disponibilidad) {
    var m = calcularMetricas(reportes, disponibilidad);
    return { visitantes: m.visitantes, miembros_nuevos: m.miembros_nuevos, ofrenda_centavos: m.ofrenda_centavos };
  }

  /**
   * Agrupa reportes para los desgloses del informe.
   * campo: 'lider' | 'celula' | 'categoria' | 'tipo' (también acepta los
   * nombres de columna lider_id, nombre_celula, categoria_celula, tipo_celula).
   * opciones: {porLider, disponibilidad, totalAsistentes, incluirVacios}
   */
  function agruparPor(reportes, campo, opciones) {
    var lista = Array.isArray(reportes) ? reportes : [];
    var op = opciones || {};
    var porLider = mapaDeLideres(op);
    var disponibilidad = op.disponibilidad || null;
    var totalAsistentes = typeof op.totalAsistentes === 'number' ? op.totalAsistentes : lista.reduce(function (s, r) { return s + asistentesDe(r); }, 0);
    var incluirVacios = op.incluirVacios !== false;
    var claveCampo = String(campo || '');

    if (claveCampo === 'lider' || claveCampo === 'lider_id') {
      var gruposLider = {};
      lista.forEach(function (r) {
        var id = r.lider_id;
        if (!gruposLider[id]) { gruposLider[id] = []; }
        gruposLider[id].push(r);
      });
      var filasLider = Object.keys(gruposLider).map(function (id) {
        var perfil = porLider[id] || null;
        var reportesLider = gruposLider[id];
        var asistentes = reportesLider.reduce(function (s, r) { return s + asistentesDe(r); }, 0);
        var v3 = metricasV3(reportesLider, disponibilidad);
        var red = perfil && perfil.red !== undefined && perfil.red !== null ? perfil.red : (reportesLider[0].red !== undefined ? reportesLider[0].red : null);
        var sector = perfil && perfil.sector !== undefined && perfil.sector !== null ? perfil.sector : (reportesLider[0].sector !== undefined ? reportesLider[0].sector : null);
        return filaBase(id, perfil && perfil.nombre_completo ? perfil.nombre_completo : 'Líder no encontrado', reportesLider.length, asistentes, {
          nombre_celula: perfil && perfil.nombre_celula ? perfil.nombre_celula : null,
          red: red === undefined ? null : red,
          sector: sector === undefined ? null : sector,
          visitantes: v3.visitantes,
          miembros_nuevos: v3.miembros_nuevos,
          ofrenda_centavos: v3.ofrenda_centavos
        }, totalAsistentes);
      });
      filasLider.sort(function (x, y) {
        if (y.asistentes !== x.asistentes) { return y.asistentes - x.asistentes; }
        return String(x.etiqueta).localeCompare(String(y.etiqueta), 'es');
      });
      return filasLider;
    }

    if (claveCampo === 'celula' || claveCampo === 'nombre_celula') {
      var gruposCelula = {};
      lista.forEach(function (r) {
        var perfil = porLider[r.lider_id] || null;
        var nombre = perfil && perfil.nombre_celula ? String(perfil.nombre_celula) : '';
        var clave = nombre === '' ? SIN_CELULA : nombre;
        if (!gruposCelula[clave]) { gruposCelula[clave] = { reportes: [], lideres: {} }; }
        gruposCelula[clave].reportes.push(r);
        gruposCelula[clave].lideres[r.lider_id] = true;
      });
      var filasCelula = Object.keys(gruposCelula).map(function (clave) {
        var g = gruposCelula[clave];
        var asistentes = g.reportes.reduce(function (s, r) { return s + asistentesDe(r); }, 0);
        return filaBase(clave, clave === SIN_CELULA ? 'Sin célula' : clave, g.reportes.length, asistentes, {
          lideres: Object.keys(g.lideres).length
        }, totalAsistentes);
      });
      filasCelula.sort(function (x, y) {
        if (y.asistentes !== x.asistentes) { return y.asistentes - x.asistentes; }
        if (x.clave === SIN_CELULA) { return 1; }
        if (y.clave === SIN_CELULA) { return -1; }
        return String(x.etiqueta).localeCompare(String(y.etiqueta), 'es');
      });
      return filasCelula;
    }

    // Categorías o tipos: siempre en el orden del enum, con ceros si no hay datos.
    var esCategoria = claveCampo === 'categoria' || claveCampo === 'categoria_celula';
    var esTipo = claveCampo === 'tipo' || claveCampo === 'tipo_celula';
    if (esCategoria || esTipo) {
      var universo = esCategoria ? CATEGORIAS : TIPOS;
      var campoReal = esCategoria ? 'categoria_celula' : 'tipo_celula';
      var gruposEnum = {};
      lista.forEach(function (r) {
        var k = r[campoReal];
        if (!gruposEnum[k]) { gruposEnum[k] = []; }
        gruposEnum[k].push(r);
      });
      var filas = universo.map(function (clave) {
        var rs = gruposEnum[clave] || [];
        var asistentes = rs.reduce(function (s, r) { return s + asistentesDe(r); }, 0);
        return filaBase(clave, clave, rs.length, asistentes, null, totalAsistentes);
      });
      if (incluirVacios) { return filas; }
      return filas.filter(function (f) { return f.celulas > 0; });
    }
    return [];
  }

  /* ------------------------------------------------------------------ *
   *  Serie temporal
   * ------------------------------------------------------------------ */

  function bucketVacio(disponibilidad) {
    return {
      celulas: 0,
      asistentes: 0,
      visitantes: campoDisponible(disponibilidad, 'visitantes') ? 0 : null,
      miembros_nuevos: campoDisponible(disponibilidad, 'miembros_nuevos') ? 0 : null,
      ofrenda_centavos: campoDisponible(disponibilidad, 'ofrenda') ? 0 : null
    };
  }

  function acumularEnBucket(bucket, r, disponibilidad) {
    bucket.celulas += 1;
    bucket.asistentes += asistentesDe(r);
    if (campoDisponible(disponibilidad, 'visitantes')) { bucket.visitantes += numero(r.visitantes); }
    if (campoDisponible(disponibilidad, 'miembros_nuevos')) { bucket.miembros_nuevos += numero(r.miembros_nuevos); }
    if (campoDisponible(disponibilidad, 'ofrenda')) { var c = aCentavos(r.ofrenda); bucket.ofrenda_centavos += c === null ? 0 : c; }
  }

  function indiceDeBucket(buckets, fecha) {
    for (var i = 0; i < buckets.length; i += 1) {
      if (fecha >= buckets[i].inicio && fecha <= buckets[i].fin) { return i; }
    }
    return -1;
  }

  function construirLadoSerie(reportes, rango, granularidad, disponibilidad) {
    var buckets = Fechas.generarBuckets(rango, granularidad);
    var acumulados = buckets.map(function () { return bucketVacio(disponibilidad); });
    (Array.isArray(reportes) ? reportes : []).forEach(function (r) {
      var fecha = r && r.fecha_reunion ? String(r.fecha_reunion).slice(0, 10) : '';
      if (!fecha) { return; }
      var idx = indiceDeBucket(buckets, fecha);
      if (idx >= 0) { acumularEnBucket(acumulados[idx], r, disponibilidad); }
    });
    return { buckets: buckets, acumulados: acumulados };
  }

  /**
   * Serie temporal del período y del anterior, emparejada por índice.
   * @returns {{granularidad:string, puntos:Array<{inicio,fin,etiqueta,actual,anterior}>}}
   */
  function construirSerieTemporal(reportesActual, reportesAnterior, periodo, disponibilidad) {
    var p = periodo || {};
    var granularidad = Fechas.granularidadParaDuracion(p.duracion_dias);
    var actual = construirLadoSerie(reportesActual, { inicio: p.inicio, fin: p.fin }, granularidad, disponibilidad);
    var rangoAnterior = p.anterior && p.anterior.inicio && p.anterior.fin ? p.anterior : Fechas.periodoAnterior({ inicio: p.inicio, fin: p.fin });
    var anterior = construirLadoSerie(reportesAnterior, { inicio: rangoAnterior.inicio, fin: rangoAnterior.fin }, granularidad, disponibilidad);
    var puntos = actual.buckets.map(function (bucket, i) {
      return {
        inicio: bucket.inicio,
        fin: bucket.fin,
        etiqueta: bucket.etiqueta,
        actual: actual.acumulados[i],
        anterior: i < anterior.acumulados.length ? anterior.acumulados[i] : null
      };
    });
    return { granularidad: granularidad, puntos: puntos };
  }

  /* ------------------------------------------------------------------ *
   *  Inactividad (ventana fija de 30 días terminando en `fin`)
   * ------------------------------------------------------------------ */

  /**
   * Líderes activos (rol lider_celula, aprobado, no suspendido, antigüedad
   * > dias) sin reportes en [fin-(dias-1), fin]. Devuelve el listado de alertas.
   * opciones: {fin, dias=30, alcance:{red, sector, celula, lider_id}}
   */
  function calcularInactivos(lideres, reportes, opciones) {
    var op = opciones || {};
    var fin = op.fin;
    var dias = Number(op.dias) > 0 ? Number(op.dias) : DIAS_INACTIVIDAD;
    var alcance = op.alcance || {};
    if (!Fechas || !Fechas.esFechaISO(fin)) { return []; }
    var inicioVentana = Fechas.sumarDias(fin, -(dias - 1));
    var listaReportes = Array.isArray(reportes) ? reportes : [];
    var ultimos = {};
    var conReporteEnVentana = {};
    listaReportes.forEach(function (r) {
      if (!r || !r.lider_id) { return; }
      var fecha = r.fecha_reunion ? String(r.fecha_reunion).slice(0, 10) : '';
      if (!Fechas.esFechaISO(fecha)) { return; }
      if (fecha > fin) { return; }
      if (!ultimos[r.lider_id] || fecha > ultimos[r.lider_id]) { ultimos[r.lider_id] = fecha; }
      if (fecha >= inicioVentana && fecha <= fin) { conReporteEnVentana[r.lider_id] = true; }
    });

    var filas = [];
    (Array.isArray(lideres) ? lideres : []).forEach(function (perfil) {
      if (!perfil) { return; }
      if (perfil.rol !== 'lider_celula') { return; }
      if (perfil.aprobado !== true) { return; }
      if (perfil.suspendido_en !== null && perfil.suspendido_en !== undefined) { return; }
      // Un líder recién creado (antigüedad < dias) no se considera inactivo.
      if (perfil.created_at) {
        var alta = String(perfil.created_at).slice(0, 10);
        if (Fechas.esFechaISO(alta) && Fechas.diferenciaDias(fin, alta) < dias) { return; }
      }
      if (alcance.red && perfil.red !== alcance.red) { return; }
      if (alcance.sector && perfil.sector !== alcance.sector) { return; }
      if (alcance.lider_id && perfil.id !== alcance.lider_id) { return; }
      if (alcance.celula && !coincideCelula(perfil, alcance.celula)) { return; }
      if (conReporteEnVentana[perfil.id]) { return; }
      var ultimo = ultimos[perfil.id] || null;
      filas.push({
        id: perfil.id,
        nombre_completo: perfil.nombre_completo || '',
        nombre_celula: perfil.nombre_celula || null,
        telefono: perfil.telefono || null,
        red: perfil.red || null,
        sector: perfil.sector || null,
        ultimo_reporte: ultimo,
        dias_sin_reporte: ultimo ? Fechas.diferenciaDias(fin, ultimo) : null
      });
    });
    filas.sort(function (a, b) {
      if (a.dias_sin_reporte === null && b.dias_sin_reporte !== null) { return -1; }
      if (b.dias_sin_reporte === null && a.dias_sin_reporte !== null) { return 1; }
      if (a.dias_sin_reporte !== b.dias_sin_reporte) { return (b.dias_sin_reporte || 0) - (a.dias_sin_reporte || 0); }
      return String(a.nombre_completo).localeCompare(String(b.nombre_completo), 'es');
    });
    return filas;
  }

  /* ------------------------------------------------------------------ *
   *  Detalle
   * ------------------------------------------------------------------ */

  function compararDetalle(a, b) {
    // fecha_reunion desc, created_at desc, id desc
    if (a.fecha_reunion !== b.fecha_reunion) { return a.fecha_reunion < b.fecha_reunion ? 1 : -1; }
    var ca = String(a.created_at || '');
    var cb = String(b.created_at || '');
    if (ca !== cb) { return ca < cb ? 1 : -1; }
    var ia = Number(a.id);
    var ib = Number(b.id);
    if (isFinite(ia) && isFinite(ib) && ia !== ib) { return ib - ia; }
    return 0;
  }

  function construirDetalle(reportes, porLider, disponibilidad) {
    var dispV = campoDisponible(disponibilidad, 'visitantes');
    var dispM = campoDisponible(disponibilidad, 'miembros_nuevos');
    var dispO = campoDisponible(disponibilidad, 'ofrenda');
    var dispRS = campoDisponible(disponibilidad, 'red_sector');
    return (Array.isArray(reportes) ? reportes : []).map(function (r) {
      var perfil = porLider[r.lider_id] || null;
      var centavos = dispO ? aCentavos(r.ofrenda) : null;
      return {
        id: r.id,
        fecha_reunion: r.fecha_reunion,
        lider_id: r.lider_id,
        lider_nombre: perfil && perfil.nombre_completo ? perfil.nombre_completo : 'Líder no encontrado',
        nombre_celula: perfil && perfil.nombre_celula ? perfil.nombre_celula : null,
        red: dispRS ? (r.red !== undefined ? r.red : (perfil ? perfil.red : null)) : null,
        sector: dispRS ? (r.sector !== undefined ? r.sector : (perfil ? perfil.sector : null)) : null,
        ubicacion: r.ubicacion !== undefined ? r.ubicacion : null,
        categoria_celula: r.categoria_celula,
        tipo_celula: r.tipo_celula,
        hombres: numero(r.hombres),
        mujeres: numero(r.mujeres),
        jovenes: numero(r.jovenes),
        jovencitas: numero(r.jovencitas),
        ninos: numero(r.ninos),
        total_asistentes: asistentesDe(r),
        visitantes: dispV && r.visitantes !== undefined && r.visitantes !== null ? numero(r.visitantes) : null,
        miembros_nuevos: dispM && r.miembros_nuevos !== undefined && r.miembros_nuevos !== null ? numero(r.miembros_nuevos) : null,
        ofrenda: centavos === null ? null : centavos / 100,
        observaciones: r.observaciones !== undefined ? r.observaciones : null,
        created_at: r.created_at || null
      };
    }).sort(compararDetalle);
  }

  /* ------------------------------------------------------------------ *
   *  Informe completo
   * ------------------------------------------------------------------ */

  function normalizarFiltros(filtros, disponibilidad) {
    var f = filtros || {};
    var rs = Boolean(disponibilidad.red_sector);
    return {
      red: rs && f.red ? String(f.red) : null,
      sector: rs && f.sector ? String(f.sector) : null,
      celula: f.celula ? String(f.celula) : null,
      lider_id: f.lider_id ? String(f.lider_id) : null,
      categoria: CATEGORIAS.indexOf(f.categoria) >= 0 ? f.categoria : null,
      tipo: TIPOS.indexOf(f.tipo) >= 0 ? f.tipo : null,
      q: f.q !== undefined && f.q !== null && String(f.q).trim() !== '' ? String(f.q).trim() : null
    };
  }

  function kpiPromedio(actuales, anteriores) {
    var m = calcularMetricas(actuales, null);
    var n = calcularMetricas(anteriores, null);
    var aRaw = m.celulas > 0 ? m.asistentes / m.celulas : 0;
    var bRaw = n.celulas > 0 ? n.asistentes / n.celulas : 0;
    var v = calcularVariacion(aRaw, bRaw);
    return {
      actual: redondear2(aRaw),
      anterior: redondear2(bRaw),
      delta: redondear2(aRaw - bRaw),
      porcentaje: v.porcentaje,
      tendencia: v.tendencia,
      disponible: true
    };
  }

  function lideresDistintos(reportes) {
    var vistos = {};
    var n = 0;
    (Array.isArray(reportes) ? reportes : []).forEach(function (r) {
      if (r && r.lider_id && !vistos[r.lider_id]) { vistos[r.lider_id] = true; n += 1; }
    });
    return n;
  }

  /**
   * Construye el modelo `informe` completo del contrato.
   * @param {{reportes:Array, lideres:Array, filtros:Object, periodo:Object, disponibilidad:Object, moneda?:string, modo?:string, ahora?:Date|string}} entrada
   */
  function construirInforme(entrada) {
    var e = entrada || {};
    var reportes = Array.isArray(e.reportes) ? e.reportes : [];
    var lideres = Array.isArray(e.lideres) ? e.lideres : [];
    var dispEntrada = e.disponibilidad || {};
    var disponibilidad = {
      visitantes: dispEntrada.visitantes === true,
      miembros_nuevos: dispEntrada.miembros_nuevos === true,
      ofrenda: dispEntrada.ofrenda === true,
      red_sector: dispEntrada.red_sector === true
    };
    var periodo = e.periodo;
    if (!periodo || !periodo.inicio || !periodo.fin) {
      periodo = Fechas.resolverPeriodo(periodo || {});
    }
    if (!periodo.anterior || !periodo.anterior.inicio || !periodo.anterior.fin) {
      var ant = Fechas.periodoAnterior({ inicio: periodo.inicio, fin: periodo.fin });
      periodo = {
        tipo: periodo.tipo || 'personalizado',
        inicio: periodo.inicio,
        fin: periodo.fin,
        duracion_dias: periodo.duracion_dias || Fechas.diferenciaDias(periodo.fin, periodo.inicio) + 1,
        anterior: { inicio: ant.inicio, fin: ant.fin },
        etiqueta: periodo.etiqueta || Fechas.etiquetaPeriodo(periodo)
      };
    }
    var filtros = normalizarFiltros(e.filtros, disponibilidad);
    var porLider = {};
    lideres.forEach(function (l) { if (l && l.id) { porLider[l.id] = l; } });

    var filtrados = filtrarReportes(reportes, {
      red: filtros.red, sector: filtros.sector, celula: filtros.celula, lider_id: filtros.lider_id,
      categoria: filtros.categoria, tipo: filtros.tipo, q: filtros.q, porLider: porLider
    });
    var actuales = filtrados.filter(function (r) { return dentroDeVentana(r, periodo.inicio, periodo.fin); });
    var anteriores = filtrados.filter(function (r) { return dentroDeVentana(r, periodo.anterior.inicio, periodo.anterior.fin); });

    var mA = calcularMetricas(actuales, disponibilidad);
    var mAn = calcularMetricas(anteriores, disponibilidad);

    var alcanceInactivos = { red: filtros.red, sector: filtros.sector, celula: filtros.celula, lider_id: filtros.lider_id };
    var inactivosActual = calcularInactivos(lideres, reportes, { fin: periodo.fin, dias: DIAS_INACTIVIDAD, alcance: alcanceInactivos });
    var inactivosAnterior = calcularInactivos(lideres, reportes, { fin: periodo.anterior.fin, dias: DIAS_INACTIVIDAD, alcance: alcanceInactivos });

    var kpis = {
      celulas: calcularKpi(mA.celulas, mAn.celulas, true),
      asistentes: calcularKpi(mA.asistentes, mAn.asistentes, true),
      promedio_asistentes: kpiPromedio(actuales, anteriores),
      visitantes: calcularKpi(mA.visitantes, mAn.visitantes, disponibilidad.visitantes),
      miembros_nuevos: calcularKpi(mA.miembros_nuevos, mAn.miembros_nuevos, disponibilidad.miembros_nuevos),
      ofrenda: calcularKpi(mA.ofrenda_centavos, mAn.ofrenda_centavos, disponibilidad.ofrenda),
      lideres_activos: calcularKpi(lideresDistintos(actuales), lideresDistintos(anteriores), true),
      lideres_inactivos: calcularKpi(inactivosActual.length, inactivosAnterior.length, true)
    };

    var totalAsistentes = mA.asistentes;
    var opcionesAgrupacion = { porLider: porLider, disponibilidad: disponibilidad, totalAsistentes: totalAsistentes };

    var ahora = e.ahora instanceof Date ? e.ahora : (e.ahora ? new Date(e.ahora) : new Date());
    var generadoEn = isNaN(ahora.getTime()) ? new Date().toISOString() : ahora.toISOString();

    return {
      generado_en: generadoEn,
      modo: e.modo === 'seguro' ? 'seguro' : 'compatibilidad',
      moneda: e.moneda ? String(e.moneda) : 'Bs',
      disponible: disponibilidad,
      periodo: {
        tipo: periodo.tipo || 'personalizado',
        inicio: periodo.inicio,
        fin: periodo.fin,
        duracion_dias: periodo.duracion_dias || Fechas.diferenciaDias(periodo.fin, periodo.inicio) + 1,
        etiqueta: periodo.etiqueta || Fechas.etiquetaPeriodo(periodo),
        anterior: { inicio: periodo.anterior.inicio, fin: periodo.anterior.fin }
      },
      filtros: filtros,
      kpis: kpis,
      segmentos: calcularSegmentos(actuales, anteriores),
      series: construirSerieTemporal(actuales, anteriores, periodo, disponibilidad),
      desgloses: {
        por_lider: agruparPor(actuales, 'lider', opcionesAgrupacion),
        por_celula: agruparPor(actuales, 'celula', opcionesAgrupacion),
        por_categoria: agruparPor(actuales, 'categoria', opcionesAgrupacion),
        por_tipo: agruparPor(actuales, 'tipo', opcionesAgrupacion)
      },
      alertas: {
        dias_ventana: DIAS_INACTIVIDAD,
        lideres_inactivos: inactivosActual
      },
      detalle: construirDetalle(actuales, porLider, disponibilidad),
      total_registros: actuales.length
    };
  }

  return {
    CATEGORIAS: CATEGORIAS,
    TIPOS: TIPOS,
    SEGMENTOS: SEGMENTOS,
    SIN_CELULA: SIN_CELULA,
    DIAS_INACTIVIDAD: DIAS_INACTIVIDAD,
    TEXTO_NO_DISPONIBLE: TEXTO_NO_DISPONIBLE,
    normalizarTexto: normalizarTexto,
    filtrarReportes: filtrarReportes,
    calcularMetricas: calcularMetricas,
    calcularKpi: calcularKpi,
    calcularVariacion: calcularVariacion,
    calcularSegmentos: calcularSegmentos,
    agruparPor: agruparPor,
    construirSerieTemporal: construirSerieTemporal,
    calcularInactivos: calcularInactivos,
    redondearMonto: redondearMonto,
    aCentavos: aCentavos,
    asistentesDe: asistentesDe,
    construirInforme: construirInforme
  };
});
