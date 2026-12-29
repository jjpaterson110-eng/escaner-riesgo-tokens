// Configuración por variables de entorno. Nunca se escriben claves en el código.
//
// Si existe un archivo .env en la raíz del proyecto se carga (Node >= 20.12
// trae process.loadEnvFile, sin dependencias). Las variables ya definidas en
// el entorno tienen prioridad.
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

export const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const archivoEnv = path.join(RAIZ, ".env");
if (fs.existsSync(archivoEnv) && typeof process.loadEnvFile === "function") {
  try { process.loadEnvFile(archivoEnv); } catch { /* un .env mal formado no debe tumbar el CLI */ }
}

export const config = {
  // RPC de Solana propio o de un proveedor (opcional). Sin él se usa el público.
  rpcUrl: process.env.SOLANA_RPC_URL || "",
  // Clave de Helius (opcional): más cuota y transacciones ya interpretadas.
  heliusKey: process.env.HELIUS_API_KEY || "",
  // Resumen con IA (opcional, solo con --ia).
  anthropicKey: process.env.ANTHROPIC_API_KEY || "",
  anthropicModelo: process.env.ANTHROPIC_MODEL || "claude-opus-5-5",
  // Caché local de lanzamientos por creador (fuera de git).
  dirCache: path.join(RAIZ, ".cache"),
};
