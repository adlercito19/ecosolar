# Revisión ECC del módulo de catálogo (2026-12-04)

Sin fugas entre empresas (ambos revisores). SQL compatible con MariaDB 10.11. Hallazgos a corregir:

## Seguridad (ecc:security-reviewer)
1. ALTO — Bomba zip: fileRead.ts:20-47 confía en el conteo del EOCD y en tamaños declarados. Corregir: recorrer el directorio central por firma ignorando el conteo, limitar entradas; limitar bytes REALES descomprimidos (fflate Unzip en streaming o zlib.inflateRawSync con maxOutputLength) antes de pasar a ExcelJS; límite de hojas antes de cargar; aplicar lo mismo en uploadBosAction (actions.ts:333).
2. MEDIO — SSRF: safeFetch.ts:39-50, schemas.ts:49-62: fijar la IP validada en la conexión (undici Agent connect.lookup validando IP) contra DNS rebinding; solo puerto 443 (u.port === '') en validStoreUrl y en las redirecciones (client.ts:95, safeFetch.ts:44); lista de IPv6 privadas completa con net.BlockList (2002::/16, 2001::/32, ::/96, fec0::/10, 2001:db8::/32, además de las actuales).
3. MEDIO — packages/catalog/src/web/client.ts:101-104: leer res.body en streaming y abortar al pasar maxBytes (no res.text()).
4. MEDIO — Límites: throttle de importación web por EMPRESA (no por proveedor), atómico (GET_LOCK o fila "en curso"), registrar cada intento (también los fallidos); cuota de vistas previas por empresa/usuario por hora; tope de proveedores por empresa; limpieza global de previews vencidas (aplicadas o no) y vaciar rows al aplicar.
5. BAJO — Auditoría: savePreviewDecisionsAction sin registro; IMPORT_APPLY y PRICE_ADD auditar dentro de la transacción; IMPORT_PREVIEW_WEB registrar storeUrl.
6. BAJO — ManualPriceSchema: validFrom dentro de ±1 año.

## TypeScript (ecc:typescript-reviewer)
1. ALTO — importar/[previewId]/page.tsx:77 y :159: exclusiones/categorías sin guardar se ignoran al aplicar. Un solo formulario (aplicar guarda primero las decisiones de la página actual) o deshabilitar Aplicar hasta guardar y mostrar cuántas exclusiones hay.
2. ALTO — importService.ts:570-571 (y getPreview :512,522): si DecisionsSchema falla, se importa TODO. Lanzar ImportError('Decisiones inválidas'); validar tamaño al guardar.
3. MEDIO — importPreview.ts:122-123 vs persist.ts:294: comparar round4(row.unitCost) con prev.unitCost y guardar round4; rechazar round4(cost) <= 0.
4. MEDIO — persist.ts:288-300 / rows.ts:86: costo enorme rompe todo el apply (decimal(14,4)): marcar ERROR la fila si unitCost >= 10 000 000 en la vista previa.
5. MEDIO — importService.ts:390: purgar previews aplicadas (rows=[] al aplicar o borrar tras N días) y todas las vencidas; error claro si se excede max_allowed_packet.
6. MEDIO — engine.ts:622-627: caché por proceso Passenger: TTL ~10 s o versión en BD; en :647 borrar solo si cache.get(id)?.value === value.
7. MEDIO — actions.ts:124,135 vs next.config bodySizeLimit '10mb': MAX_UPLOAD ~9 MB o bodySizeLimit '12mb' (mensaje amable).
8. BAJO — importService.ts:574: re-emparejar al aplicar o informar filas descartadas/cambiadas.
9. BAJO — importPreview.ts:190-191: completar supplierSku en vínculos existentes sin SKU.
10. BAJO — importService.ts:466-471: throttle registra intentos (ver Seguridad 4).
11. BAJO — repo.ts:187,194: orden secundario por id en la paginación.
12. BAJO — actions.ts: invalidar caché antes de auditar / auditoría en try-catch o dentro de la transacción.
13. BAJO — datasheetService.ts:198-199: vincular fichas solo a proveedor con nombre igual (o configuración explícita), no includes('ecosolar').
