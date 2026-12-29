"use client";

import { useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const HIDE_KEY = "hide_customer_install_prompt";

export default function CustomerInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    // ถ้าลูกค้าเคยกดปิดไปแล้ว หรือกำลังเปิดใช้งานในโหมดแอปอยู่แล้ว ไม่ต้องแสดงซ้ำ
    if (typeof window === "undefined") return;
    if (localStorage.getItem(HIDE_KEY) === "true") return;

    const isStandalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone ===
        true;
    if (isStandalone) return;

    // เช็กว่าเป็น iPhone / iPad หรือไม่
    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice = /iphone|ipad|ipod/.test(ua);
    if (iosDevice) {
      setIsIOS(true);
      setShowBanner(true);
      return;
    }

    // ดักจับอีเวนต์ติดตั้งของ Android / Chrome
    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setShowBanner(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstall);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === "accepted") {
      setShowBanner(false);
    }
    setDeferredPrompt(null);
  };

  const handleDismiss = () => {
    setShowBanner(false);
    localStorage.setItem(HIDE_KEY, "true");
  };

  if (!showBanner) return null;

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
              {isIOS
                ? "กดปุ่มแชร์ (Share) ด้านล่าง แล้วเลือก 'เพิ่มไปยังหน้าจอโฮม' เพื่อเข้าเช็กแต้มง่ายๆ"
                : "เพิ่มไว้หน้าจอมือถือ เพื่อเช็กแต้มและแลกของรางวัลได้สะดวกรวดเร็วขึ้น"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!isIOS && deferredPrompt && (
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
              !isIOS && deferredPrompt ? "px-4" : "flex-1"
            } bg-gray-100 hover:bg-gray-200 text-gray-600 text-xs font-semibold py-2.5 rounded-xl cursor-pointer transition`}
          >
            ไว้ทีหลัง
          </button>
        </div>
      </div>
    </div>
  );
}