import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import Providers from "@/components/Providers";
import RegistrarServiceWorker from "@/components/RegistrarServiceWorker";
import TooltipTactil from "@/components/TooltipTactil";
import TablasMoviles from "@/components/TablasMoviles";

// Inter solo para el "Status Ejecutivo" por proyecto (ver components/StatusReport.tsx
// y lib/reportTheme.ts) — se expone como variable CSS, NO cambia la fuente global
// de la app ("Segoe UI", ver globals.css).
const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: "PMO Dashboard",
  description: "Suite de dashboards PMO · Monday.com",
  // Nombre al instalarla como app (PWA / APK). El manifest vive en app/manifest.ts y el ícono de iOS en app/apple-icon.png.
  applicationName: "PMO Control Tower",
  appleWebApp: { capable: true, title: "PMO CT", statusBarStyle: "black" },
};

// Teléfono: color de la barra de estado = fondo del tema oscuro. (Sin viewportFit "cover" a propósito: la app aún no
// respeta las zonas de la muesca con env(safe-area-inset-*); eso va con la adaptación móvil del diseño.)
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f1117",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" data-theme="dark" className={`h-full ${inter.variable}`}>
      <body className="min-h-full">
        <Providers>{children}</Providers>
        <RegistrarServiceWorker />
        <TooltipTactil />
        <TablasMoviles />
      </body>
    </html>
  );
}
