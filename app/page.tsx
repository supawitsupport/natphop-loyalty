"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

// จัดรูปแบบเบอร์โทรเป็น 081-234-5678 (ถ้าเป็นอีเมลจะแสดงตามเดิม)
function formatContact(contact: string) {
  const digits = contact.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return contact;
}

export default function HomePage() {
  const [nickname, setNickname] = useState("");
  const [contact, setContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    nickname: string;
    contact: string;
    points: number;
    limitReached?: boolean;
    limitCount?: number;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setResult(null);

    const cleanNickname = nickname.trim();
    const rawContact = contact.trim();

    if (!cleanNickname || !rawContact) {
      setError("กรุณากรอกชื่อเล่นและเบอร์มือถือหรืออีเมลให้ครบถ้วน");
      return;
    }

    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawContact);
    const digitsOnly = rawContact.replace(/\D/g, "");
    const isPhone = digitsOnly.length === 10 && digitsOnly.startsWith("0");

    if (!isEmail && !isPhone) {
      setError(
        "กรุณากรอกเบอร์มือถือให้ครบ 10 หลัก (ขึ้นต้นด้วย 0) หรืออีเมลให้ถูกต้อง"
      );
      return;
    }

    const normalizedContact = isEmail ? rawContact.toLowerCase() : digitsOnly;
    setLoading(true);

    try {
      // 1. ดึงค่าจำกัดการสแกนต่อวันจากหลังบ้าน (ตาราง settings)
      let dailyLimit = 1;
      const { data: settingData } = await supabase
        .from("settings")
        .select("value")
        .eq("key", "daily_scan_limit")
        .maybeSingle();

      if (settingData && settingData.value !== undefined) {
        const parsed = parseInt(String(settingData.value), 10);
        if (!isNaN(parsed)) {
          dailyLimit = parsed; // 0 = ไม่จำกัด
        }
      }

      // 2. ค้นหาสมาชิกเดิมจากเบอร์หรืออีเมล
      const { data: existingMember, error: fetchError } = await supabase
        .from("members")
        .select("*")
        .eq("contact", normalizedContact)
        .maybeSingle();

      if (fetchError) throw fetchError;

      // 3. กรณีเป็นสมาชิกเดิม: บล็อกทันทีถ้าชื่อไม่ตรง!
      if (existingMember) {
        const existingName = (existingMember.nickname || "").trim().toLowerCase();
        const inputName = cleanNickname.toLowerCase();

        if (existingName !== inputName) {
          setError(
            "เบอร์นี้ลงทะเบียนไว้แล้วในชื่ออื่น กรุณาตรวจสอบชื่อเล่นและเบอร์โทรให้ตรงกับที่เคยลงทะเบียนไว้ครับ"
          );
          setLoading(false);
          return;
        }

        // เช็กโควตาการสแกนวันนี้
        if (dailyLimit > 0) {
          const startOfDay = new Date();
          startOfDay.setHours(0, 0, 0, 0);

          const { count } = await supabase
            .from("point_logs")
            .select("*", { count: "exact", head: true })
            .eq("member_id", existingMember.id)
            .eq("note", "ลูกค้าสแกนสะสมแต้ม (+1)")
            .gte("created_at", startOfDay.toISOString());

          if ((count ?? 0) >= dailyLimit) {
            setResult({
              nickname: existingMember.nickname,
              contact: existingMember.contact,
              points: existingMember.points,
              limitReached: true,
              limitCount: dailyLimit,
            });
            setLoading(false);
            return;
          }
        }

        // อัปเดตเฉพาะแต้มและเวลา (ไม่แก้ nickname เดิมเด็ดขาด)
        const newPoints = (existingMember.points || 0) + 1;
        const { error: updateError } = await supabase
          .from("members")
          .update({
            points: newPoints,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existingMember.id);

        if (updateError) throw updateError;

        await supabase.from("point_logs").insert({
          member_id: existingMember.id,
          change_amount: 1,
          note: "ลูกค้าสแกนสะสมแต้ม (+1)",
        });

        setResult({
          nickname: existingMember.nickname,
          contact: existingMember.contact,
          points: newPoints,
        });
      } else {
        // 4. กรณีสมาชิกใหม่: บันทึกข้อมูล + ให้ 1 แต้มแรก
        const { data: newMember, error: insertError } = await supabase
          .from("members")
          .insert({
            nickname: cleanNickname,
            contact: normalizedContact,
            points: 1,
          })
          .select()
          .single();

        if (insertError) throw insertError;

        await supabase.from("point_logs").insert({
          member_id: newMember.id,
          change_amount: 1,
          note: "ลูกค้าสแกนสะสมแต้ม (+1)",
        });

        setResult({
          nickname: newMember.nickname,
          contact: newMember.contact,
          points: 1,
        });
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "ไม่สามารถบันทึกข้อมูลได้";
      setError(`เกิดข้อผิดพลาด: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border-t-4 border-orange-500 p-7 sm:p-8">
        <div className="text-center mb-6">
          <div className="text-5xl mb-2">🍢</div>
          <h1 className="text-2xl font-bold text-gray-800">
            ร้าน : นัดพบชาบูเสียบไม้
          </h1>
          <p className="text-sm font-medium text-orange-600 mt-0.5">
            By ครูเต๊าะ • บัตรสะสมแต้ม
          </p>
        </div>

        {result ? (
          <div className="text-center space-y-5">
            <div
              className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center text-3xl ${
                result.limitReached
                  ? "bg-amber-100 text-amber-600"
                  : "bg-green-100 text-green-600"
              }`}
            >
              {result.limitReached ? "⏳" : "✓"}
            </div>

            <div>
              <h2 className="text-xl font-bold text-gray-800">
                {result.limitReached
                  ? "วันนี้คุณรับแต้มครบแล้วครับ"
                  : "บันทึกสำเร็จ!"}
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                ขอบคุณครับ คุณ{result.nickname} ({formatContact(result.contact)})
              </p>
              {result.limitReached && (
                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 mt-3">
                  จำกัดการสแกนรับแต้ม {result.limitCount} ครั้งต่อวัน
                  <br />
                  แวะมาสะสมแต้มเพิ่มได้ใหม่ในวันพรุ่งนี้นะครับ
                </p>
              )}
            </div>

            <div className="bg-orange-50 border border-orange-100 rounded-2xl p-5">
              <p className="text-sm text-gray-600">แต้มสะสมปัจจุบันของคุณ</p>
              <p className="text-4xl font-bold text-orange-600 mt-1">
                {result.points}{" "}
                <span className="text-base font-medium text-gray-600">แต้ม</span>
              </p>

              <div className="w-full bg-orange-200 rounded-full h-2.5 mt-4 overflow-hidden">
                <div
                  className="bg-orange-500 h-2.5 rounded-full transition-all"
                  style={{
                    width: `${Math.min(100, (result.points / 10) * 100)}%`,
                  }}
                />
              </div>

              <p className="text-xs text-gray-600 mt-3">
                {result.points >= 10
                  ? "🎉 ยินดีด้วย! แต้มของคุณครบ 10 แต้มแล้ว แจ้งหน้าร้านเพื่อแลกฟรีได้เลย"
                  : `สะสมอีก ${10 - result.points} แต้ม รับสิทธิ์แลกฟรี!`}
              </p>
            </div>

            <button
              onClick={() => {
                setResult(null);
                setNickname("");
                setContact("");
              }}
              className="text-sm text-gray-500 hover:text-gray-700 underline cursor-pointer"
            >
              กลับหน้าฟอร์ม
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                ชื่อเล่น <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="เช่น นัน, บิว, ก้อง"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                เบอร์มือถือ (10 หลัก) หรือ อีเมล{" "}
                <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="เช่น 081-234-5678"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
              />
              <p className="text-xs text-gray-400 mt-1">
                กรอกมีขีดหรือไม่มีขีดก็ได้ ระบบจะจัดรูปแบบให้อัตโนมัติ
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold py-3.5 rounded-xl shadow-md transition disabled:opacity-60 cursor-pointer"
            >
              {loading ? "กำลังบันทึก..." : "บันทึก & รับแต้มสะสม"}
            </button>

            {error && (
              <p className="text-red-500 text-sm text-center">{error}</p>
            )}
          </form>
        )}
      </div>
    </main>
  );
}