import Image from "next/image";
import { LocationPicker } from "@/components/location-picker";
import { ThemeSwitcher } from "@/components/theme-switcher";

export function Header() {
  return (
    <header className="sticky top-0 z-40 glass-panel theme-transition">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-3 sm:px-6 lg:px-8">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-accent/10 glow-ring">
            <Image
              src="/images/logo.png"
              alt="WasspadaApp"
              width={36}
              height={36}
              className="h-full w-full object-cover"
            />
          </div>
          <div className="flex min-w-0 flex-col">
            <h1 className="truncate text-base font-bold leading-tight text-fg glow-text sm:text-lg">
              WasspadaApp
            </h1>
            <span className="hidden text-[10px] uppercase tracking-wider text-fg-muted min-[420px]:block">
              Pemantau Bencana Sekitarmu
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          <LocationPicker />
          <ThemeSwitcher />
        </div>
      </div>
    </header>
  );
}
