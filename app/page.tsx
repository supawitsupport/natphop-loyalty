"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";

interface Reward {
  id: string;
  title: string;
  description?: string | null;
  points_required: number;
  start_date?: string | null;
  end_date?: string | null;
  is_active: boolean;
}

interface RedemptionRecord {
  id: string;
  reward_title: string;
  points_used: number;
  created_at: string;
}

interface RaffleSummary {
  campaignId: string;
  title: string;
  prizeDescription: string;
  minAmount: number;
  totalTickets: number;
  isWinner: boolean;
}

// จัดรูปแบบเบอร์โทรเป็น 081-234-5678 (ถ้าเป็นอีเมลจะแสดงตามเดิม)
function formatContact(contact: string) {
  const digits = contact.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return contact;
}

// ซ่อนเบอร์โทรหรืออีเมลบางส่วนสำหรับหน้าเช็คแต้ม (Privacy)
function maskContact(contact: string) {
  const digits = contact.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) {
    return `${digits.slice(0, 3)}-xxx-${digits.slice(6)}`;
  }
  if (contact.includes("@")) {
    const [name, domain] = contact.split("@");
    const visible = name.length > 2 ? name.slice(0, 2) : name.slice(0, 1);
    return `${visible}***@${domain}`;
  }
  return contact;
}

function formatThaiDateTime(dateStr?: string | null) {
  if (!dateStr) return "-";
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return "-";
  return (
    date.toLocaleString("th-TH", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }) + " น."
  );
}

export default function HomePage() {
  const [activeTab, setActiveTab] = useState<"earn" | "check">("earn");

  const [nickname, setNickname] = useState("");
  const [contact, setContact] = useState("");
  const [checkContact, setCheckContact] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [savedUser, setSavedUser] = useState<{
    nickname: string;
    contact: string;
  } | null>(null);

  const [rewards, setRewards] = useState<Reward[]>([]);
  const [redemptionHistory, setRedemptionHistory] = useState<
    RedemptionRecord[]
  >([]);
  const [raffleSummaries, setRaffleSummaries] = useState<RaffleSummary[]>([]);

  const [result, setResult] = useState<{
    nickname: string;
    contact: string;
    points: number;
    limitReached?: boolean;
    limitCount?: number;
    checkOnly?: boolean;
  } | null>(null);

  // โหลดข้อมูลล่าสุดที่เคยสแกนจากเครื่องลูกค้า + ดึงรายการของรางวัลที่เปิดใช้งาน
  useEffect(() => {
    const raw = localStorage.getItem("natphop_last_member");
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.contact) {
          setSavedUser(parsed);
          setCheckContact(parsed.contact);
        }
      } catch {
        // ข้ามหากข้อมูลเสีย
      }
    }

    const fetchActiveRewards = async () => {
      const today = new Date().toISOString().split("T")[0];
      const { data } = await supabase
        .from("rewards")
        .select("*")
        .eq("is_active", true)
        .order("points_required", { ascending: true });

      if (data) {
        const validRewards = data.filter((r: Reward) => {
          const started = !r.start_date || r.start_date <= today;
          const notExpired = !r.end_date || r.end_date >= today;
          return started && notExpired;
        });
        setRewards(validRewards);
      }
    };

    fetchActiveRewards();
  }, []);

  // ดึงประวัติการแลกของรางวัลของสมาชิกคนนั้น
  const fetchRedemptionHistory = async (memberId: string) => {
    const { data, error: histError } = await supabase
      .from("redemptions")
      .select("id, reward_title, points_used, created_at")
      .eq("member_id", memberId)
      .order("created_at", { ascending: false })
      .limit(20);

    if (!histError && data) {
      setRedemptionHistory(data as RedemptionRecord[]);
    } else {
      setRedemptionHistory([]);
    }
  };

  // ดึงสิทธิ์จับฉลากในรอบที่เปิดอยู่ของสมาชิกคนนั้น
  const fetchRaffleSummaries = async (memberId: string) => {
    const { data: campaigns, error: campErr } = await supabase
      .from("raffle_campaigns")
      .select("id, title, prize_description, min_amount")
      .eq("status", "open")
      .order("created_at", { ascending: false });

    if (campErr || !campaigns || campaigns.length === 0) {
      setRaffleSummaries([]);
      return;
    }

    const campaignIds = campaigns.map((c) => c.id);
    const { data: entries } = await supabase
      .from("raffle_entries")
      .select("campaign_id, ticket_count, is_winner")
      .eq("member_id", memberId)
      .in("campaign_id", campaignIds);

    const summaries: RaffleSummary[] = campaigns.map((camp) => {
      const matched = (entries || []).filter((e) => e.campaign_id === camp.id);
      const totalTickets = matched.reduce(
        (sum, e) => sum + (e.ticket_count || 0),
        0
      );
      const isWinner = matched.some((e) => e.is_winner);
      return {
        campaignId: camp.id,
        title: camp.title,
        prizeDescription: camp.prize_description,
        minAmount: camp.min_amount,
        totalTickets,
        isWinner,
      };
    });

    setRaffleSummaries(summaries);
  };

  // บันทึกข้อมูลลูกค้าลงเครื่องสำหรับกดกลับมาเช็คแต้มได้ทันที
  const saveMemberToDevice = (name: string, normalizedContact: string) => {
    const payload = { nickname: name, contact: normalizedContact };
    localStorage.setItem("natphop_last_member", JSON.stringify(payload));
    setSavedUser(payload);
    setCheckContact(normalizedContact);
  };

  // เช็คแต้มอย่างเดียว (Read-Only ไม่บวกแต้ม ไม่สร้าง log)
  const handleCheckPoints = async (targetContact?: string) => {
    setError("");
    setResult(null);
    setRedemptionHistory([]);
    setRaffleSummaries([]);

    const rawContact = (targetContact ?? checkContact).trim();
    if (!rawContact) {
      setError("กรุณากรอกเบอร์มือถือหรืออีเมลที่เคยลงทะเบียนไว้ครับ");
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
      const { data: existingMember, error: fetchError } = await supabase
        .from("members")
        .select("id, nickname, contact, points")
        .eq("contact", normalizedContact)
        .maybeSingle();

      if (fetchError) throw fetchError;

      if (!existingMember) {
        setError("ไม่พบข้อมูลสมาชิก กรุณาตรวจสอบเบอร์มือถือหรืออีเมลอีกครั้งครับ");
      } else {
        await Promise.all([
          fetchRedemptionHistory(existingMember.id),
          fetchRaffleSummaries(existingMember.id),
        ]);
        setResult({
          nickname: existingMember.nickname,
          contact: existingMember.contact,
          points: existingMember.points || 0,
          checkOnly: true,
        });
      }
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "ไม่สามารถตรวจสอบข้อมูลได้";
      setError(`เกิดข้อผิดพลาด: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setResult(null);
    setRedemptionHistory([]);
    setRaffleSummaries([]);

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
        const existingName = (existingMember.nickname || "")
          .trim()
          .toLowerCase();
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
            saveMemberToDevice(existingMember.nickname, existingMember.contact);
            await Promise.all([
              fetchRedemptionHistory(existingMember.id),
              fetchRaffleSummaries(existingMember.id),
            ]);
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

        saveMemberToDevice(existingMember.nickname, existingMember.contact);
        await Promise.all([
          fetchRedemptionHistory(existingMember.id),
          fetchRaffleSummaries(existingMember.id),
        ]);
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

        saveMemberToDevice(newMember.nickname, newMember.contact);
        setRedemptionHistory([]);
        await fetchRaffleSummaries(newMember.id);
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

  // นับจำนวนของรางวัลที่ลูกค้าแลกได้ในตอนนี้
  const eligibleRewardsCount = result
    ? rewards.filter((r) => result.points >= r.points_required).length
    : 0;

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
                result.checkOnly
                  ? "bg-orange-100 text-orange-600"
                  : result.limitReached
                  ? "bg-amber-100 text-amber-600"
                  : "bg-green-100 text-green-600"
              }`}
            >
              {result.checkOnly ? "🔍" : result.limitReached ? "⏳" : "✓"}
            </div>

            <div>
              <h2 className="text-xl font-bold text-gray-800">
                {result.checkOnly
                  ? "ข้อมูลแต้มสะสมของคุณ"
                  : result.limitReached
                  ? "วันนี้คุณรับแต้มครบแล้วครับ"
                  : "บันทึกสำเร็จ!"}
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                {result.checkOnly ? "สมาชิก " : "ขอบคุณครับ "}
                คุณ{result.nickname} (
                {result.checkOnly
                  ? maskContact(result.contact)
                  : formatContact(result.contact)}
                )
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
              {eligibleRewardsCount > 0 ? (
                <p className="text-xs text-green-700 font-medium mt-2">
                  🎉 คุณมีสิทธิ์แลกของรางวัลได้{" "}
                  <span className="font-bold">{eligibleRewardsCount} รายการ</span>{" "}
                  แจ้งหน้าร้านเพื่อใช้สิทธิ์ได้เลยครับ!
                </p>
              ) : (
                <p className="text-xs text-gray-500 mt-2">
                  สะสมแต้มเพิ่มเพื่อรับของรางวัลสุดคุ้มจากทางร้านนะครับ
                </p>
              )}
            </div>

            {/* สิทธิ์จับฉลากชิงโชคของฉัน */}
            {raffleSummaries.length > 0 && (
              <div className="text-left space-y-2.5 pt-1">
                <h3 className="text-sm font-bold text-purple-800 flex items-center gap-1.5">
                  🎟️ สิทธิ์จับฉลากชิงโชค
                </h3>
                <div className="space-y-2">
                  {raffleSummaries.map((raffle) => (
                    <div
                      key={raffle.campaignId}
                      className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                        raffle.isWinner
                          ? "bg-purple-50 border-purple-300"
                          : raffle.totalTickets > 0
                          ? "bg-amber-50/70 border-amber-200"
                          : "bg-gray-50 border-gray-200"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-800 truncate">
                          {raffle.title}
                        </p>
                        <p className="text-xs text-gray-500 truncate mt-0.5">
                          🎁 {raffle.prizeDescription}
                        </p>
                        <p className="text-[11px] text-purple-700 font-medium mt-1">
                          ทุกๆ {raffle.minAmount} บาท = 1 สิทธิ์
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        {raffle.isWinner ? (
                          <span className="inline-block bg-purple-600 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                            🏆 ผู้โชคดี!
                          </span>
                        ) : raffle.totalTickets > 0 ? (
                          <span className="inline-block bg-purple-600 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                            มี {raffle.totalTickets} สิทธิ์
                          </span>
                        ) : (
                          <span className="inline-block bg-gray-200 text-gray-600 text-xs font-medium px-2.5 py-1 rounded-full">
                            0 สิทธิ์
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* รายการของรางวัลและโปรโมชันที่ลูกค้าแลกได้ */}
            {rewards.length > 0 && (
              <div className="text-left space-y-2.5 pt-1">
                <h3 className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
                  🎁 ของรางวัล & โปรโมชัน
                </h3>
                <div className="space-y-2">
                  {rewards.map((reward) => {
                    const canRedeem = result.points >= reward.points_required;
                    const needMore = reward.points_required - result.points;
                    return (
                      <div
                        key={reward.id}
                        className={`rounded-2xl border p-3.5 flex items-center justify-between gap-3 ${
                          canRedeem
                            ? "bg-green-50 border-green-200"
                            : "bg-gray-50 border-gray-200"
                        }`}
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-gray-800 truncate">
                            {reward.title}
                          </p>
                          {reward.description && (
                            <p className="text-xs text-gray-500 truncate mt-0.5">
                              {reward.description}
                            </p>
                          )}
                          <p className="text-xs font-semibold text-orange-600 mt-1">
                            ใช้ {reward.points_required} แต้ม
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          {canRedeem ? (
                            <span className="inline-block bg-green-600 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                              แลกได้แล้ว!
                            </span>
                          ) : (
                            <span className="inline-block bg-gray-200 text-gray-600 text-xs font-medium px-2.5 py-1 rounded-full">
                              ขาด {needMore} แต้ม
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ประวัติการแลกของรางวัลของฉัน */}
            {redemptionHistory.length > 0 && (
              <div className="text-left space-y-2.5 pt-2 border-t border-gray-100">
                <h3 className="text-sm font-bold text-gray-800 flex items-center gap-1.5">
                  📜 ประวัติการแลกของรางวัล ({redemptionHistory.length})
                </h3>
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {redemptionHistory.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-2xl border border-gray-200 bg-gray-50/80 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-gray-800 truncate">
                          {item.reward_title}
                        </p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          {formatThaiDateTime(item.created_at)}
                        </p>
                      </div>
                      <span className="shrink-0 text-xs font-bold bg-red-100 text-red-700 px-2.5 py-1 rounded-full">
                        -{item.points_used} แต้ม
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              onClick={() => {
                setResult(null);
                setRedemptionHistory([]);
                setRaffleSummaries([]);
                setNickname("");
                setContact("");
              }}
              className="text-sm text-gray-500 hover:text-gray-700 underline cursor-pointer"
            >
              กลับหน้าฟอร์ม
            </button>
          </div>
        ) : (
          <>
            {/* แถบกดดูแต้มด่วน กรณีลูกค้าเพิ่งสแกนไปแล้วเผลอกดออก */}
            {savedUser && activeTab === "earn" && (
              <div className="mb-4 bg-orange-50 border border-orange-200 rounded-2xl p-3 flex items-center justify-between gap-2">
                <div className="text-xs text-gray-700">
                  สวัสดีคุณ{" "}
                  <span className="font-bold text-orange-600">
                    {savedUser.nickname}
                  </span>
                  <div className="text-gray-500">ลืมดูแต้มล่าสุดไหม?</div>
                </div>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setActiveTab("check");
                    handleCheckPoints(savedUser.contact);
                  }}
                  className="shrink-0 bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold px-3 py-2 rounded-xl transition cursor-pointer disabled:opacity-60"
                >
                  ดูแต้มล่าสุด
                </button>
              </div>
            )}

            {/* ปุ่มสลับ 2 แท็บ */}
            <div className="grid grid-cols-2 bg-gray-100 p-1 rounded-xl mb-5">
              <button
                type="button"
                onClick={() => {
                  setActiveTab("earn");
                  setError("");
                }}
                className={`py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                  activeTab === "earn"
                    ? "bg-white text-orange-600 shadow-sm"
                    : "text-gray-500 hover:text-gray-700"
                }`}
              >
                รับแต้มสะสม
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveTab("check");
                  setError("");
                }}
                className={`py-2 text-sm font-semibold rounded-lg transition cursor-pointer ${
                  activeTab === "check"
                    ? "bg-white text-orange-600 shadow-sm"
                    : "text-gray-500 hover:text-gray-700"
                }`}
              >
                เช็คแต้มสะสม
              </button>
            </div>

            {activeTab === "earn" ? (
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
            ) : (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleCheckPoints();
                }}
                className="space-y-4"
              >
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    เบอร์มือถือ (10 หลัก) หรือ อีเมล{" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={checkContact}
                    onChange={(e) => setCheckContact(e.target.value)}
                    placeholder="เช่น 081-234-5678"
                    className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    กรอกเพื่อดูยอดแต้มสะสมล่าสุด (ไม่บวกแต้มเพิ่ม)
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gray-800 hover:bg-gray-900 text-white font-bold py-3.5 rounded-xl shadow-md transition disabled:opacity-60 cursor-pointer"
                >
                  {loading ? "กำลังตรวจสอบ..." : "ตรวจสอบแต้มสะสม"}
                </button>

                {error && (
                  <p className="text-red-500 text-sm text-center">{error}</p>
                )}
              </form>
            )}
          </>
        )}
      </div>
    </main>
  );
}