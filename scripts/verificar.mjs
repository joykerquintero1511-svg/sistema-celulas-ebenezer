#!/usr/bin/env node
/* ============================================================================
 * scripts/verificar.mjs — Verificación integral de Red Ebenezer v3
 * ----------------------------------------------------------------------------
 * Ejecuta, en este orden:
 *   1. node --check sobre js/**.js, scripts/**.mjs y tests/**.{mjs,cjs}
 *   2. Pruebas unitarias (node --test tests/*.test.cjs)
 *   3. Validación SQL con PGlite (tests/sql-pglite.mjs; se omite si no está)
 *   4. Smoke con Chrome/Edge headless (tests/smoke.mjs; se omite si no hay)
 * Resumen final y código de salida 0 solo si todo lo ejecutado pasa.
 * Uso: npm run verificar
 * ========================================================================== */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ = path.resolve(__dirname, '..');
const NODE = process.execPath;

function listar(dir, extensiones) {
  const salida = [];
  const ruta = path.join(RAIZ, dir);
  if (!fs.existsSync(ruta)) { return salida; }
  for (const entrada of fs.readdirSync(ruta, { withFileTypes: true })) {
    const completa = path.join(ruta, entrada.name);
    if (entrada.isDirectory()) { salida.push(...listar(path.join(dir, entrada.name), extensiones)); }
    else if (extensiones.includes(path.extname(entrada.name))) { salida.push(path.relative(RAIZ, completa)); }
  }
  return salida.sort();
}

function ejecutar(etiqueta, args, opciones = {}) {
  console.log(`\n── ${etiqueta} ─────────────────────────────────────────────`);
  const resultado = spawnSync(NODE, args, { cwd: RAIZ, stdio: 'inherit', env: Object.assign({}, process.env, opciones.env || {}) });
  return resultado.status === 0;
}

const resumen = [];
let todoOk = true;

/* 1. Sintaxis */
const archivos = [...listar('js', ['.js']), ...listar('scripts', ['.mjs']), ...listar('tests', ['.mjs', '.cjs'])];
let fallosSintaxis = 0;
console.log(`\n── 1. Sintaxis (node --check) de ${archivos.length} archivos ──`);
for (const archivo of archivos) {
  const r = spawnSync(NODE, ['--check', archivo], { cwd: RAIZ, encoding: 'utf8' });
  if (r.status !== 0) { fallosSintaxis += 1; console.log(`  FALLO ${archivo}\n${r.stderr}`); }
}
const sintaxisOk = fallosSintaxis === 0;
console.log(`  ${sintaxisOk ? 'OK' : 'FALLO'}: ${archivos.length - fallosSintaxis}/${archivos.length} archivos sin errores de sintaxis.`);
resumen.push(['Sintaxis (node --check)', sintaxisOk]);
todoOk = todoOk && sintaxisOk;

/* 2. Pruebas unitarias */
const unitarias = ejecutar('2. Pruebas unitarias (node --test)', ['--test', 'tests/fechas.test.cjs', 'tests/reportes-core.test.cjs', 'tests/exportacion.test.cjs', 'tests/errores.test.cjs']);
resumen.push(['Pruebas unitarias', unitarias]);
todoOk = todoOk && unitarias;

/* 3. SQL con PGlite */
const sqlOk = ejecutar('3. Validación SQL con PGlite (migraciones 001–003)', ['tests/sql-pglite.mjs']);
resumen.push(['Validación SQL (PGlite)', sqlOk]);
todoOk = todoOk && sqlOk;

/* 4. Smoke */
const smokeOk = ejecutar('4. Smoke en Chrome/Edge headless', ['tests/smoke.mjs']);
resumen.push(['Smoke headless', smokeOk]);
todoOk = todoOk && smokeOk;

console.log('\n================ RESUMEN DE VERIFICACIÓN ================');
for (const [nombre, ok] of resumen) { console.log(`${ok ? 'OK   ' : 'FALLO'}  ${nombre}`); }
console.log('=========================================================');
process.exit(todoOk ? 0 : 1);
