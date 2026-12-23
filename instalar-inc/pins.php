<?php
/**
 * instalar-inc/pins.php — Generación de PIN iniciales para líderes activos.
 * ----------------------------------------------------------------------------
 * Los PIN se generan en memoria con random_int (6 dígitos, válidos: ni
 * repetidos ni secuenciales), se guardan solo como hash y se devuelven a la
 * página final para mostrarlos UNA sola vez. Nunca se escriben en disco ni en
 * la sesión.
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

/** PIN válido: 4 a 8 dígitos, ni todos iguales ni secuencia ascendente/descendente. */
function inst_pin_valido(string $pin): bool
{
    if (!preg_match('/^[0-9]{4,8}$/', $pin)) {
        return false;
    }
    $largo = strlen($pin);
    $asc = true;
    $desc = true;
    $igual = true;
    for ($i = 1; $i < $largo; $i++) {
        $actual = ord($pin[$i]);
        $previo = ord($pin[$i - 1]);
        if ($actual !== $previo + 1) { $asc = false; }
        if ($actual !== $previo - 1) { $desc = false; }
        if ($actual !== $previo) { $igual = false; }
    }
    return !($igual || $asc || $desc);
}

/** Genera un PIN aleatorio de 6 dígitos que cumple inst_pin_valido(). */
function generar_pin(): string
{
    for ($intento = 0; $intento < 1000; $intento++) {
        $pin = sprintf('%06d', random_int(0, 999999));
        if (inst_pin_valido($pin)) {
            return $pin;
        }
    }
    // Fallback teóricamente inalcanzable: empieza en 9 y termina en 0, por lo que
    // nunca es repetido ni secuencial; los dígitos intermedios son aleatorios.
    return '9' . random_int(0, 9) . random_int(0, 9) . random_int(0, 9) . random_int(0, 9) . '0';
}

/**
 * Genera e inserta (dentro de la transacción del llamador) un PIN para cada
 * perfil activo (lider_celula|lider_red, aprobado=1, sin suspensión) que aún no
 * tiene credencial tipo 'pin'. Devuelve [['nombre_completo','telefono','pin'], ...].
 */
function generar_pins_iniciales(PDO $pdo): array
{
    $stmt = $pdo->query(
        "SELECT p.id, p.nombre_completo, p.telefono
           FROM perfiles p
          WHERE p.rol IN ('lider_celula','lider_red')
            AND p.aprobado = 1
            AND p.suspendido_en IS NULL
            AND NOT EXISTS (SELECT 1 FROM credenciales c WHERE c.perfil_id = p.id AND c.tipo = 'pin')
          ORDER BY p.nombre_completo ASC, p.id ASC
          FOR UPDATE"
    );
    $perfiles = $stmt->fetchAll();
    $ins = $pdo->prepare(
        "INSERT INTO credenciales (perfil_id, tipo, hash, requiere_cambio, intentos_fallidos, bloqueado_hasta, actualizado_en)
         VALUES (?, 'pin', ?, 1, 0, NULL, ?)"
    );
    $lista = [];
    foreach ($perfiles as $perfil) {
        $pin = generar_pin();
        $ins->execute([$perfil['id'], password_hash($pin, PASSWORD_DEFAULT), gmdate('Y-m-d H:i:s')]);
        $lista[] = [
            'nombre_completo' => (string) $perfil['nombre_completo'],
            'telefono' => $perfil['telefono'] !== null ? (string) $perfil['telefono'] : '',
            'pin' => $pin,
        ];
    }
    return $lista;
}

/** ¿Quedan líderes activos sin credencial PIN (pendientes de PIN inicial)? */
function hay_pins_pendientes(PDO $pdo): bool
{
    $stmt = $pdo->query(
        "SELECT COUNT(*)
           FROM perfiles p
          WHERE p.rol IN ('lider_celula','lider_red')
            AND p.aprobado = 1
            AND p.suspendido_en IS NULL
            AND NOT EXISTS (SELECT 1 FROM credenciales c WHERE c.perfil_id = p.id AND c.tipo = 'pin')"
    );
    return (int) $stmt->fetchColumn() > 0;
}
