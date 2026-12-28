import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "ร้าน:นัดพบชาบูเสียบไม้ (By ครูเต๊าะ) - สะสมแต้ม",
  description: "ระบบบัตรสะสมแต้มออนไลน์ ร้าน:นัดพบชาบูเสียบไม้ (By ครูเต๊าะ) ครบแต้มแลกฟรีตามเงื่อนไขทางร้าน",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
