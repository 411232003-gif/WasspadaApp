import { cachedJsonResponse } from "@/lib/api-cache";

export type NewsSource = "petabencana" | "reliefweb";

interface NewsItem {
  id: string;
  source: NewsSource;
  title: string;
  text: string;
  url: string;
  imageUrl?: string;
  author?: string;
  createdAt: string;
  meta?: string;
}

type SourceStatus = { ok: boolean; count: number; error?: string };

const DISASTER_LABELS: Record<string, string> = {
  flood: "Banjir",
  earthquake: "Gempa",
  haze: "Kabut Asap",
  volcano: "Gunung Api",
  wind: "Angin Kencang",
  fire: "Kebakaran",
  landslide: "Tanah Longsor",
  road: "Kerusakan Jalan",
  structure: "Kerusakan Bangunan",
};

async function fetchPetaBencana(): Promise<NewsItem[]> {
  const res = await fetch(
    "https://api.petabencana.id/reports?timeperiod=86400&format=json",
    { next: { revalidate: 300 } }
  );
  if (!res.ok) throw new Error(`PetaBencana ${res.status}`);
  const data = await res.json();
  const geometries =
    data?.result?.objects?.output?.geometries ??
    data?.result?.features ??
    [];

  const items: NewsItem[] = [];
  for (const g of geometries) {
    const p = g?.properties ?? g;
    if (!p || !p.created_at) continue;
    const type = String(p.disaster_type || "other");
    const label = DISASTER_LABELS[type] || type;
    const city = p.tags?.city ? String(p.tags.city) : "";
    const coords = Array.isArray(g.coordinates) ? g.coordinates : null;
    items.push({
      id: `pb-${p.pkey || p.url || Math.random().toString(36).slice(2)}`,
      source: "petabencana",
      title: `${label}${city ? ` — ${city}` : ""}`,
      text: String(p.text || p.title || `Laporan ${label}`),
      url: p.url
        ? `https://cards.petabencana.id/cards/${p.url}`
        : "https://petabencana.id/map",
      imageUrl: p.image_url || undefined,
      author: p.source ? `via ${p.source}` : undefined,
      createdAt: p.created_at,
      meta: [
        label,
        city,
        coords ? `${coords[1].toFixed(2)}, ${coords[0].toFixed(2)}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    });
  }
  return items.slice(0, 40);
}

interface ReliefWebDoc {
  id: string | number;
  fields?: {
    title?: string;
    url?: string;
    url_alias?: string;
    date?: { created?: string };
    source?: { name?: string }[];
    primary_country?: { name?: string };
  };
}

async function fetchReliefWeb(): Promise<NewsItem[]> {
  const appname = process.env.RELIEFWEB_APPNAME || "wasspada";
  const res = await fetch(
    `https://api.reliefweb.int/v2/reports?appname=${encodeURIComponent(
      appname
    )}&limit=15&preset=latest&profile=list&query[value]=${encodeURIComponent(
      "disaster Indonesia"
    )}`,
    { next: { revalidate: 300 } }
  );
  if (!res.ok) throw new Error(`ReliefWeb ${res.status}`);
  const data = await res.json();
  if (data?.error) throw new Error(data.error.message || "ReliefWeb error");

  return (data.data || []).map((r: ReliefWebDoc) => {
    const f = r.fields || {};
    return {
      id: `rw-${r.id}`,
      source: "reliefweb" as const,
      title: String(f.title || "ReliefWeb Report"),
      text: f.source?.length
        ? `Sumber: ${f.source.map((s) => s.name).join(", ")}`
        : "",
      url: f.url_alias || f.url || "https://reliefweb.int",
      author: f.source?.[0]?.name,
      createdAt: f.date?.created || new Date().toISOString(),
      meta: f.primary_country?.name || undefined,
    };
  });
}

export async function GET(request: Request) {
  const settled = await Promise.allSettled([
    fetchPetaBencana(),
    fetchReliefWeb(),
  ]);

  const names: NewsSource[] = ["petabencana", "reliefweb"];
  const sources: Record<NewsSource, SourceStatus> = {} as Record<
    NewsSource,
    SourceStatus
  >;
  const items: NewsItem[] = [];

  settled.forEach((r, i) => {
    const name = names[i];
    if (r.status === "fulfilled") {
      sources[name] = { ok: true, count: r.value.length };
      items.push(...r.value);
    } else {
      sources[name] = {
        ok: false,
        count: 0,
        error:
          r.reason instanceof Error ? r.reason.message : String(r.reason),
      };
    }
  });

  items.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  const payload = {
    items,
    sources,
    updatedAt: new Date().toISOString(),
  };

  return cachedJsonResponse(request, "news", payload, { items, sources });
}
