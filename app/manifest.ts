import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ร้าน : นัดพบชาบูเสียบไม้ By ครูเต๊าะ",
    short_name: "นัดพบชาบู",
    description: "บัตรสะสมแต้ม ร้าน : นัดพบชาบูเสียบไม้ By ครูเต๊าะ",
    start_url: "/", // <-- เปลี่ยนกลับเป็นหน้าลูกค้า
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