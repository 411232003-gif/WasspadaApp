"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { Mic, Paperclip, SendHorizontal, X } from "lucide-react";
import { useAuthUser } from "@/lib/auth";
import { useAlert } from "@/lib/alert-context";

const CHIPS = [
  "Bagaimana status siaga daerah saya sekarang?",
  "Apa arti level Waspada, Siaga, dan Awas?",
  "Apa yang harus saya lakukan saat gempa?",
  "Apa saja isi tas siaga bencana?",
  "Bawa saya ke peta bencana",
];

// Halaman yang boleh dibuka lewat perintah [[PERGI:...]] — dibatasi whitelist
// supaya PomPom tidak bisa mengarahkan ke path sembarangan.
const NAV_OK = new Set([
  "/",
  "/live-map",
  "/alert-center",
  "/news",
  "/chat",
  "/profil",
  "/3d-hazard",
]);
const NAV_LABEL: Record<string, string> = {
  "/": "Dasbor",
  "/live-map": "Peta Monev",
  "/alert-center": "Pusat Peringatan",
  "/news": "Berita Bencana",
  "/chat": "Obrolan Publik",
  "/profil": "Profil Saya",
  "/3d-hazard": "Peta Monev",
};

interface NavAction {
  type: "nav";
  href: string;
}

interface ChatMsg {
  role: "user" | "model";
  text: string;
  img?: string;
  error?: boolean;
  actions?: NavAction[];
}

// Ambil perintah [[PERGI:...]] dari jawaban model; token disaring dari teks tampil.
function parseActions(text: string): { clean: string; actions: NavAction[] } {
  const actions: NavAction[] = [];
  const clean = text
    .replace(/\[\[([^\]]+)\]\]/g, (_, inner: string) => {
      const p = inner.trim().split(":");
      if (p[0] === "PERGI" && NAV_OK.has(p[1])) {
        actions.push({ type: "nav", href: p[1] });
      }
      return "";
    })
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { clean, actions };
}

// Web Speech API — tidak ada di lib.dom standar, definisikan minimal.
interface SpeechResult {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}
interface SpeechRec {
  lang: string;
  interimResults: boolean;
  onresult: ((e: SpeechResult) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type SpeechRecCtor = new () => SpeechRec;
function speechCtor(): SpeechRecCtor | undefined {
  if (typeof window === "undefined") return undefined;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecCtor;
    webkitSpeechRecognition?: SpeechRecCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}

export function PomPomChat() {
  const { user } = useAuthUser();
  const router = useRouter();
  const {
    alertLevel,
    alertConfig,
    selectedKelurahan,
    nearestVolcano,
    nearestEarthquake,
    latestEarthquake,
    userZone,
    userDistanceKm,
    isInDangerZone,
    dataUpdatedAt,
  } = useAlert();
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [lampiran, setLampiran] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const canVoice = typeof window !== "undefined" && !!speechCtor();

  useEffect(() => {
    listRef.current?.scrollTo({
      top: listRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [msgs, busy]);

  // Konteks langsung dari AlertProvider (dipoll berkala di background) —
  // dibangun ulang tiap kirim supaya status selalu segar.
  const buildContext = useCallback((): string => {
    const nama =
      user?.displayName || user?.email?.split("@")[0] || "Tamu";
    let ctx = `Pengguna: ${nama}${user ? "" : " (belum login)"}.`;
    ctx += `\nStatus siaga aplikasi: Level ${alertLevel} — ${alertConfig.label}. Rekomendasi: ${alertConfig.recommendation}`;
    if (selectedKelurahan) {
      ctx += `\nKelurahan pantauan: ${selectedKelurahan.name_local}${
        selectedKelurahan.parent_name_local
          ? `, ${selectedKelurahan.parent_name_local}`
          : ""
      }.`;
    }
    if (nearestVolcano) {
      const v = nearestVolcano.item;
      ctx += `\nGunung api terdekat: ${v.name} (${v.status || `level ${v.level}`}), ~${nearestVolcano.distanceKm.toFixed(1)} km dari pusat pantauan.`;
    }
    if (nearestEarthquake?.item) {
      const e = nearestEarthquake.item;
      ctx += `\nGempa terdekat: M${e.magnitude ?? "?"}, ${e.location || "lokasi tidak diketahui"}, ~${nearestEarthquake.distanceKm.toFixed(0)} km${
        e.date ? `, ${e.date}` : ""
      }${e.time ? ` ${e.time}` : ""}.`;
    }
    if (latestEarthquake?.magnitude) {
      ctx += `\nGempa terkini BMKG: M${latestEarthquake.magnitude}, ${latestEarthquake.location || "-"}${
        latestEarthquake.potential ? ` — ${latestEarthquake.potential}` : ""
      }.`;
    }
    if (userZone && userDistanceKm != null) {
      ctx += `\nPosisi pengguna: ${userZone}, ~${userDistanceKm.toFixed(1)} km dari pusat pantauan.`;
    } else {
      ctx += `\nPosisi pengguna: belum membagikan lokasi.`;
    }
    if (alertLevel >= 3 || isInDangerZone)
      ctx += `\nSTATUS SIAGA AKTIF — sampaikan pengingat siaga yang tenang beserta langkah konkret, tanpa menakut-nakuti.`;
    if (dataUpdatedAt)
      ctx += `\nData diperbarui: ${new Date(dataUpdatedAt).toLocaleString("id-ID")}.`;
    return ctx;
  }, [
    user,
    alertLevel,
    alertConfig,
    selectedKelurahan,
    nearestVolcano,
    nearestEarthquake,
    latestEarthquake,
    userZone,
    userDistanceKm,
    isInDangerZone,
    dataUpdatedAt,
  ]);

  // Sapaan proaktif: bila status siaga tinggi / pengguna di zona bahaya,
  // PomPom menyapa dengan pengingat siaga.
  const salam =
    alertLevel >= 3
      ? `Halo! Saya PomPom — status siaga saat ini ${alertConfig.label.toUpperCase()}. Tetap tenang, siapkan tas siaga, dan ikuti arahan petugas/BPBD. Ada yang mau ditanyakan?`
      : isInDangerZone
        ? "Halo! Saya PomPom — posisi Anda terpantau di zona bahaya. Pertimbangkan menjauh ke titik aman dan pantau Pusat Peringatan. Ada yang mau ditanyakan?"
        : "Halo! Saya PomPom, asisten WasspadaApp. Tanyakan apa saja — status siaga, arti level peringatan, atau tips kesiapsiagaan bencana. Untuk peringatan resmi selalu ikuti BMKG & BPBD ya!";

  async function send(text?: string) {
    const t = (text ?? input).trim();
    if ((!t && !lampiran) || busy) return;
    const imgData = lampiran;
    const history = msgs
      .slice(-12)
      .map((m) => ({ role: m.role, text: m.text }));
    const next: ChatMsg[] = [
      ...msgs,
      { role: "user", text: t || "(foto kejadian)", img: imgData ?? undefined },
    ];
    setMsgs(next);
    setInput("");
    setLampiran(null);
    setBusy(true);
    try {
      const res = await fetch("/api/pompom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [
            ...history,
            { role: "user", text: t || "Tolong deskripsikan foto ini." },
          ],
          image: imgData,
          context: buildContext(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      const raw: string =
        data.reply || data.error || "PomPom sedang sibuk, coba lagi sebentar ya.";
      const { clean, actions } = data.ok
        ? parseActions(raw)
        : { clean: raw, actions: [] };
      setMsgs((m) => [
        ...m,
        { role: "model", text: clean, error: !data.ok, actions },
      ]);
      const nav = actions.find((a) => a.type === "nav");
      if (nav) router.push(nav.href);
    } catch {
      setMsgs((m) => [
        ...m,
        {
          role: "model",
          text: "Tidak bisa menghubungi PomPom — periksa koneksi internet.",
          error: true,
        },
      ]);
    } finally {
      setBusy(false);
    }
  }

  // Input suara (Web Speech API) — otomatis kirim setelah selesai bicara.
  function toggleVoice() {
    const Ctor = speechCtor();
    if (!Ctor || busy) return;
    if (listening) {
      recRef.current?.stop();
      return;
    }
    try {
      const rec = new Ctor();
      rec.lang = "id-ID";
      rec.interimResults = false;
      rec.onresult = (e) => {
        const t = Array.from({ length: e.results.length }, (_, i) => e.results[i])
          .map((r) => r[0].transcript)
          .join(" ")
          .trim();
        if (t) send(t);
      };
      rec.onend = () => setListening(false);
      rec.onerror = () => setListening(false);
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      // dukungan mic tidak wajib
    }
  }

  // Lampirkan foto (mis. kondisi kejadian) — dikompres dulu supaya ringan dikirim.
  async function onPickImage(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || !f.type.startsWith("image/")) return;
    try {
      const url = URL.createObjectURL(f);
      const img = document.createElement("img");
      const dataURL = await new Promise<string>((res, rej) => {
        img.onload = () => {
          URL.revokeObjectURL(url);
          const scale = Math.min(1, 1024 / Math.max(img.width, img.height));
          const c = document.createElement("canvas");
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
          res(c.toDataURL("image/jpeg", 0.75));
        };
        img.onerror = rej;
        img.src = url;
      });
      setLampiran(dataURL);
    } catch {
      // gambar gagal dibaca — abaikan
    }
  }

  function salin(text: string, i: number) {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(i);
      setTimeout(() => setCopied((c) => (c === i ? null : c)), 1500);
    });
  }

  return (
    <>
      {/* Tombol mengambang PomPom */}
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="Tanya PomPom"
        className="fixed bottom-24 right-4 z-[60] flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-accent text-white shadow-lg transition active:scale-95 md:bottom-6 md:right-6"
      >
        {open ? (
          <X className="h-6 w-6" />
        ) : (
          <Image
            src="/pompom.png"
            alt="PomPom"
            width={48}
            height={48}
            className="h-full w-full rounded-full object-cover"
          />
        )}
      </button>

      {/* Panel chat */}
      {open && (
        <div className="glass-panel fixed bottom-40 right-4 z-[60] flex h-[28rem] max-h-[70dvh] w-[21rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl md:bottom-20 md:right-6">
          <div className="flex items-center gap-2.5 bg-gradient-to-r from-accent to-accent-secondary px-4 py-3 text-white">
            <div className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full bg-white/20">
              <Image
                src="/pompom.png"
                alt=""
                width={32}
                height={32}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold leading-tight">PomPom</p>
              <p className="text-[11px] text-white/80">
                Asisten WasspadaApp — tanya siaga &amp; fitur
              </p>
            </div>
          </div>

          <div
            ref={listRef}
            className="flex-1 space-y-2.5 overflow-y-auto bg-bg-secondary/40 px-3 py-3"
          >
            <div className="max-w-[85%] rounded-2xl rounded-bl-md border border-card-border bg-card px-3 py-2 text-sm text-fg shadow-sm">
              {salam}
            </div>
            {msgs.map((m, i) =>
              m.role === "user" ? (
                <div
                  key={i}
                  className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-gradient-to-br from-accent to-accent-secondary px-3 py-2 text-sm text-white"
                >
                  {m.img && (
                    <Image
                      src={m.img}
                      alt="lampiran"
                      width={256}
                      height={128}
                      unoptimized
                      className="mb-1.5 max-h-32 w-full rounded-lg object-cover"
                    />
                  )}
                  {m.text}
                </div>
              ) : (
                <div
                  key={i}
                  className={`max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-bl-md border px-3 py-2 text-sm shadow-sm ${
                    m.error
                      ? "border-red-500/40 bg-red-500/15 text-red-400"
                      : "border-card-border bg-card text-fg"
                  }`}
                >
                  {m.text}
                  {m.actions?.map((a, j) => (
                    <button
                      key={j}
                      onClick={() => router.push(a.href)}
                      className="mt-1.5 flex w-full items-center gap-1.5 rounded-lg border border-card-border bg-accent/10 px-2.5 py-1.5 text-left text-xs font-semibold text-accent"
                    >
                      → Buka {NAV_LABEL[a.href] || a.href}
                    </button>
                  ))}
                  {!m.error && (
                    <button
                      onClick={() => salin(m.text, i)}
                      className="mt-1.5 block border-none text-[10px] text-fg-muted shadow-none hover:text-accent"
                    >
                      {copied === i ? "Disalin ✓" : "Salin"}
                    </button>
                  )}
                </div>
              )
            )}
            {busy && (
              <div className="flex w-14 items-center justify-center gap-1 rounded-2xl rounded-bl-md border border-card-border bg-card px-3 py-2.5 shadow-sm">
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:0ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:150ms]" />
                <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:300ms]" />
              </div>
            )}
            {!msgs.length && !busy && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {CHIPS.map((c) => (
                  <button
                    key={c}
                    onClick={() => send(c)}
                    className="rounded-full border border-card-border bg-accent/10 px-3 py-1.5 text-xs text-accent"
                  >
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="border-t border-card-border bg-card px-3 py-2.5"
          >
            {lampiran && (
              <div className="mb-2 flex items-center gap-2">
                <Image
                  src={lampiran}
                  alt="lampiran"
                  width={40}
                  height={40}
                  unoptimized
                  className="h-10 w-10 rounded-lg border border-card-border object-cover"
                />
                <span className="flex-1 text-[11px] text-fg-muted">
                  Foto siap dikirim
                </span>
                <button
                  type="button"
                  onClick={() => setLampiran(null)}
                  className="border-none text-xs text-fg-muted shadow-none hover:text-red-400"
                  aria-label="Hapus lampiran"
                >
                  ✕
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Tulis pertanyaan..."
                className="min-w-0 flex-1 rounded-full border border-card-border bg-bg-secondary px-3.5 py-2 text-sm text-fg focus:outline-none"
              />
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                onChange={onPickImage}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label="Lampirkan foto"
                title="Kirim foto kejadian"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-card-border text-fg-muted transition"
              >
                <Paperclip className="h-4 w-4" />
              </button>
              {canVoice && (
                <button
                  type="button"
                  onClick={toggleVoice}
                  aria-label="Bicara"
                  title={listening ? "Mendengarkan..." : "Bicara ke PomPom"}
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition ${
                    listening
                      ? "animate-pulse bg-red-500 text-white"
                      : "border border-card-border text-fg-muted"
                  }`}
                >
                  <Mic className="h-4 w-4" />
                </button>
              )}
              <button
                type="submit"
                disabled={busy || (!input.trim() && !lampiran)}
                aria-label="Kirim"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-accent text-white transition disabled:opacity-40"
              >
                <SendHorizontal className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      )}
    </>
  );
}
