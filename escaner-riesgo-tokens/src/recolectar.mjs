// ═══════════════════════════════════════════════════════════════════════════
// RECOLECCIÓN — arma la "foto" de datos (snapshot) de un token desde la red.
//
// Separar recolección y análisis tiene dos ventajas:
//   - el análisis es reproducible: el snapshot se puede guardar como
//     evidencia del dictamen (--guardar) y re-analizar después (--desde);
//   - la demo y las pruebas corren sin red con snapshots de ejemplo.
//
// Si una fuente falla, el snapshot sale igual con esa sección vacía y un
// aviso: el informe lo declara en "cobertura de datos" en vez de caerse.
// ═══════════════════════════════════════════════════════════════════════════
import fs from "node:fs";
import path from "node:path";
import {
  operacionesDe, firmas, firmasIniciales, txParseadas, supplyDe, autoridades,
  mayoresTenedores, saldoToken, mercadoDe, tokensCreadosPorPumpFun, enParalelo,
} from "./chain.mjs";
import { esServicio } from "./etiquetas.mjs";
import { config } from "./config.mjs";
import { ms } from "./util.mjs";
import { VENTANA_BLOQUE_S, VENTANA_TEMPRANA_S, opsCubrenLanzamiento } from "./analisis/lanzamiento.mjs";
import { firmasCompartidas } from "./analisis/vinculos.mjs";

const MAX_CANDIDATOS = 12;
const MAX_LANZAMIENTOS_PREVIOS = 8;

// ─────────────────────── caché local de lanzamientos ───────────────────────
// Cada escaneo recuerda el par creador → token, así el historial del
// creador crece solo. Vive en .cache/ (excluido de git).

const archivoCache = () => path.join(config.dirCache, "creadores.json");
// la API de pump.fun no siempre es consistente con la unidad: segundos o ms
const aMs = (t) => (!t ? 0 : t < 1e12 ? t * 1000 : t);

function leerCache() {
  try { return JSON.parse(fs.readFileSync(archivoCache(), "utf8")); } catch { return {}; }
}

function recordarLanzamiento(creador, mint, ts) {
  if (!creador || !mint) return;
  try {
    const c = leerCache();
    const d = (c[creador] ??= { mints: {} });
    d.mints[mint] = d.mints[mint] || ts || Date.now();
    fs.mkdirSync(config.dirCache, { recursive: true });
    fs.writeFileSync(archivoCache(), JSON.stringify(c, null, 1));
  } catch { /* la caché es una ayuda, no un requisito */ }
}

// ─────────────────────────────── piezas ───────────────────────────────

/** Transacción de creación y compras del arranque (primeros 2 bloques). */
async function leerCreacion(mint, maxPaginas) {
  const g = await firmasIniciales(mint, { maxPaginas });
  // si se agotan las páginas, la firma más antigua descargada ya no es la creación
  if (!g.firmas.length || g.extensa) return null;
  const crono = [...g.firmas].reverse();
  const creacion = crono[0];
  const slots = [];
  for (const f of crono) { if (!slots.includes(f.slot)) slots.push(f.slot); if (slots.length >= 2) break; }
  const arranque = crono.filter((f) => slots.includes(f.slot)).slice(0, 14);
  const txs = await txParseadas(arranque.map((f) => f.signature));
  const creador = txs.find((t) => t.signature === creacion.signature)?.feePayer ?? txs[0]?.feePayer ?? null;
  return {
    creacion: {
      creador,
      slot: creacion.slot,
      firma: creacion.signature,
      blockTime: creacion.blockTime ? creacion.blockTime * 1000 : null,
      txsEnSlot: crono.filter((f) => f.slot === creacion.slot).length,
    },
    arranqueOnChain: txs.map((t) => ({
      signature: t.signature,
      slot: t.slot,
      feePayer: t.feePayer,
      tokens: (t.tokenTransfers ?? []).filter((x) => x.mint === mint).reduce((s, x) => s + (Number(x.tokenAmount) || 0), 0),
    })),
  };
}

/** Primera transacción de una billetera y quién le envió el SOL. */
async function nacimiento(billetera) {
  const g = await firmasIniciales(billetera, { maxPaginas: 1 });
  if (!g.firmas.length) return { billetera, desconocida: true };
  if (g.extensa) return { billetera, extensa: true, txs: g.totalAprox, fondeador: null };
  const primera = g.firmas[g.firmas.length - 1];
  const [tx] = await txParseadas([primera.signature]);
  let fondeador = null, lamports = 0;
  for (const n of tx?.nativeTransfers ?? []) {
    if (n.toUserAccount === billetera && Number(n.amount) > lamports) { lamports = Number(n.amount); fondeador = n.fromUserAccount; }
  }
  return { billetera, nacio: primera.blockTime ? primera.blockTime * 1000 : null, txs: g.totalAprox, extensa: false, fondeador, solRecibido: lamports / 1e9 };
}

/**
 * Historiales de firmas del creador y los candidatos, más las transacciones
 * compartidas ya interpretadas. Para no guardar miles de firmas irrelevantes
 * solo se conservan las que aparecen en dos o más historiales o caen en un
 * bloque del creador: es exactamente lo que el análisis usa.
 */
async function leerRed(creador, candidatos, slotsDelCreador) {
  const todos = [creador, ...candidatos];
  const listas = await enParalelo(todos, 4, (w) => firmas(w, { limit: 1000 }));
  const H = {};
  todos.forEach((w, i) => { H[w] = (listas[i] ?? []).map((x) => ({ signature: x.signature, slot: x.slot })); });

  const firmasCreador = new Set(H[creador].map((x) => x.signature));
  const aInterpretar = new Set();
  for (const w of candidatos) for (const s of firmasCompartidas(H[w], firmasCreador).muestra) aInterpretar.add(s);
  const txs = await txParseadas([...aInterpretar]);

  const veces = new Map();
  for (const w of todos) for (const x of H[w]) veces.set(x.signature, (veces.get(x.signature) ?? 0) + 1);
  for (const w of todos) H[w] = H[w].filter((x) => veces.get(x.signature) >= 2 || slotsDelCreador.has(x.slot));

  return {
    historiales: H,
    txs: txs.map((t) => ({
      signature: t.signature, slot: t.slot, feePayer: t.feePayer,
      nativeTransfers: (t.nativeTransfers ?? []).map((n) => ({ fromUserAccount: n.fromUserAccount, toUserAccount: n.toUserAccount, amount: n.amount })),
    })),
  };
}

/** Lanzamientos previos del creador y quién compró en el arranque de cada uno. */
async function leerHistorialCreador(creador, mintActual) {
  const vistos = new Map();
  const fuentes = [];
  const cache = leerCache()[creador]?.mints ?? {};
  for (const [mint, ts] of Object.entries(cache)) if (mint !== mintActual) vistos.set(mint, { mint, ts });
  if (Object.keys(cache).length) fuentes.push("caché local");
  const pump = await tokensCreadosPorPumpFun(creador).catch(() => null);
  if (Array.isArray(pump)) {
    fuentes.push("API de pump.fun");
    for (const t of pump) if (t.mint && t.mint !== mintActual) vistos.set(t.mint, { mint: t.mint, ts: aMs(t.created_timestamp), simbolo: t.symbol ?? null });
  }
  const previos = [...vistos.values()].sort((a, b) => b.ts - a.ts).slice(0, MAX_LANZAMIENTOS_PREVIOS);
  const porToken = await enParalelo(previos, 4, async (p) => {
    const { ops, truncado } = await operacionesDe(p.mint, { maxPaginas: 10 });
    if (!ops.length) return null;
    const t0 = ms(ops[0].timestamp);
    // si lo descargado no llega hasta el lanzamiento, ese token no sirve para
    // medir quién compró en su arranque
    if (p.ts ? t0 - p.ts > 5 * 60000 : truncado) return null;
    // quien vende en el segundo 5 compró antes, aunque esa compra no esté indexada
    const arranque = [...new Set(ops.filter((t) => ms(t.timestamp) - t0 <= VENTANA_TEMPRANA_S * 1000).map((t) => t.traderAddress))];
    return { mint: p.mint, simbolo: p.simbolo ?? null, operaciones: ops.length, arranque, creadorVendio: ops.some((t) => t.traderAddress === creador && t.type === "sell") };
  });
  return { fuentes, previos: porToken.filter(Boolean) };
}

// ─────────────────────────────── el snapshot ───────────────────────────────

export async function recolectar(mint, { rapido = false, log = () => {} } = {}) {
  const S = { version: 1, mint, origen: "en vivo", recolectadoEn: new Date().toISOString(), avisos: [] };

  log("operaciones del token (Jupiter)…");
  const o = await operacionesDe(mint, { maxPaginas: rapido ? 20 : 60 }).catch(() => ({ ops: [], truncado: false }));
  S.operaciones = o.ops;
  S.operacionesTruncadas = o.truncado;
  if (!S.operaciones.length) S.avisos.push("Jupiter no devolvió operaciones: token muy nuevo, sin mercado o mint inexistente.");

  log("transacción de creación y arranque…");
  const cr = await leerCreacion(mint, rapido ? 8 : 25).catch(() => null);
  S.creacion = cr?.creacion ?? null;
  S.arranqueOnChain = cr?.arranqueOnChain ?? [];
  if (!cr) S.avisos.push("No se obtuvo la transacción de creación (RPC sin respuesta o token con historial muy extenso): el creador se infiere de las operaciones si es posible.");

  log("supply, autoridades y mayores tenedores…");
  const [sup, aut, ten] = await Promise.all([
    supplyDe(mint).catch(() => ({ supply: 0 })),
    autoridades(mint).catch(() => null),
    mayoresTenedores(mint, 20).catch(() => []),
  ]);
  S.token = {
    supply: sup.supply || null,
    decimales: sup.decimales ?? aut?.decimals ?? null,
    autoridadesLeidas: Boolean(aut),
    mintAuthority: aut?.mintAuthority ?? null,
    freezeAuthority: aut?.freezeAuthority ?? null,
  };
  if (!sup.supply) S.avisos.push("No se pudo leer el supply: los porcentajes asumen 1.000 millones de unidades.");
  S.tenedores = ten;

  log("liquidez (DexScreener)…");
  S.mercado = await mercadoDe(mint);

  // creador: el de la creación, o el mayor comprador del primer instante
  const cubre = opsCubrenLanzamiento(S);
  const ops = cubre ? S.operaciones : [];
  const t0 = cubre ? ms(ops[0].timestamp) : S.creacion?.blockTime ?? null;
  let creador = S.creacion?.creador ?? null;
  if (!creador && cubre) {
    const ini = ops.filter((t) => t.type === "buy" && ms(t.timestamp) - t0 <= VENTANA_BLOQUE_S * 1000);
    if (ini.length) creador = ini.reduce((a, b) => (a.amount >= b.amount ? a : b)).traderAddress;
  }

  if (!rapido && creador) {
    const slot0 = S.creacion?.slot;
    const delBloque = S.arranqueOnChain.filter((e) => e.slot === slot0).map((e) => e.feePayer);
    const primeros2s = ops.filter((t) => t.type === "buy" && ms(t.timestamp) - t0 <= VENTANA_BLOQUE_S * 1000).map((t) => t.traderAddress);
    const tempranos = ops.filter((t) => t.type === "buy" && ms(t.timestamp) - t0 <= VENTANA_TEMPRANA_S * 1000).map((t) => t.traderAddress);
    const tenedores = ten.filter((h) => !h.esPrograma).map((h) => h.owner);
    const candidatos = [...new Set([...delBloque, ...primeros2s, ...tempranos.slice(0, 16), ...tenedores])]
      .filter((w) => w && w !== creador && !esServicio(w))
      .slice(0, MAX_CANDIDATOS);

    log(`origen de fondos de ${candidatos.length + 1} billeteras…`);
    S.nacimientos = (await enParalelo([creador, ...candidatos], 3, nacimiento)).filter(Boolean);

    log("vínculos on-chain con el creador…");
    const slotsDelCreador = new Set(S.arranqueOnChain.filter((e) => e.feePayer === creador).map((e) => e.slot));
    if (slot0) slotsDelCreador.add(slot0);
    S.red = await leerRed(creador, candidatos, slotsDelCreador).catch(() => null);

    log("historial del creador…");
    S.historialCreador = await leerHistorialCreador(creador, mint).catch(() => null);

    log("saldos actuales del grupo…");
    const enTop = new Set(ten.map((h) => h.owner));
    const sinSaldo = [creador, ...candidatos].filter((w) => !enTop.has(w));
    const saldos = await enParalelo(sinSaldo, 3, (w) => saldoToken(mint, w));
    S.saldos = Object.fromEntries(sinSaldo.map((w, i) => [w, saldos[i]]).filter(([, v]) => v !== null && v !== undefined));
  } else if (rapido) {
    S.avisos.push("Modo rápido: no se analizaron origen de fondos, vínculos ni historial del creador.");
  }

  recordarLanzamiento(creador, mint, t0);
  S.ahora = Date.now();
  return S;
}
