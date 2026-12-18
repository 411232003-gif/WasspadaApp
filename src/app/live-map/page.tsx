import MonevMapWrapper from "@/components/monev/monev-map-wrapper";

export const metadata = {
  title: "Peta Monev | WasspadaApp",
};

export default function MonevMapPage() {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-2xl font-bold text-fg">Peta Monev</h2>
        <p className="text-sm text-fg-muted">
          Peta interaktif untuk memantau gunung api, gempa bumi, arah angin,
          zona bahaya, sebaran abu vulkanik, dan jalur evakuasi.
        </p>
      </div>

      <MonevMapWrapper />
    </div>
  );
}
