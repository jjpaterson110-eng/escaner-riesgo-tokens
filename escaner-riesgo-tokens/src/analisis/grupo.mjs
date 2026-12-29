// ═══════════════════════════════════════════════════════════════════════════
// EL GRUPO VINCULADO — creador + billeteras con evidencia de coordinación.
//
// Reúne en un solo conjunto todas las billeteras que alguna señal relaciona
// con el creador (compra en el arranque, origen de fondos, vínculo on-chain,
// reincidencia, etiqueta de Jupiter) y mide dos cosas:
//   1. Posición remanente: % del supply que el grupo AÚN conserva. Es la
//      presión vendedora latente sobre cualquier comprador posterior.
//   2. Transferencia de valor: si el grupo gana lo que el resto del mercado
//      pierde, el token ya funcionó como mecanismo de extracción.
// ═══════════════════════════════════════════════════════════════════════════
import { corto } from "../util.mjs";
import { tenenciaActual } from "./tenencia.mjs";

// Valores literales de la API de Jupiter (holderTags) → descripción propia.
const ETIQUETAS_JUPITER = {
  dev_team: "etiqueta de Jupiter: equipo del creador",
  bundler: "etiqueta de Jupiter: compra agrupada en el lanzamiento",
  insider: "etiqueta de Jupiter: billetera vinculada al proyecto",
};

export function analizarGrupo(S, L, fondeo, vinculos, reincidencia) {
  const motivos = new Map();
  const agregar = (w, m) => { if (!w) return; if (!motivos.has(w)) motivos.set(w, new Set()); motivos.get(w).add(m); };

  agregar(L.creador.billetera, "creador del token");
  for (const c of L.arranque.lista) if (!c.esCreador) agregar(c.billetera, "compró en el arranque");
  if (fondeo.disponible) {
    for (const w of fondeo.fondeadasPorCreador) agregar(w, "fondeada por el creador");
    for (const g of fondeo.grupos) for (const w of g.billeteras) agregar(w, `fondeador común (${corto(g.fondeador)})`);
  }
  if (vinculos.disponible) for (const c of vinculos.conectadas) agregar(c.billetera, c.vinculo);
  if (reincidencia.disponible) {
    for (const r of reincidencia.billeteras ?? []) agregar(r.billetera, `repite en ${r.enLanzamientosPrevios} de ${r.deCuantos} lanzamientos previos`);
  }
  for (const d of L.W.values()) for (const t of d.etiquetas) if (ETIQUETAS_JUPITER[t]) agregar(d.billetera, ETIQUETAS_JUPITER[t]);

  const supply = L.supply;
  const miembros = [...motivos.entries()].map(([w, ms]) => {
    const op = L.W.get(w);
    const arr = L.arranque.lista.find((c) => c.billetera === w);
    const ahora = tenenciaActual(S, w, L.W);
    const comprados = Math.max(op?.tokensComprados ?? 0, arr?.tokens ?? 0);
    return {
      billetera: w,
      motivos: [...ms],
      pctComprado: (comprados / supply) * 100,
      pctAhora: ahora.tokens === null ? null : (ahora.tokens / supply) * 100,
      fuenteTenencia: ahora.fuente,
      compro: op?.compro ?? 0,
      vendio: op?.vendio ?? 0,
      resultado: op?.resultado ?? 0,
    };
  }).sort((a, b) => (b.pctAhora ?? 0) - (a.pctAhora ?? 0));

  const enGrupo = new Set(miembros.map((m) => m.billetera));
  const externos = [...L.W.values()].filter((d) => !enGrupo.has(d.billetera));

  return {
    n: miembros.length,
    pctCompradoInicial: miembros.reduce((s, m) => s + m.pctComprado, 0),
    pctConservaAhora: miembros.reduce((s, m) => s + (m.pctAhora ?? 0), 0),
    resultadoUsd: miembros.reduce((s, m) => s + m.resultado, 0),
    miembros,
    restoDelMercado: {
      n: externos.length,
      compro: externos.reduce((s, d) => s + d.compro, 0),
      vendio: externos.reduce((s, d) => s + d.vendio, 0),
      resultadoUsd: externos.reduce((s, d) => s + d.resultado, 0),
    },
  };
}
