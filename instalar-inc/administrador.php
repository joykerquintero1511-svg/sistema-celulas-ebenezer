<?php
/**
 * instalar-inc/administrador.php — Paso 5: creación/enlace del administrador.
 * ----------------------------------------------------------------------------
 * Orden de búsqueda:
 *   1. Perfil con el email indicado: si es de administración (admin|lider_red),
 *      se actualiza y se le fija la contraseña; si es lider_celula → error.
 *   2. Perfil rol='admin' con email NULL más antiguo (administrador importado).
 *   3. Perfil admin nuevo con UUID v4.
 * La contraseña se guarda como hash (password_hash) en credenciales(tipo='password').
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

/**
 * Crea o enlaza el administrador y guarda su contraseña. Devuelve el id del perfil.
 * Ejecuta todo en una transacción.
 */
function crear_o_enlazar_admin(PDO $pdo, string $nombre, string $email, string $password): string
{
    $nombre = trim($nombre);
    $email = strtolower(trim($email));
    $largoNombre = mb_strlen($nombre, 'UTF-8');
    if ($largoNombre < 3 || $largoNombre > 120) {
        throw new InstaladorError('El nombre del administrador debe tener entre 3 y 120 caracteres.');
    }
    if (!inst_email_valido($email)) {
        throw new InstaladorError('El correo electrónico del administrador no es válido.');
    }
    $largoPassword = mb_strlen($password, 'UTF-8');
    if ($largoPassword < 8 || $largoPassword > 200) {
        throw new InstaladorError('La contraseña debe tener entre 8 y 200 caracteres.');
    }

    $pdo->beginTransaction();
    try {
        $ahora = gmdate('Y-m-d H:i:s');
        $id = null;

        $stmt = $pdo->prepare('SELECT * FROM perfiles WHERE email = ? LIMIT 1 FOR UPDATE');
        $stmt->execute([$email]);
        $existente = $stmt->fetch();
        if ($existente) {
            if (!in_array($existente['rol'], ['admin', 'lider_red'], true)) {
                throw new InstaladorError('Ese correo electrónico ya pertenece a un perfil de líder (no de administración). Usa otro correo para el administrador.');
            }
            $pdo->prepare('UPDATE perfiles SET nombre_completo = ?, aprobado = 1, suspendido_en = NULL, sesion_version = sesion_version + 1, updated_at = ? WHERE id = ?')
                ->execute([$nombre, $ahora, $existente['id']]);
            $id = (string) $existente['id'];
        } else {
            $stmt = $pdo->prepare("SELECT id FROM perfiles WHERE rol = 'admin' AND email IS NULL ORDER BY created_at ASC, id ASC LIMIT 1 FOR UPDATE");
            $stmt->execute();
            $huerfano = $stmt->fetchColumn();
            if ($huerfano !== false) {
                $pdo->prepare('UPDATE perfiles SET nombre_completo = ?, email = ?, aprobado = 1, suspendido_en = NULL, sesion_version = sesion_version + 1, updated_at = ? WHERE id = ?')
                    ->execute([$nombre, $email, $ahora, $huerfano]);
                $id = (string) $huerfano;
            } else {
                $id = inst_uuid_v4();
                $pdo->prepare(
                    "INSERT INTO perfiles (id, nombre_completo, rol, email, telefono, nombre_celula, categoria_predeterminada,
                        red, sector, anfitrion, aprobado, suspendido_en, sesion_version, created_at, updated_at)
                     VALUES (?, ?, 'admin', ?, NULL, NULL, NULL, NULL, NULL, NULL, 1, NULL, 1, ?, ?)"
                )->execute([$id, $nombre, $email, $ahora, $ahora]);
            }
        }

        $hash = password_hash($password, PASSWORD_DEFAULT);
        $pdo->prepare(
            "INSERT INTO credenciales (perfil_id, tipo, hash, requiere_cambio, intentos_fallidos, bloqueado_hasta, actualizado_en)
             VALUES (?, 'password', ?, 0, 0, NULL, ?)
             ON DUPLICATE KEY UPDATE hash = VALUES(hash), requiere_cambio = 0, intentos_fallidos = 0,
                 bloqueado_hasta = NULL, actualizado_en = VALUES(actualizado_en)"
        )->execute([$id, $hash, $ahora]);
        $pdo->commit();
        return $id;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        if ($e instanceof InstaladorError) {
            throw $e;
        }
        throw new InstaladorError('No se pudo crear o enlazar el administrador en la base de datos. Inténtalo de nuevo.');
    }
}

/** Controlador del paso 5. */
function paso_admin(): void
{
    $errores = [];
    $valores = ['nombre_completo' => '', 'email' => ''];
    if (($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
        $valores['nombre_completo'] = isset($_POST['nombre_completo']) && is_string($_POST['nombre_completo']) ? trim($_POST['nombre_completo']) : '';
        $valores['email'] = isset($_POST['email']) && is_string($_POST['email']) ? strtolower(trim($_POST['email'])) : '';
        $password = isset($_POST['password']) && is_string($_POST['password']) ? $_POST['password'] : '';
        $confirmacion = isset($_POST['password_confirmar']) && is_string($_POST['password_confirmar']) ? $_POST['password_confirmar'] : '';
        try {
            inst_csrf_exigir();
            $largoNombre = mb_strlen($valores['nombre_completo'], 'UTF-8');
            if ($largoNombre < 3 || $largoNombre > 120) {
                $errores[] = 'El nombre completo debe tener entre 3 y 120 caracteres.';
            }
            if (!inst_email_valido($valores['email'])) {
                $errores[] = 'Ingresa un correo electrónico válido (se usará para iniciar sesión en el panel).';
            }
            $largoPassword = mb_strlen($password, 'UTF-8');
            if ($largoPassword < 8) {
                $errores[] = 'La contraseña debe tener al menos 8 caracteres. Se recomienda una frase larga.';
            } elseif ($largoPassword > 200) {
                $errores[] = 'La contraseña no puede superar los 200 caracteres.';
            }
            if ($password !== $confirmacion) {
                $errores[] = 'Las dos contraseñas no coinciden.';
            }
            if ($errores === []) {
                $id = crear_o_enlazar_admin(inst_db(), $valores['nombre_completo'], $valores['email'], $password);
                $_SESSION['inst_admin_id'] = $id;
                inst_marcar_paso(5);
                redirigir_paso(6);
            }
        } catch (InstaladorError $e) {
            $errores[] = $e->getMessage();
        }
    }

    inst_cabecera(5, 'Paso 5 · Administrador del sistema');
    inst_alertas($errores);
    echo '<p>Esta cuenta accede al panel de administración con <strong>correo electrónico y contraseña</strong>. Si importaste un administrador sin correo (perfil <code>admin</code> sin email), se enlazará con ese perfil conservando su historial; si no, se creará uno nuevo.</p>';
    echo '<form method="post" action="instalar.php?paso=5" autocomplete="off">';
    echo '<input type="hidden" name="csrf_token" value="' . e(inst_csrf_token()) . '">';
    echo '<div class="campo"><label for="nombre_completo">Nombre completo</label><input type="text" id="nombre_completo" name="nombre_completo" maxlength="120" value="' . e($valores['nombre_completo']) . '" required></div>';
    echo '<div class="campo"><label for="email">Correo electrónico</label><input type="email" id="email" name="email" maxlength="190" value="' . e($valores['email']) . '" required><small>Se guarda en minúsculas. Solo lo escribe el instalador; no se edita desde la API.</small></div>';
    echo '<div class="campo"><label for="password">Contraseña (mínimo 8 caracteres)</label><input type="password" id="password" name="password" maxlength="200" autocomplete="new-password" required></div>';
    echo '<div class="campo"><label for="password_confirmar">Repite la contraseña</label><input type="password" id="password_confirmar" name="password_confirmar" maxlength="200" autocomplete="new-password" required></div>';
    echo '<div class="acciones"><button type="submit">Guardar administrador y continuar</button></div>';
    echo '</form>';
    inst_pie();
}
