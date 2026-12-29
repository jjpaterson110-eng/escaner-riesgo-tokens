// ═══════════════════════════════════════════════════════════════════════════
// DIRECCIONES DE INFRAESTRUCTURA CONOCIDA — el cortafuegos del análisis.
//
// Al rastrear quién fondeó a quién, es fácil caer en la billetera caliente de
// un exchange, que está conectada con millones de direcciones. Sin esta lista
// el análisis concluiría que todo el mundo está vinculado con todo el mundo.
// Programas, exchanges, propinas de validadores y cuentas de comisión de
// plataformas NO son contrapartes relacionadas: son servicios compartidos.
//
// Todas son direcciones públicas de programas o de empresas, no de personas.
// ═══════════════════════════════════════════════════════════════════════════

export const PROGRAMA_SISTEMA = "11111111111111111111111111111111";
export const WSOL = "So11111111111111111111111111111111111111112";

// pump.fun es una plataforma pública de lanzamiento de tokens en Solana: crea
// el token y le da una "curva de precios" (bonding curve) inicial como mercado.
const PROGRAMAS = {
  [PROGRAMA_SISTEMA]: "Programa del sistema",
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA": "Programa de tokens (SPL)",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb": "Programa de tokens 2022",
  "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL": "Cuentas de token asociadas",
  "ComputeBudget111111111111111111111111111111": "Presupuesto de cómputo",
  "6EF8rrecthR5Dkzon8Nwu78hRvfCKubJ14M5uBEwF6P": "pump.fun (plataforma de lanzamiento)",
  "pAMMBay6oceH9fJKBRHGP5D4bD4sWpmSwMn52FMfXEA": "pump.fun AMM (mercado automático)",
  "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8": "Raydium v4 (DEX)",
  "CPMMoo8L3F4NbTegBCKVNunggL7H1ZpdTHKxQB5qKP1C": "Raydium CPMM (DEX)",
  "CAMMCzo5YL8w4VFF8KVHrK22GGUsp5VTaW7grrKgrWqK": "Raydium CLMM (DEX)",
  "JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4": "Jupiter (agregador)",
  "LBUZKhRxPF3XUpBCjp4YzTKgLccjZhTSDM9YuVaPwxo": "Meteora DLMM (DEX)",
  "whirLbMiicVdio4qvUfM5KAg6Ct8VwpYzGff3uctyCc": "Orca (DEX)",
  "LanMV9sAd7wArD4vJFi2qDdfnVhFxYSUg6eADduJ3uj": "LaunchLab (plataforma de lanzamiento)",
  [WSOL]: "SOL envuelto (WSOL)",
};

// Propinas a Jito (servicio de ordenamiento de transacciones). Pagarle a la
// misma cuenta de propinas no vincula a nadie: lo hace cualquier usuario.
export const JITO_TIPS = new Set([
  "96gYZGLnJYVFmbjzopPSU6QiEV5fGqZNyN9nmNhvrZU5",
  "HFqU5x63VTqvQss8hp11i4wVV8bD44PvwucfZ2bU7gRe",
  "Cw8CFyM9FkoMi7K7Crf6HNQqf4uEMzpKw6QNghXLvLkY",
  "ADaUMid9yfUytqMBgopwjb2DTLSokTSzL1zt6iGPaS49",
  "DfXygSm4jCyNCybVYYK6DwvWqjKee8pbDmJGcLWNDXjh",
  "ADuUkR4vqLUMWXxW9gh6D6L8pMSawimctcNZ5pGwDcEt",
  "DttWaMuVvTiduZRnguLF7jNxTgiMBZ1hyAumKUiL2KRL",
  "3AVi9Tg9Uo68tJfuvoKvqKNWKkC5wPdSSdeBnizKZ6jT",
]);

// Billeteras calientes de exchanges centralizados. Que dos billeteras reciban
// fondos del MISMO exchange no las vincula: de ahí salen millones de retiros.
const EXCHANGES = {
  "2ojv9BAiHUrvsm9gxDe7fJSzbNZSJcxZvf8dqmWGHG8S": "Exchange: Binance",
  "5tzFkiKscXHK5ZXCGbXZxdw7gTjjD1mBwuoFbhUvuAi9": "Exchange: Binance",
  "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM": "Exchange: Binance",
  "H8sMJSCQxfKiFTCfDR3DUMLPwcRbM61LGFJ8N4dK3WjS": "Exchange: Coinbase",
  "GJRs4FwHtemZ5ZE9x3FNvJ8TMwitKTh21yxdRPqn7npE": "Exchange: Coinbase",
  "2AQdpHJ2JpcEgPiATUXjQxA8QmafFegfQwSLWSprPicm": "Exchange: Coinbase",
  "FWznbcNXWQuHTawe9RxvQ2LdCENssh12dsznf4RiouN5": "Exchange: Kraken",
  "5VCwKtCXgCJ6kit5FybXjvriW3xELsFDhYrPSqtJNmcD": "Exchange: OKX",
  "AC5RDfQFmDS1deWZos921JfqscXdByf8BKHs5ACWjtW2": "Exchange: Bybit",
  "42brAgAVNzMBP7aaktPvAmBSPEkehnFQejiZc53EpJFd": "Exchange: Bybit",
  "BmFdpraQhkiDQE6SnfG5omcA1VwzqfXrwtNYBwWTymy6": "Exchange: KuCoin",
  "u6PJ8DtQuPFnfmwHbGFULQ4u4EgjDiyYKjVEsynXq2w": "Exchange: Gate",
  "ASTyfSima4LLAdDgoFGkgqoKowG1LZFDr9fAQrg7iaJZ": "Exchange: MEXC",
  "AobVSwdW9BbpMdJvTqeCN4hPAmh4rHm7vwLnQ5ATSyrS": "Exchange: Robinhood",
  "6QJzieMYfp7yr3EdrePaQoG3Ghxs2wM98xSLRu8Xh56U": "Exchange: Bitget",
  "G2YxRa6wt1qePMwfJzdXZG62ej4qaTC7YURzuh2Lwd3t": "Exchange: Bitfinex",
};

// Cuentas que cobran comisión en plataformas de negociación y agregadores.
// Pagarles la comisión no vincula: la paga todo el que usa la plataforma.
const COMISIONES = Object.fromEntries([
  "AxiomRcVEXKWAuqvzTQKXdyGnAeXcqTsPgMpFLGpTqTq",
  "BCnqTF1PMZouxBcQm1zW9nFvE6PDxu5dLGMXRKLTxc4Y",
  "AVUCZyuT35YSuj4RH7fwiyPu82Djn2Hfg7y2ND2XcnZH",
  "9yJEAdaX4KtDUMsYcbmzSRjxLXgHBxvNvaxJaFzKsSpk",
  "8psNvWTrdNTiVRNzAgsou9kETXNJm2SXZyaKuJraVRtf",
  "45ruCyfdRkWpRNGEqWzjCiXRHkZs8WXCLQ67Pnpye7Hp",
  "6LXutJvKUw8Q5ue2gCgKHQdAN4suWW8awzFVC6XCguFx",
  "AaFvUmbZpT4fJgRjHFJmTAHNpZSHPKVLuJSGSdLaCCGV",
].map((d) => [d, "Comisión de plataforma de negociación"]));

const ETIQUETAS = { ...PROGRAMAS, ...EXCHANGES, ...COMISIONES };
for (const t of JITO_TIPS) ETIQUETAS[t] = "Propina de validador (Jito)";

/** Nombre del servicio si la dirección es conocida; null si es una billetera común. */
export function etiqueta(direccion) {
  return ETIQUETAS[direccion] ?? null;
}

/** true si la dirección es infraestructura y debe quedar fuera del grafo de vínculos. */
export function esServicio(direccion) {
  return Boolean(ETIQUETAS[direccion]);
}
