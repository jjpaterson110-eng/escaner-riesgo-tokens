// Informe de texto para la terminal. En el informe las direcciones van
// acortadas; la salida --json conserva las direcciones completas.
import { corto, usd, pct, pl, duracion, fechaUtc } from "./util.mjs";

const conColor = process.stdout.isTTY && !process.env.NO_COLOR;
const k = (c) => (s) => (conColor ? `\x1b[${c}m${s}\x1b[0m` : String(s));
const C = { rojo: k(31), ambar: k(33), verde: k(32), gris: k(90), neg: k(1), cian: k(36) };

const ETQ = { alto: C.rojo("[ALTO] "), medio: C.ambar("[MEDIO]"), info: C.gris("[INFO] "), ok: C.verde("[OK]   ") };
const colorNivel = (n) => (n === "CRÍTICO" || n === "ALTO" ? C.rojo : n === "MEDIO" ? C.ambar : C.verde);

export function informeTexto(A) {
  const L = [];
  const p = (s = "") => L.push(s);
  const titulo = (s) => { p(); p(C.neg(s)); };
  const col = colorNivel(A.riesgo.nivel);
  const nombre = [A.token.nombre, A.token.simbolo ? `(${A.token.simbolo})` : null].filter(Boolean).join(" ");

  p("═".repeat(72));
  p(`  ${C.neg("ESCÁNER DE RIESGO DE TOKENS")} · debida diligencia on-chain (Solana)`);
  p(`  Token: ${corto(A.mint)}${nombre ? ` · ${nombre}` : ""}${A.origen !== "en vivo" ? C.gris(`  [${A.origen}]`) : ""}`);
  p(`  Nivel de riesgo: ${col(C.neg(`${A.riesgo.nivel} · ${A.riesgo.puntos}/100`))}` +
    (A.cobertura.completa ? "" : C.ambar(`  (puntaje parcial: ${pl(A.cobertura.faltantes.length, "módulo", "módulos")} sin datos)`)));
  p(`  Acción sugerida: ${A.riesgo.accion}`);
  p("═".repeat(72));

  if (A.ia && !A.ia.sinIa) {
    titulo("RESUMEN PARA COMITÉ (IA, opcional)");
    p(`  ${C.cian(A.ia.conclusion)}${A.ia.confianza ? C.gris(` · confianza ${A.ia.confianza}`) : ""}`);
    if (A.ia.resumen) p(`  ${A.ia.resumen}`);
    for (const r of A.ia.razones ?? []) p(`   - ${r}`);
    if (A.ia.queVerificar) p(`  ${C.gris("Por verificar:")} ${A.ia.queVerificar}`);
  } else if (A.ia?.sinIa) {
    p(C.gris(`  (resumen con IA no disponible: ${A.ia.motivo})`));
  }

  titulo("HALLAZGOS");
  for (const h of A.hallazgos) p(`  ${ETQ[h.nivel]} ${h.txt}`);

  titulo("PUNTAJE POR CATEGORÍA");
  for (const c of A.riesgo.categorias) {
    const barra = "█".repeat(Math.round((c.puntos / c.max) * 10)).padEnd(10, "·");
    p(`  ${c.nombre.padEnd(44)} ${barra} ${String(c.puntos).padStart(2)}/${c.max}`);
    for (const r of c.razones) p(C.gris(`      +${r.puntos} ${r.txt}`));
    if (c.brutos > c.max) p(C.gris(`      (tope de la categoría: ${c.brutos} puntos brutos → ${c.max})`));
  }
  if (A.riesgo.mitigante) p(C.gris(`  ${A.riesgo.mitigante} mitigante: arranque limpio, sin vínculos fuertes ni posición relevante del grupo`));

  // ── detalle ──
  const cr = A.lanzamiento.creador;
  titulo("CREADOR");
  if (!cr.billetera) p(C.gris("  no identificado"));
  else p(`  ${corto(cr.billetera)} ${C.gris(`· ${cr.fuente}`)}`);
  if (cr.creadoEn) p(C.gris(`  creó el token el ${fechaUtc(cr.creadoEn)} (bloque ${cr.slotCreacion})`));
  if (cr.billetera) p(`  compró ${usd(cr.compro)} · vendió ${usd(cr.vendio)} · flujo neto ${usd(cr.resultado)}` +
    (cr.segundosHastaPrimeraVenta !== null ? ` · primera venta a los ${cr.segundosHastaPrimeraVenta} s` : ""));

  const ar = A.lanzamiento.arranque;
  titulo("ARRANQUE (bloque de creación y primeros 2 s)");
  p(`  ${pl(ar.billeteras, "billetera")} además del creador · ${pct(ar.pctSupply)} del supply en total` +
    (ar.txsEnBloqueCreacion ? C.gris(` · ${ar.txsEnBloqueCreacion} transacciones en el bloque de creación`) : ""));
  for (const c of ar.lista.slice(0, 10)) {
    p(`   ${c.esCreador ? "creador " : "        "}${corto(c.billetera)} ${pct(c.pctSupply, 2).padStart(8)}  ${C.gris(c.fuentes.join(" + "))}`);
  }
  const te = A.lanzamiento.tempranos;
  if (!A.lanzamiento.medible) p(C.ambar("  sin datos del lanzamiento: estas cifras no se pudieron medir"));
  else if (!A.lanzamiento.cubreLanzamiento) p(C.ambar("  las operaciones descargadas no incluyen el lanzamiento: solo se usa el bloque de creación on-chain"));
  p(`  compradores tempranos (primeros 30 s, fuera del arranque): ${te.n} · ${usd(te.usd)}`);

  if (A.fondeo.disponible) {
    titulo("ORIGEN DE FONDOS");
    p(C.gris(`  ${A.fondeo.resueltas}/${A.fondeo.investigadas} billeteras resueltas · ${A.fondeo.conHistorialExtenso} con historial demasiado extenso para rastrear`));
    for (const g of A.fondeo.grupos) p(`  ${C.rojo("fondeador común")} ${corto(g.fondeador)} → ${g.billeteras.map(corto).join(", ")}`);
    if (A.fondeo.fondeadasPorCreador.length) p(`  ${C.rojo("fondeadas por el creador:")} ${A.fondeo.fondeadasPorCreador.map(corto).join(", ")}`);
    for (const n of A.fondeo.detalle.slice(0, 12)) {
      if (n.extensa) { p(C.gris(`   ${corto(n.billetera)} ${n.txs}+ transacciones: origen no rastreado`)); continue; }
      const edad = n.minutosAntesDelLanzamiento;
      const cuando = edad === null ? "creación s/d" : edad >= 0 ? `creada ${duracion(edad)} antes del lanzamiento` : `creada ${duracion(edad)} después del lanzamiento`;
      const quien = n.fondeador ? (n.fondeadorEtiqueta ?? corto(n.fondeador)) : "s/d";
      p(`   ${corto(n.billetera)} ${cuando} · fondeada por ${quien}${n.solRecibido ? ` (${n.solRecibido.toFixed(2)} SOL)` : ""}`);
    }
  }

  if (A.vinculos.disponible) {
    titulo("VÍNCULOS ON-CHAIN CON EL CREADOR");
    p(C.gris(`  ${A.vinculos.conectadas.length} de ${A.vinculos.revisadas} billeteras revisadas`));
    for (const v of A.vinculos.conectadas) {
      p(`   ${corto(v.billetera)} ${v.vinculo}` + (v.sol ? C.gris(` (${v.sol.toFixed(2)} SOL)`) : "") +
        (v.atraves ? C.gris(` vía ${corto(v.atraves)}`) : "") + (v.compartidas ? C.gris(` · ${pl(v.compartidas, "transacción en común", "transacciones en común")}`) : ""));
    }
  }

  const h = A.reincidencia;
  if (h.disponible) {
    titulo("HISTORIAL DEL CREADOR");
    if (h.sinDatos) p(C.gris(`  ${h.nota}`));
    else {
      p(`  ${pl(h.revisados, "lanzamiento previo", "lanzamientos previos")} · vendió en ${h.creadorVendioEn} · ${h.sinMercadoReal} sin mercado real` + C.gris(` · fuentes: ${h.fuentes.join(", ") || "s/d"}`));
      for (const w of h.billeteras) p(`   ${C.rojo("repite")} ${corto(w.billetera)} en el arranque de ${w.enLanzamientosPrevios}/${w.deCuantos} lanzamientos previos`);
    }
  }

  const g = A.grupo;
  titulo("GRUPO VINCULADO (creador + billeteras con alguna señal)");
  p(`  ${g.n} billeteras · compraron ${pct(g.pctCompradoInicial)} del supply · ${C.neg(`conservan ${pct(g.pctConservaAhora)}`)}`);
  p(`  flujo neto (ventas − compras): grupo ${usd(g.resultadoUsd)} · resto del mercado (${g.restoDelMercado.n} billeteras) ${usd(g.restoDelMercado.resultadoUsd)}`);
  for (const m of g.miembros.slice(0, 10)) {
    p(`   ${corto(m.billetera)} conserva ${pct(m.pctAhora, 2).padStart(8)}  ${C.gris(m.motivos.join("; "))}`);
  }

  const k2 = A.concentracion;
  titulo("CONCENTRACIÓN Y LIQUIDEZ");
  if (k2.disponible) {
    p(`  top 1: ${pct(k2.top1Pct)} · top 10: ${pct(k2.top10Pct)} · en pools o curvas de precios: ${pct(k2.pctEnPools)}` + C.gris(` (${k2.analizados} mayores cuentas)`));
  } else p(C.gris("  tenedores: sin datos"));
  const m = A.mercado;
  if (m.disponible) {
    p(`  liquidez ${usd(m.liquidezUsd)} · capitalización ${usd(m.capitalizacionUsd)} · volumen 24 h ${usd(m.volumen24hUsd)} · ${pl(m.pools, "pool")}${m.dexPrincipal ? ` · ${m.dexPrincipal}` : ""}`);
  } else p(C.gris("  liquidez: sin datos"));
  if (A.autoridades) {
    p(`  autoridad de emisión: ${A.autoridades.puedeEmitir ? C.rojo("ACTIVA") : C.verde("revocada")} · congelamiento: ${A.autoridades.puedeCongelar ? C.rojo("ACTIVA") : C.verde("revocada")}`);
  }

  titulo("COBERTURA DE DATOS");
  if (A.cobertura.completa) p(C.verde("  Todos los módulos tuvieron datos."));
  else {
    p(C.ambar("  Puntaje parcial. Módulos sin datos (no restan riesgo, simplemente no se midieron):"));
    for (const f of A.cobertura.faltantes) p(C.ambar(`   - ${f}`));
  }
  for (const a of A.cobertura.avisos) p(C.gris(`  aviso: ${a}`));

  p();
  p(C.gris(`  ${m.operaciones} operaciones · ${m.billeteras} billeteras · edad del token ${duracion(m.edadMin)}${A.datosDel ? ` · datos del ${fechaUtc(A.datosDel)}` : ""}`));
  if (A.origen === "en vivo") p(C.gris(`  explorador: solscan.io/token/${A.mint}`));
  p(C.gris("  Herramienta de apoyo analítico: no constituye asesoría de inversión ni reemplaza la revisión de cumplimiento."));
  p();
  return L.join("\n");
}

