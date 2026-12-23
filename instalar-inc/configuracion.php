<?php
/**
 * instalar-inc/configuracion.php — Paso 6: config/config.php atómico, PIN
 * iniciales, config.instalado='1', config/instalar.lock y verificación final.
 * ----------------------------------------------------------------------------
 * Orden (D-06): config.php se escribe ANTES de generar los PIN, para no perder
 * PIN si falla la escritura de la configuración. El lock se escribe al final.
 * Los PIN se devuelven en memoria y se muestran una sola vez.
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

/** Devuelve un literal PHP seguro (cadena entre comillas simples) para el archivo de config. */
function inst_php_literal(string $valor): string
{
    return var_export($valor, true);
}

/**
 * Escribe config/config.php de forma atómica (temporal + rename, permisos 0640).
 * $datos: ['db' => [host, puerto, nombre, usuario, password], 'ip_salt' => ..., 'instalado_en' => ISO UTC]
 */
function escribir_config_php(array $datos): void
{
    $db = $datos['db'];
    $ipSalt = (string) $datos['ip_salt'];
    $instaladoEn = (string) $datos['instalado_en'];
    $lineas = [];
    $lineas[] = '<?php';
    $lineas[] = '// config/config.php — generado por instalar.php el ' . str_replace(["\r", "\n"], '', $instaladoEn) . '. NO EDITAR A MANO.';
    $lineas[] = '// Contiene secretos: no versionar ni copiar al repositorio.';
    $lineas[] = 'return [';
    $lineas[] = "    'app' => [";
    $lineas[] = "        'version'      => '3.0.0',";
    $lineas[] = "        'zona_horaria' => 'America/Caracas',";
    $lineas[] = "        'depurar'      => false,";
    $lineas[] = '    ],';
    $lineas[] = "    'db' => [";
    $lineas[] = "        'host'     => " . inst_php_literal((string) $db['host']) . ',';
    $lineas[] = "        'puerto'   => " . (int) $db['puerto'] . ',';
    $lineas[] = "        'nombre'   => " . inst_php_literal((string) $db['nombre']) . ',';
    $lineas[] = "        'usuario'  => " . inst_php_literal((string) $db['usuario']) . ',';
    $lineas[] = "        'password' => " . inst_php_literal((string) $db['password']) . ',';
    $lineas[] = "        'charset'  => 'utf8mb4',";
    $lineas[] = '    ],';
    $lineas[] = "    'sesion' => [";
    $lineas[] = "        'nombre'          => 'EBENEZERSESSID',";
    $lineas[] = "        'inactividad_seg' => 43200,";
    $lineas[] = '    ],';
    $lineas[] = "    'seguridad' => [";
    $lineas[] = "        'ip_salt' => " . inst_php_literal($ipSalt) . ',';
    $lineas[] = '    ],';
    $lineas[] = "    'instalado_en' => " . inst_php_literal($instaladoEn) . ',';
    $lineas[] = '];';
    $contenido = implode("\n", $lineas) . "\n";
    inst_escribir_atomico(inst_config_path(), $contenido);
}

/** Escribe config/instalar.lock (JSON sin secretos) de forma atómica. */
function escribir_lock(): void
{
    $datos = [
        'version' => EB_LOCK_VERSION,
        'instalado_en' => (string) ($_SESSION['inst_instalado_en'] ?? inst_iso_utc(gmdate('Y-m-d H:i:s'))),
        'app_version' => EB_VERSION,
        'schema_version' => EB_SCHEMA_VERSION,
    ];
    $contenido = json_encode($datos, JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
    inst_escribir_atomico(inst_lock_path(), $contenido);
}

/** Upsert de valores en la tabla config. */
function actualizar_config(PDO $pdo, array $valores): void
{
    $stmt = $pdo->prepare(
        'INSERT INTO config (clave, valor, actualizado_en) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE valor = VALUES(valor), actualizado_en = VALUES(actualizado_en)'
    );
    $ahora = gmdate('Y-m-d H:i:s');
    foreach ($valores as $clave => $valor) {
        $stmt->execute([(string) $clave, (string) $valor, $ahora]);
    }
}

/**
 * Finaliza la instalación:
 *  1. config/config.php atómico (con ip_salt e instalado_en);
 *  2. transacción: config.instalado='1', preferencias, versión + PIN iniciales;
 *  3. config/instalar.lock;
 *  4. limpia y destruye la sesión del instalador;
 *  5. verificación con una conexión nueva creada desde config.php.
 * Devuelve ['pins'=>[...], 'verificacion'=>[[requisito, ok, detalle]...], 'lock_error'=>?string, 'instalado_en'=>...].
 */
function finalizar_instalacion(): array
{
    $db = $_SESSION['inst_db'] ?? null;
    $prefs = $_SESSION['inst_prefs'] ?? ['moneda' => 'Bs', 'inicio_semana' => 'lunes'];
    $adminId = $_SESSION['inst_admin_id'] ?? null;
    if (!is_array($db) || !isset($db['host'], $db['puerto'], $db['nombre'], $db['usuario'], $db['password'])) {
        throw new InstaladorError('La sesión del instalador no tiene los datos de la base (paso 2). Vuelve a empezar la instalación.');
    }
    if (!is_string($adminId) || $adminId === '') {
        throw new InstaladorError('Primero debes crear o enlazar el administrador (paso 5).');
    }
    if (empty($_SESSION['inst_ip_salt']) || !is_string($_SESSION['inst_ip_salt'])) {
        $_SESSION['inst_ip_salt'] = bin2hex(random_bytes(32));
    }
    $ipSalt = $_SESSION['inst_ip_salt'];
    $instaladoEn = inst_iso_utc(gmdate('Y-m-d H:i:s'));
    $_SESSION['inst_instalado_en'] = $instaladoEn;

    // (a) config.php antes de generar PIN (si falla, no se generó ningún PIN).
    escribir_config_php(['db' => $db, 'ip_salt' => $ipSalt, 'instalado_en' => $instaladoEn]);

    // (b) Transacción: config + PIN iniciales + auditoría.
    $pdo = inst_db();
    $pins = [];
    try {
        $pdo->beginTransaction();
        actualizar_config($pdo, [
            'instalado' => '1',
            'instalado_en' => $instaladoEn,
            'moneda' => (string) ($prefs['moneda'] ?? 'Bs'),
            'inicio_semana' => (string) ($prefs['inicio_semana'] ?? 'lunes'),
            'schema_version' => (string) EB_SCHEMA_VERSION,
            'app_version' => EB_VERSION,
            'backend' => 'php',
            'zona_horaria' => 'America/Caracas',
        ]);
        $pins = generar_pins_iniciales($pdo);
        $detalle = json_encode(['pins_generados' => count($pins), 'admin_id' => $adminId], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        $pdo->prepare("INSERT INTO auditoria (actor_id, actor_rol, accion, entidad, entidad_id, detalle, ip_hash, creado_en) VALUES (?, 'instalador', 'instalacion', 'config', 'instalado', ?, NULL, ?)")
            ->execute([$adminId, $detalle, gmdate('Y-m-d H:i:s')]);
        $pdo->commit();
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        // Sin PIN nuevos: se retira config.php para poder reintentar sin quedar bloqueado.
        if (is_file(inst_config_path())) {
            @unlink(inst_config_path());
        }
        error_log('[ebenezer-instalador] finalizar_instalacion: ' . get_class($e) . ' ' . $e->getCode());
        throw new InstaladorError('No se pudieron guardar la configuración final ni los PIN (código ' . (int) $e->getCode() . '). No se generó ningún PIN. Vuelve a intentarlo; si el problema persiste, revisa los permisos de la base de datos.');
    }

    // (c) Lock. Si falla, los PIN ya existen: se muestran igualmente con la instrucción manual.
    $lockError = null;
    try {
        escribir_lock();
    } catch (InstaladorError $e) {
        $lockError = $e->getMessage();
    }

    // (d) Limpieza de la sesión del instalador.
    unset($_SESSION['inst_db'], $_SESSION['inst_prefs'], $_SESSION['inst_admin_id'], $_SESSION['inst_ip_salt'], $_SESSION['inst_instalado_en'], $_SESSION['inst_csrf']);
    if (session_status() === PHP_SESSION_ACTIVE) {
        session_destroy();
    }

    // (e) Verificación con una conexión nueva creada a partir de config.php.
    $verificacion = [];
    $config = is_file(inst_config_path()) ? include inst_config_path() : null;
    $configOk = is_array($config) && isset($config['db']['host'], $config['db']['nombre'], $config['db']['usuario'], $config['db']['password']);
    $verificacion[] = ['config/config.php escrito', $configOk, $configOk ? 'Correcto' : 'No se pudo leer config/config.php'];
    $verificacion[] = ['config/instalar.lock escrito', is_file(inst_lock_path()), is_file(inst_lock_path()) ? 'Instalador bloqueado' : 'No se pudo escribir: crea config/instalar.lock manualmente'];
    if ($configOk) {
        try {
            $dsn = sprintf('mysql:host=%s;port=%d;dbname=%s;charset=utf8mb4', $config['db']['host'], (int) $config['db']['puerto'], $config['db']['nombre']);
            $nueva = new PDO($dsn, $config['db']['usuario'], $config['db']['password'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
            ]);
            $nueva->exec("SET time_zone = '+00:00'");
            $verificacion[] = ['Conexión nueva usando config/config.php', true, 'Conectado'];
            $valores = [];
            foreach ($nueva->query("SELECT clave, valor FROM config WHERE clave IN ('instalado', 'schema_version', 'moneda', 'inicio_semana')") as $fila) {
                $valores[$fila['clave']] = $fila['valor'];
            }
            $verificacion[] = ["config.instalado = '1'", ($valores['instalado'] ?? '') === '1', 'Valor: ' . ($valores['instalado'] ?? '(vacío)')];
            $verificacion[] = ['schema_version = 3', ($valores['schema_version'] ?? '') === '3', 'Valor: ' . ($valores['schema_version'] ?? '(vacío)')];
            $tablas = $nueva->query('SHOW TABLES')->fetchAll(PDO::FETCH_COLUMN);
            $verificacion[] = ['Tablas del esquema', count($tablas) >= 7, count($tablas) . ' tablas'];
            $admin = $nueva->prepare("SELECT COUNT(*) FROM credenciales WHERE perfil_id = ? AND tipo = 'password'");
            $admin->execute([$adminId]);
            $adminOk = (int) $admin->fetchColumn() === 1;
            $verificacion[] = ['Administrador con contraseña', $adminOk, $adminOk ? 'Listo para iniciar sesión' : 'No se encontró la credencial del administrador'];
            $pendientes = hay_pins_pendientes($nueva);
            $verificacion[] = ['Líderes activos sin PIN', !$pendientes, $pendientes ? 'Quedan líderes sin PIN: restablécelos desde el panel' : 'Todos tienen PIN'];
        } catch (Throwable $e) {
            $verificacion[] = ['Conexión nueva usando config/config.php', false, 'No se pudo verificar (código ' . (int) $e->getCode() . ')'];
        }
    }
    return [
        'pins' => $pins,
        'verificacion' => $verificacion,
        'lock_error' => $lockError,
        'instalado_en' => $instaladoEn,
        'admin_id' => $adminId,
    ];
}

/** Controlador del paso 6. */
function paso_finalizar(): void
{
    $errores = [];
    $resultado = null;
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        try {
            inst_csrf_exigir();
            $resultado = finalizar_instalacion();
        } catch (InstaladorError $e) {
            $errores[] = $e->getMessage();
        }
    }

    if ($resultado !== null) {
        if (!headers_sent()) {
            header('Cache-Control: no-store, no-cache, must-revalidate');
        }
        inst_cabecera(6, 'Instalación completada');
        if ($resultado['lock_error'] !== null) {
            echo '<div class="alerta alerta--error" role="alert"><strong>Atención:</strong> ' . e($resultado['lock_error']) . ' Los PIN se generaron correctamente, pero el instalador no quedó bloqueado automáticamente. Crea a mano el archivo <code>config/instalar.lock</code> o elimina <code>instalar.php</code> e <code>instalar-inc/</code>.</div>';
        }
        echo '<div class="alerta alerta--ok" role="status"><strong>Instalación finalizada.</strong> El instalador quedó bloqueado (config/instalar.lock) y la aplicación ya está disponible.</div>';
        echo '<h3>PIN iniciales</h3>';
        echo '<div class="alerta alerta--aviso" role="alert"><strong>Anota o imprime estos PIN ahora.</strong> Se muestran una sola vez y no se guardan en disco ni en la sesión. Cada líder deberá cambiarlos al entrar por primera vez.</div>';
        inst_tabla_pins($resultado['pins']);
        echo '<h3>Verificación final</h3>';
        inst_lista_checks($resultado['verificacion']);
        echo '<h3>Siguientes pasos</h3><ul class="lista">';
        echo '<li>Entrega los PIN a cada líder por un medio privado; no los publiques.</li>';
        echo '<li>Elimina <code>instalar.php</code>, <code>instalar-inc/</code> y <code>sql/</code> desde cPanel si no los necesitas (el lock y el .htaccess ya los protegen).</li>';
        echo '<li>Comprueba que <code>config/config.php</code> no se puede descargar desde el navegador y que la web usa HTTPS.</li></ul>';
        echo '<div class="acciones"><a class="boton boton--primario" href="index.html">Ir al inicio de sesión</a><a class="boton boton--secundario" href="registro.html">Ir al registro de líderes</a></div>';
        inst_pie();
        return;
    }

    // Pantalla previa (GET) o error (POST): resumen y botón para finalizar.
    $adminEmail = null;
    $pendientes = false;
    try {
        $pdo = inst_db();
        $adminId = $_SESSION['inst_admin_id'] ?? '';
        if (is_string($adminId) && $adminId !== '') {
            $stmt = $pdo->prepare('SELECT email FROM perfiles WHERE id = ? LIMIT 1');
            $stmt->execute([$adminId]);
            $fila = $stmt->fetch();
            $adminEmail = $fila ? (string) $fila['email'] : null;
        }
        $pendientes = hay_pins_pendientes($pdo);
    } catch (Throwable $e) {
        $errores[] = 'No se pudo consultar el estado de la base de datos. Vuelve al paso 2 si es necesario.';
    }
    $prefs = $_SESSION['inst_prefs'] ?? ['moneda' => 'Bs', 'inicio_semana' => 'lunes'];
    inst_cabecera(6, 'Paso 6 · PIN iniciales y finalizar');
    inst_alertas($errores);
    echo '<p>Al finalizar se realizarán estas acciones, en este orden:</p><ul class="lista">';
    echo '<li>Se escribirá <code>config/config.php</code> (atómico, permisos 640) con la conexión a la base, la sal de IP y la versión.</li>';
    echo '<li>Se marcará <code>config.instalado = 1</code>, se guardarán la moneda (<strong>' . e((string) $prefs['moneda']) . '</strong>) y el inicio de semana (<strong>' . e((string) $prefs['inicio_semana']) . '</strong>).</li>';
    echo '<li>Se generará un PIN aleatorio de 6 dígitos para cada líder activo que aún no tenga PIN' . ($pendientes ? '' : ' (ahora mismo no hay líderes pendientes)') . '. Los PIN se mostrarán una sola vez.</li>';
    echo '<li>Se escribirá <code>config/instalar.lock</code> y el instalador quedará bloqueado.</li></ul>';
    echo '<p>Administrador configurado: <strong>' . e($adminEmail !== null && $adminEmail !== '' ? $adminEmail : '(sin correo)') . '</strong>.</p>';
    echo '<form method="post" action="instalar.php?paso=6">';
    echo '<input type="hidden" name="csrf_token" value="' . e(inst_csrf_token()) . '">';
    echo '<div class="acciones"><button type="submit">Finalizar instalación</button></div>';
    echo '</form>';
    inst_pie();
}
