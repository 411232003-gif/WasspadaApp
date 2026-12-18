<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Preferensi pengguna

- JANGAN pernah menjalankan dev server atau membuka preview website sendiri (`npm run dev`, `npm start`, `browser_preview`, dsb.). Pengguna menjalankannya manual — cukup beri tahu "cek dengan `npm run dev`" setelah perubahan selesai. Verifikasi cukup lewat `npx tsc --noEmit`, `npm run lint`, `npm run test`, dan `npm run build`.

# Struktur proyek

- Layout `src/`: semua kode aplikasi di `src/app`, `src/components`, `src/lib`. Alias `@/*` → `./src/*`.
- Logika zona/keputusan sirene (fungsi murni) di `src/lib/zones.ts`; audio sirene di `src/lib/siren.ts`; context global di `src/lib/alert-context.tsx`.
- Unit test: Vitest — `npm run test`. Test baru taruh di `src/**/*.test.ts` (mis. `src/lib/zones.test.ts`).
- Dokumentasi fitur lengkap: `DOKUMENTASI-FITUR.txt`; daftar sumber data: `data API.md`.

