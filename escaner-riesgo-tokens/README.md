# Escáner de riesgo de tokens (Solana)

En Solana cualquiera crea un token en minutos y por centavos. Muchos de esos lanzamientos son estafas de salida (en inglés, *rug pull*): el creador y varias wallets suyas compran casi todo al principio, esperan a que entre plata de otros y venden de golpe. Este CLI recibe la dirección del token (el *mint*) y devuelve un puntaje de riesgo de 0 a 100, con la razón de cada punto.

A un banco o exchange le sirve para hacer debida diligencia antes de listar un token, custodiarlo o dejar que un cliente opere con él. Las señales que busca (fondeo desde un mismo origen, compras coordinadas, ganancias que terminan en un grupo) son las mismas que miran los equipos de AML/KYT. Los datos son públicos. Lo difícil es leerlos rápido y explicar el porqué.

## De dónde salió

Revisaba tokens nuevos con dos herramientas que armé para mí. Una buscaba señales de estafa de salida: autoridades activas, creador que vende rápido, poca liquidez. La otra detectaba compras coordinadas en el lanzamiento. Cada una veía media foto: un token podía pasar limpio en la primera y el problema estar en quién compró al principio. Las junté en un solo informe y agregué el historial del creador, porque la reincidencia es lo más difícil de esconder.

## Qué revisa

- Controles del token: si siguen activas las autoridades de emisión (mint) o de congelamiento (freeze).
- Concentración: cuánto tienen el mayor tenedor y los 10 mayores, sin contar pools de liquidez.
- Lanzamiento coordinado y origen de fondos: quién compró en el bloque de creación y quién le mandó el SOL.
- Conducta e historial del creador: si ya vendió, qué tan rápido y si las mismas wallets repiten en sus lanzamientos anteriores.
- Posición del grupo vinculado: cuánto conservan el creador y sus wallets, y si ganan lo que el resto pierde.
- Liquidez y actividad: liquidez en pools, capitalización y volumen.

Si una fuente no responde, ese módulo sale "sin datos" y el puntaje se marca como parcial.

## La demo

```text
$ npm run demo

  Nivel de riesgo: CRÍTICO · 95/100
  Acción sugerida: Rechazar: no listar ni custodiar, y restringir la operación de clientes con este activo.

HALLAZGOS
  [ALTO]  El creador ya vendió (primera venta a los 48 s del lanzamiento): compró US$130 y vendió US$520.
  [ALTO]  4 billeteras compradoras salieron del mismo fondeador (JFSS…fCCg).
  [OK]    Autoridades de emisión y congelamiento revocadas.

PUNTAJE POR CATEGORÍA
  Controles del token (autoridades)            ··········  0/30
  Concentración de tenencia                    ··········  0/15
  Lanzamiento coordinado y origen de fondos    ██████████ 35/35
  Conducta e historial del creador             ██████████ 35/35
  Posición del grupo vinculado                 ██████████ 20/20
  Liquidez y actividad                         ███·······  5/15
```

Las autoridades están revocadas, que es el chequeo más común, y aun así sale crítico: el problema está en quién tiene el supply y cómo lo consiguió. `npm run demo:bajo` muestra un token sano que da BAJO 8/100. Los dos casos son inventados.

## Cómo correrlo

```bash
npm run demo            # sin clave ni internet
npm test                # 12 pruebas
node scan.mjs <mint>    # análisis real
```

Con el RPC público una corrida real tarda del orden de 15 a 20 minutos. Con una clave de Helius en `HELIUS_API_KEY` (ver `.env.example`) baja bastante.

## Límites

- Los pesos salen de casos que revisé a mano, no de un backtest. Falta calibrarlos con una muestra etiquetada.
- Un dato faltante nunca cuenta como bajo riesgo, pero un puntaje parcial necesita revisión humana igual.
- Un creador que espera días y vende ordenado, o que fondea cada wallet desde un exchange distinto, puede pasar.
- Solo lee datos públicos. Apoya una revisión de riesgo; no es recomendación de inversión.

---

Juan José Giraldo Aristizabal · Finanzas, EAFIT · [LinkedIn](https://www.linkedin.com/in/juan-jos%C3%A9-giraldo-aristizabal-8a795b229)
Construido con Node.js y con ayuda de agentes de IA (Claude Code). El método y los criterios salen de mi investigación.
