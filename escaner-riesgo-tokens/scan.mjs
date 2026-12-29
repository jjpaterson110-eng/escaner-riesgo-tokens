#!/usr/bin/env node
// ═══════════════════════════════════════════════════════════════════════════
// escaner-riesgo-tokens — debida diligencia on-chain de un token de Solana.
//
//   node scan.mjs <mint>                    análisis en vivo (lectura pública)
//   node scan.mjs <mint> --rapido           sin origen de fondos, vínculos ni historial
//   node scan.mjs <mint> --guardar f.json   además guarda la foto de datos (evidencia)
//   node scan.mjs --desde f.json            re-analiza una foto guardada, sin red
//   --json   salida JSON completa          --ia   resumen con IA (ANTHROPIC_API_KEY)
//
// Solo lee datos públicos: no firma, no transacciona y no mueve fondos.
// ═══════════════════════════════════════════════════════════════════════════
import fs from "node:fs";
import { analizar } from "./src/analisis/index.mjs";
import { informeTexto } from "./src/informe.mjs";
import { esDireccionValida } from "./src/util.mjs";

const USO = `uso:
  node scan.mjs <mint> [--rapido] [--json] [--ia] [--guardar archivo.json]
  node scan.mjs --desde archivo.json [--json] [--ia]
  npm run demo            ejemplo offline de alto riesgo (datos sintéticos)
  npm run demo:bajo       ejemplo offline de bajo riesgo`;

const args = process.argv.slice(2);
const valor = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };
const desde = valor("--desde");
const guardar = valor("--guardar");
const json = args.includes("--json");
const conIa = args.includes("--ia");
const rapido = args.includes("--rapido");
const mint = args.find((a, i) => !a.startsWith("--") && !["--desde", "--guardar"].includes(args[i - 1]));

if (args.includes("--help") || args.includes("-h") || (!mint && !desde)) {
  console.log(USO);
  process.exit(mint || desde ? 0 : 1);
}

let S;
if (desde) {
  try { S = JSON.parse(fs.readFileSync(desde, "utf8")); }
  catch (e) { console.error(`No se pudo leer ${desde}: ${e.message}`); process.exit(1); }
} else {
  if (!esDireccionValida(mint)) {
    console.error("El mint no parece una dirección de Solana válida (base58, 32 a 44 caracteres).");
    process.exit(1);
  }
  const { recolectar } = await import("./src/recolectar.mjs");
  const paso = (t) => { if (!json) process.stderr.write(`  · ${t}\n`); };
  S = await recolectar(mint, { rapido, log: paso });
  if (guardar) {
    fs.writeFileSync(guardar, JSON.stringify(S, null, 1));
    if (!json) process.stderr.write(`  · foto de datos guardada en ${guardar}\n`);
  }
}

const A = analizar(S);

if (conIa) {
  const { resumenIA } = await import("./src/ia.mjs");
  if (!json) process.stderr.write("  · resumen con IA…\n");
  A.ia = await resumenIA(A);
}

if (json) {
  console.log(JSON.stringify(A, (k, v) => (v instanceof Set ? [...v] : v instanceof Map ? undefined : v), 2));
} else {
  console.log(informeTexto(A));
}
