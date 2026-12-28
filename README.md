# EcoSolar Studio — Plataforma Fotovoltaica Offline-First

Plataforma independiente para dimensionamiento fotovoltaico, catálogo de proveedores, cotización inteligente (llave en mano y solo equipos), presentación animada 9:16 para WhatsApp y plano eléctrico unifilar.

## Estructura del proyecto

- `apps/web` — Aplicación web PWA Offline-First (Next.js 16 + React 19 + Tailwind v4 + Dexie IndexedDB + Supabase)
- `packages/solar-engine` — Motor de ingeniería FV (Híbrido inyección cero, Aislado, Bombeo Solar hidráulico y bomba existente)
- `packages/climate` — Recurso solar Perú (NASA POWER + tabla offline + SENAMHI)
- `packages/catalog` — Importadores Excel/CSV/Web y fichas técnicas
- `packages/quote` — Cotizador BOM/BOS y PDF
- `packages/visit` — Esquemas de visita de campo
- `supabase/migrations/0001_initial_schema.sql` — Esquema PostgreSQL multiempresa con RLS estricto (oculta costos y márgenes al rol `TECNICO`)

## Cómo conectar tu cuenta nueva de Supabase

1. Crea una cuenta/proyecto independiente en [supabase.com](https://supabase.com).
2. En **SQL Editor**, pega y ejecuta `supabase/migrations/0001_initial_schema.sql`.
3. Copia `apps/web/.env.example` a `apps/web/.env.local` y coloca tu `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`.

> **Nota:** La app funciona desde el primer segundo en **Modo Local / Offline** (IndexedDB) incluso antes de configurar Supabase.

## Comandos principales

```bash
npm run dev        # Inicia la web en http://localhost:3100
npm run test       # Ejecuta las pruebas de ingeniería
npm run typecheck  # Verifica TypeScript en todo el monorepo
npm run build      # Compila para producción (Vercel)
```
