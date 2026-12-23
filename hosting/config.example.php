<?php
/**
 * config/config.example.php — Copia SIN SECRETOS de la configuración del paquete.
 * ----------------------------------------------------------------------------
 * NO renombres este archivo a config.php ni lo edites para producción: el
 * archivo config/config.php real lo genera instalar.php con la conexión a la
 * base de datos, una sal aleatoria para el hash de IP y la fecha de instalación.
 * Este ejemplo solo documenta las claves y sus valores por defecto.
 *
 * Ejecutarlo directamente no imprime nada (solo devuelve un array).
 */
return [
    'app' => [
        'version'      => '3.0.0',
        'zona_horaria' => 'America/Caracas',
        'depurar'      => false,          // true solo en local: registra detalle en el log, NUNCA lo muestra
    ],
    'db' => [
        'host'     => 'localhost',        // tal como lo escribiste en el instalador (localhost | 127.0.0.1 | host remoto)
        'puerto'   => 3306,               // entero 1..65535
        'nombre'   => 'usuario_ebenezer', // nombre de la base de datos de cPanel
        'usuario'  => 'usuario_ebenezer', // usuario de la base de datos de cPanel
        'password' => 'CONTRASENA_GENERADA_POR_EL_INSTALADOR',
        'charset'  => 'utf8mb4',
    ],
    'sesion' => [
        'nombre'          => 'EBENEZERSESSID',
        'inactividad_seg' => 43200,       // 12 h de inactividad
    ],
    'seguridad' => [
        'ip_salt' => 'SAL_ALEATORIA_DE_64_HEX_GENERADA_POR_EL_INSTALADOR',
    ],
    'instalado_en' => 'FECHA_ISO_UTC_GENERADA_POR_EL_INSTALADOR',
];
