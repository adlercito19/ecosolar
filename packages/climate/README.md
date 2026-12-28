# Recurso solar y clima (`@sistema-solar/climate`)

Entrega al motor el `SolarResource` del sitio (irradiación mensual, temperaturas y mínima de
diseño) en los dos modos de campo:

| Modo | Función | Fuente |
|---|---|---|
| Con internet | `getSolarResourceOnline(sitio)` | NASA POWER: climatología 2001–2025 + mínima absoluta diaria (2 consultas) |
| Sin internet | `new OfflineTable(tabla).lookup(sitio)` | Rejilla de 0,5° sobre Perú descargada de NASA POWER (`data/peru-grid.json`) |

Cada resultado trae avisos y la explicación paso a paso de la mínima de diseño (para la
memoria de cálculo).

## Criterios (ver `docs/01-dimensionamiento.md` §7.1)

- **Mínima de diseño**: mínima absoluta NASA → corrección por altitud solo si el sitio está más
  alto que la celda → margen calibrado con SENAMHI (6 / 10 / 12 °C según altitud) → registro
  de estación si es más frío → redondeo hacia el frío.
- **Sin internet**: rejilla desplazada 0,25° para que cada punto caiga dentro de una sola celda
  de radiación de 1°. Irradiación del **punto más cercano** (igual que la consulta en línea: no
  mezcla la costa con neblina con la sierra soleada); temperaturas media y máxima por distancia
  inversa entre 4 vecinos; mínima de diseño **la más fría** de los vecinos.
- **Aviso de altitud** si sitio y celda difieren más de 500 m.

## Fuente validada manual (Global Solar Atlas)

NASA POWER subestima el norte (Chiclayo −11 %, Jaén −18 %, Piura y Trujillo −4 % frente a
Global Solar Atlas); PVGIS-ERA5 sobreestima el invierno nublado de Trujillo (5,2 vs 3,9).
`applyManualIrradiance(resultado, valores, 'GLOBAL_SOLAR_ATLAS')` reemplaza la irradiación por
los 12 valores copiados de globalsolaratlas.info (medias diarias o totales mensuales; la unidad
se detecta sola), mantiene las temperaturas de NASA y avisa la diferencia. Con esos datos el
motor queda 1–4 % por debajo de la simulación de Solargis (conservador).

## Perfil de zona (`buildSiteProfile`)

Sugiere la zona (costa norte, costa centro-sur, sierra, selva) y la distancia al mar (línea de
costa Natural Earth 1:10M, ±2 km; se clasifica 1,5 km más cerca por seguridad). Devuelve:
- **Valores por defecto**: ambiente con polvo en la costa (5 % de suciedad), inclinación
  mínima 15° en selva.
- **Banderas**: cálido (máx. media ≥ 29 °C), polvo, salinidad (severa < 1 km, alta < 5 km,
  moderada < 20 km), El Niño, tormentas eléctricas.
- **Recomendaciones** técnicas por bandera (TOPCon en calor, AISI 316 e IEC 61701 cerca del
  mar, anclaje y altura por El Niño, SPD y puesta a tierra en selva y sierra…).
- `profileModuleChecks` revisa el panel elegido (coeficiente de temperatura, niebla salina).

La zona y la distancia medidas en la visita tienen prioridad sobre las sugeridas.

## Validación

- Puno (UNAJ): irradiación idéntica a la tesis (que también usó NASA POWER).
- Piura (UDEP): anual −2,0 % y peor mes 4,66 vs 4,93 kWh/m²·día frente a la tesis (más
  conservador, dentro de la tolerancia de ±10 %).

## Tabla offline

```bash
npm run generar-tabla-peru -w @sistema-solar/climate
```

~540 puntos, ~1 100 consultas con pausas de 1 s. Si se interrumpe, retoma desde
`data/peru-grid.partial.json`. El contorno de Perú (`data/peru-outline.json`) es de Natural
Earth (dominio público).
