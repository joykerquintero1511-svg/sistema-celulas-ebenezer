<?php
/**
 * instalar-inc/vista.php — Layout HTML del asistente (sin scripts inline ni
 * atributos on*=, compatible con la CSP de la raíz). Toda salida se escapa.
 */
if (!defined('EBENEZER_INSTALADOR')) { http_response_code(404); exit; }

const INST_PASOS = [
    1 => 'Entorno y preferencias',
    2 => 'Base de datos',
    3 => 'Esquema',
    4 => 'Importación (opcional)',
    5 => 'Administrador',
    6 => 'PIN y finalizar',
];

/** Cabecera del documento con indicador de pasos y aviso de instalador público. */
function inst_cabecera(int $paso, string $titulo): void
{
    // Con el lock escrito la instalación está completa (la sesión del instalador ya se destruyó).
    $max = instalador_bloqueado() === 'lock' ? 6 : inst_paso_actual();
    echo '<!DOCTYPE html><html lang="es"><head><meta charset="utf-8">';
    echo '<meta name="viewport" content="width=device-width, initial-scale=1">';
    echo '<meta name="robots" content="noindex,nofollow">';
    echo '<title>' . e($titulo) . ' | Instalador Red Ebenezer</title>';
    echo '<style>'
        . ':root{--tinta:#1c2434;--suave:#5b6577;--borde:#d7dce8;--fondo:#f4f6fb;--azul:#1d4ed8;--azul-osc:#173ea8;--ok:#166534;--ok-fondo:#e8f7ee;--err:#991b1b;--err-fondo:#fdecec;--aviso:#92400e;--aviso-fondo:#fff7e6}'
        . '*{box-sizing:border-box}'
        . 'body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:var(--fondo);color:var(--tinta);margin:0;padding:1.25rem;line-height:1.5}'
        . 'main{max-width:52rem;margin:0 auto}'
        . 'header.inst{display:flex;flex-wrap:wrap;gap:.75rem;align-items:center;justify-content:space-between;margin-bottom:1rem}'
        . 'header.inst h1{font-size:1.35rem;margin:0}'
        . '.version{color:var(--suave);font-size:.9rem}'
        . 'ol.pasos{display:flex;flex-wrap:wrap;gap:.4rem;list-style:none;padding:0;margin:0 0 1rem}'
        . 'ol.pasos li{border:1px solid var(--borde);background:#fff;border-radius:999px;padding:.25rem .7rem;font-size:.8rem;color:var(--suave)}'
        . 'ol.pasos li.actual{border-color:var(--azul);color:var(--azul);font-weight:600}'
        . 'ol.pasos li.hecho{border-color:var(--ok);color:var(--ok)}'
        . 'section.tarjeta{background:#fff;border:1px solid var(--borde);border-radius:12px;padding:1.5rem;box-shadow:0 4px 18px rgba(16,24,40,.06);margin-bottom:1rem}'
        . 'h2{font-size:1.15rem;margin:0 0 .75rem}'
        . 'h3{font-size:1rem;margin:1.25rem 0 .5rem}'
        . 'p{margin:.5rem 0}'
        . '.alerta{border-radius:8px;padding:.75rem 1rem;margin:.75rem 0;border:1px solid transparent}'
        . '.alerta ul{margin:0;padding-left:1.2rem}'
        . '.alerta--error{background:var(--err-fondo);border-color:#f3b4b4;color:var(--err)}'
        . '.alerta--ok{background:var(--ok-fondo);border-color:#a7dcb9;color:var(--ok)}'
        . '.alerta--aviso{background:var(--aviso-fondo);border-color:#f0cf8a;color:var(--aviso)}'
        . '.alerta--info{background:#eef3ff;border-color:#c3d3fb;color:#1e3a8a}'
        . 'form{margin-top:1rem}'
        . '.campo{display:flex;flex-direction:column;gap:.3rem;margin-bottom:.9rem}'
        . '.campo label{font-weight:600;font-size:.92rem}'
        . '.campo input[type=text],.campo input[type=password],.campo input[type=email],.campo input[type=number],.campo input[type=url],.campo select{font:inherit;padding:.55rem .65rem;border:1px solid var(--borde);border-radius:8px;max-width:32rem;width:100%}'
        . '.campo small{color:var(--suave)}'
        . '.acciones{display:flex;flex-wrap:wrap;gap:.6rem;align-items:center;margin-top:1rem}'
        . 'button,.boton{font:inherit;font-weight:600;cursor:pointer;border-radius:8px;padding:.6rem 1.1rem;border:1px solid transparent;text-decoration:none;display:inline-block}'
        . 'button[type=submit],.boton--primario{background:var(--azul);color:#fff}'
        . 'button[type=submit]:hover,.boton--primario:hover{background:var(--azul-osc)}'
        . '.boton--secundario{background:#fff;border-color:var(--borde);color:var(--tinta)}'
        . 'button[disabled]{opacity:.55;cursor:not-allowed}'
        . 'ul.lista{margin:.5rem 0;padding-left:1.2rem}'
        . 'ul.lista li.ok{color:var(--ok)}'
        . 'ul.lista li.fallo{color:var(--err);font-weight:600}'
        . 'table{border-collapse:collapse;width:100%;margin:.75rem 0;font-size:.95rem}'
        . 'th,td{border:1px solid var(--borde);padding:.45rem .6rem;text-align:left;vertical-align:top}'
        . 'th{background:#f0f3f9}'
        . 'code{background:#eef1f7;padding:.1rem .35rem;border-radius:4px;font-size:.9em}'
        . 'fieldset{border:1px solid var(--borde);border-radius:10px;padding:.9rem 1rem;margin:0 0 1rem}'
        . 'legend{font-weight:600;padding:0 .35rem}'
        . '.pin{font-size:1.25rem;font-weight:700;letter-spacing:.12em;font-variant-numeric:tabular-nums}'
        . '.pie{color:var(--suave);font-size:.82rem;text-align:center;margin-top:1rem}'
        . '@media (max-width:560px){section.tarjeta{padding:1rem}table{display:block;overflow-x:auto}}'
        . '</style></head><body><main>';
    echo '<header class="inst"><h1>Red Ebenezer · Instalador</h1><span class="version">v' . e(EB_VERSION) . ' · esquema ' . e((string) EB_SCHEMA_VERSION) . '</span></header>';
    echo '<ol class="pasos" aria-label="Pasos de la instalación">';
    foreach (INST_PASOS as $numero => $nombre) {
        $clase = $numero === $paso ? 'actual' : ($numero <= $max ? 'hecho' : '');
        echo '<li class="' . e($clase) . '">' . e($numero . '. ' . $nombre) . '</li>';
    }
    echo '</ol>';
    echo '<section class="tarjeta">';
    echo '<h2>' . e($titulo) . '</h2>';
    if (!instalador_bloqueado()) {
        echo '<div class="alerta alerta--aviso" role="note"><strong>Instalador público.</strong> Mientras no exista <code>config/instalar.lock</code>, cualquier persona que conozca esta dirección podría completar la instalación. Ejecútala ahora mismo y, al terminar, elimina <code>instalar.php</code>, <code>instalar-inc/</code> y <code>sql/</code> si tu hosting lo permite.</div>';
    }
    echo '</section>';
}

/** Cierra el documento. */
function inst_pie(): void
{
    echo '<p class="pie">Red Ebenezer · Sistema de Control de Células · Instalador web</p>';
    echo '</main></body></html>';
}

/** Muestra una lista de errores escapados (o nada si está vacía). */
function inst_alertas(array $errores): void
{
    $errores = array_values(array_filter($errores, static function ($x): bool {
        return is_string($x) && $x !== '';
    }));
    if ($errores === []) {
        return;
    }
    echo '<div class="alerta alerta--error" role="alert"><ul>';
    foreach ($errores as $error) {
        echo '<li>' . e($error) . '</li>';
    }
    echo '</ul></div>';
}

/** Mensaje de alerta simple (ok/aviso/info). */
function inst_aviso(string $texto, string $tipo = 'info'): void
{
    $clases = ['ok' => 'alerta--ok', 'aviso' => 'alerta--aviso', 'info' => 'alerta--info', 'error' => 'alerta--error'];
    $clase = $clases[$tipo] ?? 'alerta--info';
    echo '<div class="alerta ' . e($clase) . '" role="status">' . e($texto) . '</div>';
}

/** Tabla de PIN iniciales (se muestra una sola vez; no se guarda en disco). */
function inst_tabla_pins(array $pins): void
{
    if ($pins === []) {
        echo '<div class="alerta alerta--info" role="status">No hay líderes activos sin PIN: no se generaron PIN nuevos.</div>';
        return;
    }
    echo '<table><caption>PIN iniciales generados (anótalos ahora: no se volverán a mostrar)</caption>';
    echo '<thead><tr><th scope="col">Nombre completo</th><th scope="col">Teléfono</th><th scope="col">PIN</th></tr></thead><tbody>';
    foreach ($pins as $pin) {
        echo '<tr><td>' . e((string) ($pin['nombre_completo'] ?? '')) . '</td><td>'
            . e((string) ($pin['telefono'] ?? '—')) . '</td><td class="pin">'
            . e((string) ($pin['pin'] ?? '')) . '</td></tr>';
    }
    echo '</tbody></table>';
}

/** Lista de comprobaciones [requisito, ok, detalle] (entorno o verificación final). */
function inst_lista_checks(array $checks): void
{
    echo '<ul class="lista">';
    foreach ($checks as $check) {
        $requisito = (string) ($check[0] ?? '');
        $ok = !empty($check[1]);
        $detalle = (string) ($check[2] ?? '');
        echo '<li class="' . ($ok ? 'ok' : 'fallo') . '">' . ($ok ? '✔' : '✖') . ' ' . e($requisito)
            . ($detalle !== '' ? ' — ' . e($detalle) : '') . '</li>';
    }
    echo '</ul>';
}
