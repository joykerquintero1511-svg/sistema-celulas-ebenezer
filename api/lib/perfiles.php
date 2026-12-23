<?php
/**
 * api/lib/perfiles.php — Administración de perfiles (panel): listar, editar
 * metadatos, aprobar con PIN, suspender y restablecer PIN.
 * ----------------------------------------------------------------------------
 * Todas las mutaciones usan transacción y bloqueo FOR UPDATE con un orden fijo
 * para evitar deadlocks: primero el conjunto de administradores activos y luego
 * la fila objetivo. Cada mutación deja fila en `auditoria` (sin secretos).
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

const EB_ROLES = ['admin', 'lider_red', 'lider_celula'];
const EB_ROLES_ADMIN = ['admin', 'lider_red'];

/** Exige slot admin válido (rol admin|lider_red, perfil activo); si no → 403. */
function exigir_admin(): array
{
    $perfil = sesion_slot('admin');
    if (!$perfil) {
        api_error('NO_AUTORIZADO', [], 403);
    }
    return $perfil;
}

/**
 * Bloquea el conjunto de administradores activos (orden estable por id).
 * Devuelve la lista de ids bloqueados.
 */
function bloquear_admins(PDO $pdo): array
{
    $stmt = $pdo->query("SELECT id FROM perfiles WHERE rol IN ('admin','lider_red') AND aprobado = 1 AND suspendido_en IS NULL ORDER BY id FOR UPDATE");
    return array_map('strval', $stmt->fetchAll(PDO::FETCH_COLUMN));
}

/** Perfil por id; con $bloquear = true lo bloquea FOR UPDATE. */
function perfil_por_id(PDO $pdo, string $id, bool $bloquear = false): ?array
{
    $sql = 'SELECT * FROM perfiles WHERE id = ? LIMIT 1' . ($bloquear ? ' FOR UPDATE' : '');
    $stmt = $pdo->prepare($sql);
    $stmt->execute([$id]);
    $fila = $stmt->fetch();
    return $fila ?: null;
}

/** Cuenta administradores activos distintos del perfil indicado. */
function contar_otros_admins(PDO $pdo, string $exceptoId): int
{
    $stmt = $pdo->prepare("SELECT COUNT(*) FROM perfiles WHERE rol IN ('admin','lider_red') AND aprobado = 1 AND suspendido_en IS NULL AND id <> ?");
    $stmt->execute([$exceptoId]);
    return (int) $stmt->fetchColumn();
}

/** Upsert de la credencial PIN con requiere_cambio = 1 y contadores reiniciados. */
function guardar_pin_inicial(PDO $pdo, string $perfilId, string $pin): void
{
    $hash = password_hash($pin, PASSWORD_DEFAULT);
    $ahora = db_ahora();
    $pdo->prepare(
        "INSERT INTO credenciales (perfil_id, tipo, hash, requiere_cambio, intentos_fallidos, bloqueado_hasta, actualizado_en)
         VALUES (?, 'pin', ?, 1, 0, NULL, ?)
         ON DUPLICATE KEY UPDATE hash = VALUES(hash), requiere_cambio = 1, intentos_fallidos = 0,
             bloqueado_hasta = NULL, actualizado_en = VALUES(actualizado_en)"
    )->execute([$perfilId, $hash, $ahora]);
}

/** GET perfiles — listado completo ordenado (aprobado ASC, nombre ASC). */
function accion_perfiles(): array
{
    exigir_admin();
    $filas = db()->query('SELECT * FROM perfiles ORDER BY aprobado ASC, nombre_completo ASC, id ASC')->fetchAll();
    return ['ok' => true, 'perfiles' => array_map('perfil_publico', $filas)];
}

/**
 * Normaliza un campo de texto opcional de perfil.
 * Devuelve [true, valor|null] si es válido o [false, null] si no.
 */
function perfil_texto_opcional($valor, int $max): array
{
    if ($valor === null) {
        return [true, null];
    }
    if (!is_scalar($valor)) {
        return [false, null];
    }
    $texto = trim((string) $valor);
    if ($texto === '') {
        return [true, null];
    }
    if (mb_strlen($texto, 'UTF-8') > $max) {
        return [false, null];
    }
    return [true, $texto];
}

/** POST perfil_actualizar {id, cambios} */
function accion_perfil_actualizar(): array
{
    csrf_exigir();
    $actor = exigir_admin();
    $d = leer_json();
    $id = is_string($d['id'] ?? null) ? $d['id'] : '';
    if ($id === '' || !uuid_valido($id)) {
        api_error('NO_ENCONTRADO');
    }
    $cambios = $d['cambios'] ?? null;
    if (!is_array($cambios)) {
        api_error('VALIDACION', ['campos' => []]);
    }

    $cuerpo = [];
    $erroneos = [];
    // Lista blanca: claves desconocidas (email, aprobado, suspendido_en, sesion_version, id…) se ignoran.
    if (array_key_exists('nombre_completo', $cambios)) {
        $nombre = is_scalar($cambios['nombre_completo']) ? trim((string) $cambios['nombre_completo']) : '';
        $largo = mb_strlen($nombre, 'UTF-8');
        if ($largo < 3 || $largo > 120) {
            $erroneos['nombre_completo'] = 'El nombre debe tener entre 3 y 120 caracteres.';
        }
        $cuerpo['nombre_completo'] = $nombre;
    }
    if (array_key_exists('rol', $cambios)) {
        $rol = is_string($cambios['rol']) ? $cambios['rol'] : '';
        if (!in_array($rol, EB_ROLES, true)) {
            $erroneos['rol'] = 'Selecciona un rol.';
        }
        $cuerpo['rol'] = $rol;
    }
    if (array_key_exists('categoria_predeterminada', $cambios)) {
        $valor = $cambios['categoria_predeterminada'];
        if ($valor === null || $valor === '') {
            $cuerpo['categoria_predeterminada'] = null;
        } elseif (is_string($valor) && in_array($valor, EB_CATEGORIAS, true)) {
            $cuerpo['categoria_predeterminada'] = $valor;
        } else {
            $erroneos['categoria_predeterminada'] = 'Categoría no válida.';
        }
    }
    if (array_key_exists('telefono', $cambios)) {
        $tel = normalizar_telefono(is_scalar($cambios['telefono']) ? (string) $cambios['telefono'] : '');
        if ($tel === '') {
            $cuerpo['telefono'] = null;
        } elseif (!telefono_valido($tel)) {
            $erroneos['telefono'] = 'Ingresa un número de teléfono válido (7 a 15 dígitos; puedes iniciar con +).';
        } else {
            $cuerpo['telefono'] = $tel;
        }
    }
    if (array_key_exists('nombre_celula', $cambios)) {
        [$ok, $valor] = perfil_texto_opcional($cambios['nombre_celula'], 120);
        if (!$ok) {
            $erroneos['nombre_celula'] = 'El nombre de la célula no puede superar los 120 caracteres.';
        }
        $cuerpo['nombre_celula'] = $valor;
    }
    foreach (['red', 'sector'] as $campo) {
        if (array_key_exists($campo, $cambios)) {
            [$ok, $valor] = perfil_texto_opcional($cambios[$campo], 100);
            if (!$ok) {
                $erroneos[$campo] = 'El campo no puede superar los 100 caracteres.';
            }
            $cuerpo[$campo] = $valor;
        }
    }
    if (array_key_exists('anfitrion', $cambios)) {
        [$ok, $valor] = perfil_texto_opcional($cambios['anfitrion'], 150);
        if (!$ok) {
            $erroneos['anfitrion'] = 'El anfitrión no puede superar los 150 caracteres.';
        }
        $cuerpo['anfitrion'] = $valor;
    }
    if ($erroneos !== []) {
        api_error('VALIDACION', ['campos' => $erroneos]);
    }
    if ($cuerpo === []) {
        api_error('VALIDACION', ['campos' => []]);
    }

    try {
        $resultado = db_transaccion(function (PDO $pdo) use ($id, $cuerpo, $actor): array {
            bloquear_admins($pdo);
            $perfil = perfil_por_id($pdo, $id, true);
            if (!$perfil) {
                return ['estado' => 'no_encontrado'];
            }
            $eraAdminActivo = in_array($perfil['rol'], EB_ROLES_ADMIN, true)
                && (int) $perfil['aprobado'] === 1 && $perfil['suspendido_en'] === null;
            $revocar = false;
            if (isset($cuerpo['rol']) && !in_array($cuerpo['rol'], EB_ROLES_ADMIN, true) && $eraAdminActivo) {
                if (contar_otros_admins($pdo, $id) === 0) {
                    return ['estado' => 'ultimo_admin'];
                }
                $revocar = true;
            }
            $sets = [];
            $valores = [];
            foreach ($cuerpo as $columna => $valor) {
                $sets[] = $columna . ' = ?';
                $valores[] = $valor;
            }
            $sets[] = 'updated_at = ?';
            $valores[] = db_ahora();
            if ($revocar) {
                $sets[] = 'sesion_version = sesion_version + 1';
            }
            $valores[] = $id;
            try {
                $pdo->prepare('UPDATE perfiles SET ' . implode(', ', $sets) . ' WHERE id = ?')->execute($valores);
            } catch (PDOException $e) {
                if (db_es_duplicado($e)) {
                    return ['estado' => 'telefono_duplicado'];
                }
                throw $e;
            }
            return ['estado' => 'ok'];
        });
    } catch (PDOException $e) {
        if (db_es_duplicado($e)) {
            api_error('VALIDACION', ['campos' => ['telefono' => 'Este número de teléfono ya está registrado en otro perfil.']]);
        }
        throw $e;
    }

    if ($resultado['estado'] === 'no_encontrado') {
        api_error('NO_ENCONTRADO');
    }
    if ($resultado['estado'] === 'ultimo_admin') {
        api_error('ULTIMO_ADMIN');
    }
    if ($resultado['estado'] === 'telefono_duplicado') {
        api_error('VALIDACION', ['campos' => ['telefono' => 'Este número de teléfono ya está registrado en otro perfil.']]);
    }
    // El actor se pasa explícitamente: si se degradó su propio rol, su slot ya no valida.
    auditar('perfil_actualizar', 'perfil', $id, ['campos' => array_keys($cuerpo)], $actor);
    return ['ok' => true];
}

/** POST admin_aprobar {id, pin} — activa/reactiva un líder y le asigna PIN. */
function accion_admin_aprobar(): array
{
    csrf_exigir();
    $actor = exigir_admin();
    $d = leer_json();
    $id = is_string($d['id'] ?? null) ? $d['id'] : '';
    $pin = is_scalar($d['pin'] ?? null) ? (string) $d['pin'] : '';
    if (!pin_valido($pin)) {
        api_error('PIN_INVALIDO', ['mensaje' => mensaje_catalogo('PIN_INVALIDO')], 200, mensaje_catalogo('PIN_INVALIDO'));
    }
    if ($id === '' || !uuid_valido($id)) {
        api_error('NO_ENCONTRADO');
    }
    $resultado = db_transaccion(function (PDO $pdo) use ($id, $pin, $actor): array {
        bloquear_admins($pdo);
        $perfil = perfil_por_id($pdo, $id, true);
        if (!$perfil) {
            return ['estado' => 'no_encontrado'];
        }
        if ($perfil['rol'] === 'admin' || $perfil['id'] === $actor['id']) {
            return ['estado' => 'no_permitido'];
        }
        $ahora = db_ahora();
        guardar_pin_inicial($pdo, $id, $pin);
        $pdo->prepare('UPDATE perfiles SET aprobado = 1, suspendido_en = NULL, sesion_version = sesion_version + 1, updated_at = ? WHERE id = ?')
            ->execute([$ahora, $id]);
        return ['estado' => 'ok'];
    });
    if ($resultado['estado'] === 'no_encontrado') {
        api_error('NO_ENCONTRADO');
    }
    if ($resultado['estado'] === 'no_permitido') {
        api_error('NO_PERMITIDO');
    }
    auditar('admin_aprobar', 'perfil', $id);
    return ['ok' => true];
}

/** POST admin_suspender {id} — suspende y revoca las sesiones del líder. */
function accion_admin_suspender(): array
{
    csrf_exigir();
    $actor = exigir_admin();
    $d = leer_json();
    $id = is_string($d['id'] ?? null) ? $d['id'] : '';
    if ($id === '' || !uuid_valido($id)) {
        api_error('NO_ENCONTRADO');
    }
    $resultado = db_transaccion(function (PDO $pdo) use ($id, $actor): array {
        bloquear_admins($pdo);
        $perfil = perfil_por_id($pdo, $id, true);
        if (!$perfil) {
            return ['estado' => 'no_encontrado'];
        }
        if ($perfil['rol'] === 'admin' || $perfil['id'] === $actor['id']) {
            return ['estado' => 'no_permitido'];
        }
        $ahora = db_ahora();
        $pdo->prepare('UPDATE perfiles SET aprobado = 0, suspendido_en = COALESCE(suspendido_en, ?), sesion_version = sesion_version + 1, updated_at = ? WHERE id = ?')
            ->execute([$ahora, $ahora, $id]);
        return ['estado' => 'ok'];
    });
    if ($resultado['estado'] === 'no_encontrado') {
        api_error('NO_ENCONTRADO');
    }
    if ($resultado['estado'] === 'no_permitido') {
        api_error('NO_PERMITIDO');
    }
    auditar('admin_suspender', 'perfil', $id);
    return ['ok' => true];
}

/** POST admin_restablecer_pin {id, pin} — asigna PIN nuevo y revoca sesiones. */
function accion_admin_restablecer_pin(): array
{
    csrf_exigir();
    $actor = exigir_admin();
    $d = leer_json();
    $id = is_string($d['id'] ?? null) ? $d['id'] : '';
    $pin = is_scalar($d['pin'] ?? null) ? (string) $d['pin'] : '';
    if (!pin_valido($pin)) {
        api_error('PIN_INVALIDO', ['mensaje' => mensaje_catalogo('PIN_INVALIDO')], 200, mensaje_catalogo('PIN_INVALIDO'));
    }
    if ($id === '' || !uuid_valido($id)) {
        api_error('NO_ENCONTRADO');
    }
    $resultado = db_transaccion(function (PDO $pdo) use ($id, $pin, $actor): array {
        bloquear_admins($pdo);
        $perfil = perfil_por_id($pdo, $id, true);
        if (!$perfil) {
            return ['estado' => 'no_encontrado'];
        }
        if ($perfil['rol'] === 'admin' || $perfil['id'] === $actor['id']) {
            return ['estado' => 'no_permitido'];
        }
        $ahora = db_ahora();
        guardar_pin_inicial($pdo, $id, $pin);
        $pdo->prepare('UPDATE perfiles SET sesion_version = sesion_version + 1, updated_at = ? WHERE id = ?')
            ->execute([$ahora, $id]);
        return ['estado' => 'ok'];
    });
    if ($resultado['estado'] === 'no_encontrado') {
        api_error('NO_ENCONTRADO');
    }
    if ($resultado['estado'] === 'no_permitido') {
        api_error('NO_PERMITIDO');
    }
    auditar('admin_restablecer_pin', 'perfil', $id);
    return ['ok' => true];
}
