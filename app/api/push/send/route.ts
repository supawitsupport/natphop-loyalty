import { NextResponse } from "next/server";
import * as webpush from "web-push";
import { createClient } from "@supabase/supabase-js";

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT || "mailto:supawit.support@gmail.com",
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.NEXT_PUBLIC_VAPID_PRIVATE_KEY!
);

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

export async function POST(req: Request) {
  try {
    const { title, body, url } = await req.json();

    const { data: subscriptions, error } = await supabase
      .from("push_subscriptions")
      .select("*");

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    if (!subscriptions || subscriptions.length === 0) {
      return NextResponse.json({ success: true, sent: 0, total: 0 });
    }

    const payload = JSON.stringify({
      title: title || "นัดพบชาบูเสียบไม้",
      body: body || "มีการเคลื่อนไหวใหม่ในระบบ",
      url: url || "/admin",
    });

    const options = {
      TTL: 60 * 60 * 24, // เก็บข้อความไว้ในเซิร์ฟเวอร์ FCM 24 ชม. กรณีเครื่องปิดเน็ต
      urgency: "high" as const, // บังคับให้ส่งทันทีแม้ปิดหน้าจอหรือปิดแอป
    };

    const expiredIds: string[] = [];
    const errors: string[] = [];

    const results = await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: {
                p256dh: sub.p256dh,
                auth: sub.auth,
              },
            },
            payload,
            options
          );
          return true;
        } catch (err: any) {
          const statusCode = err?.statusCode;
          // หากเครื่องนั้นถอนการติดตั้งหรือหมดอายุ (404/410) ให้เตรียมลบทิ้งจากฐานข้อมูล
          if (statusCode === 404 || statusCode === 410) {
            expiredIds.push(sub.id);
          }
          const msg = `[${sub.user_email}] status=${statusCode} ${err?.body || err?.message}`;
          console.error("Web Push Error:", msg);
          errors.push(msg);
          throw err;
        }
      })
    );

    // ลบ subscription ที่หมดอายุออกจาก Supabase อัตโนมัติ
    if (expiredIds.length > 0) {
      await supabase.from("push_subscriptions").delete().in("id", expiredIds);
    }

    return NextResponse.json({
      success: true,
      total: subscriptions.length,
      sent: results.filter((r) => r.status === "fulfilled").length,
      failed: results.filter((r) => r.status === "rejected").length,
      cleaned: expiredIds.length,
      errors, // ช่วยให้เราเห็นสาเหตุทันทีถ้ายังส่งไม่เข้า
    });
  } catch (err: any) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}