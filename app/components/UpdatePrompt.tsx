"use client";

import { useEffect, useState } from "react";

export default function UpdatePrompt() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }

    const handleControllerChange = () => {
      window.location.reload();
    };

    navigator.serviceWorker.addEventListener(
      "controllerchange",
      handleControllerChange
    );

    // สั่งลงทะเบียน sw.js อัตโนมัติสำหรับทุกเครื่อง
    navigator.serviceWorker
      .register("/sw.js")
      .then((registration) => {
        // ถ้ามีเวอร์ชันใหม่มารออยู่แล้ว
        if (registration.waiting) {
          setWaitingWorker(registration.waiting);
          setShowPrompt(true);
        }

        // คอยดักฟังตอนมีการดาวน์โหลดเวอร์ชันใหม่เสร็จ
        registration.addEventListener("updatefound", () => {
          const newWorker = registration.installing;
          if (!newWorker) return;

          newWorker.addEventListener("statechange", () => {
            if (
              newWorker.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              setWaitingWorker(newWorker);
              setShowPrompt(true);
            }
          });
        });

        // สั่งเช็กเวอร์ชันใหม่ทุกครั้งที่เปิดแอป
        registration.update().catch(() => {});
      })
      .catch(() => {});

    return () => {
      navigator.serviceWorker.removeEventListener(
        "controllerchange",
        handleControllerChange
      );
    };
  }, []);

  const handleUpdate = () => {
    if (waitingWorker) {
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  };

  if (!showPrompt) return null;

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] w-[92%] max-w-md bg-gray-900 text-white px-4 py-3.5 rounded-2xl shadow-2xl flex items-center justify-between gap-3 border border-gray-700">
      <div className="min-w-0">
        <p className="text-sm font-bold leading-tight">
          ✨ มีการอัปเดตระบบใหม่
        </p>
        <p className="text-xs text-gray-300 mt-0.5">
          กดอัปเดตเพื่อใช้งานเวอร์ชันล่าสุด
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => setShowPrompt(false)}
          className="text-xs text-gray-400 hover:text-white px-2 py-1.5 cursor-pointer"
        >
          ไว้ก่อน
        </button>
        <button
          type="button"
          onClick={handleUpdate}
          className="bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold px-3.5 py-2 rounded-xl cursor-pointer transition shadow-sm"
        >
          อัปเดตเลย
        </button>
      </div>
    </div>
  );
}