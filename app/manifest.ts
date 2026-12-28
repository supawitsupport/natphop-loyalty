import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ร้าน : นัดพบชาบูเสียบไม้ By ครูเต๊าะ",
    short_name: "หลังร้าน:นัดพบชาบู",
    description: "ระบบสะสมแต้มและจัดการหลังร้าน นัดพบชาบูเสียบไม้ By ครูเต๊าะ",
    start_url: "/admin",
    display: "standalone",
    background_color: "#FFF7ED",
    theme_color: "#F97316",
    icons: [
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}