// ═══════════════════════════════════════════════════════════════════════════
// PUNTAJE DE RIESGO — determinista, explicado y con tope por categoría.
//
// Cada punto sumado deja una razón escrita: el puntaje se puede auditar línea
// por línea. Los topes por categoría evitan que una sola dimensión (p. ej.
// cinco señales del lanzamiento que miden casi lo mismo) domine el total.
//
// Los pesos son criterio experto inicial, NO están calibrados
// estadísticamente: ver "Limitaciones" en el README.
// ═══════════════════════════════════════════════════════════════════════════
import { corto, usd, pl } from "./util.mjs";
import { fuerza } from "./analisis/vinculos.mjs";

export const CATEGORIAS = [
  { id: "controles", nombre: "Controles del token (autoridades)", max: 30 },
  { id: "concentracion", nombre: "Concentración de tenencia", max: 15 },
  { id: "lanzamiento", nombre: "Lanzamiento coordinado y origen de fondos", max: 35 },
  { id: "creador", nombre: "Conducta e historial del creador", max: 35 },
  { id: "posicion", nombre: "Posición del grupo vinculado", max: 20 },
  { id: "liquidez", nombre: "Liquidez y actividad", max: 15 },
];

export const NIVELES = [
  { min: 70, nivel: "CRÍTICO", accion: "Rechazar: no listar ni custodiar, y restringir la operación de clientes con este activo." },
  { min: 45, nivel: "ALTO", accion: "Escalar a revisión manual de riesgo y cumplimiento antes de cualquier exposición." },
  { min: 25, nivel: "MEDIO", accion: "Debida diligencia reforzada y monitoreo; exposición limitada si se aprueba." },
  { min: 0, nivel: "BAJO", accion: "Sin alertas estructurales relevantes; aplicar los controles estándar (no es una garantía)." },
];

export function puntuar(A) {
  const cats = Object.fromEntries(CATEGORIAS.map((c) => [c.id, { ...c, brutos: 0, razones: [] }]));
  const sumar = (cat, n, txt) => { cats[cat].brutos += n; cats[cat].razones.push({ puntos: n, txt }); };

  // ── 1. Controles del token ──
  if (A.autoridades?.puedeEmitir) sumar("controles", 15, "la autoridad de emisión (mint) sigue activa: pueden crear supply nuevo");
  if (A.autoridades?.puedeCongelar) sumar("controles", 15, "la autoridad de congelamiento (freeze) sigue activa: pueden bloquear saldos de terceros");

  // ── 2. Concentración ──
  const k = A.concentracion;
  if (k?.disponible) {
    if (k.top10Pct >= 50) sumar("concentracion", 12, `los 10 mayores tenedores (sin pools) suman ${k.top10Pct.toFixed(0)} % del supply`);
    else if (k.top10Pct >= 30) sumar("concentracion", 7, `los 10 mayores tenedores (sin pools) suman ${k.top10Pct.toFixed(0)} % del supply`);
    if (k.top1Pct >= 20) sumar("concentracion", 8, `un solo tenedor concentra ${k.top1Pct.toFixed(0)} % del supply`);
    else if (k.top1Pct >= 10) sumar("concentracion", 4, `un solo tenedor concentra ${k.top1Pct.toFixed(0)} % del supply`);
  }

  // ── 3. Lanzamiento coordinado ──
  const ar = A.lanzamiento.arranque;
  const nb = ar.billeterasEnBloque;
  if (nb >= 6) sumar("lanzamiento", 15, `${nb} billeteras compraron en el bloque de creación junto con el creador`);
  else if (nb >= 3) sumar("lanzamiento", 10, `${nb} billeteras compraron en el bloque de creación junto con el creador`);
  else if (nb >= 1) sumar("lanzamiento", 4, `${pl(nb, "billetera")} además del creador en el bloque de creación`);
  // sin bloque confirmado, muchas compras en 2 s son a menudo bots de terceros: peso bajo
  if (ar.billeterasSoloVentana >= 3) sumar("lanzamiento", 4, `${ar.billeterasSoloVentana} billeteras compraron en los primeros 2 s (bloque no confirmado on-chain)`);
  if (ar.pctSupply >= 30) sumar("lanzamiento", 10, `${ar.pctSupply.toFixed(0)} % del supply se repartió en el arranque`);
  else if (ar.pctSupply >= 15) sumar("lanzamiento", 6, `${ar.pctSupply.toFixed(0)} % del supply se repartió en el arranque`);

  const f = A.fondeo;
  if (f?.disponible) {
    if (f.fondeadasPorCreador.length) sumar("lanzamiento", Math.min(15, 8 * f.fondeadasPorCreador.length), `${pl(f.fondeadasPorCreador.length, "billetera compradora fondeada", "billeteras compradoras fondeadas")} directamente por el creador`);
    if (f.grupos.length) sumar("lanzamiento", Math.min(15, 5 * f.grupos[0].n), `${f.grupos[0].n} billeteras con el mismo fondeador (${corto(f.grupos[0].fondeador)})`);
    if (f.recientes.length >= 3) sumar("lanzamiento", 5, `${f.recientes.length} billeteras compradoras creadas menos de 24 h antes del lanzamiento`);
  }
  const v = A.vinculos;
  if (v?.disponible) {
    const yaContadas = new Set(f?.fondeadasPorCreador ?? []);
    const fuertes = v.conectadas.filter((c) => fuerza(c.vinculo) >= 4 && !yaContadas.has(c.billetera)).length;
    const otras = v.conectadas.filter((c) => fuerza(c.vinculo) <= 3 && !ar.lista.some((x) => x.billetera === c.billetera)).length;
    if (fuertes) sumar("lanzamiento", Math.min(12, 6 * fuertes), `${pl(fuertes, "billetera")} con transferencias de SOL con el creador`);
    if (otras) sumar("lanzamiento", Math.min(8, 3 * otras), `${pl(otras, "billetera vinculada", "billeteras vinculadas")} al creador por transacciones o bloques compartidos`);
  }

  // ── 4. Creador ──
  const c = A.lanzamiento.creador;
  if (c.yaVendio) {
    const seg = c.segundosHastaPrimeraVenta ?? Infinity;
    if (seg <= 60) sumar("creador", 25, `el creador vendió en el primer minuto (a los ${seg} s)`);
    else if (seg <= 600) sumar("creador", 18, "el creador vendió en los primeros 10 minutos");
    else sumar("creador", 10, "el creador ya vendió parte de su posición");
    if (c.salioConGanancia) sumar("creador", 8, `el creador ya recuperó más de lo que invirtió (flujo neto ${usd(c.resultado)})`);
  }
  const h = A.reincidencia;
  if (h?.disponible && !h.sinDatos) {
    if (h.billeteras.length) {
      const fuertes = h.billeteras.filter((w) => w.enLanzamientosPrevios >= 2).length;
      sumar("creador", Math.min(25, 8 * h.billeteras.length + 4 * fuertes), `${pl(h.billeteras.length, "billetera")} del arranque ${h.billeteras.length === 1 ? "repite" : "repiten"} en lanzamientos previos del mismo creador`);
    }
    if (h.revisados >= 2 && h.creadorVendioEn === h.revisados) sumar("creador", 10, `el creador vendió en sus ${h.revisados} lanzamientos previos revisados`);
  }

  // ── 5. Posición del grupo vinculado ──
  const g = A.grupo;
  if (g.pctConservaAhora >= 25) sumar("posicion", 20, `el grupo vinculado aún conserva ${g.pctConservaAhora.toFixed(0)} % del supply`);
  else if (g.pctConservaAhora >= 10) sumar("posicion", 12, `el grupo vinculado aún conserva ${g.pctConservaAhora.toFixed(0)} % del supply`);
  else if (g.pctConservaAhora >= 3) sumar("posicion", 5, `el grupo vinculado conserva ${g.pctConservaAhora.toFixed(0)} % del supply`);
  if (g.resultadoUsd > 0 && g.restoDelMercado.resultadoUsd < -50) {
    sumar("posicion", 8, `transferencia de valor: el grupo lleva ${usd(g.resultadoUsd)} de flujo neto y el resto del mercado ${usd(g.restoDelMercado.resultadoUsd)}`);
  }

  // ── 6. Liquidez y actividad ──
  const m = A.mercado;
  if (m.disponible && m.liquidezUsd !== null) {
    if (m.liquidezUsd < 10_000) sumar("liquidez", 10, `liquidez muy baja (${usd(m.liquidezUsd)})`);
    else if (m.liquidezUsd < 50_000) sumar("liquidez", 5, `liquidez baja (${usd(m.liquidezUsd)})`);
  }
  if (m.minutosSinActividad !== null && m.minutosSinActividad > 60) sumar("liquidez", 5, `sin operaciones desde hace ${m.minutosSinActividad} min`);

  // ── mitigante: arranque limpio ──
  let mitigante = 0;
  const vinculosFuertes = v?.disponible ? v.conectadas.filter((x) => fuerza(x.vinculo) >= 4).length : 0;
  if (A.lanzamiento.medible && v?.disponible && ar.billeteras === 0 && !c.yaVendio && vinculosFuertes === 0 && g.pctConservaAhora < 3) {
    mitigante = -5;
  }

  const categorias = CATEGORIAS.map((x) => {
    const k2 = cats[x.id];
    return { id: x.id, nombre: x.nombre, max: x.max, puntos: Math.min(x.max, k2.brutos), brutos: k2.brutos, razones: k2.razones };
  });
  const puntos = Math.max(0, Math.min(100, categorias.reduce((s, x) => s + x.puntos, 0) + mitigante));
  const { nivel, accion } = NIVELES.find((n) => puntos >= n.min);

  return { puntos, nivel, accion, mitigante, categorias };
}
