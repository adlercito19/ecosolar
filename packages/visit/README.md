# Visita de campo (`@sistema-solar/visit`)

Une todo el sistema en un flujo que funciona en campo, con o sin señal:

```
Visita (formulario) → ¿completa? → clima (NASA POWER o tabla offline; Global Solar Atlas si
se ingresó) → perfil de zona → entrada del motor → dimensionamiento → revisiones del perfil
→ cotización (opcional)
```

## Modelo (`VisitSchema`)

Datos de docs/01-dimensionamiento.md §2, validados con Zod y versionados (`schemaVersion`):
cliente, ubicación GPS y altitud, traslado desde la base, suministro y recibos, inventario de
cargas, objetivos (cobertura, autonomía, respaldo, crecimiento), instalación (montaje, área,
azimut, inclinación, sombras, distancias, puesta a tierra), entorno (zona, distancia al mar,
mínima de estación SENAMHI, irradiación de Global Solar Atlas) y fotos.

## Completitud (`checkVisitCompleteness`)

Obligatorio según el tipo de sistema (bloquea el cálculo) y recomendado (avisa y asume un valor):

| | A red | Aislado | Híbrido |
|---|---|---|---|
| Cliente, GPS, altitud, montaje, área, distancias, fotos de techo, tablero y equipos | ★ | ★ | ★ |
| Tipo de suministro y foto del medidor | ★ | | ★ |
| Recibos (o inventario de cargas) | ★ | | ★ (o cargas) |
| Inventario de cargas y días de autonomía | | ★ | |
| Horas de respaldo y cargas críticas (o potencia máxima con recibos) | | | ★ |

Devuelve también el avance (0–100 %) para mostrarlo en el formulario.

## Biblioteca de equipos (`LOAD_LIBRARY`)

32 equipos típicos (iluminación, cocina, TV, oficina, ventiladores y aire acondicionado, terma,
bombas, molino, conservadoras de bodega, tanque de frío de leche…) con potencia, factor de
arranque y horario de referencia. Se confirma con la placa en la visita.

## Decisiones del flujo (`runVisit`)

- **Sin señal o si NASA falla**: tabla precargada de Perú, con aviso.
- **Inclinación**: techo de calamina o teja → la del techo (coplanar; avisa si es menor que la
  recomendada); losa, suelo o poste → óptima calculada (anual a red; peor mes aislado), con el
  mínimo de la zona (15° en selva).
- **Demanda**: aislado → cargas; a red → recibos (o cargas si no hay recibo); híbrido → cargas
  si hay (para las críticas), si no recibos con potencia máxima.
- **Perfil de zona**: activa el polvo en costa y agrega las revisiones del panel elegido.
- **Cotización**: mano de obra y traslado (con la distancia de la visita) más el material del
  diseño.

## Pendiente

- Bombeo solar (PUMPING) en el formulario.
- Interfaz del formulario (fase de la aplicación) y sincronización offline.
