// ═══════════════════════════════════════════════════════════════════════════
// EL LANZAMIENTO — quién creó el token y quién compró antes que el mercado.
//
// El creador sale de la transacción de creación (la firma más antigua del
// token): es un dato on-chain, no una suposición. Las compras en el MISMO
// BLOQUE en que se creó el token no son gente que llegó a la vez por
// casualidad: en Solana un bloque dura ~0,4 s y comprar ahí exige ejecutar la
// compra junto con la creación. Es la huella típica de una distribución
// coordinada del supply antes de que exista un precio público.
//
// Funciones puras: reciben la "foto" de datos (snapshot) y no hacen red.
// ═══════════════════════════════════════════════════════════════════════════
import { ms, suma } from "../util.mjs";
import { esServicio } from "../etiquetas.mjs";

export const VENTANA_BLOQUE_S = 2;     // equivalencia en tiempo del bloque de creación
export const VENTANA_TEMPRANA_S = 30;  // compradores tempranos
export const MARGEN_COBERTURA_MIN = 5; // tolerancia entre la creación y la primera operación vista

/**
 * ¿Las operaciones descargadas incluyen el lanzamiento? En tokens con mucha
 * actividad la API solo devuelve las más recientes; entonces las ventanas de
 * "primeros segundos" medirían cualquier momento, no el arranque, y se apagan.
 */
export function opsCubrenLanzamiento(S) {
  const ops = S.operaciones ?? [];
  if (!ops.length) return false;
  if (S.creacion?.blockTime) return ms(ops[0].timestamp) - S.creacion.blockTime <= MARGEN_COBERTURA_MIN * 60000;
  // sin la creación on-chain, la referencia es la fecha del primer pool de
  // liquidez; sin ninguna de las dos no se puede afirmar que sea el arranque
  const pool = S.mercado?.primerPoolCreado;
  if (pool) return !S.operacionesTruncadas && Math.abs(ms(ops[0].timestamp) - pool) <= 2 * MARGEN_COBERTURA_MIN * 60000;
  return false;
}

/** Agrega las operaciones por billetera: compras, ventas, saldo neto y resultado. */
export function porBilletera(operaciones) {
  const W = new Map();
  const t0 = operaciones.length ? ms(operaciones[0].timestamp) : 0;
  for (const t of operaciones) {
    const w = t.traderAddress;
    if (!w) continue;
    let d = W.get(w);
    if (!d) {
      d = { billetera: w, compro: 0, vendio: 0, nCompras: 0, nVentas: 0, tokens: 0, tokensComprados: 0, primero: Infinity, ultimo: 0, etiquetas: new Set(), mev: false };
      W.set(w, d);
    }
    const ts = ms(t.timestamp);
    if (t.type === "buy") { d.compro += t.usdVolume || 0; d.nCompras++; d.tokens += t.amount || 0; d.tokensComprados += t.amount || 0; }
    else { d.vendio += t.usdVolume || 0; d.nVentas++; d.tokens -= t.amount || 0; }
    d.primero = Math.min(d.primero, ts);
    d.ultimo = Math.max(d.ultimo, ts);
    for (const g of t.holderTags ?? []) d.etiquetas.add(g);
    if (t.isMev) d.mev = true;
  }
  for (const d of W.values()) {
    d.entroEnSeg = Math.round((d.primero - t0) / 1000);
    d.resultado = d.vendio - d.compro;
    d.etiquetas = [...d.etiquetas];
    if (d.tokens < 0) d.tokens = 0; // redondeo de la API
  }
  return W;
}

export function analizarLanzamiento(S) {
  const ops = S.operaciones ?? [];
  const W = porBilletera(ops);
  const supply = S.token?.supply || 1e9;
  const cubre = opsCubrenLanzamiento(S);
  const t0 = cubre ? ms(ops[0].timestamp) : (S.creacion?.blockTime ?? S.mercado?.primerPoolCreado ?? null);

  // ── creador ──
  let creador = S.creacion?.creador ?? null;
  let fuente = creador ? "transacción de creación (on-chain)" : "no identificado";
  if (!creador && cubre) {
    const ini = ops.filter((t) => t.type === "buy" && ms(t.timestamp) - t0 <= VENTANA_BLOQUE_S * 1000);
    if (ini.length) {
      creador = ini.reduce((a, b) => (a.amount >= b.amount ? a : b)).traderAddress;
      fuente = "inferido de las operaciones (mayor compra inicial)";
    }
  }

  // ── compras del arranque: bloque de creación on-chain + primeros 2 s según Jupiter ──
  const slot0 = S.creacion?.slot ?? null;
  const arr = new Map();
  for (const e of S.arranqueOnChain ?? []) {
    if (slot0 === null || e.slot !== slot0 || !e.feePayer || esServicio(e.feePayer)) continue;
    const d = arr.get(e.feePayer) ?? { billetera: e.feePayer, tokens: 0, fuentes: new Set() };
    d.tokens += e.tokens || 0;
    d.fuentes.add("mismo bloque que la creación");
    arr.set(e.feePayer, d);
  }
  for (const t of cubre ? ops : []) {
    if (t.type !== "buy" || ms(t.timestamp) - t0 > VENTANA_BLOQUE_S * 1000 || esServicio(t.traderAddress)) continue;
    const d = arr.get(t.traderAddress) ?? { billetera: t.traderAddress, tokens: 0, fuentes: new Set(), tokensOps: 0 };
    d.tokensOps = (d.tokensOps ?? 0) + (t.amount || 0);
    d.fuentes.add(`primeros ${VENTANA_BLOQUE_S} s`);
    arr.set(t.traderAddress, d);
  }
  const compradoresArranque = [...arr.values()].map((d) => {
    const tokens = Math.max(d.tokens || 0, d.tokensOps || 0);
    const w = W.get(d.billetera);
    return {
      billetera: d.billetera, tokens, pctSupply: (tokens / supply) * 100, fuentes: [...d.fuentes],
      // confirmado on-chain en el bloque de creación, o solo por cercanía en el tiempo
      enBloque: d.fuentes.has("mismo bloque que la creación"),
      usd: w?.compro ?? null, etiquetas: w?.etiquetas ?? [], esCreador: d.billetera === creador,
    };
  }).sort((a, b) => b.tokens - a.tokens);

  const terceros = compradoresArranque.filter((c) => !c.esCreador);
  const delCreador = compradoresArranque.find((c) => c.esCreador);

  // ── compradores tempranos (primeros 30 s, sin contar el arranque) ──
  const enArranque = new Set(compradoresArranque.map((c) => c.billetera));
  const tempranos = [...W.values()]
    .filter((d) => cubre && d.nCompras > 0 && d.entroEnSeg <= VENTANA_TEMPRANA_S && !enArranque.has(d.billetera))
    .sort((a, b) => a.entroEnSeg - b.entroEnSeg);

  // ── comportamiento del creador en su propio token ──
  const c = creador ? W.get(creador) : null;
  const primeraVenta = c?.nVentas ? ops.find((t) => t.traderAddress === creador && t.type === "sell") : null;
  const slotsDelCreador = new Set((S.arranqueOnChain ?? []).filter((e) => e.feePayer === creador).map((e) => e.slot));
  if (slot0 !== null) slotsDelCreador.add(slot0);

  return {
    t0,
    cubreLanzamiento: cubre,
    W,
    supply,
    creador: {
      billetera: creador,
      fuente,
      slotCreacion: slot0,
      creadoEn: S.creacion?.blockTime ? new Date(S.creacion.blockTime).toISOString() : null,
      compro: c?.compro ?? 0,
      vendio: c?.vendio ?? 0,
      resultado: c?.resultado ?? 0,
      yaVendio: Boolean(c?.nVentas),
      segundosHastaPrimeraVenta: primeraVenta && t0 ? Math.round((ms(primeraVenta.timestamp) - t0) / 1000) : null,
      salioConGanancia: Boolean(c && c.nVentas && c.resultado > 0),
      pctCompradoEnArranque: delCreador?.pctSupply ?? 0,
      operaEnSuToken: Boolean(c),
    },
    slotsDelCreador,
    arranque: {
      billeteras: terceros.length,
      // las compras en el bloque de creación son la evidencia fuerte; las de los
      // primeros segundos sin bloque confirmado pueden ser bots de terceros
      billeterasEnBloque: terceros.filter((x) => x.enBloque).length,
      billeterasSoloVentana: terceros.filter((x) => !x.enBloque).length,
      txsEnBloqueCreacion: S.creacion?.txsEnSlot ?? null,
      pctSupply: suma(compradoresArranque, (x) => x.pctSupply),
      pctSupplyTerceros: suma(terceros, (x) => x.pctSupply),
      usd: suma(compradoresArranque, (x) => x.usd),
      lista: compradoresArranque,
    },
    tempranos: {
      n: tempranos.length,
      usd: suma(tempranos, (d) => d.compro),
      lista: tempranos.slice(0, 20).map((d) => ({
        billetera: d.billetera, seg: d.entroEnSeg, usd: d.compro, resultado: d.resultado, etiquetas: d.etiquetas, mev: d.mev,
      })),
    },
  };
}
