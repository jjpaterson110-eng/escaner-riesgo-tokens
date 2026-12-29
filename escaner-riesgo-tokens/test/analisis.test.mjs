// Pruebas del motor de análisis (sin red). Ejecutar: npm test
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { analizar } from "../src/analisis/index.mjs";
import { clasificar, VINCULO } from "../src/analisis/vinculos.mjs";
import { agruparPorFondeador } from "../src/analisis/fondeo.mjs";
import { analizarReincidencia } from "../src/analisis/historial.mjs";
import { opsCubrenLanzamiento } from "../src/analisis/lanzamiento.mjs";
import { esDireccionValida } from "../src/util.mjs";

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const cargar = (f) => JSON.parse(fs.readFileSync(path.join(RAIZ, "ejemplos", f), "utf8"));
const copia = (o) => structuredClone(o);

// direcciones sintéticas para las pruebas unitarias
const CREADOR = "Creador1111111111111111111111111111111111111";
const W1 = "Billetera11111111111111111111111111111111111";
const W2 = "Billetera22222222222222222222222222222222222";
const BINANCE = "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9";

test("la demo de alto riesgo da CRÍTICO y nombra las señales clave", () => {
  const A = analizar(cargar("caso-alto-riesgo.json"));
  assert.equal(A.riesgo.nivel, "CRÍTICO");
  assert.ok(A.riesgo.puntos >= 70);
  assert.equal(A.lanzamiento.arranque.billeteras, 5);
  assert.equal(A.fondeo.grupos[0].n, 4);
  assert.equal(A.fondeo.fondeadasPorCreador.length, 1);
  assert.ok(A.reincidencia.billeteras.length >= 2);
  assert.ok(A.grupo.pctConservaAhora > 20);
  assert.ok(A.cobertura.completa);
});

test("la demo de bajo riesgo da BAJO", () => {
  const A = analizar(cargar("caso-bajo-riesgo.json"));
  assert.equal(A.riesgo.nivel, "BAJO");
  assert.ok(A.riesgo.puntos < 25);
});

test("el análisis es determinista: mismo snapshot, mismo resultado", () => {
  const S = cargar("caso-alto-riesgo.json");
  const a = analizar(copia(S)), b = analizar(copia(S));
  assert.equal(a.riesgo.puntos, b.riesgo.puntos);
  assert.deepEqual(a.hallazgos, b.hallazgos);
});

test("cada categoría respeta su tope y el total no pasa de 100", () => {
  const A = analizar(cargar("caso-alto-riesgo.json"));
  for (const c of A.riesgo.categorias) assert.ok(c.puntos <= c.max, c.nombre);
  assert.ok(A.riesgo.puntos <= 100);
});

test("autoridades activas suman 30 puntos de controles", () => {
  const S = cargar("caso-bajo-riesgo.json");
  S.token.mintAuthority = W1;
  S.token.freezeAuthority = W1;
  const A = analizar(S);
  assert.equal(A.riesgo.categorias.find((c) => c.id === "controles").puntos, 30);
  assert.ok(A.hallazgos.some((h) => h.nivel === "alto" && /emisión/.test(h.txt)));
});

test("sin datos de un módulo: se declara en la cobertura, no se asume bajo riesgo", () => {
  const S = cargar("caso-alto-riesgo.json");
  delete S.nacimientos;
  delete S.red;
  const A = analizar(S);
  assert.equal(A.cobertura.completa, false);
  assert.ok(A.cobertura.faltantes.some((f) => /origen de fondos/.test(f)));
  assert.ok(A.cobertura.faltantes.some((f) => /vínculos/.test(f)));
});

test("si las operaciones no incluyen el lanzamiento, no se miden ventanas de tiempo sobre ellas", () => {
  const S = cargar("caso-bajo-riesgo.json");
  S.creacion.blockTime -= 2 * 3600 * 1000; // la primera operación vista queda 2 h después de la creación
  assert.equal(opsCubrenLanzamiento(S), false);
  const A = analizar(S);
  assert.equal(A.lanzamiento.tempranos.n, 0);
  assert.ok(A.lanzamiento.arranque.lista.every((c) => c.fuentes.every((f) => /bloque/.test(f))));
});

test("clasificar: fondeo directo del creador", () => {
  const tx = { signature: "s1", slot: 1, feePayer: CREADOR, nativeTransfers: [{ fromUserAccount: CREADOR, toUserAccount: W1, amount: 2e9 }] };
  assert.equal(clasificar([tx], CREADOR, W1).vinculo, VINCULO.FONDEO_DIRECTO);
});

test("clasificar: el polvo y los repartos masivos de terceros no vinculan", () => {
  const destinos = Array.from({ length: 19 }, (_, i) => `Destino${String(i).padStart(37, "1")}`);
  const spam = {
    signature: "s2", slot: 1, feePayer: W2,
    nativeTransfers: [CREADOR, W1, ...destinos].map((d) => ({ fromUserAccount: W2, toUserAccount: d, amount: 1000 })),
  };
  assert.equal(clasificar([spam], CREADOR, W1), null);
  const polvo = { signature: "s3", slot: 1, feePayer: W2, nativeTransfers: [{ fromUserAccount: CREADOR, toUserAccount: W1, amount: 1000 }] };
  assert.notEqual(clasificar([polvo], CREADOR, W1)?.vinculo, VINCULO.FONDEO_DIRECTO);
});

test("agrupar por fondeador ignora exchanges", () => {
  const g = agruparPorFondeador([
    { billetera: W1, fondeador: BINANCE },
    { billetera: W2, fondeador: BINANCE },
  ]);
  assert.equal(g.length, 0);
  const g2 = agruparPorFondeador([
    { billetera: W1, fondeador: CREADOR },
    { billetera: W2, fondeador: CREADOR },
  ]);
  assert.equal(g2[0].n, 2);
});

test("reincidencia cuenta en cuántos lanzamientos previos repite cada billetera", () => {
  const S = { mint: "actual", historialCreador: { previos: [
    { mint: "p1", arranque: [W1, W2], operaciones: 100 },
    { mint: "p2", arranque: [W1], operaciones: 10, creadorVendio: true },
  ] } };
  const r = analizarReincidencia(S, CREADOR, [W1, W2]);
  assert.deepEqual(r.billeteras.map((b) => [b.billetera, b.enLanzamientosPrevios]), [[W1, 2], [W2, 1]]);
  assert.equal(r.sinMercadoReal, 1);
  assert.equal(r.creadorVendioEn, 1);
});

test("validación del mint", () => {
  assert.ok(esDireccionValida("So11111111111111111111111111111111111111112"));
  assert.ok(!esDireccionValida("no-es-un-mint"));
  assert.ok(!esDireccionValida("0OIl0OIl0OIl0OIl0OIl0OIl0OIl0OIl"));
});
