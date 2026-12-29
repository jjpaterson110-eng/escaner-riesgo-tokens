// ═══════════════════════════════════════════════════════════════════════════
// LIQUIDEZ Y ACTIVIDAD — ¿se puede salir de la posición?
//
// Con poca liquidez una venta mediana mueve el precio con fuerza y el activo
// es fácil de manipular. La relación liquidez/capitalización indica cuánto
// del valor "de pantalla" podría realizarse de verdad.
// ═══════════════════════════════════════════════════════════════════════════
import { ms } from "../util.mjs";
import { opsCubrenLanzamiento } from "./lanzamiento.mjs";

export function analizarMercado(S) {
  const m = S.mercado ?? {};
  const ops = S.operaciones ?? [];
  const ultima = ops.length ? ms(ops[ops.length - 1].timestamp) : null;
  const ahora = S.ahora ?? Date.now();
  const t0 = S.creacion?.blockTime ?? (opsCubrenLanzamiento(S) ? ms(ops[0].timestamp) : null) ?? m.primerPoolCreado ?? null;
  return {
    disponible: Boolean(m.disponible),
    liquidezUsd: m.liquidezUsd ?? null,
    capitalizacionUsd: m.capitalizacionUsd ?? null,
    volumen24hUsd: m.volumen24hUsd ?? null,
    pools: m.pools ?? null,
    dexPrincipal: m.dexPrincipal ?? null,
    ratioLiquidezCap: m.liquidezUsd && m.capitalizacionUsd ? m.liquidezUsd / m.capitalizacionUsd : null,
    operaciones: ops.length,
    billeteras: new Set(ops.map((t) => t.traderAddress)).size,
    edadMin: t0 ? Math.round((ahora - t0) / 60000) : null,
    minutosSinActividad: ultima ? Math.round((ahora - ultima) / 60000) : null,
  };
}
