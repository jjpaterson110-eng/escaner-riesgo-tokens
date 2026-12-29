// ═══════════════════════════════════════════════════════════════════════════
// MOTOR DE ANÁLISIS — de la foto de datos (snapshot) al informe de riesgo.
//
// Es 100 % determinista y no hace llamadas de red: el mismo snapshot da
// siempre el mismo resultado. Eso permite auditar un dictamen meses después
// (se guarda el snapshot con --guardar) y correr la demo sin conexión.
// ═══════════════════════════════════════════════════════════════════════════
import { analizarLanzamiento } from "./lanzamiento.mjs";
import { analizarConcentracion } from "./tenencia.mjs";
import { analizarFondeo } from "./fondeo.mjs";
import { analizarVinculos, VINCULO, fuerza } from "./vinculos.mjs";
import { analizarReincidencia } from "./historial.mjs";
import { analizarMercado } from "./mercado.mjs";
import { analizarGrupo } from "./grupo.mjs";
import { puntuar } from "../puntaje.mjs";
import { corto, usd, pl } from "../util.mjs";

export function analizar(S) {
  if (!S || !S.mint) throw new Error("snapshot inválido: falta el mint");
  const L = analizarLanzamiento(S);
  const creador = L.creador.billetera;

  const concentracion = analizarConcentracion(S, L.supply);
  const fondeo = analizarFondeo(S, creador, L.t0);
  const billeterasArranque = L.arranque.lista.filter((c) => !c.esCreador).map((c) => c.billetera);
  const enBloque = L.arranque.lista.filter((c) => !c.esCreador && c.enBloque).map((c) => c.billetera);
  const vinculos = analizarVinculos(S, creador, L.slotsDelCreador, enBloque);
  const deInteres = [...billeterasArranque, ...L.tempranos.lista.slice(0, 10).map((t) => t.billetera)];
  const reincidencia = analizarReincidencia(S, creador, deInteres);
  const mercado = analizarMercado(S);
  const grupo = analizarGrupo(S, L, fondeo, vinculos, reincidencia);

  const autoridades = S.token?.autoridadesLeidas === false ? null : {
    puedeEmitir: Boolean(S.token?.mintAuthority),
    puedeCongelar: Boolean(S.token?.freezeAuthority),
  };

  const A = {
    mint: S.mint,
    origen: S.origen ?? "en vivo",
    datosDel: S.recolectadoEn ?? null,
    token: { nombre: S.mercado?.nombre ?? S.token?.nombre ?? null, simbolo: S.mercado?.simbolo ?? S.token?.simbolo ?? null, supply: L.supply },
    autoridades,
    concentracion,
    lanzamiento: { cubreLanzamiento: L.cubreLanzamiento, medible: Boolean(creador && (S.creacion || L.cubreLanzamiento)), creador: L.creador, arranque: L.arranque, tempranos: L.tempranos },
    fondeo,
    vinculos,
    reincidencia,
    grupo,
    mercado,
  };
  A.cobertura = cobertura(S, A);
  A.riesgo = puntuar(A);
  A.hallazgos = hallazgos(A);
  return A;
}

/** Qué módulos tuvieron datos. Un módulo sin datos NO resta riesgo: se declara. */
function cobertura(S, A) {
  const faltantes = [];
  const cr = A.lanzamiento.creador;
  if (!cr.billetera) faltantes.push("creador del token (no identificado)");
  else if (!S.creacion?.creador) faltantes.push("creador no confirmado on-chain (se infirió de las operaciones)");
  if (!S.creacion && !A.lanzamiento.cubreLanzamiento) faltantes.push("datos del lanzamiento (ni bloque de creación ni operaciones iniciales)");
  if (!A.autoridades) faltantes.push("autoridades del token");
  if (!A.concentracion.disponible) faltantes.push("mayores tenedores");
  if (!A.fondeo.disponible) faltantes.push("origen de fondos");
  if (!A.vinculos.disponible) faltantes.push("vínculos on-chain con el creador");
  if (!A.reincidencia.disponible) faltantes.push("historial del creador");
  if (!A.mercado.disponible) faltantes.push("liquidez (DexScreener)");
  if (!(S.operaciones ?? []).length) faltantes.push("operaciones del token (Jupiter)");
  else if (S.creacion && !A.lanzamiento.cubreLanzamiento) faltantes.push("operaciones del lanzamiento (la API solo devolvió actividad posterior; se usa solo el bloque de creación on-chain)");
  return { completa: faltantes.length === 0, faltantes, avisos: S.avisos ?? [] };
}

/** Hallazgos legibles, ordenados por severidad. */
function hallazgos(A) {
  const out = [];
  const add = (nivel, txt) => out.push({ nivel, txt });
  const c = A.lanzamiento.creador;
  const ar = A.lanzamiento.arranque;

  if (A.autoridades) {
    if (A.autoridades.puedeEmitir) add("alto", "Autoridad de emisión activa: el supply puede crecer sin límite y diluir a los tenedores.");
    if (A.autoridades.puedeCongelar) add("alto", "Autoridad de congelamiento activa: se pueden bloquear los saldos de cualquier tenedor.");
    if (!A.autoridades.puedeEmitir && !A.autoridades.puedeCongelar) add("ok", "Autoridades de emisión y congelamiento revocadas.");
  }

  if (c.yaVendio) {
    add("alto", `El creador ya vendió${c.segundosHastaPrimeraVenta !== null ? ` (primera venta a los ${c.segundosHastaPrimeraVenta} s del lanzamiento)` : ""}: compró ${usd(c.compro)} y vendió ${usd(c.vendio)}.`);
  } else if (c.billetera && c.operaEnSuToken) {
    add("ok", "El creador no ha vendido en su propio token.");
  }

  if (ar.billeterasEnBloque >= 1) {
    add(ar.billeterasEnBloque >= 3 ? "alto" : "medio", `${pl(ar.billeterasEnBloque, "billetera")} ${ar.billeterasEnBloque === 1 ? "compró" : "compraron"} en el mismo bloque en que se creó el token: ${ar.pctSupply.toFixed(1)} % del supply (creador incluido) quedó repartido en el arranque, antes de que existiera un precio público.`);
  }
  if (ar.billeterasSoloVentana >= 1) {
    add(ar.pctSupply >= 15 ? "alto" : "medio", `${pl(ar.billeterasSoloVentana, "billetera")} ${ar.billeterasSoloVentana === 1 ? "compró" : "compraron"} en los primeros 2 s sin bloque confirmado on-chain (pueden ser bots de terceros); el arranque concentró ${ar.pctSupply.toFixed(1)} % del supply.`);
  }
  if (ar.billeteras === 0 && A.lanzamiento.medible) {
    add("ok", "Nadie además del creador compró en el arranque.");
  }

  const f = A.fondeo;
  if (f.disponible) {
    if (f.fondeadasPorCreador.length) add("alto", `${pl(f.fondeadasPorCreador.length, "billetera compradora", "billeteras compradoras")} ${f.fondeadasPorCreador.length === 1 ? "recibió" : "recibieron"} su SOL inicial directamente del creador.`);
    if (f.grupos.length) add("alto", `${f.grupos[0].n} billeteras compradoras salieron del mismo fondeador (${corto(f.grupos[0].fondeador)}).`);
    if (f.recientes.length >= 3) add("medio", `${f.recientes.length} billeteras compradoras se crearon menos de 24 h antes del lanzamiento.`);
  }

  const v = A.vinculos;
  if (v.disponible) {
    const yaDichas = new Set(f.disponible ? f.fondeadasPorCreador : []);
    const fuertes = v.conectadas.filter((x) => fuerza(x.vinculo) >= 4 && !yaDichas.has(x.billetera));
    const indirectas = v.conectadas.filter((x) => x.vinculo === VINCULO.INDIRECTO);
    if (fuertes.length) add("alto", `${pl(fuertes.length, "billetera")} ${fuertes.length === 1 ? "intercambió" : "intercambiaron"} SOL con el creador.`);
    if (indirectas.length) add("medio", `${pl(indirectas.length, "billetera")} más ${indirectas.length === 1 ? "se conecta" : "se conectan"} al grupo a través de otra billetera vinculada.`);
    if (!v.conectadas.length) add("ok", `Ninguna de las ${v.revisadas} billeteras revisadas tiene vínculo on-chain con el creador.`);
  }

  const h = A.reincidencia;
  if (h.disponible && !h.sinDatos) {
    if (h.billeteras.length) {
      const top = h.billeteras[0];
      add("alto", `Reincidencia: ${corto(top.billetera)} también compró en el arranque de ${top.enLanzamientosPrevios} de ${top.deCuantos} lanzamientos previos del creador (${pl(h.billeteras.length, "billetera")} ${h.billeteras.length === 1 ? "repite" : "repiten"} en total).`);
    }
    if (h.revisados >= 2) {
      add(h.creadorVendioEn === h.revisados ? "alto" : "medio", `Historial: el creador vendió en ${h.creadorVendioEn} de ${h.revisados} lanzamientos previos; ${h.sinMercadoReal} no llegaron a tener mercado real.`);
    }
  } else if (h.disponible && h.sinDatos) {
    add("info", "Sin lanzamientos previos conocidos del creador.");
  }

  const g = A.grupo;
  if (g.pctConservaAhora >= 3) {
    add(g.pctConservaAhora >= 20 ? "alto" : "medio", `El grupo vinculado (${g.n} billeteras) aún conserva ${g.pctConservaAhora.toFixed(1)} % del supply: presión vendedora latente.`);
  }
  if (g.resultadoUsd > 0 && g.restoDelMercado.resultadoUsd < -50) {
    add("alto", `Transferencia de valor: flujo neto de ${usd(g.resultadoUsd)} a favor del grupo y de ${usd(g.restoDelMercado.resultadoUsd)} para el resto del mercado.`);
  }

  const k = A.concentracion;
  if (k.disponible && k.top10Pct >= 30) add(k.top10Pct >= 50 ? "alto" : "medio", `Los 10 mayores tenedores (sin contar pools) suman ${k.top10Pct.toFixed(1)} % del supply.`);

  const m = A.mercado;
  if (m.disponible && m.liquidezUsd !== null && m.liquidezUsd < 50_000) add(m.liquidezUsd < 10_000 ? "alto" : "medio", `Liquidez de ${usd(m.liquidezUsd)}: una salida mediana movería el precio con fuerza.`);
  if (m.minutosSinActividad !== null && m.minutosSinActividad > 60) add("medio", `Sin operaciones desde hace ${m.minutosSinActividad} min.`);

  const orden = { alto: 0, medio: 1, info: 2, ok: 3 };
  return out.sort((a, b) => orden[a.nivel] - orden[b.nivel]);
}
