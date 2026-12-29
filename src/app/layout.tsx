import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import { Nav } from "@/components/Nav";

const sans = Inter({ subsets: ["latin"], variable: "--font-sans", display: "swap" });
const mono = JetBrains_Mono({ subsets: ["latin"], variable: "--font-mono", display: "swap" });

export const metadata: Metadata = {
  title: "KreativeCanvas — Design-to-Production Compiler",
  description:
    "KreativeCanvas compiles real Figma files and Canva designs into typed React and Tailwind components, then ships them to GitHub and Vercel.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${sans.variable} ${mono.variable}`}>
      <body className="min-h-screen bg-white font-sans text-ink antialiased">
        <AuthProvider>
          <Nav />
          <main className="mx-auto w-full max-w-[1600px] px-4 pb-20 pt-6 sm:px-6">{children}</main>
        </AuthProvider>
      </body>
    </html>
  );
}
