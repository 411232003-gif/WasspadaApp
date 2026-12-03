import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { ThemeProvider } from "@/lib/theme-provider";
import { AlertProvider } from "@/lib/alert-context";
import { Header } from "@/components/header";
import { Sidebar } from "@/components/sidebar";
import { BottomNav } from "@/components/bottom-nav";
import { ServiceWorkerRegister } from "@/components/service-worker-register";
import { IdleTimeout } from "@/components/idle-timeout";
import { PomPomChat } from "@/components/pompom-chat";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "WasspadaApp | Kelurahan Disaster Monitor",
  description:
    "Aplikasi monitoring bencana kelurahan berbasis data BMKG dan PVMBG dengan visualisasi 3D, peta interaktif, dan peringatan waspada.",
  applicationName: "WasspadaApp",
  manifest: "/manifest.json",
  icons: {
    icon: "/icon-192x192.jpeg",
    apple: "/apple-touch-icon.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "WasspadaApp",
    startupImage: [
      {
        url: "/splash-1290x2796.png",
        media:
          "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash-1179x2556.png",
        media:
          "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash-1170x2532.png",
        media:
          "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash-1125x2436.png",
        media:
          "(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/splash-828x1792.png",
        media:
          "(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 2)",
      },
      {
        url: "/splash-750x1334.png",
        media:
          "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)",
      },
    ],
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#0f172a",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      data-theme="dark"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col theme-transition">
        <ServiceWorkerRegister />
        <ThemeProvider>
          <AlertProvider>
            <IdleTimeout />
            <Header />
            <div className="relative flex flex-1">
              <Sidebar />
              <main className="min-w-0 flex-1 md:pl-14 pb-20 md:pb-0">
                <div className="mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8">
                  {children}
                </div>
              </main>
            </div>
            <BottomNav />
            <PomPomChat />
          </AlertProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
