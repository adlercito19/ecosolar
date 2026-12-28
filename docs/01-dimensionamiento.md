# Especificación técnica del motor de dimensionamiento FV — Perú

> Documento base del motor de cálculo. Cada fórmula de aquí se convierte en una función
> con pruebas automáticas. Los valores por defecto son **configurables** por empresa
> (el ingeniero responsable puede ajustarlos) y cada cálculo guarda la versión del
> motor y los parámetros usados, para trazabilidad.
>
> Los puntos marcados con **[VERIFICAR]** deben confirmarse contra la norma vigente
> antes de dar por cerrado el módulo.

---

## 1. Tipos de sistema soportados

| Código | Sistema | Uso típico en Perú |
|---|---|---|
| `ON_GRID` | Conectado a red (autoconsumo, normalmente inyección cero) | Viviendas y negocios urbanos con recibo alto |
| `OFF_GRID` | Aislado con baterías | Zonas rurales, sierra y selva sin red |
| `HYBRID` | Híbrido (red + baterías, respaldo) | Negocios con cortes frecuentes, cargas críticas |
| `PUMPING` | Bombeo solar directo (sin baterías) | Riego, ganadería, abastecimiento de agua |
| `DC_SMALL` | Sistema pequeño DC (kits) | Iluminación rural, sistemas < 500 Wp |

---

## 2. Datos a levantar en la visita de campo

El formulario de campo se adapta según el tipo de sistema. Los campos con ★ son obligatorios
para que el motor pueda calcular.

### 2.1 Cliente y ubicación
- ★ Nombre / razón social, DNI o RUC, teléfono, correo
- ★ Ubicación GPS (lat, lon) — se toma del celular
- ★ Altitud (m s. n. m.) — del GPS o de un modelo de elevación; **crítica en sierra**
- Departamento / provincia / distrito, referencia de acceso
- Tiempo y costo de traslado desde la base (alimenta la cotización)

### 2.2 Suministro eléctrico (ON_GRID / HYBRID)
- ★ Tipo: monofásico 220 V / trifásico 220 V / trifásico 380 V
- Empresa distribuidora (Luz del Sur, Pluz, Hidrandina, Electro Sur Este, etc.)
- N.º de suministro, tarifa (BT5B, BT5C, BT4, MT…)
- ★ Consumo de los últimos 12 meses (kWh) — del recibo (trae histórico)
- Importe del recibo (S/) y precio medio del kWh
- Frecuencia y duración de cortes de luz (para justificar híbrido)
- Potencia contratada / capacidad del interruptor general

### 2.3 Inventario de cargas (OFF_GRID / HYBRID / cuando no hay recibo)
Por cada equipo:
- ★ Nombre, cantidad, ★ potencia (W), ★ horas de uso por día, días por semana
- Tipo: AC / DC
- Horario de uso: día / noche / ambos (define cuánto pasa por la batería)
- ¿Tiene motor? → factor de arranque (refrigeradora 3–5×, bomba/compresor 3–7×)
- ¿Es carga crítica? (para el respaldo del híbrido)
- Factor de potencia (opcional; por defecto 0,9 en motores, 1 en resistivos)

Biblioteca precargada de equipos típicos (refrigeradora, TV, foco LED, laptop,
licuadora, terma, bomba de agua, molino, cámara de frío…) con potencias de referencia
para acelerar el llenado.

### 2.4 Objetivos del cliente
- ON_GRID: % del consumo a cubrir (o presupuesto máximo)
- OFF_GRID / HYBRID: ★ días de autonomía, cargas a respaldar
- Crecimiento futuro previsto (% extra)

### 2.5 Sitio de instalación
- ★ Tipo de montaje: techo de calamina, losa de concreto, teja, suelo, poste
- ★ Área útil disponible (m²) y dimensiones
- Azimut del techo (orientación ideal: **norte**, estamos en el hemisferio sur)
- Inclinación existente del techo
- Sombras: obstáculos (altura, distancia, dirección) u horas de sombra; foto con brújula
- ★ Distancias: paneles → inversor/controlador, inversor → tablero, batería → inversor
- Estado del tablero existente, espacio para equipos, ventilación del cuarto de baterías
- Puesta a tierra existente y resistencia medida (Ω) si hay telurómetro
- Ambiente: salino (costa), polvo, humedad (selva), heladas (sierra)
- Fotos obligatorias: techo, tablero, medidor, ubicación de equipos

### 2.6 Bombeo solar (PUMPING)
- ★ Caudal requerido (m³/día) o área a regar + tipo de cultivo
- ★ Fuente: pozo, río, canal, reservorio
- ★ Nivel estático y ★ nivel dinámico (m); profundidad total del pozo
- Diámetro del pozo (4", 6"…) → limita la bomba sumergible
- ★ Altura de descarga sobre el terreno (m) (tanque elevado, reservorio)
- ★ Longitud y diámetro de tubería, accesorios (codos, válvulas)
- Calidad del agua (arena, sólidos) y horas útiles de bombeo

---

## 3. Recurso solar

### 3.1 Fuentes de datos
| Modo | Fuente | Detalle |
|---|---|---|
| Con internet | **NASA POWER** (API gratuita, global) | Irradiación mensual, temperatura mín/máx |
| Con internet | **PVGIS** (API gratuita) | Validación cruzada y producción horaria |
| Sin internet | **Tabla precargada para Perú** | Rejilla de puntos sobre todo el país, descargada de NASA POWER y guardada en la app |
| Referencia | Atlas de Energía Solar del Perú (SENAMHI) | Para validar resultados |

Se guardan **12 valores mensuales** de:
- `GHI` irradiación horizontal (kWh/m²·día)
- `T_min`, `T_max`, `T_media` ambiente (°C)

### 3.2 Horas solares pico (HSP) en el plano de los paneles
- HSP = irradiación en el plano inclinado (kWh/m²·día) — numéricamente igual.
- Transposición de horizontal a inclinado con modelo isotrópico (Liu-Jordan) a partir
  de la latitud, inclinación y azimut. Con internet se usa directamente el valor de PVGIS.
- **Mes de diseño**:
  - `ON_GRID`: promedio anual (balance anual de energía)
  - `OFF_GRID` / `PUMPING`: **peor mes** (el de menor HSP / demanda)
  - `HYBRID`: promedio para FV, peor mes para respaldo

### 3.3 Inclinación recomendada
- Perú está entre ~0° y ~18° de latitud sur → óptimo anual ≈ latitud.
- **Mínimo 10°–15°** para autolimpieza con lluvia (sobre todo en sierra y selva).
- El motor calcula la inclinación óptima con el clima real del sitio:
  - A red: la que maximiza la irradiación **anual**.
  - Aislado / bombeo: la que maximiza el **peor mes**. En costa el peor mes es invierno
    (conviene más inclinación); en sierra y selva suele ser la temporada de lluvias (verano),
    por eso no se usa una regla fija tipo "latitud + 10°".

---

## 4. Cálculo de la demanda

### 4.1 Desde recibos
```
E_mes_diseño = promedio 12 meses   (ON_GRID)
             = mes de mayor consumo (si se quiere cubrir el peor caso)
E_día = E_mes / 30            [kWh/día]
```

### 4.2 Desde inventario de cargas
```
E_día = Σ ( n_i · P_i · h_i · d_i / 7 ) / 1000          [kWh/día]
E_día_AC y E_día_DC se calculan por separado
E_noche = Σ cargas con horario "noche"                  (energía que sale de batería)
P_simultánea = Σ ( n_i · P_i ) · factor_simultaneidad    [W]  (por defecto 1,0 aislado)
P_arranque = P_simultánea + max_i( P_i · (k_arranque_i − 1) )
E_diseño = E_día · (1 + margen_crecimiento)             (por defecto 10 %)
```

---

## 5. Pérdidas y rendimiento del sistema (PR)

Cada factor es configurable; el PR resultante se muestra desglosado en el informe.

| Pérdida | Valor por defecto |
|---|---|
| Temperatura de celda | calculada (ver abajo) |
| Suciedad | 3 % (5 % en costa/zonas con polvo) |
| Mismatch / tolerancia de módulos | 2 % |
| Cableado DC | 1,5 % |
| Cableado AC | 1 % |
| Eficiencia del inversor | ficha técnica (≈ 96–98 %) |
| Sombras | según levantamiento (0 % si no hay) |
| Degradación año 1 | 2 % (luego ficha técnica, ≈ 0,4–0,55 %/año) |
| Eficiencia ida y vuelta de batería | LFP 95 %, plomo-ácido/AGM/gel 80–85 % |
| Eficiencia controlador MPPT | 97 % (PWM: sin seguimiento, ver §8) |

### 5.1 Temperatura de celda
```
T_celda = T_amb + (NOCT − 20) / 800 · G          (G en W/m²; diseño 800–1000)
Pérdida_temp = γ_Pmax · (T_celda − 25)            (γ ≈ −0,30 a −0,40 %/°C, de la ficha)
```

### 5.2 PR global
```
PR = Π (1 − pérdida_i)        (típico 0,75 – 0,85)
```

---

## 6. Generador fotovoltaico

```
ON_GRID:  P_FV [kWp] = E_diseño · cobertura / (HSP_anual · PR)
OFF_GRID: P_FV [kWp] = E_efectiva / (HSP_peor_mes · PR)
HYBRID:   igual que ON_GRID para el ahorro, verificando que recargue la batería
N_módulos = ceil( P_FV · 1000 / P_módulo )
Área = N_módulos · área_módulo · 1,1 (pasillos)  → verificar ≤ área disponible
```
Si el área no alcanza: avisar y recalcular con el máximo que entra (cobertura menor).

La eficiencia de batería se aplica solo a la fracción de energía nocturna:
`E_efectiva = E_diseño_diurna + E_diseño_noche / η_batería`.

---

## 7. Configuración de strings (compatibilidad módulo–inversor)

Es la verificación más importante y la que más errores provoca en campo.

### 7.1 Temperaturas de diseño
```
T_min_diseño   = temperatura mínima histórica del sitio (en sierra puede ser −10 °C o menos)
T_celda_máx    = T_max_amb + 30 °C   (montaje en techo; +25 °C si hay buena ventilación)
```

**Cómo se obtiene T_min_diseño** (paquete `climate`, calibrado el 03/12/2026):
1. Mínima absoluta de las mínimas diarias de NASA POWER 2001–2025 en la celda del sitio.
2. Si el sitio está más alto que la celda: −6,5 °C por km de diferencia. Si está más bajo, no
   se corrige (lado seguro).
3. Margen por suavizado del reanálisis: 6 °C bajo 3000 m; 10 °C entre 3000 y 3700 m; 12 °C
   sobre 3700 m. El reanálisis de ~50 km subestima el frío extremo frente a las estaciones
   SENAMHI: Lima −2,3; Arequipa −2,6; Cusco −2,5; Juliaca −8,2; Huancayo −9,5;
   Mazocruz −9,8 °C (2023).
4. Si se conoce el registro de una estación SENAMHI cercana y es más frío, se usa ese.
5. Redondeo a décimas siempre hacia el frío.

Media y máxima se toman de la celda sin corregir por altitud: en la costa hay inversión
térmica (Humboldt) y la celda puede incluir parte de los Andes. Si sitio y celda difieren en
más de 500 m, el sistema avisa para validar con SENAMHI o PVGIS.

### 7.2 Límites por string (N_s = módulos en serie)
```
Voc_frío  = Voc · [1 + β_Voc · (T_min_diseño − 25)]          (β_Voc negativo → Voc sube con frío)
Vmp_calor = Vmp · [1 + β_Vmp · (T_celda_máx − 25)]           (si no hay β_Vmp usar γ_Pmax)
Vmp_frío  = Vmp · [1 + β_Vmp · (T_min_diseño − 25)]

N_s_máx = floor( min(V_dc_máx_inversor, V_máx_sistema_módulo) / Voc_frío )
N_s_mín = ceil ( V_mppt_mín / Vmp_calor )
Además:   N_s · Vmp_frío ≤ V_mppt_máx       (preferible, para no salir del rango MPPT)
```

### 7.3 Strings en paralelo por MPPT
```
N_p · Isc · k_Isc ≤ I_cc_máx_entrada_MPPT    (k_Isc = 1,25 por defecto: sobreirradiancia;
                                            configurable por la empresa, falla si se excede)
```
> **Decisión de la empresa (03/12/2026):** k_Isc = **1,25** (criterio conservador por
> sobreirradiancia, frecuente en la sierra). Se aplica a entradas MPPT de inversores y de
> controladores. Puede bajarse a 1,0 solo en un proyecto puntual, bajo criterio del ingeniero.
```
N_p · Imp        ≤ I_máx_operación_MPPT      (si se supera → recorte, se advierte)
```

### 7.4 Relación DC/AC
```
ratio = P_FV / P_AC_inversor
ON_GRID / HYBRID: 1,0 – 1,3 aceptable (configurable)
```

El motor **busca automáticamente** las combinaciones válidas (N_s × N_p por MPPT) con los
inversores del catálogo y las ordena por costo y ratio DC/AC.

### 7.5 Voltaje AC del inversor
El voltaje AC de la ficha debe coincidir (±10 %) con el suministro: monofásico 220 V;
trifásico 220 V (delta, común en Lima) o 380 V. Un inversor trifásico de 380/400 V no
puede conectarse a una red trifásica de 220 V.

### 7.6 Corrección por altitud **(clave en Perú)**
Muchos inversores reducen su potencia por encima de 2000–3000 m s. n. m.
```
Si altitud > altitud_sin_reducción (ficha técnica):
    P_AC_disponible = P_AC · factor_reducción(altitud)    (curva del fabricante)
```
Si la ficha no trae curva, se avisa al usuario. Aplica también a cargadores y baterías con BMS.

---

## 8. Controlador de carga (OFF_GRID con controlador separado)

```
MPPT:  P_FV ≤ I_salida · V_carga  (V_carga ≈ 1,2·V_nominal; convención de los fabricantes,
                                    p. ej. 85 A × 57,6 V = 4900 W a 48 V; el MPPT limita su propia
                                    corriente; el 1,25 va en el cable y el fusible de salida)
       N_p · Isc · k_Isc ≤ Isc_máx_entrada_controlador
       Voc_frío · N_s ≤ V_pv_máx_controlador
PWM:   N_s · Vmp debe ser cercano a V_batería (módulos "de 12 V/24 V")
       I_controlador ≥ 1,25 · Isc · N_p
       (PWM penaliza ~20–30 % de energía con módulos de 60/72/144 celdas → se advierte)
```

---

## 9. Banco de baterías

### 9.1 Tensión del sistema (recomendación)
| Potencia | Tensión |
|---|---|
| < 1 kW | 12 V |
| 1 – 3 kW | 24 V |
| > 3 kW | 48 V (o alta tensión en híbridos que lo soporten) |

### 9.2 Capacidad
```
OFF_GRID: C_útil [kWh] = E_bus_DC · días_autonomía
          E_bus_DC = E_DC + E_AC / η_inversor   (consumo diario COMPLETO: en los días de
          autonomía no hay sol y toda la energía sale de la batería)
HYBRID:   C_útil [kWh] = P_cargas_críticas [kW] · horas_respaldo / η_inversor
C_nominal [kWh] = C_útil / DoD
C [Ah] = C_nominal · 1000 / V_sistema
```
| Tecnología | DoD por defecto | Notas |
|---|---|---|
| LFP (litio) | 80–90 % | Sin corrección importante por temperatura sobre 0 °C |
| AGM / Gel | 50 % | Corrección por temperatura en frío (sierra) |
| Plomo abierto | 50 % | Mantenimiento, ventilación obligatoria |

Para plomo-ácido en sierra: `C_nominal = C_nominal / factor_temp(T_min)`.

### 9.3 Verificaciones
```
I_descarga = P_simultánea / (η_inv · V_sistema) ≤ I_máx_descarga_continua_banco (BMS)
I_arranque = P_arranque  / (η_inv · V_sistema) ≤ I_pico_descarga_banco (BMS, segundos)
I_carga    = P_FV_aprovechable / V_sistema      ≤ I_máx_carga_banco
Balance de energía: P_FV_aprovechable = min(P_FV, I_máx_carga_inversor · V_sistema);
   si con ese límite no se cubre la demanda del peor mes → el diseño falla.
N_serie_bat   = V_sistema / V_batería
N_paralelo    = ceil( C_Ah / C_Ah_batería )   (plomo: ≤ 3 paralelos recomendado; litio: según BMS)
Compatibilidad comunicación BMS ↔ inversor (CAN/RS485) → del catálogo
```

---

## 10. Inversor

| Sistema | Criterio |
|---|---|
| ON_GRID | P_AC según ratio DC/AC; tipo de red (mono/tri) coincide; certificación anti-isla |
| OFF_GRID | P_continua ≥ 1,25 · P_simultánea; P_pico ≥ P_arranque; onda senoidal pura; V_batería coincide |
| HYBRID | Lo de ambos + corriente de carga, compatibilidad con batería, función de inyección cero |

Siempre aplicar la corrección por altitud (§7.6).

---

## 11. Conductores

### 11.1 Corriente de diseño
```
DC string:   I_diseño = Isc · 1,25 · 1,25 = 1,56 · Isc
DC baterías: I_diseño = P_inversor_máx / (V_batería_mín · η) · 1,25
AC:          I_diseño = P_AC / (V · fp)  (mono)   ·  / (√3 · V · fp) (tri)   · 1,25
```
Se elige la sección que cumpla **ampacidad** (tabla del CNE-Utilización con factores de
temperatura y agrupamiento) **y** caída de tensión.

### 11.2 Caída de tensión
```
DC:                S [mm²] = 2 · L · I · ρ / ΔV
AC monofásico:     S [mm²] = 2 · L · I · ρ · cosφ / ΔV
AC trifásico:       S [mm²] = √3 · L · I · ρ · cosφ / ΔV
ρ_cobre = 0,0175 Ω·mm²/m a 20 °C (usar 0,021 a 70 °C)
Límites por defecto: DC ≤ 1,5 %, baterías ≤ 1 %, AC ≤ 2 % (total ≤ 3 %)
```
Cable DC recomendado: tipo solar (PV1-F / H1Z2Z2-K), con protección UV.

---

## 12. Protecciones y puesta a tierra

**Regla de coordinación en todos los circuitos (AC y DC):**
`I_diseño ≤ I_protección ≤ I_admisible del cable`. El cable se dimensiona con la corriente
nominal de la protección elegida, no solo con la corriente de diseño.
El cable de batería se dimensiona con la mayor corriente entre descarga del inversor y
carga FV.

| Elemento | Criterio |
|---|---|
| Fusible por string | Obligatorio si (N_p − 1)·1,25·Isc > corriente inversa del módulo (≈ fusible máx. en serie) — IEC 62548; I_n entre 1,5·Isc y min(2,4·Isc, fusible máx. del módulo) |
| Seccionador DC | V ≥ Voc_frío del string, I ≥ 1,25·Isc·N_p |
| DPS DC (tipo 2) | U_cpv ≥ Voc_frío; en zonas de tormenta eléctrica (sierra/selva) es indispensable |
| Fusible de batería | Clase T o NH, cerca del borne, I ≥ I_diseño baterías |
| Interruptor termomagnético AC | Según I_diseño AC y sección del conductor |
| Fusible salida controlador | Uno por controlador, junto a la batería |
| Diferencial | 30 mA; tipo según ficha del inversor; si no lo indica → **tipo B** (se advierte) |
| DPS AC | Tipo 2 en tablero |
| Puesta a tierra | Pozo a tierra; resistencia objetivo según CNE **[VERIFICAR valor exigido]** |

---

## 13. Bombeo solar

```
H_estática = nivel_dinámico + altura_descarga                            [m]
h_fricción = Hazen-Williams: 10,67 · L · Q^1,852 / (C^1,852 · D^4,87)    [m]  (Q en m³/s, D en m)
TDH = H_estática + h_fricción + pérdidas_accesorios (≈ 5–10 % o por longitud equivalente)
E_hidráulica [kWh/día] = 0,002725 · Q_día [m³/día] · TDH [m]
P_FV [kWp] = E_hidráulica / (η_motobomba · HSP_peor_mes · PR)
```
- η_motobomba de referencia 0,40 – 0,60; **se prefiere la curva del fabricante**
  (caudal diario vs TDH vs HSP) cuando el catálogo la tiene.
- Verificar diámetro de la bomba vs diámetro del pozo y que el nivel dinámico no deje
  la bomba sin sumergencia.
- Caudal por hora pico ≈ Q_día / HSP (para dimensionar tubería: velocidad 0,6–2 m/s).

---

## 14. Producción, ahorro y retorno (para la propuesta comercial)

```
Producción_mes = P_FV · HSP_mes · días_mes · PR
Ahorro_mes [S/] = min(Producción_mes, Consumo_mes) · tarifa_kWh  (inyección cero: excedente = 0)
Payback simple = Inversión / Ahorro_anual
VAN y TIR a 25 años: degradación anual, incremento de tarifa (configurable), costo de
   reemplazo de inversor (~año 12) y baterías (según ciclos)
CO2 evitado = Producción_anual · factor_emisión_SEIN  [VERIFICAR factor vigente]
```
Nota: con inyección cero, el ahorro real depende de que el consumo coincida con las horas
de sol; el motor estima la fracción de autoconsumo según el perfil (diurno/nocturno).

---

## 15. Marco normativo y comercial Perú

| Tema | Referencia | Estado |
|---|---|---|
| Instalaciones eléctricas | Código Nacional de Electricidad — Utilización | [VERIFICAR secciones aplicables a FV] |
| Instalaciones con energía solar | RNE — Norma EM.080 | [VERIFICAR versión vigente] |
| Sistemas FV pequeños | NTP 399.403 | [VERIFICAR] |
| Generación distribuida / inyección a red | Reglamento de Generación Distribuida | [VERIFICAR estado y requisitos] — mientras no aplique, ON_GRID se diseña con **inyección cero** |
| Tarifas | Pliegos tarifarios de OSINERGMIN | Se cargan/actualizan por distribuidora |
| Impuestos | IGV 18 % | Configurable |
| Moneda | Proveedores suelen cotizar en USD, venta en PEN | Tipo de cambio diario (SBS/SUNAT) |
| Firma de proyectos | Ingeniero colegiado (CIP) | El sistema genera la memoria; la responsabilidad la firma el ingeniero |

---

## 16. Salidas del motor

1. **Resumen**: tipo de sistema, kWp, n.º de módulos, inversor, banco de baterías, producción anual.
2. **Memoria de cálculo** (PDF): todos los datos de entrada, fórmulas, resultados intermedios y verificaciones (✔ / ⚠ / ✖).
3. **Lista de materiales (BOM)** con equipos reales del catálogo → pasa al cotizador.
4. **Advertencias**: límites excedidos, área insuficiente, reducción por altitud, PWM ineficiente, etc.
5. **Alternativas**: 2–3 configuraciones (económica / recomendada / premium).

---

## 17. Pruebas del motor

- Cada fórmula tiene pruebas unitarias con casos calculados a mano.
- Casos de referencia reales (Lima costa, Arequipa, Cusco/Puno en altura, selva) validados por el ingeniero.
- Comparación automática de producción contra PVGIS (tolerancia ±10 %).
- Los cálculos guardados nunca cambian si el motor se actualiza: se guarda la versión usada.

## Sistemas conectados a red sin inyección (Perú, motor 0.4.0)

En Perú todavía no hay norma de generación distribuida que pague la energía inyectada a la red. Por eso, por defecto (`gridExport: 'NONE'`):

- Un sistema de red **sin baterías** se dimensiona con el **consumo diurno**: consumo × (1 − fracción nocturna) × cobertura. Lo que se consume de noche no se puede aprovechar.
- Cada mes se aprovecha como máximo el consumo diurno de ese mes: aprovechable = Σ min(producción, consumo diurno). El resto lo recorta el inversor.
- La potencia se limita para que el recorte anual no pase de `maxCurtailedFraction` (15 %). Se evalúa con el número entero de módulos, porque redondear hacia arriba aumenta el recorte.
- Un inversor sin inyección cero declarada se **rechaza** (`INV_ZERO_EXPORT` = fail). El medidor de inyección cero entra en la cotización.
- Los híbridos con baterías se siguen dimensionando con el consumo total, porque el excedente carga la batería.
- Cuando exista la norma, `gridExport: 'ALLOWED'` vuelve al dimensionamiento con el consumo total y el inversor sin inyección cero pasa a ser solo una advertencia.

## Opciones con baterías para clientes conectados a red (motor 0.5.0)

Para una visita `ON_GRID` se calculan y cotizan **tres opciones** para mostrar al cliente lado a lado (cada una con su alternativa 1):

| Opción | Modo del motor | Idea |
|---|---|---|
| A — Solo de día (sin baterías) | `ON_GRID`, sin inyección | La más económica: cubre el consumo diurno (sección anterior). |
| B — Día y noche con inversor híbrido | `HYBRID` + `storageGoal: 'NIGHT'` | Híbrido a red con inyección cero; el excedente del día carga la batería para la noche. |
| C — Respaldo de red con inversor cargador | `OFF_GRID` + `gridBackup: true` | Inversor-cargador aislado; la red solo es su entrada AC (carga y bypass). Nunca en paralelo ni inyecta. |

### B — Híbrido para la noche (`storageGoal: 'NIGHT'`)

- FV dimensionada con el consumo **total** × cobertura, con el mismo límite de recorte que la opción A, pero lo aprovechable cada mes es min(producción, consumo total del mes). Se informan `selfConsumedAnnualKwh` y `curtailedFraction`.
- Batería: energía útil = máx(consumo nocturno × cobertura / η_inversor; respaldo de cargas críticas × horas, solo si se indicaron horas de respaldo y se conoce la potencia).
- Potencia de descarga: la de respaldo si se conoce. Si no hay potencia pico **no se rechaza** (la red cubre lo que la batería no alcanza): se estima como mín(potencia del inversor; 3 × la media nocturna en 12 h) y se emite el aviso `HYB_BACKUP_UNVERIFIED` («el respaldo ante cortes de luz no está verificado»).
- Sigue exigiendo inversor con inyección cero (`INV_ZERO_EXPORT`); la cotización lleva el medidor de inyección cero. No se piden horas de respaldo.
- El modo `BACKUP` (por defecto) no cambia.

### C — Inversor-cargador con respaldo de red (`gridBackup: true`)

- Solo inversores de tipo `OFF_GRID` que declaran corriente máxima de carga (`maxChargeCurrentA`); los demás se descartan («sin cargador/entrada de red»).
- FV dimensionada con el rendimiento **promedio anual** (no el peor mes), limitada para no perder más del 15 % (sin inyección, con la batería llena el excedente se pierde), por el cargador FV del inversor (no se cotizan paneles que no puede aprovechar) y por el área disponible (aviso, no falla: la red completa). `OFF_ENERGY_BALANCE` pasa a aviso: «en el peor mes la red completa X kWh/día».
- Lo aprovechable se calcula en el bus DC (min(producción, necesidad diaria con pérdidas de batería) por mes) y se pasa a energía entregada a las cargas.
- Batería para **una noche**: energía útil = energía del bus DC × fracción nocturna; sin días de autonomía. Si no hay consumo nocturno, al menos 1 h de la potencia simultánea.
- La potencia simultánea sigue siendo obligatoria (`INV_LOAD_UNKNOWN`): en modo batería el inversor alimenta todas las cargas.
- Sin medidor de inyección cero ni verificaciones de inversor de red.

### Ahorro por opción (visita)

- Energía útil año 1 = lo aprovechable de la alternativa (o Σ min(producción, consumo) por mes), sin pasar del consumo real.
- Solo si la visita tiene el monto del recibo: tarifa media = monto ÷ consumo mensual promedio; ahorro/año = energía útil × tarifa; retorno simple = total de la cotización (con IGV) ÷ ahorro. Sin monto no se inventa tarifa: solo se muestran kWh.
- La tarifa media incluye cargos fijos, así que el ahorro es una estimación optimista.
