# Catálogo de proveedores (`@sistema-solar/catalog`)

Productos, fichas técnicas y precios de costo con historial, e importación de listas de
precios de proveedores. Conecta con el motor de dimensionamiento.

## Flujo de importación

```
Archivo (Excel / CSV)
  → readXlsx / readCsv          lee las hojas (límite 10 MB, 20 000 filas)
  → detectHeader                encuentra la fila de encabezados entre el membrete
                                 y sugiere columnas; detecta si el precio incluye IGV
  → parseRows                   interpreta precios (S/ 1,234.50 · US$ 1.234,50…), moneda,
                                 títulos de sección y totales; guarda costos SIN IGV
  → buildImportPreview          compara con el catálogo SIN modificarlo:
                                 NUEVO · CAMBIO DE PRECIO (con %) · SIN CAMBIO · ERROR
  → (el usuario revisa y aprueba)
  → applyImport                 guarda solo lo aprobado; los precios anteriores se conservan
```

- **Emparejamiento**: por código del proveedor, luego marca + modelo, luego descripción.
- **Clasificación automática** de la categoría y datos técnicos de la descripción
  ("Inversor híbrido 5kW 48V" → inversor, 5000 W, 48 V, híbrido). Es una sugerencia:
  el usuario la confirma.
- **Historial**: un precio nuevo nunca borra el anterior; las cotizaciones antiguas
  conservan su costo.
- **Varios proveedores**: `bestOffer` elige el costo vigente más bajo convirtiendo moneda.

## Conexión con el motor

`toEngineCatalog` entrega al motor solo los productos con **ficha técnica completa** y
precio vigente. Para el resto informa exactamente qué falta
("Ficha técnica incompleta: Voc (V), Isc (A)…"), para completarlo desde la hoja de datos.

## Importación desde la web del proveedor

`importFromStore(url, { defaultCurrency: 'PEN' })`:

1. Lee `robots.txt` y lo respeta (rutas prohibidas, señales de uso por IA).
2. Detecta la tienda: **WooCommerce** (Store API pública) o **Shopify** (`products.json`).
3. Descarga el catálogo completo con pausas entre consultas y se identifica con un nombre honesto.
4. Entrega filas en el mismo formato que el Excel → misma vista previa, aprobación e historial.

Los precios web se asumen **con IGV** (en Perú el precio al consumidor incluye impuestos) y se
guardan sin IGV. Si el sitio bloquea agentes de IA (`siteRules.blocksAiAgents`), nunca se usa
extracción con IA para ese proveedor.

Validado con EcoSolar Perú (377 productos, 100 % bien clasificados tras los ajustes).

### Ejecutarlo tú mismo (genera un Excel para revisar)

Desde la carpeta `sistema-solar`:

```bash
npm run importar-web -- https://proveedor.com.pe
```

Guarda `importaciones/<sitio>-<fecha>.xlsx` (carpeta excluida del repositorio) con tres hojas:

- **Productos**: SKU, nombre, categoría sugerida, costo sin IGV, precio web con IGV, stock,
  datos técnicos detectados y enlace.
- **Sin precio**: productos "consultar precio".
- **Información**: origen, fecha y reglas del sitio (incluida la restricción a IA, si la hay).

Es un programa determinista, sin IA: se identifica como `SistemaSolar-Catalogo`, respeta las
rutas que `robots.txt` prohíbe y espera 2,5 s entre consultas. Si el sitio restringe a los
agentes de IA, lo avisa; la decisión de usar esos datos es del usuario, como cliente del proveedor.

## Fichas técnicas

`src/data/moduleDatasheets.ts` guarda fichas de paneles verificadas contra la ficha oficial del
fabricante (con enlace y fecha). Se cargan una vez por modelo y se vinculan a los productos de
cada proveedor (`ECOSOLAR_DATASHEET_LINKS`). `applyModuleDatasheets` las aplica solo por vínculo
revisado o por código de modelo exacto en el nombre; marca + potencia no bastan.

- Cada ficha pasa una revisión física (Vmp×Imp ≈ Pmax, Voc > Vmp, NOCT, eficiencia creíble…).
- Con varias ediciones o variantes se usa el valor conservador (Voc más alto, 1000 V si hay duda).
- `identification: 'PROBABLE'` = confirmar con la placa del panel antes de instalar.

Estado EcoSolar (2026-12-03): 14 de 48 paneles listos para el motor (8 exactos, 6 por confirmar).

## Pendiente

- Importación desde **PDF** y webs sin tienda estándar: extracción asistida por IA, solo en
  sitios que no la restringen, con la misma vista previa y aprobación humana.
- Revisión programada de precios (semanal) con aviso de cambios.
- Guardado en base de datos (fase de base del sistema) e interfaz de usuario.
