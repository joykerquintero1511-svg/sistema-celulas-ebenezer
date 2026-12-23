<?php
/**
 * api/lib/auditoria.php — Registro de acciones administrativas relevantes.
 * ----------------------------------------------------------------------------
 * El detalle es JSON sin contraseñas, PIN, hashes, tokens ni datos personales
 * completos (solo ids y nombres de campo). Nunca lanza: si falla, va a error_log.
 */
if (!defined('EBENEZER_API')) { http_response_code(404); exit; }

/**
 * Inserta una fila en `auditoria` con el actor indicado o, si no se pasa, el
 * del slot activo (admin o líder), y el hash de la IP. El actor explícito sirve
 * para acciones que invalidan el propio slot (p. ej. degradar el rol propio).
 * Best-effort: los fallos no interrumpen la operación.
 */
function auditar(string $accion, ?string $entidad = null, ?string $entidadId = null, array $detalle = [], ?array $actor = null): void
{
    try {
        $actorId = null;
        $actorRol = null;
        $perfil = $actor;
        if (!is_array($perfil)) {
            $perfil = sesion_slot('admin');
            if (!$perfil) {
                $perfil = sesion_slot('lider');
            }
        }
        if ($perfil) {
            $actorId = (string) $perfil['id'];
            $actorRol = (string) $perfil['rol'];
        }
        $ip = isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : '';
        $sal = cfg_seguridad()['ip_salt'];
        $ipHash = hash('sha256', $ip . '|' . $sal);
        $json = $detalle === [] ? null : json_encode($detalle, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if (is_string($json) && mb_strlen($json, 'UTF-8') > 1000) {
            $json = mb_substr($json, 0, 1000, 'UTF-8');
        }
        $stmt = db()->prepare(
            'INSERT INTO auditoria (actor_id, actor_rol, accion, entidad, entidad_id, detalle, ip_hash, creado_en)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$actorId, $actorRol, $accion, $entidad, $entidadId, $json, $ipHash, db_ahora()]);
    } catch (Throwable $e) {
        error_log('[ebenezer] auditar(' . $accion . '): ' . $e->getCode());
    }
}
