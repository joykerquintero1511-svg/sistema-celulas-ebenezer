<?php
/**
 * api/lib/validacion.php — Validadores y normalizadores compartidos por la API.
 * ----------------------------------------------------------------------------
 * Reproducen las reglas del contrato (API_CONTRACT_HOSTING.yaml → validation)
 * y del cliente (js/api.js, js/lider.js) para que los mensajes coincidan.
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

/**
 * PIN válido: 4 a 8 dígitos, ni todos iguales ni secuencia ascendente/descendente.
 * Mismo algoritmo que app_pin_valido() del esquema Supabase.
 */
function pin_valido(string $pin): bool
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

/**
 * Normaliza un teléfono: quita espacios, guiones, paréntesis y puntos;
 * conserva el signo + inicial.
 */
function normalizar_telefono(string $tel): string
{
    return preg_replace('/[\s\-().]+/u', '', $tel) ?? '';
}

/** Teléfono normalizado con 7 a 15 dígitos y + opcional. */
function telefono_valido(string $tel): bool
{
    return (bool) preg_match('/^\+?[0-9]{7,15}$/', normalizar_telefono($tel));
}

/** Correo con forma básica y longitud máxima de la columna. */
function email_valido(string $email): bool
{
    return mb_strlen($email, 'UTF-8') <= 190
        && (bool) preg_match('/^[^\s@]+@[^\s@]+\.[^\s@]+$/u', $email);
}

/** UUID en minúsculas (formato 8-4-4-4-12). */
function uuid_valido(string $id): bool
{
    return (bool) preg_match('/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/', $id);
}

/** Genera un UUID v4 en minúsculas a partir de random_bytes. */
function uuid_v4(): string
{
    $bytes = random_bytes(16);
    $bytes[6] = chr((ord($bytes[6]) & 0x0f) | 0x40);
    $bytes[8] = chr((ord($bytes[8]) & 0x3f) | 0x80);
    $hex = bin2hex($bytes);
    return substr($hex, 0, 8) . '-' . substr($hex, 8, 4) . '-' . substr($hex, 12, 4) . '-'
        . substr($hex, 16, 4) . '-' . substr($hex, 20, 12);
}

/** Fecha de calendario real en formato YYYY-MM-DD. */
function fecha_iso_valida(string $fecha): bool
{
    if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $fecha, $m)) {
        return false;
    }
    return checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
}

/** Fecha de hoy (YYYY-MM-DD) en America/Caracas. */
function hoy_caracas(): string
{
    try {
        $zona = new DateTimeZone('America/Caracas');
    } catch (Throwable $e) {
        $zona = new DateTimeZone('UTC');
    }
    return (new DateTimeImmutable('now', $zona))->format('Y-m-d');
}

/**
 * Convierte un valor a entero truncando hacia cero (como Math.trunc de JS).
 * null, '' o un valor no numérico devuelven $defecto.
 */
function a_entero($valor, ?int $defecto = 0): ?int
{
    if ($valor === null || $valor === '') {
        return $defecto;
    }
    if (is_bool($valor)) {
        return $valor ? 1 : 0;
    }
    if (is_int($valor)) {
        return $valor;
    }
    if (is_float($valor)) {
        return is_finite($valor) ? (int) $valor : $defecto;
    }
    if (is_string($valor)) {
        $texto = trim($valor);
        if ($texto === '' || !is_numeric($texto)) {
            return $defecto;
        }
        $numero = (float) $texto;
        if (!is_finite($numero) || abs($numero) > (float) PHP_INT_MAX) {
            return $defecto;
        }
        return (int) $numero;
    }
    return $defecto;
}

/**
 * Texto recortado y limpio: null si está vacío o no es escalar; si excede
 * $max caracteres se recorta (uso en importación y campos opcionales).
 */
function a_texto_limpio($valor, int $max): ?string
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
 * Ofrenda: texto decimal con coma o punto (máx. 2 decimales), 0..999999999.99.
 * Devuelve el monto formateado "125.50" (listo para DECIMAL(12,2)) o null
 * cuando el valor está vacío. En caso de valor inválido devuelve null y deja
 * el motivo en $error. Se opera con centavos enteros (sin float).
 */
function ofrenda_a_decimal($valor, ?string &$error = null): ?string
{
    $error = null;
    if ($valor === null || $valor === '') {
        return null;
    }
    $maximoCentavos = 99999999999; // 999999999.99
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
    $enteros = (int) $partes[0];
    $decimales = isset($partes[1]) ? str_pad($partes[1], 2, '0') : '00';
    $centavos = $enteros * 100 + (int) $decimales;
    if ($centavos > $maximoCentavos) {
        $error = 'ofrenda';
        return null;
    }
    return sprintf('%d.%02d', intdiv($centavos, 100), $centavos % 100);
}
