// ═══════════════════════════════════════════════════════════════════════════
// ORIGEN DE FONDOS — de dónde salió el SOL de cada billetera del arranque.
//
// Es la misma pregunta que hace un analista AML/KYT: ¿quién fondeó esta
// cuenta? Varias billeteras compradoras fondeadas por una misma "billetera
// madre", o directamente por el creador, son con alta probabilidad el mismo
// operador repartiendo el supply entre cuentas para aparentar demanda.
//
// Límite conocido: si el operador fondea cada billetera desde un exchange
// distinto, la traza on-chain se rompe. Por eso los exchanges se excluyen del
// agrupamiento (src/etiquetas.mjs) y la reincidencia entre lanzamientos
// (historial.mjs) complementa esta señal.
// ═══════════════════════════════════════════════════════════════════════════
import { esServicio, etiqueta } from "../etiquetas.mjs";

export const HORAS_BILLETERA_RECIENTE = 24;

/** Agrupa billeteras que comparten fondeador (ignorando exchanges y programas). */
export function agruparPorFondeador(nacimientos) {
  const grupos = new Map();
  for (const n of nacimientos) {
    if (!n?.fondeador || esServicio(n.fondeador)) continue;
    if (!grupos.has(n.fondeador)) grupos.set(n.fondeador, []);
    grupos.get(n.fondeador).push(n.billetera);
  }
  return [...grupos.entries()]
    .filter(([, ws]) => ws.length >= 2)
    .map(([fondeador, billeteras]) => ({ fondeador, billeteras, n: billeteras.length }))
    .sort((a, b) => b.n - a.n);
}

export function analizarFondeo(S, creador, t0) {
  if (!Array.isArray(S.nacimientos)) return { disponible: false, motivo: "no analizado (modo rápido o sin RPC)" };
  const utiles = S.nacimientos.filter((n) => n && !n.desconocida);
  // el creador puede tener fondeador propio, pero no se agrupa consigo mismo
  const sinCreador = utiles.filter((n) => n.billetera !== creador);
  const grupos = agruparPorFondeador(sinCreador);
  const fondeadasPorCreador = sinCreador.filter((n) => creador && n.fondeador === creador).map((n) => n.billetera);

  const detalle = utiles.map((n) => ({
    billetera: n.billetera,
    nacio: n.nacio ? new Date(n.nacio).toISOString() : null,
    minutosAntesDelLanzamiento: n.nacio && t0 ? Math.round((t0 - n.nacio) / 60000) : null,
    txs: n.txs ?? null,
    extensa: Boolean(n.extensa),
    fondeador: n.fondeador ?? null,
    fondeadorEtiqueta: n.fondeador ? etiqueta(n.fondeador) : null,
    solRecibido: n.solRecibido ?? null,
  }));
  const recientes = detalle.filter(
    (n) => n.billetera !== creador && !n.extensa && n.minutosAntesDelLanzamiento !== null &&
      n.minutosAntesDelLanzamiento >= 0 && n.minutosAntesDelLanzamiento < HORAS_BILLETERA_RECIENTE * 60
  );

  return {
    disponible: true,
    investigadas: S.nacimientos.length,
    resueltas: utiles.length,
    conHistorialExtenso: utiles.filter((n) => n.extensa).length,
    fondeadasPorCreador,
    grupos,
    recientes: recientes.map((n) => n.billetera),
    detalle,
  };
}
