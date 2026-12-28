# Motor de dimensionamiento FV (`@sistema-solar/solar-engine`)

Calcula sistemas fotovoltaicos completos (conectado a red, aislado e híbrido) a partir de
los datos de la visita de campo y del catálogo de equipos, y propone alternativas con
todas sus verificaciones técnicas. Metodología completa en
[docs/01-dimensionamiento.md](../../docs/01-dimensionamiento.md).

## Características

- **Funciones puras**: no accede a internet ni a la base de datos, así que funciona igual
  en el celular sin señal que en el servidor.
- **Trazable**: cada resultado incluye la versión del motor y los parámetros usados.
- **Configurable**: pérdidas, márgenes, DoD, tabla de ampacidad… por empresa.
- **Verificaciones ✔ / ⚠ / ✖** con mensajes en español para la memoria de cálculo.

## Uso

```ts
import { designSystemSafe } from '@sistema-solar/solar-engine';

const r = designSystemSafe(datosDeVisita, catalogo, { losses: { soiling: 0.05 } });
if (!r.ok) {
  // r.errors → [{ path, message }] para mostrar en el formulario
} else {
  r.result.alternatives; // ordenadas por costo de equipos
  r.result.rejected;     // combinaciones descartadas y por qué
}
```

## Módulos

| Archivo | Contenido |
|---|---|
| `demand.ts` | Demanda desde recibos o inventario de cargas |
| `solar.ts` | Transposición al plano inclinado, HSP, peor mes, inclinación recomendada |
| `losses.ts` | Performance ratio con desglose (temperatura NOCT, suciedad, cableado…) |
| `strings.ts` | Módulos en serie/paralelo con corrección por temperatura |
| `inverter.ts` | Fases, relación DC/AC, inyección cero, reducción por altitud, arranque |
| `battery.ts` | Banco de baterías: DoD, temperatura, serie/paralelo, corrientes |
| `chargeController.ts` | Controladores MPPT/PWM externos |
| `conductors.ts` | Sección por ampacidad y caída de tensión |
| `protections.ts` | Fusibles de string, seccionador, DPS, fusible de batería, interruptor, diferencial |
| `pumping.ts` | Bombeo solar: TDH (Hazen-Williams), energía hidráulica, kWp |
| `financial.ts` | Producción, ahorro con inyección cero, retorno, VAN, TIR |
| `design.ts` | Orquestador: combina todo y genera alternativas |
| `schemas.ts` | Validación de entrada con mensajes en español |

## Pendiente de validar por el ingeniero

- Tabla de ampacidad: hoy usa IEC 60364-5-52 (método B1) como referencia;
  reemplazar por la tabla aplicable del CNE-Utilización.
- Puntos marcados **[VERIFICAR]** en la metodología (normativa peruana vigente).
- Casos reales de proyectos ya ejecutados para usarlos como pruebas de regresión.

## Comandos

```bash
npm test            # pruebas
npm run coverage    # cobertura
npm run typecheck   # verificación de tipos
```
