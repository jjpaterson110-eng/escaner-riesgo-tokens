// Utilidades sin dependencias, compartidas por todo el proyecto.

/** Dirección acortada para informes: 4sAU…m5nU */
export const corto = (a) => (a ? `${String(a).slice(0, 4)}…${String(a).slice(-4)}` : "?");

/** Marca de tiempo (ISO, ms o Date) a milisegundos. */
export const ms = (t) => (typeof t === "number" ? t : new Date(t).getTime());

export const suma = (arr, f = (x) => x) => arr.reduce((s, x) => s + (Number(f(x)) || 0), 0);

export const redondear = (n, dec = 0) =>
  n === null || n === undefined || Number.isNaN(Number(n)) ? null : Number(Number(n).toFixed(dec));

/** Una dirección de Solana es base58 de 32 a 44 caracteres. */
export const esDireccionValida = (s) => typeof s === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(s);

export const usd = (n) =>
  n === null || n === undefined || Number.isNaN(Number(n))
    ? "s/d"
    : (n < 0 ? "-" : "") + "US$" + Math.round(Math.abs(n)).toLocaleString("es-CO");

export const pct = (n, dec = 1) =>
  n === null || n === undefined || Number.isNaN(Number(n)) ? "s/d" : `${Number(n).toFixed(dec)} %`;

/** "1 billetera" / "3 billeteras" */
export const pl = (n, singular, plural = singular + "s") => `${n} ${n === 1 ? singular : plural}`;

/** Minutos a texto legible: 95 min → "1 h 35 min"; 4320 min → "3 días". */
export function duracion(min) {
  if (min === null || min === undefined) return "s/d";
  const m = Math.abs(min);
  if (m < 60) return `${m} min`;
  if (m < 1440) return `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`;
  const d = Math.round(m / 1440);
  return `${d} ${d === 1 ? "día" : "días"}`;
}

/** ISO → "2026-12-15 13:25 UTC" */
export const fechaUtc = (iso) => (iso ? new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC" : "s/d");
