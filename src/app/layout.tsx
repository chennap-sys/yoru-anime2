import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { ErrorLogger } from "@/components/ErrorLogger";
import Navbar from "@/components/Navbar";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

export const metadata: Metadata = {
  title: "YORU — Plateforme de streaming d'animes",
  description: "Découvrez et regardez les meilleurs animes sur YORU.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Navbar />
        {children}
        <ErrorLogger />
      </body>
    </html>
  );
}
