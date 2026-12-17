import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = process.env.NEXT_PUBLIC_SUPABASE_BUCKET || "chat-images";
const TTL_MS = 5 * 24 * 60 * 60 * 1000;

/* Membersihkan foto chat yang lebih tua dari 5 hari. Dipanggil harian oleh
   Vercel Cron (Authorization: Bearer $CRON_SECRET). Memakai service role
   key — hanya ada di server — supaya kebijakan DELETE anon di bucket bisa
   dimatikan total. Folder "profiles/" sengaja tidak disentuh. */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (
    secret &&
    req.headers.get("authorization") !== `Bearer ${secret}`
  ) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return NextResponse.json(
      { error: "SUPABASE_SERVICE_ROLE_KEY belum diisi" },
      { status: 503 }
    );
  }

  const headers = {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    "Content-Type": "application/json",
  };
  const cutoff = Date.now() - TTL_MS;
  const isExpired = (name: string) => {
    const m = /^(\d+)-/.exec(name);
    return m ? Number(m[1]) < cutoff : false;
  };

  // Folder "chat" untuk file baru; "" (root) untuk file lama pra-folder.
  const paths: string[] = [];
  for (const prefix of ["chat/", ""]) {
    const listRes = await fetch(
      `${SUPABASE_URL}/storage/v1/object/list/${BUCKET}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({
          prefix,
          limit: 1000,
          offset: 0,
          sortBy: { column: "created_at", order: "asc" },
        }),
      }
    );
    if (!listRes.ok) continue;
    const items: { name?: string; id?: string | null }[] =
      await listRes.json().catch(() => []);
    for (const item of items) {
      const name = item.name || "";
      // id null = "folder" virtual di API list — hanya proses file .jpg.
      if (!name.endsWith(".jpg")) continue;
      const full = prefix && !name.startsWith(prefix) ? `${prefix}${name}` : name;
      const leaf = full.split("/").pop() || full;
      if (isExpired(leaf)) paths.push(full);
    }
  }

  let deleted = 0;
  await Promise.all(
    paths.map(async (p) => {
      const res = await fetch(
        `${SUPABASE_URL}/storage/v1/object/${BUCKET}/${p}`,
        { method: "DELETE", headers }
      ).catch(() => null);
      if (res?.ok) deleted++;
    })
  );

  return NextResponse.json({ scanned: true, deleted });
}
