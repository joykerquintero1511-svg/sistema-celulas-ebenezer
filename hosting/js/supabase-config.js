/* ============================================================================
 * js/supabase-config.js — Configuración pública de Red Ebenezer en MODO PHP
 * (paquete de hosting; sustituye a la configuración de Supabase durante el
 * empaquetado). No contiene claves ni secretos y no carga Supabase.
 * ----------------------------------------------------------------------------
 *   BACKEND: 'php' activa js/api-php.js, que habla con api/index.php.
 *   API_BASE: ruta relativa del front controller PHP.
 *   MONEDA / INICIO_SEMANA: valores de respaldo; los efectivos llegan de la
 *   tabla `config` a través de capacidades.
 * ========================================================================== */
(function () {
  'use strict';
  var config = {
    BACKEND: 'php',
    API_BASE: 'api/index.php',
    SUPABASE_URL: '',
    SUPABASE_ANON_KEY: '',
    ADMIN_COMPAT_HASH: '',
    MONEDA: 'Bs',
    INICIO_SEMANA: 'lunes',
    APP_VERSION: '3.0.0'
  };
  if (typeof Object.freeze === 'function') { Object.freeze(config); }
  window.EBENEZER_CONFIG = config;
  window.supabaseClient = null;
})();
