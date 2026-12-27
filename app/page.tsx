"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";

export default function Home() {
  const [nickname, setNickname] = useState("");
  const [contact, setContact] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [successData, setSuccessData] = useState<{
    nickname: string;
    contact: string;
    points: number;
  } | null>(null);

  // ฟังก์ชันตรวจสอบและทำความสะอาดเบอร์โทร / อีเมล
  const validateAndNormalizeContact = (input: string) => {
    const trimmed = input.trim();

    // กรณีเป็นอีเมล
    if (trimmed.includes("@")) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(trimmed)) {
        return {
          valid: false,
          normalized: "",
          error: "รูปแบบอีเมลไม่ถูกต้อง (ตัวอย่าง: example@gmail.com)",
        };
      }
      return { valid: true, normalized: trimmed.toLowerCase(), error: "" };
    }

    // กรณีเป็นเบอร์โทรศัพท์ (ตัดขีดและช่องว่างออกก่อนเช็ก)
    const digitsOnly = trimmed.replace(/[-\s]/g, "");
    const phoneRegex = /^0[0-9]{9}$/;

    if (!phoneRegex.test(digitsOnly)) {
      return {
        valid: false,
        normalized: "",
        error: "กรุณากรอกเบอร์มือถือให้ครบ 10 หลัก (ขึ้นต้นด้วย 0 เช่น 0812345678) หรืออีเมลที่ถูกต้อง",
      };
    }

    return { valid: true, normalized: digitsOnly, error: "" };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    const cleanNickname = nickname.trim();
    if (!cleanNickname) {
      setErrorMsg("กรุณากรอกชื่อเล่นของคุณ");
      return;
    }

    const contactCheck = validateAndNormalizeContact(contact);
    if (!contactCheck.valid) {
      setErrorMsg(contactCheck.error);
      return;
    }

    const normalizedContact = contactCheck.normalized;
    setLoading(true);

    try {
      // 1. ค้นหาว่ามีสมาชิกเบอร์/อีเมลนี้อยู่แล้วหรือไม่
      const { data: existingMember, error: searchError } = await supabase
        .from("members")
        .select("*")
        .eq("contact", normalizedContact)
        .maybeSingle();

      if (searchError) throw searchError;

      let currentMember = existingMember;

      if (existingMember) {
        // เช็กว่าชื่อเล่นตรงกับที่ลงทะเบียนไว้หรือไม่ (ไม่สนตัวพิมพ์เล็ก-ใหญ่และช่องว่าง)
        if (
          existingMember.nickname.trim().toLowerCase() !==
          cleanNickname.toLowerCase()
        ) {
          setErrorMsg(
            "เบอร์/อีเมลนี้ถูกลงทะเบียนไว้แล้วในชื่อเล่นอื่น กรุณาตรวจสอบข้อมูล หรือแจ้งพนักงานหน้าร้านครับ"
          );
          setLoading(false);
          return;
        }

        // ชื่อเล่นตรงกัน -> บวกแต้มเพิ่ม 1 (ไม่เขียนทับชื่อเล่นเดิม)
        const newPoints = (existingMember.points || 0) + 1;
        const { data: updated, error: updateError } = await supabase
          .from("members")
          .update({
            points: newPoints,
          })
          .eq("id", existingMember.id)
          .select()
          .single();

        if (updateError) throw updateError;
        currentMember = updated;
      } else {
        // ลูกค้าใหม่ -> เพิ่มลงตาราง members พร้อมให้ 1 แต้ม
        const { data: inserted, error: insertError } = await supabase
          .from("members")
          .insert({
            nickname: cleanNickname,
            contact: normalizedContact,
            points: 1,
          })
          .select()
          .single();

        if (insertError) throw insertError;
        currentMember = inserted;
      }

      // 2. บันทึกประวัติลง point_logs เพื่อกระตุ้น Real-time แจ้งเตือนหน้า /admin
      const { error: logError } = await supabase.from("point_logs").insert({
        member_id: currentMember.id,
        change_amount: 1,
        note: existingMember ? "ลูกค้าสแกนสะสมแต้มเพิ่ม" : "สมัครสมาชิกใหม่และรับแต้มแรก",
      });

      if (logError) throw logError;

      setSuccessData({
        nickname: currentMember.nickname,
        contact: currentMember.contact,
        points: currentMember.points,
      });
      setNickname("");
      setContact("");
    } catch (err: any) {
      setErrorMsg(`เกิดข้อผิดพลาด: ${err.message || "ไม่สามารถบันทึกข้อมูลได้"}`);
    } finally {
      setLoading(false);
    }
  };

  // คำนวณหลอดความคืบหน้า (เป้าหมาย 10 แต้ม)
  const targetPoints = 10;
  const currentPoints = successData?.points || 0;
  const progressPercent = Math.min((currentPoints / targetPoints) * 100, 100);
  const pointsLeft = Math.max(targetPoints - currentPoints, 0);

  return (
    <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border-t-4 border-orange-500 p-8 text-center">
        <div className="text-5xl mb-3">🍢</div>
        <h1 className="text-2xl font-bold text-gray-800">
          ร้านนัดพบชาบูเสียบไม้
        </h1>
        <p className="text-orange-600 font-medium text-sm mb-6">
          (By ครูเต๊าะ) • บัตรสะสมแต้ม
        </p>

        {successData ? (
          <div className="space-y-5">
            <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto text-3xl">
              ✓
            </div>
            <div>
              <h2 className="text-xl font-bold text-gray-800">บันทึกสำเร็จ!</h2>
              <p className="text-gray-600 mt-1">
                ขอบคุณครับ คุณ{successData.nickname} ({successData.contact})
              </p>
            </div>

            <div className="bg-orange-50 border border-orange-200 rounded-2xl p-5">
              <p className="text-sm text-gray-600 mb-1">แต้มสะสมปัจจุบันของคุณ</p>
              <p className="text-4xl font-bold text-orange-600">
                {successData.points}{" "}
                <span className="text-lg font-medium text-gray-700">แต้ม</span>
              </p>

              {/* แถบความคืบหน้า */}
              <div className="mt-4">
                <div className="w-full bg-orange-200 rounded-full h-3 overflow-hidden">
                  <div
                    className="bg-orange-500 h-3 rounded-full transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                <p className="text-xs text-gray-600 mt-2">
                  {pointsLeft > 0
                    ? `สะสมอีก ${pointsLeft} แต้ม แลกฟรีชาบู 1 ไม้! (ครบ ${targetPoints} แต้ม)`
                    : "🎉 ยินดีด้วย! แต้มของคุณครบ 10 แต้มแล้ว แจ้งหน้าร้านเพื่อแลกฟรีได้เลย"}
                </p>
              </div>
            </div>

            <button
              onClick={() => setSuccessData(null)}
              className="text-sm text-gray-500 underline hover:text-gray-800"
            >
              กลับหน้าฟอร์ม
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4 text-left">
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
                required
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                เบอร์มือถือ (10 หลัก) หรือ อีเมล <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="เช่น 0812345678"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                required
              />
              <p className="text-xs text-gray-400 mt-1">
                กรอกมีขีดได้ (เช่น 081-234-5678) ระบบจะจัดการให้อัตโนมัติ
              </p>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white font-bold py-3.5 rounded-xl transition shadow-md cursor-pointer"
            >
              {loading ? "กำลังบันทึก..." : "บันทึก & รับแต้มสะสม"}
            </button>

            {errorMsg && (
              <p className="text-red-500 text-sm text-center mt-2">{errorMsg}</p>
            )}
          </form>
        )}
      </div>
    </main>
  );
}