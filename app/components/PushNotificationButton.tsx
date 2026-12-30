"use client";

import { useState, useEffect } from "react";

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export default function PushNotificationButton({ userEmail }: { userEmail?: string }) {
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [supported, setSupported] = useState(true);

  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setSupported(false);
      return;
    }

    const checkSubscription = async () => {
      try {
        // ลงทะเบียนหรือดึง Service Worker ที่มีอยู่ทันที ไม่รอ .ready แบบเปล่าๆ
        const registration =
          (await navigator.serviceWorker.getRegistration("/sw.js")) ||
          (await navigator.serviceWorker.register("/sw.js"));

        const sub = await registration.pushManager.getSubscription();
        if (sub && Notification.permission === "granted") {
          setIsSubscribed(true);
        } else {
          setIsSubscribed(false);
        }
      } catch (err) {
        console.error("Error checking push subscription:", err);
      }
    };

    checkSubscription();
  }, []);

  const handleSubscribe = async () => {
    setLoading(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        alert("กรุณากดอนุญาต (Allow) การแจ้งเตือนในเบราว์เซอร์ก่อนนะครับ");
        setLoading(false);
        return;
      }

      const registration = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;

      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(
          process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!
        ),
      });

      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription, userEmail: userEmail || "admin" }),
      });

      if (res.ok) {
        setIsSubscribed(true);
        alert("เปิดรับแจ้งเตือนบนเครื่องนี้เรียบร้อยแล้ว!");
      } else {
        alert("เกิดข้อผิดพลาดในการบันทึกข้อมูล");
      }
    } catch (err) {
      console.error(err);
      alert("ไม่สามารถเปิดรับแจ้งเตือนได้ กรุณาลองใหม่อีกครั้ง");
    } finally {
      setLoading(false);
    }
  };

  if (!supported) return null;

  return (
    <button
      onClick={handleSubscribe}
      disabled={loading || isSubscribed}
      className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${
        isSubscribed
          ? "bg-green-100 text-green-700 border border-green-300 cursor-default"
          : "bg-orange-500 text-white hover:bg-orange-600"
      }`}
    >
      {loading
        ? "กำลังเปิด..."
        : isSubscribed
        ? "🔔 เปิดแจ้งเตือนแล้ว"
        : "🔕 เปิดรับแจ้งเตือน"}
    </button>
  );
}