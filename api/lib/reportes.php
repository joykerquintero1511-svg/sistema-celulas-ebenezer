<?php
/**
 * api/lib/reportes.php — Reportes de célula: alta del líder, historial y listado admin.
 * ----------------------------------------------------------------------------
 * Los reportes son append-only desde la API (sin editar ni borrar). `red` y
 * `sector` se copian del perfil del líder en el momento del alta; nunca se
 * aceptan del cliente. El duplicado (lider_id, fecha_reunion) lo garantiza el
 * índice único: se captura el error 1062.
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

const EB_CATEGORIAS = ['Adultos', 'Jóvenes', 'Niños'];
const EB_TIPOS = ['Oración', 'Crecimiento', 'Discipulado'];

/**
 * Valida el cuerpo de reporte_crear. Devuelve [$datos, $campos].
 * Los mensajes por campo son los mismos que muestra js/lider.js.
 */
function validar_reporte(array $d): array
{
    $datos = [];
    $campos = [];
    $hoy = hoy_caracas();

    $fecha = is_scalar($d['fecha_reunion'] ?? null) ? trim((string) $d['fecha_reunion']) : '';
    if ($fecha === '') {
        $campos['fecha_reunion'] = 'Selecciona la fecha de la reunión.';
    } elseif (!fecha_iso_valida($fecha)) {
        $campos['fecha_reunion'] = 'Selecciona una fecha válida.';
    } elseif ($fecha > $hoy) {
        $campos['fecha_reunion'] = 'La fecha no puede ser futura.';
    } elseif ($fecha < '2020-01-01') {
        $campos['fecha_reunion'] = 'La fecha no puede ser anterior al 01/01/2020.';
    }
    $datos['fecha_reunion'] = $fecha;

    $categoria = is_scalar($d['categoria_celula'] ?? null) ? (string) $d['categoria_celula'] : '';
    if (!in_array($categoria, EB_CATEGORIAS, true)) {
        $campos['categoria_celula'] = 'Selecciona la categoría de la célula.';
    }
    $datos['categoria_celula'] = $categoria;

    $tipo = is_scalar($d['tipo_celula'] ?? null) ? (string) $d['tipo_celula'] : '';
    if (!in_array($tipo, EB_TIPOS, true)) {
        $campos['tipo_celula'] = 'Selecciona el tipo de célula.';
    }
    $datos['tipo_celula'] = $tipo;

    $ubicacion = is_scalar($d['ubicacion'] ?? null) ? trim((string) $d['ubicacion']) : '';
    if ($ubicacion === '') {
        $campos['ubicacion'] = 'Indica la ubicación de la célula.';
    } elseif (mb_strlen($ubicacion, 'UTF-8') > 200) {
        $campos['ubicacion'] = 'La ubicación no puede superar los 200 caracteres.';
    }
    $datos['ubicacion'] = $ubicacion;

    $observaciones = is_scalar($d['observaciones'] ?? null) ? trim((string) $d['observaciones']) : '';
    if (mb_strlen($observaciones, 'UTF-8') > 1000) {
        $campos['observaciones'] = 'Las observaciones no pueden superar los 1000 caracteres.';
    }
    $datos['observaciones'] = $observaciones === '' ? null : $observaciones;

    $suma = 0;
    foreach (['hombres', 'mujeres', 'jovenes', 'jovencitas', 'ninos'] as $segmento) {
        $valor = a_entero($d[$segmento] ?? null, 0);
        if ($valor === null) {
            $valor = 0;
        }
        if ($valor < 0 || $valor > 10000) {
            $campos[$segmento] = 'Ingresa un número entero entre 0 y 10000.';
        }
        $suma += $valor;
        $datos[$segmento] = $valor;
    }
    if ($suma < 1) {
        $campos['asistencia'] = 'Registra al menos 1 asistente en la célula.';
    }

    foreach (['visitantes', 'miembros_nuevos'] as $campo) {
        $valor = a_entero($d[$campo] ?? null, null);
        if ($valor !== null && ($valor < 0 || $valor > 100000)) {
            $campos[$campo] = 'Ingresa un número entero entre 0 y 100000 o deja el campo vacío.';
        }
        $datos[$campo] = $valor;
    }

    $errorOfrenda = null;
    $ofrenda = ofrenda_a_decimal($d['ofrenda'] ?? null, $errorOfrenda);
    if ($errorOfrenda !== null) {
        $campos['ofrenda'] = 'Ingresa un monto entre 0 y 999.999.999,99 con hasta 2 decimales, o deja el campo vacío.';
    }
    $datos['ofrenda'] = $ofrenda;

    return [$datos, $campos];
}

/**
 * Inserta un reporte para el líder indicado con la instantánea red/sector de su perfil.
 * Devuelve el id nuevo. Captura el duplicado (1062) como REPORTE_DUPLICADO.
 */
function reporte_insertar(PDO $pdo, array $perfil, array $datos): int
{
    $stmt = $pdo->prepare(
        'INSERT INTO reportes_celulas (lider_id, fecha_reunion, categoria_celula, tipo_celula, ubicacion,
            hombres, mujeres, jovenes, jovencitas, ninos, observaciones, visitantes, miembros_nuevos, ofrenda,
            red, sector, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    try {
        $stmt->execute([
            $perfil['id'],
            $datos['fecha_reunion'],
            $datos['categoria_celula'],
            $datos['tipo_celula'],
            $datos['ubicacion'],
            $datos['hombres'],
            $datos['mujeres'],
            $datos['jovenes'],
            $datos['jovencitas'],
            $datos['ninos'],
            $datos['observaciones'],
            $datos['visitantes'],
            $datos['miembros_nuevos'],
            $datos['ofrenda'],
            $perfil['red'],
            $perfil['sector'],
            db_ahora(),
        ]);
    } catch (PDOException $e) {
        if (db_es_duplicado($e)) {
            api_error('REPORTE_DUPLICADO');
        }
        throw $e;
    }
    return (int) $pdo->lastInsertId();
}

/**
 * Historial de reportes de un líder, con búsqueda literal (sin comodines) en
 * ubicación, observaciones, categoría, tipo, fecha ISO y fecha DD/MM/YYYY.
 */
function buscar_reportes_lider(string $liderId, int $limite, string $busqueda): array
{
    $pdo = db();
    $limite = max(1, min(100, $limite));
    $sql = 'SELECT * FROM reportes_celulas WHERE lider_id = :lider';
    $params = [':lider' => $liderId];
    if ($busqueda !== '') {
        $sql .= ' AND (LOCATE(:q_ubic, ubicacion) > 0'
            . ' OR LOCATE(:q_obs, observaciones) > 0'
            . ' OR LOCATE(:q_cat, categoria_celula) > 0'
            . ' OR LOCATE(:q_tipo, tipo_celula) > 0'
            . ' OR LOCATE(:q_fecha, DATE_FORMAT(fecha_reunion, "%Y-%m-%d")) > 0';
        $params[':q_ubic'] = $busqueda;
        $params[':q_obs'] = $busqueda;
        $params[':q_cat'] = $busqueda;
        $params[':q_tipo'] = $busqueda;
        $params[':q_fecha'] = $busqueda;
        if (preg_match('/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/', $busqueda, $m)
            && checkdate((int) $m[2], (int) $m[1], (int) $m[3])
        ) {
            $sql .= ' OR fecha_reunion = :fecha_iso';
            $params[':fecha_iso'] = sprintf('%04d-%02d-%02d', (int) $m[3], (int) $m[2], (int) $m[1]);
        }
        $sql .= ')';
    }
    $sql .= ' ORDER BY fecha_reunion DESC, created_at DESC, id DESC LIMIT ' . $limite;
    $stmt = $pdo->prepare($sql);
    $stmt->execute($params);
    return $stmt->fetchAll();
}

/** POST reporte_crear — alta de reporte por el líder autenticado (slot líder). */
function accion_reporte_crear(): array
{
    csrf_exigir();
    $perfil = sesion_slot('lider');
    if (!$perfil) {
        api_error('SESION_INVALIDA');
    }
    if ((int) $perfil['aprobado'] !== 1 || $perfil['suspendido_en'] !== null) {
        api_error('CUENTA_NO_ACTIVA');
    }
    $d = leer_json();
    [$datos, $campos] = validar_reporte($d);
    if ($campos !== []) {
        api_error('VALIDACION', ['campos' => $campos]);
    }
    $id = reporte_insertar(db(), $perfil, $datos);
    return ['ok' => true, 'id' => $id];
}

/** GET mis_reportes[?limite=&busqueda=] — historial del líder autenticado. */
function accion_mis_reportes(): array
{
    $perfil = sesion_slot('lider');
    if (!$perfil) {
        api_error('SESION_INVALIDA');
    }
    $limite = isset($_GET['limite']) ? (int) $_GET['limite'] : 20;
    if ($limite === 0) {
        $limite = 20;
    }
    $limite = max(1, min(100, $limite));
    $busqueda = isset($_GET['busqueda']) && is_string($_GET['busqueda'])
        ? mb_substr(trim($_GET['busqueda']), 0, 100, 'UTF-8')
        : '';
    $filas = buscar_reportes_lider((string) $perfil['id'], $limite, $busqueda);
    return ['ok' => true, 'reportes' => array_map('reporte_publico', $filas)];
}

/** GET reportes — todos los reportes para el panel y el motor de informe (slot admin). */
function accion_reportes(): array
{
    $perfil = sesion_slot('admin');
    if (!$perfil) {
        api_error('NO_AUTORIZADO', [], 403);
    }
    $filas = db()->query('SELECT * FROM reportes_celulas ORDER BY fecha_reunion DESC, created_at DESC, id DESC')->fetchAll();
    return ['ok' => true, 'reportes' => array_map('reporte_publico', $filas)];
}
