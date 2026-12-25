import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { MusicProvider } from "@/context/MusicContext";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
});

export const metadata: Metadata = {
  title: "Infinity Stream — Music that feels",
  description:
    "Ad-free music streaming PWA with self-healing YouTube extraction, Infinite Mix, Time Machine, Music Galaxy, EQ & offline playback.",
  manifest: "/manifest.json",
  icons: {
    icon: "/icons/icon-192.png",
    apple: "/icons/icon-512.png",
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Infinity Stream",
  },
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body className={`${sans.className} min-h-dvh antialiased`}>
        <MusicProvider>{children}</MusicProvider>
      </body>
    </html>
  );
}
