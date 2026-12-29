// ═══════════════════════════════════════════════════════════════════════════
// CAPA DE DATOS — todas las llamadas de red del proyecto están aquí.
// Solo LEE información pública: no firma, no envía transacciones, no mueve
// fondos y no maneja llaves privadas.
//
//   RPC de Solana        firmas, transacciones, supply, holders, autoridades
//                        (Helius o SOLANA_RPC_URL si hay; si no, el público)
//   Helius Enhanced API  hasta 100 transacciones interpretadas por llamada (opcional)
//   Jupiter datapi       cada operación del token con su billetera (público)
//   DexScreener          liquidez, capitalización y volumen (público)
//   pump.fun API         tokens creados por una billetera (público, inestable)
// ═══════════════════════════════════════════════════════════════════════════
import { config } from "./config.mjs";

const KEY = config.heliusKey;

function urlHelius(base) {
  if (!KEY) return null;
  const u = new URL(base);
  u.searchParams.set("api-key", KEY);
  return u.toString();
}

const HELIUS_RPC = urlHelius("https://mainnet.helius-rpc.com/");
const RPC_PROPIO = config.rpcUrl || null;
const RPC_PUBLICO = "https://api.mainnet-beta.solana.com";

export const hayHelius = () => Boolean(KEY);

let llamadas = 0;
export const llamadasRpc = () => llamadas;
export const espera = (t) => new Promise((r) => setTimeout(r, t));

async function post(url, body, timeoutMs = 15000) {
  return await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
}

async function getJson(url, timeoutMs = 12000) {
  const r = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) return null;
  return await r.json();
}

// ── Cola global. El RPC público corta ráfagas de ~10 peticiones; dispararlas
// juntas provoca errores 429 y reintentos en cascada. Espaciarlas sale más
// rápido en total. Con un proveedor con cuota la cola casi no frena.
let ultimaLlamada = 0;
let cola = Promise.resolve();
const MS_ENTRE_LLAMADAS = KEY || RPC_PROPIO ? 12 : 105;

function turno() {
  cola = cola.then(async () => {
    const hueco = MS_ENTRE_LLAMADAS - (Date.now() - ultimaLlamada);
    if (hueco > 0) await espera(hueco);
    ultimaLlamada = Date.now();
  });
  return cola;
}

let penalizacion = 0;
// Si la cuota de Helius se agota responde 429 siempre: al tercer rechazo se
// aparta y se sigue con el resto de endpoints.
let fallosHelius = 0;
export let heliusAgotado = false;

/** Llamada JSON-RPC con cola, reintentos y respaldo en otros endpoints. */
export async function rpc(method, params, { timeoutMs = 15000 } = {}) {
  const urls = [heliusAgotado ? null : HELIUS_RPC, RPC_PROPIO, RPC_PUBLICO].filter(Boolean);
  for (let intento = 0; intento < 4; intento++) {
    const url = urls[Math.min(intento, urls.length - 1)];
    const esHelius = url === HELIUS_RPC;
    await turno();
    if (!esHelius && penalizacion > 0) await espera(penalizacion);
    try {
      llamadas++;
      const r = await post(url, { jsonrpc: "2.0", id: llamadas, method, params }, timeoutMs);
      if (r.status === 429) {
        if (esHelius) { if (++fallosHelius >= 3) heliusAgotado = true; }
        else { penalizacion = Math.min(1200, (penalizacion || 140) * 2); await espera(200 * (intento + 1)); }
        continue;
      }
      const j = await r.json();
      if (esHelius) fallosHelius = 0; else penalizacion = Math.max(0, penalizacion - 70);
      if (j.result !== undefined) return j.result;
      if (j.error) await espera(120);
    } catch { await espera(220 * (intento + 1)); }
  }
  return null;
}

/** Ejecuta tareas con concurrencia limitada. */
export async function enParalelo(items, limite, fn) {
  const res = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(limite, items.length) }, async () => {
      for (;;) {
        const idx = i++;
        if (idx >= items.length) return;
        try { res[idx] = await fn(items[idx], idx); } catch { res[idx] = null; }
      }
    })
  );
  return res;
}

// ───────────────────────────── firmas ─────────────────────────────

export async function firmas(direccion, { limit = 1000, before = null } = {}) {
  const p = before ? { limit, before } : { limit };
  return (await rpc("getSignaturesForAddress", [direccion, p])) ?? [];
}

/**
 * Las firmas MÁS ANTIGUAS de una dirección. `extensa: true` significa que
 * superó `maxPaginas` páginas: una billetera con miles de transacciones suele
 * ser un servicio o un bot, y perseguir su origen gastaría demasiadas llamadas.
 */
export async function firmasIniciales(direccion, { maxPaginas = 2, porPagina = 1000 } = {}) {
  let before = null, ultima = [], paginas = 0;
  for (;;) {
    const p = await firmas(direccion, { limit: porPagina, before });
    if (!p.length) break;
    ultima = p;
    paginas++;
    if (p.length < porPagina) return { firmas: ultima, extensa: false, totalAprox: (paginas - 1) * porPagina + p.length };
    if (paginas >= maxPaginas) return { firmas: ultima, extensa: true, totalAprox: paginas * porPagina };
    before = p[p.length - 1].signature;
  }
  return { firmas: ultima, extensa: false, totalAprox: ultima.length };
}

// ─────────────────────── transacciones interpretadas ───────────────────────

/** Firmas → transacciones normalizadas (feePayer, transferencias de SOL y de tokens). */
export async function txParseadas(signatures) {
  if (!signatures.length) return [];
  if (KEY && !heliusAgotado) {
    const out = [];
    for (let i = 0; i < signatures.length; i += 100) {
      const lote = signatures.slice(i, i + 100);
      let ok = false;
      try {
        llamadas++;
        const r = await post(urlHelius("https://api.helius.xyz/v0/transactions"), { transactions: lote }, 25000);
        if (r.ok) { out.push(...(await r.json())); ok = true; }
        else if (r.status === 429) heliusAgotado = true;
      } catch { /* se cae al RPC estándar */ }
      if (!ok) out.push(...(await txCrudas(lote)));
    }
    return out.filter(Boolean);
  }
  return await txCrudas(signatures);
}

async function txCrudas(signatures) {
  const res = await enParalelo(signatures, 5, (s) =>
    rpc("getTransaction", [s, { maxSupportedTransactionVersion: 0, encoding: "jsonParsed" }])
  );
  return res.filter(Boolean).map(normalizarTx);
}

/** Lleva una transacción del RPC estándar al mismo formato mínimo que Helius. */
export function normalizarTx(t) {
  const msg = t?.transaction?.message ?? {};
  const keys = (msg.accountKeys ?? []).map((k) => (typeof k === "string" ? k : k.pubkey));
  const todas = [...(msg.instructions ?? []), ...(t?.meta?.innerInstructions ?? []).flatMap((x) => x.instructions)];
  const nativeTransfers = [], tokenTransfers = [];
  for (const ix of todas) {
    const p = ix.parsed;
    if (!p) continue;
    if (p.type === "transfer" && p.info?.lamports !== undefined) {
      nativeTransfers.push({ fromUserAccount: p.info.source, toUserAccount: p.info.destination, amount: Number(p.info.lamports) });
    } else if ((p.type === "transfer" || p.type === "transferChecked") && p.info?.mint) {
      tokenTransfers.push({
        fromUserAccount: p.info.authority ?? p.info.source,
        toUserAccount: p.info.destination,
        mint: p.info.mint,
        tokenAmount: Number(p.info.tokenAmount?.uiAmount ?? p.info.amount ?? 0),
      });
    }
  }
  return { signature: t?.transaction?.signatures?.[0], slot: t?.slot, timestamp: t?.blockTime, feePayer: keys[0], nativeTransfers, tokenTransfers };
}

// ───────────────────────────── el token ─────────────────────────────

export async function supplyDe(mint) {
  const s = await rpc("getTokenSupply", [mint, { commitment: "confirmed" }]);
  return { supply: Number(s?.value?.uiAmount) || 0, decimales: s?.value?.decimals ?? null };
}

/** Autoridades del token: si siguen activas, alguien puede emitir más o congelar saldos. */
export async function autoridades(mint) {
  const r = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed", commitment: "confirmed" }]);
  const info = r?.value?.data?.parsed?.info;
  if (!info) return null;
  return { mintAuthority: info.mintAuthority ?? null, freezeAuthority: info.freezeAuthority ?? null, decimals: info.decimals ?? null };
}

/**
 * Mayores tenedores (dueños, no cuentas de token). Marca `esPrograma` cuando el
 * dueño no es una billetera común sino una cuenta de programa (pool de
 * liquidez o curva de precios): esas no cuentan como concentración.
 */
export async function mayoresTenedores(mint, n = 20) {
  const g = await rpc("getTokenLargestAccounts", [mint, { commitment: "confirmed" }]);
  const cuentas = (g?.value ?? []).slice(0, n);
  if (!cuentas.length) return [];
  const info = await rpc("getMultipleAccounts", [cuentas.map((c) => c.address), { encoding: "jsonParsed", commitment: "confirmed" }]);
  const filas = cuentas
    .map((c, i) => ({ cantidad: Number(c.uiAmount ?? c.uiAmountString ?? 0), owner: info?.value?.[i]?.data?.parsed?.info?.owner ?? null }))
    .filter((h) => h.owner);
  const duenos = [...new Set(filas.map((f) => f.owner))];
  const infoDuenos = await rpc("getMultipleAccounts", [duenos, { encoding: "base64", commitment: "confirmed", dataSlice: { offset: 0, length: 0 } }]);
  const programaDe = new Map(duenos.map((d, i) => [d, infoDuenos?.value?.[i]?.owner ?? null]));
  return filas.map((f) => {
    const prog = programaDe.get(f.owner);
    // una billetera común pertenece al programa del sistema; si no existe
    // como cuenta (null) suele ser una dirección derivada de un programa
    return { ...f, esPrograma: prog === null || prog === undefined ? true : prog !== "11111111111111111111111111111111" };
  });
}

/** Saldo actual de una billetera en un token. */
export async function saldoToken(mint, billetera) {
  const r = await rpc("getTokenAccountsByOwner", [billetera, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }]);
  if (!r) return null;
  let total = 0;
  for (const acc of r.value ?? []) total += Number(acc.account?.data?.parsed?.info?.tokenAmount?.uiAmount ?? 0);
  return total;
}

// ───────────────────── Jupiter datapi: las operaciones ─────────────────────

/**
 * Operaciones del token, cada una con su billetera, importe y etiquetas de
 * Jupiter. `truncado` indica que hubo más páginas de las descargadas: en ese
 * caso puede que el lanzamiento no esté incluido.
 */
export async function operacionesDe(mint, { maxPaginas = 60 } = {}) {
  const filas = [];
  let offset = null, offsetTs = null, truncado = false;
  for (let p = 0; p < maxPaginas; p++) {
    // la API pagina hacia atrás (de lo más nuevo a lo más viejo) y pide el
    // cursor `next` junto con la fecha de la última operación recibida
    const url = `https://datapi.jup.ag/v1/txs/${mint}?limit=100` +
      (offset ? `&offset=${offset}&offsetTs=${encodeURIComponent(offsetTs)}` : "");
    try {
      const j = await getJson(url);
      if (!j?.txs?.length) break;
      filas.push(...j.txs);
      if (!j.next || j.next === offset) break;
      offset = j.next;
      offsetTs = j.txs[j.txs.length - 1].timestamp;
      if (p === maxPaginas - 1) truncado = true;
    } catch { await espera(400); }
  }
  const vistas = new Set();
  const ops = filas
    .filter((t) => { const k = t.txHash + t.type + t.amount; if (vistas.has(k)) return false; vistas.add(k); return true; })
    .map((t) => ({
      timestamp: t.timestamp, type: t.type, traderAddress: t.traderAddress, amount: Number(t.amount) || 0,
      usdVolume: Number(t.usdVolume) || 0, usdPrice: Number(t.usdPrice) || null,
      holderTags: t.holderTags ?? [], isMev: Boolean(t.isMev), txHash: t.txHash,
    }))
    .sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
  return { ops, truncado };
}

// ───────────────────── DexScreener: liquidez y mercado ─────────────────────

export async function mercadoDe(mint) {
  try {
    const pares = await getJson(`https://api.dexscreener.com/tokens/v1/solana/${mint}`);
    if (!Array.isArray(pares) || !pares.length) return { disponible: false };
    const ordenados = [...pares].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
    return {
      disponible: true,
      liquidezUsd: pares.reduce((s, p) => s + (Number(p.liquidity?.usd) || 0), 0),
      capitalizacionUsd: Math.max(0, ...pares.map((p) => Number(p.marketCap ?? p.fdv) || 0)) || null,
      volumen24hUsd: pares.reduce((s, p) => s + (Number(p.volume?.h24) || 0), 0),
      pools: pares.length,
      dexPrincipal: ordenados[0]?.dexId ?? null,
      primerPoolCreado: Math.min(...pares.map((p) => p.pairCreatedAt || Infinity)) || null,
      nombre: ordenados[0]?.baseToken?.name ?? null,
      simbolo: ordenados[0]?.baseToken?.symbol ?? null,
    };
  } catch { return { disponible: false }; }
}

// ───────────────── pump.fun: lanzamientos previos del creador ─────────────────

/** Tokens creados por una billetera según la API pública de pump.fun (puede fallar). */
export async function tokensCreadosPorPumpFun(billetera, limite = 60) {
  for (const base of ["https://frontend-api-v3.pump.fun", "https://frontend-api.pump.fun"]) {
    try {
      const j = await getJson(`${base}/coins/user-created/${billetera}?offset=0&limit=${limite}`, 9000);
      if (Array.isArray(j)) return j;
    } catch { /* siguiente */ }
  }
  return null;
}
