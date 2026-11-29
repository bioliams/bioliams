import type { Metadata, Viewport } from "next";
import { deploymentAccentCss } from "@/lib/deployment";
import { Geist, Geist_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";
import { PwaProvider } from "@/components/pwa";
import { ThemeProvider } from "next-themes";
import { getLocale } from "@/i18n/server";
import { getMessages } from "@/i18n/messages";
import { dirOf } from "@/i18n/config";
import { I18nProvider } from "@/i18n/client";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Only record IDs and codes use the mono face; fetch it when a page shows one
// rather than preloading it on every page.
const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  preload: false,
});

// Persian script; Latin text inside Persian pages (IDs, units) still falls
// back to Geist through the font stack.
// Shipped with the app (src/app/fonts), not fetched from Google at build
// time: servers in Iran can't reach Google Fonts, and then the build quietly
// fell back to whatever font each device had.
const vazirmatn = localFont({
  src: "./fonts/Vazirmatn-arabic.woff2",
  variable: "--font-vazirmatn",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "BioLIMS",
  description: "Open-source lab information management",
  appleWebApp: { capable: true, title: "BioLIMS", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: "#0c66e4",
  // The scanner and the freezer grid both suffer if a stray double-tap zooms
  // the page, but pinch-zoom stays available for anyone who needs it.
  initialScale: 1,
  width: "device-width",
  viewportFit: "cover",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  const accent = deploymentAccentCss();
  return (
    <html
      lang={locale}
      dir={dirOf(locale)}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} ${vazirmatn.variable} h-full antialiased`}
    >
      {accent && (
        <head>
          {/* The deployment's own colour, when it has one (DEPLOYMENT_ACCENT). */}
          <style>{accent}</style>
        </head>
      )}
      <body className="min-h-full flex flex-col">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
          <I18nProvider locale={locale} messages={getMessages(locale)}>
            <PwaProvider />
            {children}
            <Toaster richColors position={dirOf(locale) === "rtl" ? "bottom-left" : "bottom-right"} />
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
