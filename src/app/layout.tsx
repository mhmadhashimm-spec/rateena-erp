import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { getLang } from "@/lib/server-i18n";
import { AppProvider } from "@/components/i18n";
import localFont from "next/font/local";
import { isProductionMode } from "@/lib/production";

/* IBM Plex Sans Arabic via next/font: self-hosted woff2, preloaded in <head>
   so the first paint already uses the correct Arabic font (no FOUT swap). */
const ibmArabic = localFont({
  src: [
    { path: "./fonts/arabic-regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/arabic-medium.woff2", weight: "500", style: "normal" },
    { path: "./fonts/arabic-semibold.woff2", weight: "600", style: "normal" },
    { path: "./fonts/arabic-bold.woff2", weight: "700", style: "normal" },
  ],
  variable: "--font-ibm",
  display: "swap",
  preload: true,
});

export const metadata: Metadata = {
  title: "Rateena ERP — Rateena For Solar Solution",
  description: "Enterprise resource planning for Rateena For Solar Solution — نظام إدارة شركات الطاقة الشمسية",
  icons: { icon: "/brand/rateena-logo.png", shortcut: "/brand/rateena-logo.png", apple: "/brand/rateena-logo.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#060e1c" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} dir={lang === "ar" ? "rtl" : "ltr"} className={ibmArabic.variable} suppressHydrationWarning>
      <body>
        <script dangerouslySetInnerHTML={{ __html: `${isProductionMode() ? "window.__RATEENA_PROD__=true;" : ""}try{var __t=localStorage.getItem("rateena-theme");if(__t==="dark"||__t==="light")document.documentElement.dataset.theme=__t;}catch(e){}try{var __m=document.cookie.match(/(?:^|; )lang=(ar|en)/);if(!__m){var __v=localStorage.getItem("rateena-lang");if(__v==="ar"||__v==="en"){document.documentElement.lang=__v;document.documentElement.dir=__v==="ar"?"rtl":"ltr";}}}catch(e){}` }} />
        <AppProvider lang={lang} user={null} currency="" company="">{children}</AppProvider>
      </body>
    </html>
  );
}
