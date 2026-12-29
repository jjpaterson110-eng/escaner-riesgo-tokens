// ═══════════════════════════════════════════════════════════════════════════
// HISTORIAL DEL CREADOR Y REINCIDENCIA.
//
// Un operador puede romper la traza de fondos usando exchanges distintos,
// pero no puede esconder que las MISMAS billeteras compran en el arranque de
// sus lanzamientos, uno tras otro. Esa repetición es evidencia de
// coordinación y pesa más que una coincidencia aislada.
// ═══════════════════════════════════════════════════════════════════════════

export const OPERACIONES_MINIMAS_ACTIVO = 40; // por debajo, el token no tuvo mercado real

export function analizarReincidencia(S, creador, billeterasDeInteres) {
  const h = S.historialCreador;
  if (!h) return { disponible: false, motivo: "no analizado (modo rápido o sin creador identificado)" };
  const previos = (h.previos ?? []).filter((p) => p && p.mint !== S.mint);
  if (!previos.length) {
    return {
      disponible: true, sinDatos: true, revisados: 0, billeteras: [],
      nota: "No se encontraron lanzamientos previos de este creador (caché local ni API de pump.fun).",
    };
  }

  const interes = [...new Set(billeterasDeInteres)].filter((w) => w && w !== creador);
  const conteo = new Map(interes.map((w) => [w, 0]));
  for (const p of previos) {
    const arranque = new Set(p.arranque ?? []);
    for (const w of interes) if (arranque.has(w)) conteo.set(w, conteo.get(w) + 1);
  }
  const billeteras = [...conteo.entries()]
    .filter(([, n]) => n > 0)
    .map(([billetera, n]) => ({ billetera, enLanzamientosPrevios: n, deCuantos: previos.length }))
    .sort((a, b) => b.enLanzamientosPrevios - a.enLanzamientosPrevios);

  return {
    disponible: true,
    sinDatos: false,
    fuentes: h.fuentes ?? [],
    revisados: previos.length,
    creadorVendioEn: previos.filter((p) => p.creadorVendio).length,
    sinMercadoReal: previos.filter((p) => (p.operaciones ?? 0) < OPERACIONES_MINIMAS_ACTIVO).length,
    billeteras,
    detalle: previos.map((p) => ({
      mint: p.mint, simbolo: p.simbolo ?? null, operaciones: p.operaciones ?? 0,
      billeterasEnArranque: (p.arranque ?? []).length, creadorVendio: Boolean(p.creadorVendio),
    })),
  };
}
