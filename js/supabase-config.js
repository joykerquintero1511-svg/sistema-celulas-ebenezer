/* ============================================================================
 * js/supabase-config.js — Configuración pública de Red Ebenezer (v3.0.0)
 * ----------------------------------------------------------------------------
 * Lo reescribe scripts/instalar.mjs. Solo contiene datos PÚBLICOS:
 *   - SUPABASE_URL / SUPABASE_ANON_KEY (clave publicable; nunca service role)
 *   - MONEDA, INICIO_SEMANA, APP_VERSION
 *   - ADMIN_COMPAT_HASH: SHA-256 de la clave administrativa legada (solo modo
 *     compatibilidad; cadena vacía desactiva el acceso admin legado)
 * NUNCA debe contener service role, DATABASE_URL, contraseñas ni la clave
 * legada en claro.
 * ========================================================================== */
(function () {
  'use strict';
  var config = {
    SUPABASE_URL: 'https://hbrgshprbmkunxowvrjz.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_EWxWQkjaKfSAzapZud6FXA_bHm3PrhN',
    MONEDA: 'Bs',
    INICIO_SEMANA: 'lunes',
    ADMIN_COMPAT_HASH: '8a8818a6545b141faf62cd5f57e80c800c26faa7b9dea7f27def9972957413f3',
    APP_VERSION: '3.0.0'
  };
  if (typeof Object.freeze === 'function') { Object.freeze(config); }
  window.EBENEZER_CONFIG = config;
  if (window.supabase && typeof window.supabase.createClient === 'function') {
    window.supabaseClient = window.supabase.createClient(config.SUPABASE_URL, config.SUPABASE_ANON_KEY);
  } else {
    window.supabaseClient = null;
  }
})();
