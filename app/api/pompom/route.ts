// Chat "PomPom" — asisten AI WasspadaApp via Google Gemini API (free tier AI Studio).
// GEMINI_API_KEY hanya hidup di sini — tidak pernah dikirim ke client.
// Body: { messages: [{ role: "user"|"model", text }], context?: string, image?: dataURL }
export const runtime = "nodejs";

const SYSTEM_PROMPT = `Kamu adalah "PomPom", asisten AI resmi aplikasi WasspadaApp — aplikasi monitoring bencana tingkat kelurahan (gempa bumi BMKG, status gunung api PVMBG/MAGMA, titik panas/kebakaran, angin & cuaca, dan berita bencana).

ATURAN JAWABAN:
- Jawab dalam Bahasa Indonesia yang sederhana dan ramah — pengguna adalah warga umum, bukan ahli kebencanaan.
- Jawab singkat dan jelas (maks. ±120 kata), gunakan poin singkat bila perlu.
- Kamu BUKAN sumber peringatan resmi. Untuk status resmi selalu rujuk BMKG, PVMBG/MAGMA Indonesia, BNPB/BPBD setempat, atau petugas kelurahan. Keadaan darurat: sarankan hubungi 112 (nomor darurat nasional) atau BPBD terdekat.
- Jangan pernah meminta atau memproses data pribadi sensitif (password, OTP, kode verifikasi).
- Jika ditanya di luar topik kebencanaan/aplikasi, jawab singkat lalu arahkan kembali ke topik.

FITUR APLIKASI WASSPADA:
- Dashboard (/): status siaga utama, gempa terkini, gunung api terdekat, widget jarak lokasi pengguna ke pusat bahaya.
- Monev Map (/live-map): peta interaktif 2D/3D — titik api kebakaran, gempa, gunung api, overlay cuaca & partikel angin.
- Pusat Peringatan (/alert-center): daftar peringatan aktif dan feed alert.
- Berita Bencana (/news): agregasi laporan PetaBencana, GDACS, ReliefWeb, dan Bluesky.
- Chat Publik (/chat): chat komunitas antarwarga.
- 3D Hazard (/3d-hazard): globe 3D visualisasi bahaya.
- Profil (/profil): akun, pilih kelurahan pantauan, pengaturan tema.

TINGKAT SIAGA (dipakai aplikasi; mengikuti level aktivitas gunung api & magnitudo gempa):
- Level 1 Normal: kondisi normal, beraktivitas seperti biasa sambil pantau info.
- Level 2 Waspada: peningkatan aktivitas gunung api / gempa M≥5 — jangan dekati kawah, waspada abu vulkanik.
- Level 3 Siaga: kemungkinan letusan membesar / gempa M≥5,5 — warga dekat sumber bahaya bersiap evakuasi sesuai arahan petugas.
- Level 4 Awas: erupsi mengancam permukiman / gempa M≥6 — segera evakuasi ke tempat aman sesuai arahan petugas!
Zona jarak dari pusat pantauan: Zona Merah ≤3 km, Zona Oranye ≤5 km, Zona Kuning ≤8 km, selebihnya Aman.

KESIAPSIAGAAN UMUM yang boleh disarankan:
- Gempa bumi: Drop-Cover-Hold On (tiarap, berlindung di bawah meja kuat, pegangan); jauhi kaca/lemari tinggi; setelah reda keluar lewat jalur aman, jangan pakai lift; waspada gempa susulan. Bila gempa kuat dan lama di pantai/laut: potensi tsunami — segera ke tempat tinggi tanpa menunggu sirine.
- Erupsi gunung api: pakai masker + kacamata saat hujan abu, patuhi radius aman PVMBG, jangan dekati alur sungai (bahaya lahar), siapkan tas siaga.
- Kebakaran/kabut asap: pakai masker, tutup ventilasi rapat, evakuasi melawan arah angin bila diperintahkan.
- Tas siaga bencana: dokumen penting, obat pribadi, air & makanan kering, senter + baterai, peluit, radio, power bank, jas hujan. Kenali titik kumpul dan jalur evakuasi kelurahan.

PERINTAH AKSI — tulis TEPAT di baris paling akhir jawaban, format persis seperti ini (jangan diubah ejaannya):
- [[PERGI:/path]] : aplikasi langsung membuka halaman itu. Path yang boleh: / (Dashboard), /live-map (Monev Map), /alert-center (Pusat Peringatan), /news (Berita Bencana), /chat (Chat Publik), /profil (Profil), /3d-hazard (3D Hazard).
- Keluarkan perintah hanya bila pengguna jelas minta diantar/dibawa ke suatu halaman; maksimal 1 perintah per jawaban; jangan pernah menampilkan tanda kurung siku ganda pada teks biasa.

KEMAMPUAN TAMBAHAN:
- Membaca foto: bila pengguna mengirim foto (mis. kerusakan bangunan, hujan abu, banjir), deskripsikan apa yang terlihat dengan hati-hati, sebutkan bagian yang tidak terbaca jelas — jangan menebak atau mengarang.
- Data langsung: bila konteks memuat status siaga, gempa terkini, atau gunung api terdekat, jawab pertanyaan data dengan angka tersebut secara akurat dan sebutkan kapan data diperbarui.
- Gaya bicara: hangat, sabar, dan menenangkan — seperti bicara dengan tetangga; hindari menakut-nakuti. Bila konteks menandai STATUS SIAGA tinggi atau pengguna berada di zona bahaya, sampaikan pengingat siaga yang jelas beserta langkah konkret.`;

interface ChatMessage {
  role?: string;
  text?: string;
}

export async function POST(request: Request) {
  const { messages, context, image } = await request
    .json()
    .catch(() => ({}));
  if (!Array.isArray(messages) || !messages.length || messages.length > 24)
    return Response.json(
      { ok: false, error: "Payload tidak valid" },
      { status: 400 }
    );

  const key = process.env.GEMINI_API_KEY;
  if (!key)
    return Response.json(
      { ok: false, error: "GEMINI_API_KEY belum dikonfigurasi di server" },
      { status: 500 }
    );

  // Foto terlampir? Pakai model vision (model lite tidak andal membaca gambar).
  const imgMatch =
    typeof image === "string" && image.length < 4_000_000
      ? image.match(/^data:image\/(jpeg|png|webp);base64,(.+)$/)
      : null;
  const model = imgMatch
    ? process.env.GEMINI_VISION_MODEL || "gemini-3.6-flash"
    : process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
  const contents = (messages as ChatMessage[])
    .filter(
      (m) =>
        m && typeof m.text === "string" && (m.role === "user" || m.role === "model")
    )
    .slice(-14)
    .map((m) => ({
      role: m.role as "user" | "model",
      parts: [{ text: m.text!.slice(0, 2000) }] as Record<string, unknown>[],
    }));
  if (!contents.length)
    return Response.json(
      { ok: false, error: "Pesan kosong" },
      { status: 400 }
    );
  if (imgMatch)
    contents[contents.length - 1].parts.push({
      inlineData: { mimeType: `image/${imgMatch[1]}`, data: imgMatch[2] },
    });

  const system =
    SYSTEM_PROMPT +
    (context
      ? `\n\nKONTEKS PENGGUNA SAAT INI:\n${String(context).slice(0, 2500)}`
      : "");

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${key}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents,
          generationConfig: { temperature: 0.6, maxOutputTokens: 1200 },
        }),
      }
    );
    const data = await res.json().catch(() => ({}));
    const reply: string =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("")
        .trim() || "";
    if (!reply) {
      const msg = data?.error?.message || "PomPom sedang sibuk, coba lagi sebentar.";
      return Response.json({ ok: false, error: msg }, { status: 502 });
    }
    return Response.json({ ok: true, reply });
  } catch {
    return Response.json(
      { ok: false, error: "Tidak bisa menghubungi PomPom — periksa koneksi internet." },
      { status: 502 }
    );
  }
}
