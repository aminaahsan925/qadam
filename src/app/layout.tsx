import type { Metadata, Viewport } from "next";
import "./globals.css";
import RegisterSW from "./RegisterSW";
import Motion from "./Motion";
import TalkingMascot from "./TalkingMascot";
import { Inter, Fraunces, Noto_Nastaliq_Urdu } from "next/font/google";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });
const fraunces = Fraunces({ subsets: ["latin"], display: "swap", variable: "--font-fraunces", weight: "variable", axes: ["SOFT", "opsz"] });
const nastaliq = Noto_Nastaliq_Urdu({ subsets: ["arabic"], display: "swap", variable: "--font-urdu", weight: ["400", "700"], preload: false });

export const metadata: Metadata = {
  title: "Qadam · Your scholarship agent for Pakistan",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "Qadam", statusBarStyle: "default" },
  icons: { icon: "/icon-192.png", apple: "/apple-touch-icon.png" },
  description: "Qadam sweeps live scholarship and fellowship feeds every day, matches them to a Pakistani student's profile with transparent rules, and gives a dated plan for each application, which the student writes and submits themselves.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#f7f8fb" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${fraunces.variable} ${nastaliq.variable}`}>
      <head>
        <style>{`
          :root {
            --sans: ${inter.style.fontFamily}, ui-sans-serif, system-ui, sans-serif;
            --serif: ${fraunces.style.fontFamily}, ui-serif, Georgia, serif;
            --urdu: ${nastaliq.style.fontFamily}, "Jameel Noori Nastaleeq", "Noto Naskh Arabic", serif;
          }
        `}</style>
      </head>
      <body>
        <Motion>{children}</Motion>
        <RegisterSW />
        <TalkingMascot />
      </body>
    </html>
  );
}
