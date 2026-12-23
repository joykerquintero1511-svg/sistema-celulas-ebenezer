<?php
/**
 * api/lib/db.php — Conexión PDO única por petición, transacciones y utilidades.
 * ----------------------------------------------------------------------------
 * PDO MySQL con sentencias preparadas nativas (sin emulación), UTF-8 y zona
 * horaria UTC en la conexión: todas las fechas/horas se guardan en UTC.
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

/**
 * Devuelve la conexión PDO (una por petición).
 */
function db(): PDO
{
    static $pdo = null;
    if ($pdo instanceof PDO) {
        return $pdo;
    }
    $c = cfg_db();
    $dsn = sprintf(
        'mysql:host=%s;port=%d;dbname=%s;charset=%s',
        $c['host'],
        (int) $c['puerto'],
        $c['nombre'],
        $c['charset']
    );
    $pdo = new PDO($dsn, $c['usuario'], $c['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
        PDO::ATTR_TIMEOUT => 5,
    ]);
    $pdo->exec("SET time_zone = '+00:00'");
    return $pdo;
}

/**
 * Ejecuta $fn(PDO) dentro de una transacción: commit si retorna, rollback si lanza.
 */
function db_transaccion(callable $fn)
{
    $pdo = db();
    $pdo->beginTransaction();
    try {
        $resultado = $fn($pdo);
        if ($pdo->inTransaction()) {
            $pdo->commit();
        }
        return $resultado;
    } catch (Throwable $e) {
        if ($pdo->inTransaction()) {
            $pdo->rollBack();
        }
        throw $e;
    }
}

/** Fecha/hora actual en UTC con formato DATETIME de MySQL. */
function db_ahora(): string
{
    return gmdate('Y-m-d H:i:s');
}

/** ¿La excepción es una violación de clave única (error 1062 de MySQL/MariaDB)? */
function db_es_duplicado(PDOException $e): bool
{
    if ((string) $e->getCode() !== '23000') {
        return false;
    }
    return isset($e->errorInfo[1]) && (int) $e->errorInfo[1] === 1062;
}
