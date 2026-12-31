"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const HIDE_KEY = "hide_customer_install_prompt";

type Mode = "prompt" | "ios" | "inapp" | "android-other" | null;

export default function CustomerInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [mode, setMode] = useState<Mode>(null);

  useEffect(() => {
    // ถ้าลูกค้าเคยกดปิดไปแล้ว หรือกำลังเปิดใช้งานในโหมดแอปอยู่แล้ว ไม่ต้องแสดงซ้ำ
    if (typeof window === "undefined") return;
    if (localStorage.getItem(HIDE_KEY) === "true") return;

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    if (isStandalone) return;

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice = /iphone|ipad|ipod/.test(ua);
    const isAndroid = /android/.test(ua);
    const isInApp = /line|fbav|fban|instagram|messenger|tiktok/.test(ua);

    // 1. เปิดผ่านลิงก์ใน LINE / Facebook / Instagram
    if (isInApp) {
      setMode("inapp");
      return;
    }

    // 2. เช็กว่าเป็น iPhone / iPad หรือไม่
    if (iosDevice) {
      setMode("ios");
      return;
    }

    // 3. ดักจับอีเวนต์ติดตั้งของ Android / Chrome
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setMode("prompt");
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);

    // 4. Android ที่ไม่ได้ใช้ Chrome เป็นหลัก (รอ 2.5 วิ ถ้าไม่เด้งอัตโนมัติให้สอนกดเอง)
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    if (isAndroid) {
      fallbackTimer = setTimeout(() => {
        setMode((prev) => (prev === null ? "android-other" : prev));
      }, 2500);
    }

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
      if (fallbackTimer) clearTimeout(fallbackTimer);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setMode(null);
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    setMode(null);
    localStorage.setItem(HIDE_KEY, "true");
  };

  if (!mode) return null;

  return (
    <div className="fixed bottom-4 left-3 right-3 z-50 max-w-md mx-auto">
      <div className="bg-white border-2 border-orange-400 rounded-2xl shadow-2xl p-4 flex flex-col gap-3">
        <div className="flex items-start gap-3">
          <img
            src="/icon.png"
            alt="นัดพบชาบูเสียบไม้"
            className="w-12 h-12 rounded-xl shrink-0 border border-orange-100"
          />
          <div className="min-w-0 flex-1">
            <h3 className="text-sm font-bold text-gray-800">
              ติดตั้งแอป นัดพบชาบูเสียบไม้
            </h3>
            <p className="text-xs text-gray-600 mt-0.5 leading-relaxed">
              {mode === "ios" &&
                "กดปุ่มแชร์ (Share) ด้านล่าง แล้วเลือก 'เพิ่มไปยังหน้าจอโฮม' เพื่อเข้าเช็กแต้มง่ายๆ"}
              {mode === "inapp" &&
                "กดปุ่ม ⋮ หรือ ⋯ แล้วเลือก 'เปิดด้วยเบราว์เซอร์เริ่มต้น / Chrome / Safari' เพื่อติดตั้งแอปลงหน้าจอโฮม"}
              {mode === "android-other" &&
                "กดปุ่มเมนู ⋮ หรือ ≡ ของเบราว์เซอร์ แล้วเลือก 'เพิ่มไปยังหน้าจอหลัก' หรือ 'ติดตั้งแอป' เพื่อเข้าเช็กแต้มง่ายๆ"}
              {mode === "prompt" &&
                "เพิ่มไว้หน้าจอมือถือ เพื่อเช็กแต้มและแลกของรางวัลได้สะดวกรวดเร็วขึ้น"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {mode === "prompt" && deferredPrompt && (
            <button
              onClick={handleInstall}
              className="flex-1 bg-orange-500 hover:bg-orange-600 active:bg-orange-700 text-white text-xs font-bold py-2.5 px-4 rounded-xl cursor-pointer transition"
            >
              📲 ติดตั้งแอปเลย
            </button>
          )}
          <button
            onClick={handleDismiss}
            className={`${
              mode === "prompt" && deferredPrompt ? "px-4" : "flex-1"
            } bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs font-semibold py-2.5 rounded-xl cursor-pointer transition`}
          >
            ค่อยก่อน
          </button>
        </div>
      </div>
    </div>
  );
}