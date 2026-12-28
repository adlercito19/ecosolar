# Cotizador (`@sistema-solar/quote`)

Arma la cotización con los equipos del catálogo y los servicios de la empresa, aplicando
la misma regla de precios del preciario.

## Regla de precios

```
valor de venta sin IGV = costo sin IGV / (1 − margen)        margen sobre la venta
precio unitario con IGV = valor × 1,18 → siguiente sol entero
valor sin IGV final     = precio con IGV / 1,18               (valor unitario de la factura)
```

Márgenes por categoría en `DEFAULT_PRICING` (baterías e inversores 25 %, luminarias 30 %).
Las categorías sin margen propio usan el margen por defecto y la cotización lo avisa.

## Qué incluye `buildQuote`

- **Equipos**: costo vigente más bajo entre proveedores en la fecha de la cotización,
  convirtiendo dólares a soles.
- **Mano de obra, traslado y otros**: costos de la empresa sin IGV, con su margen.
  `tripServices` arma movilidad (una línea global, para que el redondeo por km no la infle),
  peajes, viáticos y hospedaje.
- **Totales**: total = suma de precios con IGV; subtotal = total / 1,18; IGV = diferencia;
  costo total, utilidad y margen real.
- **Avisos**: producto sin precio, sin stock o inexistente, margen por defecto, y redondeo
  que sube más de 5 % un precio unitario bajo (cable por metro → cotizar por rollo).

## Diseño → cotización (`quoteFromDesign`)

1. El motor dimensiona y propone alternativas (ordenadas por costo).
2. `designToBom` arma la lista de materiales de la alternativa elegida:
   - **Equipos** (paneles, inversor, baterías, controlador): directo del catálogo.
   - **Cables**: sección del motor, ida y vuelta × circuitos × distancia + 10 % de reserva
     (AC: L+N+PE monofásico; 3L+N+PE trifásico 380 V).
   - **Protecciones**: fusibles gPV en ambos polos (si el motor los exige), seccionador y SPD
     DC por entrada MPPT, termomagnético y diferencial por inversor, fusible de batería y de
     controlador.
   - **Conectores MC4** (2 pares por string) y **estructura** (por panel).
3. `matchBos` busca cada material en la **lista de materiales de la empresa**: cable con la
   menor sección que cumple, fusibles e interruptores con el valor exacto, seccionador y SPD
   con voltaje y corriente suficientes, diferencial tipo A (o B si no hay A).
4. Se cotiza con la regla de precios. El cable va en una línea global por circuito.

Lo que la lista no cubre **no se inventa**: queda en `missing`, aparece en los avisos y la
cotización sale con `complete: false`.

## Lista de materiales de la empresa (Excel)

```bash
npm run plantilla-materiales
```

Crea `importaciones/lista-materiales.xlsx` (no se sobrescribe si ya existe) con 105 filas
generadas desde los valores normalizados del motor: cables solares, AC y de batería por
sección, fusibles gPV y de batería, seccionadores y SPD DC, termomagnéticos 2P/3P/4P,
diferenciales tipo A y B, MC4 y estructura por panel. Se llena solo el costo (sin o con IGV)
de lo que se compra; las filas vacías se ignoran. `readBosWorkbook` la lee, valida los datos
técnicos y devuelve la lista para `quoteFromDesign`.

## Pendiente
- PDF de la cotización con datos de la empresa.
- Detracción SUNAT para servicios de instalación [VERIFICAR tasa y monto mínimo].
