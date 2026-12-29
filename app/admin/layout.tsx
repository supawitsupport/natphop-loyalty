import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "ระบบหลังร้าน: นัดพบชาบูเสียบไม้ By ครูเต๊าะ",
  description: "ระบบหลังร้านสำหรับเจ้าของร้านและพนักงาน",
  manifest: "/admin-manifest.json",
  icons: {
    icon: "/icon.png?v=4",
    shortcut: "/icon.png?v=4",
    apple: "/icon.png?v=4",
  },
  appleWebApp: {
    capable: true,
    title: "หลังร้านชาบู",
    statusBarStyle: "default",
  },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}