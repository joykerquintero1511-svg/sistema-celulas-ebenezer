<?php
/**
 * instalar-inc/esquema.php — Paso 3: aplicación idempotente del esquema SQL.
 * ----------------------------------------------------------------------------
 * Los archivos sql/001_esquema.sql y sql/002_datos_iniciales.sql se ejecutan
 * por sentencias (cada una termina en ';' a fin de línea, ignorando comentarios
 * '--'). Se registra el SHA-256 en `migraciones`; si el checksum no cambió, se
 * omite la ejecución. El DDL es idempotente (CREATE TABLE IF NOT EXISTS,
 * INSERT IGNORE), por lo que repetir el paso nunca duplica ni falla.
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

/**
 * Ejecuta un archivo .sql sentencia a sentencia. Devuelve el número de
 * sentencias ejecutadas. Lanza InstaladorError si el archivo no se puede leer.
 */
function ejecutar_sql(PDO $pdo, string $archivo): int
{
    if (!is_file($archivo) || !is_readable($archivo)) {
        throw new InstaladorError('No se pudo leer el archivo SQL ' . basename($archivo) . '.');
    }
    $contenido = file_get_contents($archivo);
    if ($contenido === false) {
        throw new InstaladorError('No se pudo leer el archivo SQL ' . basename($archivo) . '.');
    }
    // Un BOM UTF-8 al inicio impediría reconocer la primera línea de comentario.
    if (strncmp($contenido, "\xEF\xBB\xBF", 3) === 0) {
        $contenido = substr($contenido, 3);
    }
    $sentencias = [];
    $buffer = '';
    foreach (preg_split('/\r\n|\r|\n/', $contenido) as $linea) {
        $recortada = ltrim($linea);
        if ($recortada === '' || strpos($recortada, '--') === 0) {
            continue;
        }
        $buffer .= $linea . "\n";
        if (substr(rtrim($linea), -1) === ';') {
            $sql = rtrim(trim($buffer), ';');
            if ($sql !== '') {
                $sentencias[] = $sql;
            }
            $buffer = '';
        }
    }
    $resto = rtrim(trim($buffer), ';');
    if ($resto !== '') {
        $sentencias[] = $resto;
    }
    $ejecutadas = 0;
    foreach ($sentencias as $sql) {
        $pdo->exec($sql);
        $ejecutadas++;
    }
    return $ejecutadas;
}

/**
 * Aplica 001 y 002 de forma idempotente y registra sus checksums.
 * Devuelve ['archivos' => [{nombre, checksum, ejecutado, sentencias}], 'tablas' => [..]].
 */
function aplicar_esquema(PDO $pdo): array
{
    $resultado = ['archivos' => [], 'tablas' => []];
    foreach (['001_esquema.sql', '002_datos_iniciales.sql'] as $nombre) {
        $ruta = inst_sql_dir() . '/' . $nombre;
        if (!is_file($ruta) || !is_readable($ruta)) {
            throw new InstaladorError('Falta el archivo sql/' . $nombre . ' en el paquete.');
        }
        $checksum = (string) hash_file('sha256', $ruta);
        $previa = null;
        try {
            $stmt = $pdo->prepare('SELECT checksum FROM migraciones WHERE nombre = ? LIMIT 1');
            $stmt->execute([$nombre]);
            $fila = $stmt->fetchColumn();
            $previa = $fila === false ? null : (string) $fila;
        } catch (PDOException $e) {
            // La tabla migraciones aún no existe (primera ejecución de 001).
            $previa = null;
        }
        if ($previa !== null && hash_equals($previa, $checksum)) {
            $resultado['archivos'][] = ['nombre' => $nombre, 'checksum' => $checksum, 'ejecutado' => false, 'sentencias' => 0];
            continue;
        }
        $sentencias = ejecutar_sql($pdo, $ruta);
        $pdo->prepare('INSERT INTO migraciones (nombre, checksum, aplicada_en) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE checksum = VALUES(checksum), aplicada_en = VALUES(aplicada_en)')
            ->execute([$nombre, $checksum, gmdate('Y-m-d H:i:s')]);
        $resultado['archivos'][] = ['nombre' => $nombre, 'checksum' => $checksum, 'ejecutado' => true, 'sentencias' => $sentencias];
    }
    $resultado['tablas'] = array_map('strval', $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN));
    sort($resultado['tablas']);
    return $resultado;
}

/** Estado actual de migraciones/tablas para mostrarlo en el paso 3. */
function inst_estado_esquema(PDO $pdo): array
{
    $estado = ['migraciones' => [], 'tablas' => []];
    try {
        $estado['migraciones'] = $pdo->query('SELECT nombre, checksum, aplicada_en FROM migraciones ORDER BY nombre')->fetchAll();
        $estado['tablas'] = array_map('strval', $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN));
        sort($estado['tablas']);
    } catch (PDOException $e) {
        // Aún no hay esquema aplicado.
    }
    return $estado;
}

/** Controlador del paso 3. */
function paso_esquema(): void
{
    $errores = [];
    $hecho = false;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        try {
            inst_csrf_exigir();
            aplicar_esquema(inst_db());
            inst_marcar_paso(3);
            redirigir_paso(3);
        } catch (InstaladorError $e) {
            $errores[] = $e->getMessage();
        } catch (PDOException $e) {
            $codigo = (isset($e->errorInfo[1]) && $e->errorInfo[1]) ? (int) $e->errorInfo[1] : 0;
            $errores[] = 'No se pudo aplicar el esquema en la base de datos' . ($codigo > 0 ? ' (código ' . $codigo . ')' : '') . '. Revisa que el usuario tenga permisos de creación de tablas sobre la base y vuelve a intentarlo.';
        }
    }

    $estado = inst_estado_esquema(inst_db());
    $esperadas = ['auditoria', 'config', 'credenciales', 'intentos_registro', 'migraciones', 'perfiles', 'reportes_celulas'];
    $faltan = array_values(array_diff($esperadas, $estado['tablas']));
    $completo = $faltan === [] && count($estado['migraciones']) >= 2;

    inst_cabecera(3, 'Paso 3 · Esquema de la base de datos');
    inst_alertas($errores);
    if ($completo) {
        inst_aviso('El esquema está aplicado: las 7 tablas existen y las 2 migraciones están registradas. Puedes volver a aplicar el paso con seguridad (es idempotente) o continuar.', 'ok');
    } else {
        echo '<p>Se aplicarán <code>sql/001_esquema.sql</code> (7 tablas: perfiles, credenciales, reportes_celulas, config, migraciones, intentos_registro y auditoria) y <code>sql/002_datos_iniciales.sql</code> (valores base de <code>config</code>). Ambos son idempotentes.</p>';
    }
    if ($estado['tablas'] !== []) {
        echo '<h3>Tablas en la base de datos</h3><ul class="lista">';
        foreach ($estado['tablas'] as $tabla) {
            echo '<li class="' . (in_array($tabla, $esperadas, true) ? 'ok' : '') . '">' . e($tabla) . '</li>';
        }
        echo '</ul>';
    }
    if ($estado['migraciones'] !== []) {
        echo '<h3>Migraciones registradas</h3><table><thead><tr><th scope="col">Archivo</th><th scope="col">SHA-256</th><th scope="col">Aplicada (UTC)</th></tr></thead><tbody>';
        foreach ($estado['migraciones'] as $migracion) {
            echo '<tr><td>' . e((string) $migracion['nombre']) . '</td><td><code>' . e((string) $migracion['checksum']) . '</code></td><td>' . e((string) $migracion['aplicada_en']) . '</td></tr>';
        }
        echo '</tbody></table>';
    }
    echo '<form method="post" action="instalar.php?paso=3">';
    echo '<input type="hidden" name="csrf_token" value="' . e(inst_csrf_token()) . '">';
    echo '<div class="acciones"><button type="submit">' . ($completo ? 'Volver a aplicar / verificar esquema' : 'Aplicar esquema') . '</button>';
    if ($completo) {
        echo '<a class="boton boton--secundario" href="instalar.php?paso=4">Continuar a la importación</a>';
    }
    echo '</div></form>';
    inst_pie();
}
