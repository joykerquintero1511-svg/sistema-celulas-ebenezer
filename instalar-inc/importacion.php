<?php
/**
 * instalar-inc/importacion.php — Paso 4: importación opcional (Supabase REST o JSON).
 * ----------------------------------------------------------------------------
 * - REST: solo lectura, https y host *.supabase.co (anti-SSRF), paginación de
 *   500 en 500, máximo 50 páginas por tabla, timeout 20 s, sin redirecciones.
 * - JSON: archivo con forma {perfiles:[...], reportes_celulas:[...]} (<= 5 MB).
 * - Inserción transaccional: UUID de perfiles preservados, ids de reportes
 *   nuevos, duplicados/conflictos/inválidos omitidos y contados. El resumen
 *   solo contiene contadores (nunca teléfonos, correos ni nombres).
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

const INST_REST_POR_PAGINA = 500;
const INST_REST_MAX_PAGINAS = 50;
const INST_REST_TIMEOUT = 20;
const INST_JSON_MAX_BYTES = 5242880;

/** URL base de Supabase válida: https://<proyecto>.supabase.co sin ruta, puerto ni parámetros. */
function validar_url_supabase(string $url): bool
{
    $url = trim($url);
    if ($url === '' || strlen($url) > 255) {
        return false;
    }
    $partes = parse_url($url);
    if (!is_array($partes)) {
        return false;
    }
    if (($partes['scheme'] ?? '') !== 'https') {
        return false;
    }
    if (isset($partes['user']) || isset($partes['pass']) || isset($partes['port']) || isset($partes['query']) || isset($partes['fragment'])) {
        return false;
    }
    $ruta = $partes['path'] ?? '';
    if ($ruta !== '' && $ruta !== '/') {
        return false;
    }
    $host = strtolower((string) ($partes['host'] ?? ''));
    return (bool) preg_match('/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.supabase\.co$/', $host);
}

/**
 * Base HTTP efectiva para la lectura REST.
 * En el servidor de pruebas local (PHP_SAPI === 'cli-server') y solo si existe
 * la variable de entorno EBENEZER_IMPORT_TEST_URL apuntando a 127.0.0.1, se
 * redirige la lectura al mock local. En producción (Apache/LiteSpeed/PHP-FPM)
 * esta rama nunca se ejecuta: siempre se usa la URL validada de Supabase.
 */
function importacion_base_http(string $url): string
{
    $base = rtrim($url, '/');
    if (PHP_SAPI === 'cli-server') {
        $test = getenv('EBENEZER_IMPORT_TEST_URL');
        if (is_string($test) && preg_match('#^http://127\.0\.0\.1:\d{1,5}$#', $test)) {
            return $test;
        }
    }
    return $base;
}

/**
 * GET JSON con cabeceras apikey/Authorization. Devuelve ['status'=>int, 'body'=>string, 'error'=>?string].
 * Usa cURL si está disponible; si no, file_get_contents con contexto HTTP.
 * Nunca sigue redirecciones.
 */
function inst_http_get(string $url, string $anon): array
{
    $cabeceras = [
        'apikey: ' . $anon,
        'Authorization: Bearer ' . $anon,
        'Accept: application/json',
    ];
    if (function_exists('curl_init')) {
        $ch = curl_init($url);
        $opciones = [
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_FOLLOWLOCATION => false,
            CURLOPT_MAXREDIRS => 0,
            CURLOPT_CONNECTTIMEOUT => 10,
            CURLOPT_TIMEOUT => INST_REST_TIMEOUT,
            CURLOPT_SSL_VERIFYPEER => true,
            CURLOPT_SSL_VERIFYHOST => 2,
            CURLOPT_HTTPHEADER => $cabeceras,
            CURLOPT_USERAGENT => 'RedEbenezer-Instalador/' . EB_VERSION,
        ];
        if (defined('CURLOPT_PROTOCOLS') && defined('CURLPROTO_HTTPS') && defined('CURLPROTO_HTTP')) {
            $opciones[CURLOPT_PROTOCOLS] = CURLPROTO_HTTPS | CURLPROTO_HTTP;
        }
        curl_setopt_array($ch, $opciones);
        $cuerpo = curl_exec($ch);
        $estado = (int) curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
        $errno = curl_errno($ch);
        curl_close($ch);
        if (!is_string($cuerpo) || $errno !== 0) {
            return ['status' => 0, 'body' => '', 'error' => 'red'];
        }
        return ['status' => $estado, 'body' => $cuerpo, 'error' => null];
    }
    $contexto = stream_context_create([
        'http' => [
            'method' => 'GET',
            'header' => implode("\r\n", $cabeceras),
            'timeout' => INST_REST_TIMEOUT,
            'ignore_errors' => true,
            'follow_location' => 0,
            'max_redirects' => 1,
            'protocol_version' => 1.1,
        ],
        'ssl' => ['verify_peer' => true, 'verify_peer_name' => true],
    ]);
    $cuerpo = @file_get_contents($url, false, $contexto);
    $estado = 0;
    if (isset($http_response_header[0]) && preg_match('#^HTTP/\S+\s+(\d{3})#', $http_response_header[0], $m)) {
        $estado = (int) $m[1];
    }
    if ($cuerpo === false) {
        return ['status' => $estado, 'body' => '', 'error' => 'red'];
    }
    return ['status' => $estado, 'body' => $cuerpo, 'error' => null];
}

/**
 * Lee `perfiles` y `reportes_celulas` de la API REST de Supabase (solo lectura),
 * paginando de 500 en 500. Devuelve ['perfiles'=>[], 'reportes_celulas'=>[], 'avisos'=>[]].
 */
function leer_supabase_rest(string $url, string $anon): array
{
    if (!validar_url_supabase($url)) {
        throw new InstaladorError('La URL de Supabase no es válida. Debe tener la forma https://<proyecto>.supabase.co, sin rutas, puertos ni parámetros.');
    }
    $anon = trim($anon);
    if ($anon === '' || strlen($anon) > 4096) {
        throw new InstaladorError('Falta la clave anon (publicable) del proyecto Supabase.');
    }
    $base = importacion_base_http(trim($url));
    $datos = ['perfiles' => [], 'reportes_celulas' => [], 'avisos' => []];
    foreach (['perfiles', 'reportes_celulas'] as $tabla) {
        $offset = 0;
        $paginas = 0;
        while (true) {
            if ($paginas >= INST_REST_MAX_PAGINAS) {
                $datos['avisos'][] = 'Se alcanzó el máximo de ' . INST_REST_MAX_PAGINAS . ' páginas (' . (INST_REST_MAX_PAGINAS * INST_REST_POR_PAGINA) . ' filas) en ' . $tabla . ': la importación podría estar incompleta.';
                break;
            }
            $consulta = $base . '/rest/v1/' . $tabla . '?select=*&order=id.asc&limit=' . INST_REST_POR_PAGINA . '&offset=' . $offset;
            $res = inst_http_get($consulta, $anon);
            if ($res['error'] !== null) {
                throw new InstaladorError('No se pudo conectar con Supabase al leer ' . $tabla . '. Revisa la URL y la conexión del hosting, o usa la exportación JSON.');
            }
            if ($res['status'] === 401 || $res['status'] === 403) {
                throw new InstaladorError('Supabase rechazó la lectura (¿migraciones seguras aplicadas?). Usa la exportación JSON para importar los datos.');
            }
            if ($res['status'] !== 200) {
                throw new InstaladorError('Supabase respondió con error HTTP ' . $res['status'] . ' al leer ' . $tabla . '. Inténtalo de nuevo o usa la exportación JSON.');
            }
            try {
                $filas = json_decode($res['body'], true, 512, JSON_THROW_ON_ERROR);
            } catch (Throwable $e) {
                $filas = null;
            }
            if (!is_array($filas) || !array_is_list($filas)) {
                throw new InstaladorError('Supabase devolvió una respuesta que no es una lista JSON al leer ' . $tabla . '.');
            }
            $paginas++;
            foreach ($filas as $fila) {
                if (is_array($fila)) {
                    $datos[$tabla][] = $fila;
                }
            }
            if (count($filas) < INST_REST_POR_PAGINA) {
                break;
            }
            $offset += INST_REST_POR_PAGINA;
        }
    }
    return $datos;
}

/**
 * Lee y valida el archivo JSON subido ($_FILES['archivo']).
 * Forma esperada: {"perfiles": [...], "reportes_celulas": [...]}.
 */
function leer_json_importado(array $archivo): array
{
    $error = $archivo['error'] ?? UPLOAD_ERR_NO_FILE;
    if ($error !== UPLOAD_ERR_OK) {
        throw new InstaladorError('No se recibió el archivo JSON o hubo un error al subirlo (código ' . (int) $error . ').');
    }
    $tmp = isset($archivo['tmp_name']) && is_string($archivo['tmp_name']) ? $archivo['tmp_name'] : '';
    if ($tmp === '' || !is_uploaded_file($tmp)) {
        throw new InstaladorError('El archivo subido no es válido.');
    }
    $tamano = filesize($tmp);
    if ($tamano === false || $tamano > INST_JSON_MAX_BYTES) {
        throw new InstaladorError('El archivo JSON supera el tamaño máximo permitido (5 MB).');
    }
    $contenido = file_get_contents($tmp);
    try {
        $datos = json_decode((string) $contenido, true, 512, JSON_THROW_ON_ERROR);
    } catch (Throwable $e) {
        throw new InstaladorError('El archivo no es un JSON válido.');
    }
    if (!is_array($datos) || !isset($datos['perfiles'], $datos['reportes_celulas'])
        || !is_array($datos['perfiles']) || !is_array($datos['reportes_celulas'])
    ) {
        throw new InstaladorError('El JSON debe tener la forma {"perfiles": [...], "reportes_celulas": [...]}.');
    }
    return ['perfiles' => array_values($datos['perfiles']), 'reportes_celulas' => array_values($datos['reportes_celulas'])];
}

/** Interpreta un valor booleano de PostgREST/JSON. */
function inst_booleano($valor): bool
{
    if ($valor === true || $valor === 1) {
        return true;
    }
    if (is_string($valor)) {
        return in_array(strtolower(trim($valor)), ['1', 'true', 't', 'yes', 'si', 'sí'], true);
    }
    return false;
}

/** Entero estricto (acepta int, float entero o cadena de dígitos); null si no lo es. */
function inst_entero_estricto($valor): ?int
{
    if (is_int($valor)) {
        return $valor;
    }
    if (is_float($valor)) {
        return (is_finite($valor) && floor($valor) === $valor && abs($valor) <= PHP_INT_MAX) ? (int) $valor : null;
    }
    if (is_string($valor) && preg_match('/^-?\d{1,18}$/', trim($valor))) {
        return (int) trim($valor);
    }
    return null;
}

/** Ofrenda para importación: centavos enteros, half-up a 2 decimales. */
function inst_ofrenda_decimal($valor, ?string &$error = null): ?string
{
    $error = null;
    if ($valor === null || $valor === '') {
        return null;
    }
    if (is_int($valor)) {
        $texto = (string) $valor;
    } elseif (is_float($valor)) {
        if (!is_finite($valor) || $valor < 0) {
            $error = 'ofrenda';
            return null;
        }
        $texto = number_format($valor, 2, '.', '');
    } elseif (is_string($valor)) {
        $texto = trim(str_replace(' ', '', $valor));
        if ($texto === '') {
            return null;
        }
        if (strpos($texto, ',') !== false && strpos($texto, '.') === false) {
            $texto = str_replace(',', '.', $texto);
        }
    } else {
        $error = 'ofrenda';
        return null;
    }
    if (!preg_match('/^\d{1,9}(?:\.\d{1,2})?$/', $texto)) {
        $error = 'ofrenda';
        return null;
    }
    $partes = explode('.', $texto, 2);
    $decimales = isset($partes[1]) ? str_pad($partes[1], 2, '0') : '00';
    $centavos = ((int) $partes[0]) * 100 + (int) $decimales;
    if ($centavos > 99999999999) {
        $error = 'ofrenda';
        return null;
    }
    return sprintf('%d.%02d', intdiv($centavos, 100), $centavos % 100);
}

/** Recorta un texto opcional (null si vacío o no escalar). */
function inst_texto_opcional($valor, int $max): ?string
{
    if (!is_scalar($valor)) {
        return null;
    }
    $texto = trim((string) $valor);
    if ($texto === '') {
        return null;
    }
    return mb_substr($texto, 0, $max, 'UTF-8');
}

/**
 * Inserta los datos importados en una única transacción.
 * Devuelve el resumen (solo contadores):
 *   ['perfiles'=>[leidos,insertados,omitidos_duplicado,omitidos_conflicto,omitidos_invalidos],
 *    'reportes'=>[leidos,insertados,omitidos_duplicado,omitidos_invalidos,avisos], 'avisos'=>[]]
 */
function importar_datos(PDO $pdo, array $datos): array
{
    $perfiles = isset($datos['perfiles']) && is_array($datos['perfiles']) ? array_values($datos['perfiles']) : [];
    $reportes = isset($datos['reportes_celulas']) && is_array($datos['reportes_celulas']) ? array_values($datos['reportes_celulas']) : [];
    $resumen = [
        'perfiles' => ['leidos' => 0, 'insertados' => 0, 'omitidos_duplicado' => 0, 'omitidos_conflicto' => 0, 'omitidos_invalidos' => 0],
        'reportes' => ['leidos' => 0, 'insertados' => 0, 'omitidos_duplicado' => 0, 'omitidos_invalidos' => 0, 'avisos' => 0],
        'avisos' => [],
    ];
    $roles = ['admin', 'lider_red', 'lider_celula'];
    $categorias = ['Adultos', 'Jóvenes', 'Niños'];
    $tipos = ['Oración', 'Crecimiento', 'Discipulado'];

    // Orden estable por created_at y luego id (los administradores más antiguos primero).
    usort($perfiles, static function ($a, $b): int {
        $ca = is_array($a) && isset($a['created_at']) && is_string($a['created_at']) ? $a['created_at'] : '';
        $cb = is_array($b) && isset($b['created_at']) && is_string($b['created_at']) ? $b['created_at'] : '';
        $cmp = strcmp($ca, $cb);
        if ($cmp !== 0) {
            return $cmp;
        }
        $ia = is_array($a) && isset($a['id']) && is_scalar($a['id']) ? (string) $a['id'] : '';
        $ib = is_array($b) && isset($b['id']) && is_scalar($b['id']) ? (string) $b['id'] : '';
        return strcmp($ia, $ib);
    });

    $pdo->beginTransaction();
    try {
        $ahora = gmdate('Y-m-d H:i:s');
        // Mapa de perfiles existentes (id → red/sector) para validar lider_id y copiar red/sector.
        $mapa = [];
        foreach ($pdo->query('SELECT id, red, sector FROM perfiles') as $fila) {
            $mapa[(string) $fila['id']] = ['red' => $fila['red'], 'sector' => $fila['sector']];
        }
        $existeId = $pdo->prepare('SELECT 1 FROM perfiles WHERE id = ? LIMIT 1');
        $existeTel = $pdo->prepare('SELECT 1 FROM perfiles WHERE telefono = ? LIMIT 1');
        $existeEmail = $pdo->prepare('SELECT 1 FROM perfiles WHERE email = ? LIMIT 1');
        $insPerfil = $pdo->prepare(
            'INSERT INTO perfiles (id, nombre_completo, rol, email, telefono, nombre_celula, categoria_predeterminada,
                red, sector, anfitrion, aprobado, suspendido_en, sesion_version, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)'
        );

        foreach ($perfiles as $fila) {
            $resumen['perfiles']['leidos']++;
            if (!is_array($fila)) {
                $resumen['perfiles']['omitidos_invalidos']++;
                continue;
            }
            $id = isset($fila['id']) && is_scalar($fila['id']) ? strtolower(trim((string) $fila['id'])) : '';
            $nombre = isset($fila['nombre_completo']) && is_scalar($fila['nombre_completo']) ? trim((string) $fila['nombre_completo']) : '';
            $rol = isset($fila['rol']) && is_scalar($fila['rol']) ? (string) $fila['rol'] : '';
            if (!inst_uuid_valido($id) || $nombre === '' || !in_array($rol, $roles, true)) {
                $resumen['perfiles']['omitidos_invalidos']++;
                continue;
            }
            $nombre = mb_substr($nombre, 0, 120, 'UTF-8');

            $existeId->execute([$id]);
            if ($existeId->fetchColumn() !== false) {
                $resumen['perfiles']['omitidos_duplicado']++;
                continue;
            }

            $categoria = null;
            if (isset($fila['categoria_predeterminada']) && is_scalar($fila['categoria_predeterminada'])
                && in_array((string) $fila['categoria_predeterminada'], $categorias, true)
            ) {
                $categoria = (string) $fila['categoria_predeterminada'];
            } elseif (isset($fila['categoria_predeterminada']) && $fila['categoria_predeterminada'] !== null && $fila['categoria_predeterminada'] !== '') {
                $resumen['avisos'][] = 'Un perfil tenía una categoría predeterminada no válida; se guardó vacía.';
            }

            $telefono = null;
            if (isset($fila['telefono']) && is_scalar($fila['telefono']) && trim((string) $fila['telefono']) !== '') {
                $normalizado = inst_normalizar_telefono((string) $fila['telefono']);
                if (inst_telefono_valido($normalizado)) {
                    $telefono = $normalizado;
                } else {
                    $resumen['avisos'][] = 'Un perfil tenía un teléfono con formato no válido; se guardó vacío.';
                }
            }
            $email = null;
            if (isset($fila['email']) && is_scalar($fila['email']) && trim((string) $fila['email']) !== '') {
                $correo = strtolower(trim((string) $fila['email']));
                if (inst_email_valido($correo)) {
                    $email = $correo;
                } else {
                    $resumen['avisos'][] = 'Un perfil tenía un correo con formato no válido; se guardó vacío.';
                }
            }

            // Conflictos con perfiles ya existentes (se informa solo el número, nunca el valor).
            $conflicto = false;
            if ($telefono !== null) {
                $existeTel->execute([$telefono]);
                if ($existeTel->fetchColumn() !== false) {
                    $conflicto = true;
                }
            }
            if (!$conflicto && $email !== null) {
                $existeEmail->execute([$email]);
                if ($existeEmail->fetchColumn() !== false) {
                    $conflicto = true;
                }
            }
            if ($conflicto) {
                $resumen['perfiles']['omitidos_conflicto']++;
                continue;
            }

            $aprobado = inst_booleano($fila['aprobado'] ?? false) ? 1 : 0;
            $suspendido = null;
            if ($aprobado === 0 && isset($fila['suspendido_en']) && is_string($fila['suspendido_en']) && trim($fila['suspendido_en']) !== '') {
                $suspendido = inst_fecha_utc($fila['suspendido_en']);
            }
            $creado = isset($fila['created_at']) && is_string($fila['created_at']) ? inst_fecha_utc($fila['created_at']) : null;
            if ($creado === null) {
                $creado = $ahora;
            }
            $insPerfil->execute([
                $id,
                $nombre,
                $rol,
                $email,
                $telefono,
                inst_texto_opcional($fila['nombre_celula'] ?? null, 120),
                $categoria,
                inst_texto_opcional($fila['red'] ?? null, 100),
                inst_texto_opcional($fila['sector'] ?? null, 100),
                inst_texto_opcional($fila['anfitrion'] ?? null, 150),
                $aprobado,
                $suspendido,
                $creado,
                $ahora,
            ]);
            $mapa[$id] = [
                'red' => inst_texto_opcional($fila['red'] ?? null, 100),
                'sector' => inst_texto_opcional($fila['sector'] ?? null, 100),
            ];
            $resumen['perfiles']['insertados']++;
        }

        $existeReporte = $pdo->prepare('SELECT 1 FROM reportes_celulas WHERE lider_id = ? AND fecha_reunion = ? LIMIT 1');
        $insReporte = $pdo->prepare(
            'INSERT INTO reportes_celulas (lider_id, fecha_reunion, categoria_celula, tipo_celula, ubicacion,
                hombres, mujeres, jovenes, jovencitas, ninos, observaciones, visitantes, miembros_nuevos, ofrenda,
                red, sector, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($reportes as $fila) {
            $resumen['reportes']['leidos']++;
            if (!is_array($fila)) {
                $resumen['reportes']['omitidos_invalidos']++;
                continue;
            }
            $liderId = isset($fila['lider_id']) && is_scalar($fila['lider_id']) ? strtolower(trim((string) $fila['lider_id'])) : '';
            $fecha = isset($fila['fecha_reunion']) && is_scalar($fila['fecha_reunion']) ? trim((string) $fila['fecha_reunion']) : '';
            $categoria = isset($fila['categoria_celula']) && is_scalar($fila['categoria_celula']) ? (string) $fila['categoria_celula'] : '';
            $tipo = isset($fila['tipo_celula']) && is_scalar($fila['tipo_celula']) ? (string) $fila['tipo_celula'] : '';
            if ($liderId === '' || !isset($mapa[$liderId]) || !inst_fecha_iso_valida($fecha)
                || !in_array($categoria, $categorias, true) || !in_array($tipo, $tipos, true)
            ) {
                $resumen['reportes']['omitidos_invalidos']++;
                continue;
            }
            $conteos = [];
            $conteosOk = true;
            foreach (['hombres', 'mujeres', 'jovenes', 'jovencitas', 'ninos'] as $campo) {
                $valor = array_key_exists($campo, $fila) ? inst_entero_estricto($fila[$campo]) : 0;
                if ($valor === null || $valor < 0 || $valor > 10000) {
                    $conteosOk = false;
                    break;
                }
                $conteos[] = $valor;
            }
            if (!$conteosOk) {
                $resumen['reportes']['omitidos_invalidos']++;
                continue;
            }
            $existeReporte->execute([$liderId, $fecha]);
            if ($existeReporte->fetchColumn() !== false) {
                $resumen['reportes']['omitidos_duplicado']++;
                continue;
            }
            $visitantes = array_key_exists('visitantes', $fila) ? inst_entero_estricto($fila['visitantes']) : null;
            if ($visitantes !== null && ($visitantes < 0 || $visitantes > 100000)) {
                $visitantes = null;
                $resumen['reportes']['avisos']++;
            }
            $miembros = array_key_exists('miembros_nuevos', $fila) ? inst_entero_estricto($fila['miembros_nuevos']) : null;
            if ($miembros !== null && ($miembros < 0 || $miembros > 100000)) {
                $miembros = null;
                $resumen['reportes']['avisos']++;
            }
            $errorOfrenda = null;
            $ofrenda = inst_ofrenda_decimal($fila['ofrenda'] ?? null, $errorOfrenda);
            if ($errorOfrenda !== null) {
                $resumen['reportes']['avisos']++;
            }
            $red = array_key_exists('red', $fila) ? inst_texto_opcional($fila['red'], 100) : null;
            $sector = array_key_exists('sector', $fila) ? inst_texto_opcional($fila['sector'], 100) : null;
            if ($red === null) {
                $red = $mapa[$liderId]['red'];
            }
            if ($sector === null) {
                $sector = $mapa[$liderId]['sector'];
            }
            $creado = isset($fila['created_at']) && is_string($fila['created_at']) ? inst_fecha_utc($fila['created_at']) : null;
            if ($creado === null) {
                $creado = $ahora;
            }
            $insReporte->execute([
                $liderId,
                $fecha,
                $categoria,
                $tipo,
                inst_texto_opcional($fila['ubicacion'] ?? null, 200),
                $conteos[0],
                $conteos[1],
                $conteos[2],
                $conteos[3],
                $conteos[4],
                inst_texto_opcional($fila['observaciones'] ?? null, 1000),
                $visitantes,
                $miembros,
                $ofrenda,
                $red,
                $sector,
                $creado,
            ]);
            $resumen['reportes']['insertados']++;
        }
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if ($e instanceof InstaladorError) {
            throw $e;
        }
        $codigo = 0;
        if ($e instanceof PDOException && isset($e->errorInfo[1])) {
            $codigo = (int) $e->errorInfo[1];
        }
        error_log('[ebenezer-instalador] importar_datos: ' . get_class($e) . ' ' . $codigo);
        throw new InstaladorError('La importación falló y no se guardó ningún dato' . ($codigo > 0 ? ' (código ' . $codigo . ')' : '') . '. Revisa la base de datos e inténtalo de nuevo.');
    }
    return $resumen;
}

/** Registra el resumen de la importación en `auditoria` (solo contadores). */
function inst_auditar_importacion(PDO $pdo, array $resumen): void
{
    try {
        $detalle = json_encode($resumen, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (is_string($detalle) && mb_strlen($detalle, 'UTF-8') > 1000) {
            $detalle = mb_substr($detalle, 0, 1000, 'UTF-8');
        }
        $pdo->prepare("INSERT INTO auditoria (actor_id, actor_rol, accion, entidad, entidad_id, detalle, ip_hash, creado_en) VALUES (NULL, 'instalador', 'importacion', NULL, NULL, ?, NULL, ?)")
            ->execute([$detalle, gmdate('Y-m-d H:i:s')]);
    } catch (Throwable $e) {
        error_log('[ebenezer-instalador] no se pudo auditar la importación');
    }
}

/** Pinta el resumen de importación (solo contadores). */
function inst_tabla_resumen_importacion(array $resumen): void
{
    $p = $resumen['perfiles'] ?? [];
    $r = $resumen['reportes'] ?? [];
    echo '<table><caption>Resumen de la importación (solo contadores)</caption><thead><tr><th scope="col">Entidad</th><th scope="col">Leídos</th><th scope="col">Insertados</th><th scope="col">Duplicados</th><th scope="col">Conflictos</th><th scope="col">Inválidos</th><th scope="col">Avisos</th></tr></thead><tbody>';
    echo '<tr><td>Perfiles</td><td>' . e((string) ($p['leidos'] ?? 0)) . '</td><td>' . e((string) ($p['insertados'] ?? 0)) . '</td><td>'
        . e((string) ($p['omitidos_duplicado'] ?? 0)) . '</td><td>' . e((string) ($p['omitidos_conflicto'] ?? 0)) . '</td><td>'
        . e((string) ($p['omitidos_invalidos'] ?? 0)) . '</td><td>—</td></tr>';
    echo '<tr><td>Reportes</td><td>' . e((string) ($r['leidos'] ?? 0)) . '</td><td>' . e((string) ($r['insertados'] ?? 0)) . '</td><td>'
        . e((string) ($r['omitidos_duplicado'] ?? 0)) . '</td><td>—</td><td>' . e((string) ($r['omitidos_invalidos'] ?? 0)) . '</td><td>'
        . e((string) ($r['avisos'] ?? 0)) . '</td></tr>';
    echo '</tbody></table>';
    $avisos = $resumen['avisos'] ?? [];
    if (is_array($avisos) && $avisos !== []) {
        echo '<div class="alerta alerta--aviso" role="status"><strong>Avisos de la importación:</strong><ul>';
        foreach ($avisos as $aviso) {
            echo '<li>' . e((string) $aviso) . '</li>';
        }
        echo '</ul></div>';
    }
}

/** Controlador del paso 4. */
function paso_importacion(): void
{
    $errores = [];
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        try {
            inst_csrf_exigir();
            $modo = isset($_POST['modo']) && is_string($_POST['modo']) ? $_POST['modo'] : 'omitir';
            if ($modo === 'omitir') {
                unset($_SESSION['inst_import']);
                inst_marcar_paso(4);
                redirigir_paso(5);
            }
            if ($modo === 'rest') {
                $url = isset($_POST['url']) && is_string($_POST['url']) ? trim($_POST['url']) : '';
                $anon = isset($_POST['anon_key']) && is_string($_POST['anon_key']) ? $_POST['anon_key'] : '';
                $leidos = leer_supabase_rest($url, $anon);
                $resumen = importar_datos(inst_db(), $leidos);
            } elseif ($modo === 'json') {
                $archivo = isset($_FILES['archivo']) && is_array($_FILES['archivo']) ? $_FILES['archivo'] : [];
                $leidos = leer_json_importado($archivo);
                $resumen = importar_datos(inst_db(), $leidos);
            } else {
                throw new InstaladorError('Elige una opción de importación válida.');
            }
            if (isset($leidos['avisos']) && is_array($leidos['avisos'])) {
                $resumen['avisos'] = array_merge($leidos['avisos'], $resumen['avisos'] ?? []);
            }
            inst_auditar_importacion(inst_db(), $resumen);
            $_SESSION['inst_import'] = $resumen;
            inst_marcar_paso(4);
            redirigir_paso(4);
        } catch (InstaladorError $e) {
            $errores[] = $e->getMessage();
        } catch (PDOException $e) {
            $errores[] = 'No se pudo leer o escribir en la base de datos durante la importación. Vuelve a intentarlo o elige «No importar».';
        }
    }

    $resumen = $_SESSION['inst_import'] ?? null;
    $completado = inst_paso_actual() >= 4;

    inst_cabecera(4, 'Paso 4 · Importación de datos (opcional)');
    inst_alertas($errores);
    if (is_array($resumen)) {
        inst_aviso('Importación procesada. Se puede repetir sin duplicar (los duplicados se omiten y se cuentan).', 'ok');
        inst_tabla_resumen_importacion($resumen);
    }
    echo '<p>Puedes omitir este paso (instalación vacía) o traer los datos actuales de Supabase. La lectura REST es de solo lectura y nunca modifica Supabase. Si el proyecto ya tiene aplicadas las migraciones seguras, la clave anon será rechazada: en ese caso exporta las tablas a un archivo JSON.</p>';
    if ($completado) {
        echo '<div class="acciones"><a class="boton boton--primario" href="instalar.php?paso=5">Continuar al administrador</a></div>';
    }
    echo '<form method="post" action="instalar.php?paso=4" enctype="multipart/form-data" autocomplete="off">';
    echo '<input type="hidden" name="csrf_token" value="' . e(inst_csrf_token()) . '">';
    echo '<fieldset><legend>¿Qué datos quieres importar?</legend>';
    echo '<div class="campo"><label><input type="radio" name="modo" value="omitir"' . ($completado ? '' : ' checked') . '> No importar (empezar con la base vacía)</label></div>';
    echo '<div class="campo"><label><input type="radio" name="modo" value="json"' . ($completado ? ' checked' : '') . '> Archivo JSON exportado (recomendado)</label>';
    echo '<input type="file" name="archivo" accept=".json,application/json"><small>Forma: {"perfiles": [...], "reportes_celulas": [...]}. Máximo 5 MB.</small></div>';
    echo '<div class="campo"><label><input type="radio" name="modo" value="rest"> Supabase REST (solo lectura)</label>';
    echo '<label for="url">URL del proyecto</label><input type="url" id="url" name="url" maxlength="255" placeholder="https://tuproyecto.supabase.co">';
    echo '<label for="anon_key">Clave anon (publicable)</label><input type="password" id="anon_key" name="anon_key" maxlength="4096" autocomplete="off"><small>No se guarda ni se muestra. Solo se usa para esta lectura.</small></div>';
    echo '<div class="acciones"><button type="submit">Procesar importación</button></div>';
    echo '</fieldset></form>';
    inst_pie();
}
