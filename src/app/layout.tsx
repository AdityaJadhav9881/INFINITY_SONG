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
    // `black-translucent` lets the page render *under* the iOS status bar/notch,
    // which hides the top of every screen once installed. `black` keeps the
    // status bar opaque and lays content out below it.
    statusBarStyle: "black",
    title: "Infinity Stream",
  },
};

export const viewport: Viewport = {
  themeColor: "#09090b",
  width: "device-width",
  initialScale: 1,
  // `viewport-fit=cover` is required for env(safe-area-inset-*) to resolve on
  // iOS, which is what keeps the installed-PWA chrome off the home indicator.
  viewportFit: "cover",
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
