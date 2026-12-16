// Sekali jalan: siapkan bucket + storage policy di project Supabase BARU
// untuk fitur foto chat & foto profil (lib/supabase.ts).
//
// Pakai (service_role key hanya dipakai sesaat, tidak disimpan ke file):
//   SUPABASE_URL=https://xxxx.supabase.co \
//   SUPABASE_SERVICE_KEY=<service_role key dari Settings > API> \
//   node scripts/setup-supabase.mjs

const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const SERVICE_KEY = process.env.SUPABASE_SERVICE_KEY || "";
const BUCKET = process.env.SUPABASE_BUCKET || "chat-images";

if (!URL_ || !SERVICE_KEY) {
  console.error(
    "Isi env dulu:\n  SUPABASE_URL=https://xxxx.supabase.co \\\n  SUPABASE_SERVICE_KEY=<service_role> \\\n  node scripts/setup-supabase.mjs"
  );
  process.exit(1);
}

const headers = {
  apikey: SERVICE_KEY,
  Authorization: `Bearer ${SERVICE_KEY}`,
  "Content-Type": "application/json",
};

async function ensureBucket() {
  const res = await fetch(`${URL_}/storage/v1/bucket`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      id: BUCKET,
      name: BUCKET,
      public: true, // foto dibaca lewat /object/public/ tanpa policy
      file_size_limit: 5 * 1024 * 1024, // 5 MB — sama dengan MAX_SIZE_BYTES di lib/supabase.ts
      allowed_mime_types: ["image/*"],
    }),
  });
  if (res.ok) {
    console.log(`OK  bucket "${BUCKET}" dibuat (public, max 5 MB, image/*)`);
    return;
  }
  const body = await res.text().catch(() => "");
  if (res.status === 409 || /already exists|Duplicate/i.test(body)) {
    console.log(`OK  bucket "${BUCKET}" sudah ada — lanjut`);
    return;
  }
  throw new Error(`Gagal buat bucket (${res.status}): ${body}`);
}

// Policy pakai endpoint pg-meta (/pg/query) — sama seperti yang dipakai
// dashboard Supabase. Kalau gagal, SQL dicetak untuk dijalankan manual
// di SQL Editor.
const SQL = `
create policy "chat images insert" on storage.objects
  for insert to anon with check (bucket_id = '${BUCKET}');
create policy "chat images select" on storage.objects
  for select to anon using (bucket_id = '${BUCKET}');
create policy "chat images delete" on storage.objects
  for delete to anon using (bucket_id = '${BUCKET}');
`;

async function ensurePolicies() {
  const res = await fetch(`${URL_}/pg/query`, {
    method: "POST",
    headers,
    body: JSON.stringify({ query: SQL }),
  });
  const body = await res.text().catch(() => "");
  if (res.ok || /already exists/i.test(body)) {
    console.log("OK  storage policy (insert/select/delete untuk anon) aktif");
    return;
  }
  console.warn(
    `Policy otomatis gagal (${res.status}). Jalankan SQL ini manual di SQL Editor:\n${SQL}`
  );
}

async function verify() {
  const res = await fetch(`${URL_}/storage/v1/bucket/${BUCKET}`, { headers });
  if (!res.ok) throw new Error(`Verifikasi bucket gagal (${res.status})`);
  const b = await res.json();
  console.log(`OK  verifikasi: bucket "${b.name}" public=${b.public}`);
}

try {
  await ensureBucket();
  await ensurePolicies();
  await verify();
  console.log(
    "\nSelesai. Terakhir isi di .env:\n" +
      `  NEXT_PUBLIC_SUPABASE_URL=${URL_}\n` +
      "  NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon public key>\n" +
      `  NEXT_PUBLIC_SUPABASE_BUCKET=${BUCKET}`
  );
} catch (e) {
  console.error("Setup gagal:", e.message);
  process.exit(1);
}
