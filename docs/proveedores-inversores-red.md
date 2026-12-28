# Proveedores de inversores conectados a red (on-grid) en Perú

> Revisado el **2026-12-07**. No contiene precios. EcoSolar no vende inversores de red, así que
> estas tiendas son la fuente para cotizar visitas ON_GRID. Nuestro importador web solo lee tiendas
> **WooCommerce** y **Shopify**. No se usó ni se rastreó hidrosolarperu.com.pe, porque bloquea agentes de IA.

## Resumen

| Proveedor | Plataforma | ¿Importable? | Marcas de red | Norte (Chiclayo/Piura/Trujillo) | Fichas PDF |
|---|---|---|---|---|---|
| Panel Solar Perú | WooCommerce | **Sí** | Fronius, Huawei, Growatt | Envío nacional; menciona Trujillo, Piura y Chiclayo | No vistas |
| Ecosolares | WooCommerce | **Sí** | Fronius, GoodWe (SMA anunciada) | Solo páginas SEO de Chiclayo y Trujillo | **Sí** |
| Gesener | WooCommerce | **Sí** | Huawei, Fronius | No indica envíos | **Sí** |
| Voltiva Group | WooCommerce | Sí (nombres sin código de modelo) | Huawei, Solis, Sungrow | Página SEO de Chiclayo | No vistas |
| AutoSolar Perú | Propia (Laravel) | No | Huawei, Growatt, Solis, Fronius, SMA | Envío gratis a provincias por agencia | **Sí** |
| Tienda Solar | Riqra | No | Huawei, Fronius, GoodWe | Despacho a todo el Perú | Sin revisar |
| Maxwell Corporation | WordPress sin carrito (WhatsApp) | No | Huawei | Envíos a nivel nacional | **Sí** |
| AstroSolar Perú | Wix | No | Huawei | Envíos a todo el Perú | Sin revisar |
| Termas Solares | Odoo | No | Fronius | Envío nacional (sede en Arequipa) | Sin revisar |
| Inmótica Perú | WooCommerce | Sí | **Ninguna de red** (solo aislados) | Tiendas en Chiclayo y Trujillo, según sus redes sociales (sin confirmar) | Sin revisar |
| Multisolar (Trujillo) | Web estática (WhatsApp) | No | **Ninguna de red** | Sedes en Trujillo | No |

Ninguno de los proveedores con inversores de red tiene sede en Chiclayo, Piura, Trujillo o Jaén.
Al norte se llega por envío de agencia desde Lima.

## Recomendación para el norte

1. **Panel Solar Perú**: es el que más claramente ofrece envíos al norte y trae tres marcas principales.
   - Tiene dos tiendas WooCommerce de la misma empresa. Ambas responden a la API pública `/wp-json/wc/store/v1/products`.
   - Usar **panelsolarperu.com**. El robots.txt de panelsolarperu.pe bloquea por nombre a GPTBot, ClaudeBot, anthropic-ai y CCBot, aunque deja abierto el grupo genérico `*`.
2. **Ecosolares**: tienda WooCommerce que publica fichas técnicas en PDF. Su catálogo on-grid es pequeño y la empresa está en Lima.
3. **Gesener**: tienda WooCommerce con Huawei y Fronius y fichas en PDF.
   - Se orienta a tamaños comerciales.
   - Su categoría "Inversores On Grid" incluye equipos aislados Gospower, que hay que filtrar.

**AutoSolar Perú** tiene el catálogo de red más amplio y envía gratis a provincias, pero su plataforma
es propia y el importador no la lee. Sus fichas sirven de consulta manual.

## Detalle por proveedor

### Panel Solar Perú
- Catálogo:
  - https://panelsolarperu.com/34-inversores-de-interconexion/ (Fronius)
  - https://panelsolarperu.pe/inversores-solares/ (Growatt de red mezclado con aislados)
- Plataforma: WooCommerce. `/wp-json/wc/store/v1/products` responde 200 en los dos dominios.
- robots.txt:
  - .com: el grupo `*` solo bloquea wc-logs, add-to-cart y wp-admin. Productos, categorías y `/wp-json/` están permitidos.
  - .pe: el grupo `*` permite productos, categorías y `/wp-json/`, pero bloquea por nombre los bots de IA de entrenamiento.
- Marcas: Fronius (Primo, Symo, Smart Meter), Huawei (SUN2000-KTL-L1), Growatt (MIC, MAC).
- Norte: anuncia "despacho a todo el Perú" y menciona Trujillo y Piura. Tiene una página para Chiclayo/Lambayeque y una obra en Tambo Grande (Piura). Almacén en Ate, Lima.
- Fichas: no se vieron enlaces a PDF.

### Ecosolares
- Catálogo: https://ecosolares.pe/product-category/inversores/inyeccion-on-grid/
- Plataforma: WooCommerce (Store API 200).
- robots.txt: el grupo `*` permite productos y `/wp-json/`. No tiene reglas para bots de IA.
- Marcas: Fronius (Primo, Symo), GoodWe. SMA figura como marca distribuida, pero no aparece en la categoría on-grid.
- Norte: solo páginas SEO de Chiclayo y Trujillo. Oficinas en Breña (Lima) y Bellavista (Callao). No publica política de envíos.
- Fichas: sí, en PDF dentro de `/wp-content/uploads/`.

### Gesener
- Catálogo: https://gesener.pe/categoria-producto/inversores-on-grid/
- Plataforma: WooCommerce (Store API 200).
- robots.txt: permitido. Solo bloquea wc-logs y wp-admin.
- Marcas: Huawei (residencial hasta 150 kW), Fronius (Symo Advanced).
- Norte: no lo indica. Oficina en San Borja, Lima.
- Fichas: sí, en PDF.

### Voltiva Group
- Catálogo: https://voltiva.group/inversor/
- Plataforma: WooCommerce. robots.txt permitido.
- Marcas: Huawei, Solis, Sungrow.
- Los nombres son genéricos (p. ej. "Inversor Huawei 3kW"), sin el código del modelo. El importador no podrá vincular fichas por código; habría que hacerlo con vínculos revisados.
- Norte: página SEO de Chiclayo, orientada a obras comerciales e industriales.

### AutoSolar Perú (no importable)
- Catálogo: https://autosolar.pe/inversores-interconexion
- Plataforma propia (Laravel, detrás de Cloudflare). No tiene endpoints WooCommerce ni Shopify.
- robots.txt: no tiene grupo `*`. Los bots con nombre (incluidos GPTBot y ClaudeBot) tienen permitido todo salvo carrito, cuenta y búsqueda. Content-Signal ai-train=no.
- Marcas: Huawei, Growatt, Solis, Fronius, SMA.
- Envío gratis a provincias por Shalom o Marvisur. Fichas en PDF (cdn.autosolar.pe).

### Tienda Solar (no importable)
- Tienda en https://shop.tiendasolar.pe/c/inversores-vmg6zp47gz, sobre la plataforma Riqra.
- Marcas: Huawei, Fronius, GoodWe. Despacho a todo el Perú, con almacenes en Chorrillos y Pucallpa.

### Maxwell Corporation (no importable)
- Catálogo: https://www.maxwellcorporation.com/inversores-on-grid/
- WordPress sin carrito: la compra se hace por WhatsApp.
- No se pudo verificar el robots.txt: el sitio no respondió a clientes que no son navegador.
- Marcas: Huawei (3 a 330 kW). Envíos a nivel nacional. Fichas Huawei en PDF.

### AstroSolar Perú (no importable)
- Catálogo: https://www.astrosolarperu.com/category/inversores-solares (Wix).
- Marca: Huawei (SUN2000-3KTL-M1). Envíos a todo el Perú.

### Termas Solares (no importable)
- Catálogo: https://termassolares.com/shop/category/fotovoltaicos-inversor-4 (Odoo).
- Marca: Fronius. Sede en Arequipa, con envío nacional.

### Con presencia en el norte pero sin inversores de red
- **Inmótica Perú**: https://inmoticaperu.com/categoria-producto/inversores/ (WooCommerce).
  - Solo vende inversores aislados.
  - Según sus redes sociales tiene tiendas en Chiclayo y Trujillo. No se confirmó que la web sea de la misma empresa.
- **Multisolar**: https://multisolar.com.pe/
  - Sedes en Trujillo (Alfonso Ugarte 493 y José Gálvez 477).
  - No muestra marcas de red y su catálogo no es importable.

## Fichas cargadas en la biblioteca

Las fichas de inversores de red (Huawei, Growatt, Solis, Deye y Fronius) están en
`packages/catalog/src/data/gridInverterDatasheets.ts`. Los vínculos con los productos de estas
tiendas se agregarán cuando se importe su catálogo.

## Inversores híbridos conectados a red con batería de 48 V

> Revisado el **2026-12-07**, con las mismas reglas: sin precios, sin hidrosolarperu.com.pe y con robots.txt revisado.
> Fichas en `packages/catalog/src/data/hybridInverterDatasheets.ts`: Deye SG03/SG04/SG05/SG01LP1 y SG04LP3,
> Growatt SPH BL-UP, Solis RHI-48ES-5G, S5-EH1P-L, S6-EH1P-L(-PLUS) y S6-EH3P…-L, Sofar HYD-EP, Must PH1100/PH1900 EXP.

| Proveedor | Plataforma | ¿Importable? | Híbridos 48 V vistos | Norte | Fichas PDF |
|---|---|---|---|---|---|
| AutoSolar Perú | Propia (Laravel) | No | Growatt SPH 3000–6000 (sin sufijo BL-UP), Solis S6-EH3P10K02-LV-YD-L 220 V, S6-EH3P10K/15K02-NV-YD-L 380 V | Envío gratis a provincias | **Sí** |
| OMP SAC | WooCommerce | **Sí** | Deye "SUN-5K" y "SUN-8K" monofásicos (sin sufijo SG0xLP1), Livoltek, Felicity | Anuncia "entregas a nivel nacional", sin evidencia de envíos al norte | No |
| Voltiva Group | WooCommerce | Sí | "Inversor Trifásico Híbrido Solis 6/8 kW" (sin código ni tipo de batería) | Sin evidencia | No |
| Gesener | WooCommerce | Sí | Solo Huawei SUN2000-12K-MAP0 (batería de alto voltaje) | Sin evidencia | Sí |
| Panel Solar Perú (.com) | WooCommerce | Sí | Solo Huawei SUN2000-3/6KTL-L1 (batería de alto voltaje, agotados) | Proyectos en todo el país (Piura) | No |

- **Sin híbridos de 48 V** en: ecosolares.pe, panelsolarperu.pe, shop.tiendasolar.pe, maxwellcorporation.com, astrosolarperu.com, termassolares.com, inmoticaperu.com, multisolar.com.pe, ecosolarperu.com y soltronixperu.com.
- No se encontró vendedor peruano de Sofar HYD, Solis RHI-48ES / S5-EH1P-L ni Deye SG04LP3.
- **Mejor opción importable:** OMP SAC.
  - Es la única tienda WooCommerce encontrada que vende Deye híbridos.
  - Su robots.txt lo permite todo y la Store API responde.
  - Antes de vincular fichas hay que confirmar con el vendedor el sufijo exacto (SG03LP1, SG04LP1 o SG05LP1).
- **Mejor surtido:** AutoSolar Perú (Growatt SPH y Solis de 48 V, con fichas y envío a provincias).
  - El importador no puede leer su plataforma; haría falta un lector de HTML o JSON-LD.
  - Su robots.txt no tiene grupo genérico y permite explícitamente a GPTBot y ClaudeBot.
- AutoSolar vende un Solis trifásico de 48 V para red de 220 V entre líneas (S6-EH3P10K02-LV-YD-L). Esa variante, igual que las Deye SG04LP3-AM2-LV, no se cargó en la biblioteca porque las fichas trifásicas se limitaron a 380/400 V.

### Corriente por MPPT: ojo con los paneles grandes

Los Deye SG03/SG04LP1 admiten 13 A de entrada / 17 A Isc por MPPT. Con el factor 1,25 solo
aceptan paneles de Isc ≤ 13,6 A: los de 182/210 mm (440 W bifacial Isc 14,1 A; 620 W Isc 16,26 A)
quedan descartados y el diseño recurre a paneles de menor corriente (p. ej. 455 W Isc 11,6 A).
Prueba local en Chiclayo (precio de inversor ficticio): opción B S/ 26 176, de los cuales los
8 paneles de 455 W son S/ 10 136. Según la biblioteca (Isc máximo por MPPT):
- No aceptan ni el 440 W ni el 620 W (29): Deye SG03LP1, SG04LP1, SG05LP1 de 3,6–6 kW y
  SG04LP3 de 5–8 kW; Growatt SPH BL-UP (16,5 A); Solis RHI-48ES-5G (17,2 A); Must PH11 PRO (15 A).
- Aceptan el 440 W pero no el 620 W (12): Solis S6-EH1P 3–6K-L-PLUS (20 A), Sofar HYD-EP (18 A),
  Must PH1900 8 kW.
- Aceptan también el 620 W (58): Deye SG05LP1 7–10 kW, SG01LP1, SG04LP3 10–12 kW; Solis S5-EH1P-L,
  S6-EH1P-L-EU, S6-EH1P 8–10K-L-PLUS, S6-EH3P; Must PH11 KL1/KL3 y PH1900 10–12 kW.
Al comprar un híbrido, revisar este dato frente a los paneles que se venden.

Blue Carbon BCT-FXC-12KW: tipificado OFF_GRID (anuncia inyección pero no inyección cero);
se usa como inversor-cargador con la inyección desactivada.
