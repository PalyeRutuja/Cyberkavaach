import { Suspense } from "react";
import type { Metadata } from "next";
import { Poppins, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import LayoutClient from "./layoutClient";
import Providers from "./providers";

const poppins = Poppins({
  subsets: ["latin"],
  weight: ["300","400","500","600","700"],
  variable: "--font-sans",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
});

export const metadata: Metadata = {
  title: "CyberKavach",
  description: "AI Powered Cyber Security Platform",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={cn(poppins.variable, jetbrainsMono.variable, "font-sans")}
      suppressHydrationWarning
    >
      <body className="antialiased" suppressHydrationWarning>
        <Providers>
          <Suspense fallback={<main className="relative pt-20">{children}</main>}>
            <LayoutClient>{children}</LayoutClient>
          </Suspense>
        </Providers>
      </body>
    </html>
  );
}
