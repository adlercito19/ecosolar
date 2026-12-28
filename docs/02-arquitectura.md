# Arquitectura y hoja de ruta

Sistema de gestión para empresas fotovoltaicas: catálogo de proveedores, visitas de campo,
dimensionamiento, cotización y seguimiento de proyectos. Se usa primero en una sola empresa,
pero se construye desde el día 1 para venderse como servicio (SaaS) a otras empresas.

Detalle del cálculo: [01-dimensionamiento.md](01-dimensionamiento.md).

---

## 1. Decisiones clave (y por qué)

| Decisión | Motivo |
|---|---|
| **Multiempresa desde el inicio** (cada registro lleva `empresa_id`, aislado con Row Level Security en la base de datos) | Venderlo después sin rehacer la base de datos. Hoy hay una sola empresa: la tuya |
| **Motor de cálculo como paquete independiente** (TypeScript puro, sin dependencias de UI ni de red) | Corre igual en el celular sin internet y en el servidor; se prueba aislado; es el activo más valioso del producto |
| **Offline-first** en el módulo de campo | En sierra y selva no hay señal. Se guarda todo en el celular y se sincroniza al volver |
| **Precios con historial y moneda** | Los proveedores cambian precios y cotizan en USD; una cotización antigua debe conservar los precios con los que se hizo |
| **Cálculos y cotizaciones inmutables y versionados** | Trazabilidad técnica y legal: qué datos, qué parámetros y qué versión del motor generaron cada propuesta |
| **Parámetros técnicos configurables por empresa** | Cada ingeniero/cliente del SaaS ajusta sus pérdidas, márgenes y criterios |

---

## 2. Tecnología

| Capa | Elección |
|---|---|
| Aplicación web + móvil | **Next.js** (React, TypeScript), instalable como app en el celular (**PWA**) |
| Base de datos, usuarios, archivos | **Supabase** (PostgreSQL + autenticación + almacenamiento de fotos) |
| Almacenamiento offline | IndexedDB en el celular con cola de sincronización |
| Validación de datos | Zod (los mismos esquemas en formulario, motor y servidor) |
| Pruebas | Vitest (motor y lógica), Playwright (flujos completos en navegador) |
| PDF | Generación de cotización y memoria de cálculo en PDF con plantilla de marca |
| Importación Excel | Lectura de .xlsx/.csv con mapeo de columnas |
| Importación PDF / web | Extracción asistida por IA (Claude API) **siempre con revisión humana** antes de guardar |
| Hosting inicial | Vercel + Supabase (planes gratuitos o de bajo costo al inicio) |

Estructura del código (monorepo):
```
sistema-solar/
├── apps/web/              → aplicación (oficina + campo) — ver apps/web/README.md (despliegue)
├── packages/solar-engine/ → motor de dimensionamiento (puro, con pruebas)
├── packages/quote-engine/ → cálculo de cotizaciones (márgenes, impuestos, moneda)
├── packages/db/           → esquema de base de datos y migraciones
└── docs/
```

---

## 3. Módulos

### 3.1 Catálogo y proveedores
- Proveedores, productos y categorías (módulo, inversor, batería, controlador, bomba,
  estructura, cable, protección, ferretería, servicio).
- **Ficha técnica estructurada** por categoría (los campos que usa el motor).
- Precios por proveedor con fecha, moneda y vigencia → historial.
- Importadores:
  1. **Excel/CSV**: se mapean columnas una vez por proveedor y se reutiliza el mapeo.
  2. **PDF**: la IA propone los productos y precios extraídos; tú confirmas en una tabla.
  3. **Web**: se pega el enlace o se usa un importador por proveedor; también con confirmación.
- Detección de cambios de precio y alerta en cotizaciones abiertas afectadas.
- Biblioteca de fichas técnicas (PDF del fabricante adjunto a cada producto).

### 3.2 Clientes y visitas de campo
- Clientes (persona/empresa, DNI/RUC), contactos, ubicaciones.
- Formulario de visita guiado por tipo de sistema (ver §2 del documento de dimensionamiento).
- **Dos modos** en campo:
  - **Con internet**: radiación de NASA POWER/PVGIS, mapas, sincronización inmediata.
  - **Sin internet**: radiación desde la tabla precargada de Perú, fotos y datos guardados
    en el celular, cálculo completo en el dispositivo, sincronización automática al recuperar señal.
- Fotos con GPS y fecha, croquis del techo, firma del cliente.

### 3.3 Dimensionamiento
- Ejecuta el motor con los datos de la visita y el catálogo.
- Propone 2–3 alternativas (económica / recomendada / premium).
- Permite ajustes manuales con re-verificación en vivo (✔ / ⚠ / ✖).
- Genera memoria de cálculo en PDF.

### 3.4 Cotizador
- Toma la lista de materiales del dimensionamiento o se arma manualmente (venta de equipos / ferretería).
- Margen de ganancia: global, por categoría o por producto.
- Mano de obra (por kWp, por día-hombre o monto fijo), traslados, viáticos, flete, imprevistos.
- USD → PEN con tipo de cambio del día (editable), IGV 18 %.
- Versiones de la cotización, vigencia, condiciones de pago, garantías.
- PDF con tu marca + análisis de ahorro y retorno para el cliente.
- Enlace para que el cliente vea y acepte la cotización en línea (fase posterior).

### 3.5 Gestión completa de la empresa (sin ERP externo)

La empresa no usa otro sistema de gestión: este sistema cubre todo el ciclo comercial y operativo.

| Módulo | Qué hace |
|---|---|
| **Clientes y embudo** | Prospecto → visitado → cotizado → aprobado → instalado → postventa; seguimiento de llamadas y visitas |
| **Ventas** | Cotización aprobada → orden de venta → comprobante; adelantos, saldo y crédito |
| **Facturación electrónica SUNAT** | Boletas, facturas, notas de crédito y débito, guías de remisión, vía un proveedor autorizado (OSE/PSE) por API [VERIFICAR proveedor y costo por comprobante] |
| **Cobranza y caja** | Pagos (efectivo, transferencia, Yape/Plin), cuentas por cobrar, caja diaria |
| **Compras** | Órdenes de compra a proveedores con el costo del catálogo, recepción, cuentas por pagar |
| **Inventario y almacén** | Stock por almacén, kardex, reservas para proyectos, alertas de stock mínimo |
| **Venta de mostrador (ferretería)** | Punto de venta rápido con el mismo inventario y facturación |
| **Proyectos e instalaciones** | Cronograma, cuadrilla, materiales entregados, fotos, acta de conformidad, garantías |
| **Postventa** | Mantenimientos y limpiezas programadas (clave en la costa norte), reclamos, garantías de equipos |
| **Reportes** | Ventas, margen real por proyecto vs cotizado, kWp instalados, tasa de cierre, stock valorizado |
| **Contabilidad** | Exportación para el contador (registro de ventas y compras) [VERIFICAR formato PLE que use el contador] |

### 3.6 Seguimiento y operación (detalle)
- Embudo: prospecto → visitado → cotizado → aprobado → instalado → postventa.
- Proyectos: cronograma, compras al proveedor, entrega de materiales, acta de conformidad.
- Inventario y venta de mostrador (ferretería).
- Mantenimientos programados y garantías.
- Panel de indicadores: ventas, margen, kWp instalados, tasa de cierre.
- Facturación electrónica SUNAT (vía proveedor OSE/PSE).

### 3.7 SaaS (cuando decidas vender)
- Registro de nuevas empresas, planes y cobro de suscripción.
- Usuarios y roles: administrador, ingeniero, técnico de campo, vendedor.
- Marca propia de cada empresa en los PDF.
- Registro de auditoría (quién cambió qué).

---

## 4. Modelo de datos (resumen)

```
empresa ─┬─ usuario (rol)
         ├─ parametros_tecnicos (pérdidas, márgenes, criterios)
         ├─ proveedor ── precio_producto (moneda, fecha, vigencia)
         ├─ producto (categoría, ficha_técnica JSON validada)
         ├─ cliente ── visita (datos de campo, fotos, modo offline/online)
         │                └─ dimensionamiento (entradas, resultados, versión motor)
         │                       └─ cotización (versión) ── ítem_cotización
         └─ proyecto (estado, cronograma)
```

---

## 5. Hoja de ruta

| Fase | Contenido | Resultado |
|---|---|---|
| **0. Base** | Monorepo, base de datos multiempresa, login, diseño | Esqueleto funcionando en línea |
| **1. Motor** | `solar-engine` completo: demanda, recurso solar, ON_GRID, OFF_GRID, strings, baterías, cables, protecciones — con pruebas | Cálculos confiables y verificados |
| **2. Catálogo** | Proveedores, productos con ficha técnica, precios, importación Excel | Tus equipos cargados |
| **3. Visita + dimensionamiento** | Formulario de campo (online y offline), propuesta de equipos, memoria PDF | Dimensionas en campo |
| **4. Cotizador** | Márgenes, mano de obra, traslados, IGV, USD/PEN, PDF | **Primera versión usable para tu negocio** |
| **5. Ampliación técnica** | HYBRID, PUMPING, importación PDF/web, análisis financiero | Todos tus tipos de proyecto |
| **6. Operación comercial** | Clientes y embudo, ventas, facturación electrónica SUNAT, cobranza y caja | Vendes y facturas desde el sistema |
| **6b. Operación logística** | Compras, inventario y kardex, venta de mostrador, proyectos e instalaciones, postventa, reportes | Gestión completa de la empresa |
| **7. SaaS** | Planes, cobro, alta de empresas, marca propia | Producto vendible |

---

## 6. Calidad

- Pruebas automáticas obligatorias en el motor y el cotizador (objetivo ≥ 90 % de cobertura en el motor).
- Revisión de código y de seguridad en cada etapa (agentes de ECC: `code-reviewer`, `security-reviewer`).
- Casos reales validados por el ingeniero como pruebas de regresión.
- Copias de seguridad diarias de la base de datos.

---

## 7. Seguridad para la fase de servidor (de la revisión ECC del 03/12/2026)

Ya corregido en las librerías: bloqueo de direcciones internas en el importador web,
redirecciones solo dentro del mismo sitio, tiempo máximo y tamaño máximo de respuestas,
robots.txt con error de servidor = no continuar (RFC 9309), validación y límites de los datos de
tiendas, protección contra inyección de fórmulas en los Excel exportados, límites de hojas,
filas y celdas al leer Excel, y límites de tamaño en el esquema de la visita.

**Pendiente al montar el servidor (no aplica mientras todo corre en la PC o el celular):**
1. **Importador web**: resolver el DNS y rechazar IPs privadas antes de conectar (evita
   "DNS rebinding"); lista de dominios de proveedores permitidos por empresa; leer respuestas en
   streaming con límite de bytes.
2. **Excel subido por usuarios**: revisar el ZIP antes de abrirlo (tamaño descomprimido y
   número de archivos) y procesarlo en un proceso aparte con límite de memoria y tiempo.
3. **NASA POWER**: caché por celda de 0,5° y límite de consultas compartido entre empresas.
4. **Sincronización de visitas**: `empresa_id`, usuario y `updatedAt` los pone el servidor
   (nunca el celular); límite de tamaño del cuerpo de la petición; fotos subidas aparte con
   verificación de tipo y tamaño.
5. **Herramientas de desarrollo**: actualizar Vitest (sus vulnerabilidades son solo de
   desarrollo, no llegan a producción) junto con el paso a Node 22.
