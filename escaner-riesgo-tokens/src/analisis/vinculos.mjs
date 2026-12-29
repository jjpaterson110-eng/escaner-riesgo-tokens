// ═══════════════════════════════════════════════════════════════════════════
// VÍNCULOS ON-CHAIN CON EL CREADOR — análisis de grafo sobre historiales.
//
// Dos billeteras que aparecen en la misma transacción estuvieron juntas en
// ella. Cruzar el historial de firmas del creador con el de cada comprador
// cuesta una llamada por billetera; después solo se interpretan las pocas
// transacciones comunes para separar el vínculo real del ruido.
//
// Y el ruido existe: un remitente de spam que envía montos ínfimos ("polvo")
// a 19 billeteras a la vez las pone a todas en la misma transacción sin que
// tengan nada que ver. Por eso cada vínculo se clasifica antes de contarlo:
//   - transferencias < 0,005 SOL                → polvo, no cuenta
//   - una transacción que paga a > 6 destinos   → reparto masivo: solo cuenta
//                                                 si es el creador enviando SOL
//   - propinas a validadores (Jito)             → no vinculan
//   - exchanges, programas y comisiones         → fuera del grafo
// ═══════════════════════════════════════════════════════════════════════════
import { esServicio, JITO_TIPS } from "../etiquetas.mjs";

export const POLVO_SOL = 0.005;
export const MAX_DESTINOS_REPARTO = 6;
export const MAX_TX_POR_BILLETERA = 3;

/** Tipos de vínculo, de más fuerte a más débil. */
export const VINCULO = {
  FONDEO_DIRECTO: "el creador le envió SOL",
  FONDEO_INVERSO: "envió SOL al creador",
  MISMA_TX: "transacción conjunta con el creador",
  MISMO_BLOQUE: "operó en el mismo bloque que el creador",
  INDIRECTO: "vinculada a través de otra billetera del grupo",
};

export function fuerza(v) {
  return {
    [VINCULO.FONDEO_DIRECTO]: 5,
    [VINCULO.FONDEO_INVERSO]: 4,
    [VINCULO.MISMA_TX]: 3,
    [VINCULO.MISMO_BLOQUE]: 3,
    [VINCULO.INDIRECTO]: 2,
  }[v] ?? 0;
}

/** Las firmas que una billetera comparte con el creador (muestra a interpretar). */
export function firmasCompartidas(historialBilletera, firmasCreador, max = MAX_TX_POR_BILLETERA) {
  const comunes = (historialBilletera ?? []).filter((x) => firmasCreador.has(x.signature));
  return { total: comunes.length, muestra: comunes.slice(0, max).map((x) => x.signature) };
}

/**
 * Clasifica las transacciones que dos billeteras comparten.
 * Devuelve el vínculo más fuerte encontrado, o null si todo era ruido.
 */
export function clasificar(txs, creador, billetera) {
  let detalle = null;
  for (const t of txs ?? []) {
    if (!t) continue;
    const nativos = t.nativeTransfers ?? [];
    const destinos = new Set(nativos.map((n) => n.toUserAccount));
    const esReparto = destinos.size > MAX_DESTINOS_REPARTO;

    for (const n of nativos) {
      const sol = Number(n.amount) / 1e9;
      if (sol < POLVO_SOL || JITO_TIPS.has(n.toUserAccount)) continue;
      // una transferencia real del creador cuenta aunque reparta a muchos:
      // fondear diez billeteras en una sola transacción es justo el patrón
      if (n.fromUserAccount === creador && n.toUserAccount === billetera) {
        return { vinculo: VINCULO.FONDEO_DIRECTO, sol, firma: t.signature, slot: t.slot };
      }
      if (n.fromUserAccount === billetera && n.toUserAccount === creador && fuerza(detalle?.vinculo) < 4) {
        detalle = { vinculo: VINCULO.FONDEO_INVERSO, sol, firma: t.signature, slot: t.slot };
      }
    }
    // sin transferencia real, un reparto masivo es ruido: no prueba relación
    if (esReparto) continue;
    // la pagó uno de los dos y ambos participan: operación conjunta
    if (!detalle && (t.feePayer === creador || t.feePayer === billetera)) {
      detalle = { vinculo: VINCULO.MISMA_TX, firma: t.signature, slot: t.slot };
    }
  }
  return detalle;
}

export function analizarVinculos(S, creador, slotsDelCreador = new Set(), billeterasArranque = []) {
  const red = S.red;
  if (!red?.historiales || !creador || !red.historiales[creador]) {
    return { disponible: false, motivo: "no analizado (modo rápido o sin RPC)" };
  }
  const H = red.historiales;
  const txPorFirma = new Map((red.txs ?? []).map((t) => [t.signature, t]));
  const firmasCreador = new Set(H[creador].map((x) => x.signature));
  const candidatos = Object.keys(H).filter((w) => w !== creador && !esServicio(w));

  // ── 1 y 2: firmas en común con el creador, interpretadas y clasificadas ──
  const res = candidatos.map((w) => {
    const { total, muestra } = firmasCompartidas(H[w], firmasCreador);
    const det = clasificar(muestra.map((s) => txPorFirma.get(s)), creador, w);
    return { billetera: w, compartidas: total, ...(det ?? { vinculo: null }) };
  });

  // ── 3: mismo bloque que una operación del creador ──
  for (const r of res) {
    if (r.vinculo) continue;
    const suyos = new Set(H[r.billetera].map((x) => x.slot));
    for (const s of slotsDelCreador) if (suyos.has(s)) { r.vinculo = VINCULO.MISMO_BLOQUE; r.slot = s; break; }
  }
  // quien compró en el bloque de creación está en el mismo bloque por
  // definición, aunque ese bloque ya no esté en su historial reciente
  for (const w of billeterasArranque) {
    const r = res.find((x) => x.billetera === w);
    if (r && !r.vinculo) { r.vinculo = VINCULO.MISMO_BLOQUE; r.slot = S.creacion?.slot ?? null; }
  }

  // ── 4: segundo salto. Si A no conecta con el creador pero comparte al menos
  // dos transacciones con B, y B sí conecta, A queda en el grupo a través de B.
  const confirmadas = res.filter((r) => r.vinculo);
  for (const r of res) {
    if (r.vinculo) continue;
    const propias = H[r.billetera];
    for (const c of confirmadas) {
      const setC = new Set(H[c.billetera].map((x) => x.signature));
      const cruce = propias.filter((x) => setC.has(x.signature)).length;
      if (cruce >= 2) { r.vinculo = VINCULO.INDIRECTO; r.atraves = c.billetera; r.compartidasCon = cruce; break; }
    }
  }

  const conectadas = res.filter((r) => r.vinculo).sort((a, b) => fuerza(b.vinculo) - fuerza(a.vinculo));
  return {
    disponible: true,
    revisadas: candidatos.length,
    conectadas,
    sinVinculo: res.filter((r) => !r.vinculo).map((r) => r.billetera),
  };
}
