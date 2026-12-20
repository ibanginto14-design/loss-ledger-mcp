# Loss Ledger MCP

**Pregunta a tu asistente de IA dónde han perdido dinero los prestamistas de DeFi, quién está a punto de ser liquidado y qué mercados están bloqueados.**

Un servidor [MCP](https://modelcontextprotocol.io) de código abierto que da a Claude, Cursor, Claude Code y cualquier otro cliente MCP 17 herramientas de solo lectura sobre 11 subgrafos de [The Graph](https://thegraph.com): Morpho Blue, Morpho Vault V2, Aave V3 en cinco redes, Compound V3, la deuda incobrable y la gobernanza de Aave, y las emisiones, quemas y carteras dormidas de tokens de Ethereum.

Son los datos de [Loss Ledger](https://loss-ledger-production.up.railway.app), abiertos a cualquier asistente.

[English](README.md)

---

## Qué puedes preguntar

### Morpho Blue: pérdidas, mercados bloqueados y quién está expuesto

> ¿Qué mercados de Morpho han perdido más dinero, y cuándo?
> ¿Dónde han perdido dinero los prestamistas de USDC en Morpho?
> ¿Qué mercados están al 100 % de uso, de modo que los prestamistas no pueden retirar? ¿Desde cuándo?
> ¿Qué bóvedas Morpho Vault V2 tienen dinero en esos mercados?
> ¿Qué mercados registran una deuda muy superior al principal que se debe de verdad?
> Enséñame el mercado 0x23a7…49c8: quién pide prestado, cuánto se puede retirar y qué bóvedas están dentro.
> ¿Qué se ha liquidado en Morpho esta semana y qué liquidaciones dejaron deuda incobrable?
> ¿Ha perdido dinero esta cartera en Morpho? ¿Cuánto, en qué mercados y bóvedas?

Parte de esto desaparece de la API oficial de Morpho cuando apague su API GraphQL el 31 de enero de 2027: la deuda incobrable de cada mercado, las liquidaciones y la lista de deudores de un mercado.

### Morpho Vault V2: pérdidas de las bóvedas y quién las soportó

> ¿Qué bóvedas de Morpho han perdido dinero y cuánto, comparado con los intereses que ganaron?
> ¿Ha habido pérdidas en bóvedas este mes? ¿A cuántos titulares afectó cada una?
> ¿Dónde presta esta bóveda su dinero, y hay algo en un mercado bloqueado o con deuda incobrable?
> ¿Quiénes son los mayores titulares de esta bóveda y qué parte de las pérdidas asumió cada uno?

### Aave V3 y Compound V3: riesgo de liquidación

> ¿Qué posiciones grandes de Aave están cerca de ser liquidadas ahora mismo?
> ¿Cuántas cuentas están en estado crítico, de peligro o de aviso en cada red?
> ¿Qué se ha liquidado en Aave en Base en las últimas 24 horas?
> ¿Está en riesgo esta cartera en Aave? ¿La han liquidado alguna vez? ¿Cuál fue su peor factor de salud?

Redes: Ethereum, Arbitrum, Base, Optimism y Polygon. Compound V3 en Ethereum.

### Aave V3 en Ethereum: deuda incobrable y gobernanza

> ¿Tiene Aave deuda incobrable? ¿Cuánta queda pendiente, por activo?
> ¿Cuándo se creó o se cubrió deuda incobrable por última vez?
> ¿Qué parámetros de riesgo ha cambiado la gobernanza de Aave este mes?
> ¿Cuándo se bajó el LTV de WETH? ¿Qué activos se congelaron o pausaron?

### Tokens de Ethereum: emisiones, quemas y carteras dormidas

> ¿Cuántos USDC se emitieron y quemaron esta semana? ¿Quién hizo las mayores emisiones?
> ¿Qué tokens se están emitiendo o quemando más?
> ¿Algún titular antiguo de GRT, COMP o AAVE ha movido sus tokens después de años?
> ¿Qué carteras dormidas han movido grandes cantidades este mes?

### Cualquier otra cosa de los datos

> Enséñame el esquema del subgrafo de Morpho Vault V2.
> Ejecuta esta consulta contra el subgrafo de Aave en Polygon.

---

## Herramientas

| Herramienta | Qué responde |
| --- | --- |
| `morpho_markets` | Mercados de Morpho Blue ordenados por deuda incobrable realizada, o por deuda registrada por encima del principal que se debe. Filtro por activo prestado. |
| `morpho_market` | Un mercado a fondo: depósitos, deuda registrada, lo que pueden retirar los prestamistas, desde cuándo está bloqueado, deuda incobrable, mayores deudores, últimas liquidaciones y bóvedas con dinero dentro. |
| `morpho_stuck_markets` | Mercados al 99,9 % de uso o más, cuánto tiempo llevan bloqueados, dinero de los prestamistas, último pago y última retirada, y bóvedas expuestas. |
| `morpho_liquidations` | Últimas liquidaciones, con lo pagado, la garantía embargada, la deuda incobrable y su peso sobre los depósitos. Filtro por mercado, deudor, periodo o solo las que dejaron pérdidas. |
| `morpho_wallet` | Posiciones de una cartera en Morpho Blue y en Vault V2, con sus pérdidas como prestamista, incluida la parte aún no anotada. |
| `morpho_vaults` | Bóvedas Vault V2 ordenadas por pérdidas, o las últimas pérdidas con la caída y los titulares afectados. |
| `morpho_vault` | Una bóveda a fondo: valor, precio por participación, intereses y pérdidas, dónde está el dinero y el estado de cada mercado, mayores titulares y sus pérdidas. |
| `aave_risk` | Posiciones por debajo de un factor de salud, ordenadas por deuda en dólares, y número de cuentas en cada nivel de riesgo por red. |
| `aave_liquidations` | Últimas liquidaciones de Aave V3 y Compound V3, con deuda pagada, garantía embargada y liquidador. |
| `aave_wallet` | Factor de salud, deuda, garantía, peor factor de salud observado y liquidaciones de una cartera en cada red. |
| `aave_bad_debt` | Deuda incobrable de Aave V3 en Ethereum por activo: creada, cubierta, pendiente, máximo, episodio abierto y últimos movimientos. |
| `aave_parameter_changes` | Cambios de parámetros de riesgo de Aave V3 en Ethereum con el valor anterior y el nuevo: LTV, umbral y bonificación de liquidación, límites, factor de reserva, congelaciones y pausas. |
| `token_supply` | Emisiones y quemas de un token: totales, serie diaria y mayores operaciones. Sin token, los tokens con más actividad. |
| `token_awakenings` | Cuentas que vuelven a enviar un token tras mucho tiempo, con los días dormidas, la cantidad y su valor. |
| `data_status` | Los 11 subgrafos, qué cubre cada uno y cuánto retraso lleva respecto a la cadena. |
| `subgraph_schema` | El esquema GraphQL de un subgrafo, con notas sobre unidades, para consultas a medida. |
| `query_subgraph` | Una consulta GraphQL de solo lectura a medida, para lo que no cubren las demás herramientas. |

Cada respuesta termina con `data_freshness`: el último bloque indexado de cada subgrafo usado y cuántos minutos de retraso lleva.

---

## Instalación

Necesitas [Node.js](https://nodejs.org) 20 o posterior, [Git](https://git-scm.com) (npx lo usa para descargar el servidor de GitHub) y una clave gratuita de The Graph.

1. Crea una clave en [thegraph.com/studio/apikeys](https://thegraph.com/studio/apikeys/). Las primeras 100.000 consultas de cada mes son gratis.
2. Añade el servidor a tu cliente, con tu clave en lugar de `TU_CLAVE`.

**Claude Desktop.** Ajustes → Desarrollador → Editar configuración, y añade:

```json
{
  "mcpServers": {
    "loss-ledger": {
      "command": "npx",
      "args": ["-y", "github:ibanginto14-design/loss-ledger-mcp"],
      "env": { "THE_GRAPH_API_KEY": "TU_CLAVE" }
    }
  }
}
```

Reinicia Claude Desktop.

**Claude Code**

```bash
claude mcp add loss-ledger -e THE_GRAPH_API_KEY=TU_CLAVE -- npx -y github:ibanginto14-design/loss-ledger-mcp
```

**Cursor.** Añade el mismo bloque `mcpServers` que en Claude Desktop a `~/.cursor/mcp.json`.

**VS Code.** Añádelo a `.vscode/mcp.json` dentro de `"servers"`, con `"type": "stdio"`.

Guarda la clave en el archivo de configuración del cliente. No la pegues en un chat.

### Coste

El servidor es gratuito. Las consultas van a The Graph con tu propia clave, así que solo pagas a The Graph si pasas de las 100.000 consultas gratis al mes: después, 2 dólares por cada 100.000. La mayoría de herramientas usan una o dos consultas. Las de Aave en todas las redes usan cinco, y `data_status` once.

---

## Cómo leer las cifras

- **Unidades del token.** Las cantidades están en unidades del token que aparece al lado: 1,5 significa 1,5 USDC o 1,5 WETH. Nunca se suman cantidades de tokens distintos.
- **Dólares.** Los campos que acaban en `_usd` usan el precio de hoy de [DefiLlama](https://defillama.com), no el del día de cada operación. Un `_usd` vacío significa que no hay un precio fiable; la cantidad en el token sigue siendo exacta. Los dólares de Aave vienen del oráculo de Aave en la última operación de la cuenta.
- **Deuda incobrable realizada** (Morpho Blue): deuda que una liquidación no pudo cubrir y que el protocolo restó a los prestamistas del mercado.
- **Deuda por encima del principal** (Morpho Blue): deuda registrada por encima del principal que salió del mercado y no ha vuelto, sobre todo intereses que crecen sobre el papel. En mercados bloqueados o abandonados puede ser enorme y quizá nunca se pague. No demuestra una pérdida.
- **Bloqueado** significa un uso del 99,9 % o más: los prestamistas no pueden retirar hasta que los deudores devuelvan o sean liquidados.
- **Pérdidas de bóvedas** (Vault V2): son anotaciones contables, que solo se registran cuando alguien opera con la bóveda. Una bóveda puede recuperar parte después.
- **Factores de salud** (Aave): se leen del protocolo en la última operación de cada cuenta. Los precios cambian después.

Cada respuesta incluye estas notas, para que el asistente pueda explicarlas.

---

## Datos y límites

Los 11 subgrafos están publicados en The Graph Network por el autor de este servidor. Los de Morpho se comprobaron valor a valor contra lecturas directas de los contratos. La tabla con los enlaces al Explorer está en la [versión en inglés](README.md#data).

- Morpho cubre Morpho Blue y Morpho Vault V2 en Ethereum. No incluye las bóvedas MetaMorpho V1 ni otras redes.
- La deuda incobrable y la gobernanza de Aave cubren solo el mercado principal de Aave V3 en Ethereum.
- El riesgo de Aave cubre las cuentas con al menos una operación desde el inicio de cada subgrafo, con el factor de salud de su última operación.
- Los rastreadores de tokens cubren todos los ERC-20 desde mediados de noviembre de 2026 (emisiones) y finales de noviembre de 2026 (carteras dormidas), y GRT, COMP y AAVE desde su creación. Para la mayoría de tokens, por ahora solo se ven pausas de unas semanas.
- Esta versión funciona en tu ordenador, así que sirve en clientes que admiten servidores MCP locales (Claude Desktop, Claude Code, Cursor, VS Code). ChatGPT y Gemini solo se conectan a servidores remotos.

## Aviso

Datos de la cadena para investigación y seguimiento. No es asesoramiento financiero. Comprueba las cifras importantes en las transacciones enlazadas en cada respuesta.

## Licencia

[MIT](LICENSE). Contacto: [@iban_ginto](https://x.com/iban_ginto) en X.
