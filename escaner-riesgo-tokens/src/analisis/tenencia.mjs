// ═══════════════════════════════════════════════════════════════════════════
// CONCENTRACIÓN DE TENENCIA — cuánto del supply está en pocas manos.
//
// Las cuentas de programa (pools de liquidez, curvas de precios de las
// plataformas de lanzamiento) se separan: tener el supply en un pool no es
// concentración en un tenedor, es la liquidez del mercado.
// ═══════════════════════════════════════════════════════════════════════════
import { esServicio, etiqueta } from "../etiquetas.mjs";

/**
 * Saldo actual de una billetera, de la fuente más fiable a la menos:
 * mayores tenedores on-chain → consulta puntual de saldo → neto de operaciones.
 */
export function tenenciaActual(S, billetera, W) {
  const h = (S.tenedores ?? []).filter((x) => x.owner === billetera);
  if (h.length) return { tokens: h.reduce((s, x) => s + x.cantidad, 0), fuente: "on-chain" };
  const b = S.saldos?.[billetera];
  if (b !== undefined && b !== null) return { tokens: b, fuente: "on-chain" };
  const w = W?.get(billetera);
  if (w) return { tokens: w.tokens, fuente: "estimado por operaciones" };
  return { tokens: null, fuente: "sin datos" };
}

export function analizarConcentracion(S, supply) {
  const tenedores = S.tenedores;
  if (!Array.isArray(tenedores) || !tenedores.length) return { disponible: false };

  const porDueno = new Map();
  for (const t of tenedores) {
    const d = porDueno.get(t.owner) ?? { billetera: t.owner, cantidad: 0, esPrograma: false };
    d.cantidad += t.cantidad;
    d.esPrograma = d.esPrograma || Boolean(t.esPrograma) || esServicio(t.owner);
    porDueno.set(t.owner, d);
  }
  const filas = [...porDueno.values()]
    .map((d) => ({ ...d, pct: (d.cantidad / supply) * 100, etiqueta: etiqueta(d.billetera) }))
    .sort((a, b) => b.cantidad - a.cantidad);

  const pools = filas.filter((f) => f.esPrograma);
  const personas = filas.filter((f) => !f.esPrograma);
  const top10 = personas.slice(0, 10);

  return {
    disponible: true,
    analizados: filas.length,
    pctEnPools: pools.reduce((s, f) => s + f.pct, 0),
    pools: pools.map((f) => ({ billetera: f.billetera, pct: f.pct, etiqueta: f.etiqueta ?? "cuenta de programa (pool o curva de precios)" })),
    top1Pct: top10[0]?.pct ?? 0,
    top10Pct: top10.reduce((s, f) => s + f.pct, 0),
    top: top10.map((f) => ({ billetera: f.billetera, pct: f.pct })),
  };
}
