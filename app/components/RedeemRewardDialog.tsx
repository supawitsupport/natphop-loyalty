"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";

type Reward = {
  id: string;
  title: string;
  description: string;
  points_required: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
};

type RedemptionRecord = {
  id: string;
  reward_title: string;
  points_used: number;
  redeemed_by_email: string | null;
  created_at: string;
};

type MemberForRedeem = {
  id: string;
  nickname: string;
  contact: string;
  points: number;
};

interface RedeemRewardDialogProps {
  isOpen: boolean;
  member: MemberForRedeem | null;
  onClose: () => void;
  onSuccess: (newPoints: number, rewardTitle: string) => void;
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

export default function RedeemRewardDialog({
  isOpen,
  member,
  onClose,
  onSuccess,
}: RedeemRewardDialogProps) {
  const [activeTab, setActiveTab] = useState<"redeem" | "history">("redeem");
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [history, setHistory] = useState<RedemptionRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isOpen || !member) return;
    setActiveTab("redeem");

    const fetchActiveRewards = async () => {
      setLoading(true);
      setError("");
      const today = new Date().toISOString().split("T")[0];

      const { data, error: fetchError } = await supabase
        .from("rewards")
        .select("*")
        .eq("is_active", true)
        .lte("start_date", today)
        .order("points_required", { ascending: true });

      if (fetchError) {
        setError(`โหลดรายการของรางวัลไม่สำเร็จ: ${fetchError.message}`);
      } else {
        // กรองเฉพาะรายการที่ยังไม่หมดเขต
        const validRewards = (data || []).filter(
          (r) => !r.end_date || r.end_date >= today
        );
        setRewards(validRewards);
      }
      setLoading(false);
    };

    const fetchHistory = async () => {
      setLoadingHistory(true);
      const { data, error: histError } = await supabase
        .from("redemptions")
        .select("id, reward_title, points_used, redeemed_by_email, created_at")
        .eq("member_id", member.id)
        .order("created_at", { ascending: false });

      if (histError) {
        setError(`โหลดประวัติไม่สำเร็จ: ${histError.message}`);
      } else if (data) {
        setHistory(data as RedemptionRecord[]);
      }
      setLoadingHistory(false);
    };

    fetchActiveRewards();
    fetchHistory();
  }, [isOpen, member]);

  if (!isOpen || !member) return null;

  const handleRedeem = async (reward: Reward) => {
    if (member.points < reward.points_required) return;

    const confirmed = window.confirm(
      `ยืนยันแลก "${reward.title}"\nใช้ ${reward.points_required} แต้ม สำหรับคุณ ${member.nickname} ใช่หรือไม่?`
    );
    if (!confirmed) return;

    setSubmittingId(reward.id);
    setError("");

    try {
      const newPoints = member.points - reward.points_required;

      // ดึงอีเมลแอดมิน/พนักงานที่กำลังทำรายการ
      const {
        data: { user },
      } = await supabase.auth.getUser();

      // 1. หักแต้มในตาราง members
      const { error: updateError } = await supabase
        .from("members")
        .update({
          points: newPoints,
          updated_at: new Date().toISOString(),
        })
        .eq("id", member.id);

      if (updateError) throw updateError;

      // 2. บันทึกประวัติใน point_logs
      const { error: logError } = await supabase.from("point_logs").insert({
        member_id: member.id,
        change_amount: -reward.points_required,
        note: `แลกของรางวัล: ${reward.title} (-${reward.points_required} แต้ม)`,
      });

      if (logError) throw logError;

      // 3. บันทึกประวัติแยกในตาราง redemptions
      const { error: redeemError } = await supabase
        .from("redemptions")
        .insert({
          member_id: member.id,
          reward_id: reward.id,
          reward_title: reward.title,
          points_used: reward.points_required,
          redeemed_by_email: user?.email || null,
        });

      if (redeemError) throw redeemError;

      onSuccess(newPoints, reward.title);
      onClose();
    } catch (err: unknown) {
      const supaErr = err as { message?: string; details?: string };
      const msg =
        supaErr?.message ||
        supaErr?.details ||
        (err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการแลกของรางวัล");
      setError(msg);
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden">
        {/* ส่วนหัว Dialog */}
        <div className="p-5 border-b border-gray-100 flex items-start justify-between gap-3">
          <div>
            <h3 className="text-lg font-bold text-gray-800">
              🎁 จัดการแลกของรางวัล
            </h3>
            <p className="text-sm text-gray-600 mt-0.5">
              ลูกค้า: <span className="font-semibold">คุณ{member.nickname}</span>{" "}
              (คงเหลือ{" "}
              <span className="font-bold text-orange-600">
                {member.points} แต้ม
              </span>
              )
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-2xl leading-none cursor-pointer"
            aria-label="ปิดหน้าต่าง"
          >
            &times;
          </button>
        </div>

        {/* แท็บสลับดูรายการแลก / ประวัติที่เคยแลก */}
        <div className="px-5 pt-3 flex gap-2 border-b border-gray-100">
          <button
            type="button"
            onClick={() => setActiveTab("redeem")}
            className={`flex-1 pb-2.5 text-sm font-bold border-b-2 transition cursor-pointer ${
              activeTab === "redeem"
                ? "border-orange-500 text-orange-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            🎁 แลกของรางวัล
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("history")}
            className={`flex-1 pb-2.5 text-sm font-bold border-b-2 transition cursor-pointer ${
              activeTab === "history"
                ? "border-orange-500 text-orange-600"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            📜 ประวัติที่เคยแลก ({history.length})
          </button>
        </div>

        {/* เนื้อหาตามแท็บ */}
        <div className="p-5 overflow-y-auto space-y-3 flex-1">
          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 text-xs rounded-xl p-3">
              {error}
            </div>
          )}

          {activeTab === "redeem" ? (
            loading ? (
              <p className="text-center text-sm text-gray-500 py-8">
                กำลังโหลดรายการโปรโมชัน...
              </p>
            ) : rewards.length === 0 ? (
              <p className="text-center text-sm text-gray-400 py-8">
                ยังไม่มีของรางวัลที่เปิดให้แลกในช่วงเวลานี้
              </p>
            ) : (
              rewards.map((reward) => {
                const canRedeem = member.points >= reward.points_required;
                const isSubmitting = submittingId === reward.id;

                return (
                  <div
                    key={reward.id}
                    className={`border rounded-2xl p-4 flex items-center justify-between gap-3 ${
                      canRedeem
                        ? "bg-orange-50/50 border-orange-200"
                        : "bg-gray-50 border-gray-200 opacity-70"
                    }`}
                  >
                    <div>
                      <div className="font-bold text-gray-800 text-sm">
                        {reward.title}
                      </div>
                      {reward.description && (
                        <p className="text-xs text-gray-500 mt-0.5">
                          {reward.description}
                        </p>
                      )}
                      <div className="text-xs font-semibold text-orange-600 mt-1">
                        ใช้ {reward.points_required} แต้ม
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={!canRedeem || submittingId !== null}
                      onClick={() => handleRedeem(reward)}
                      className={`shrink-0 text-xs font-bold px-4 py-2.5 rounded-xl transition cursor-pointer ${
                        canRedeem
                          ? "bg-orange-500 hover:bg-orange-600 text-white shadow-sm"
                          : "bg-gray-200 text-gray-500 cursor-not-allowed"
                      } disabled:opacity-60`}
                    >
                      {isSubmitting
                        ? "กำลังตัดแต้ม..."
                        : canRedeem
                        ? "กดแลก"
                        : "แต้มไม่พอ"}
                    </button>
                  </div>
                );
              })
            )
          ) : loadingHistory ? (
            <p className="text-center text-sm text-gray-500 py-8">
              กำลังโหลดประวัติการแลก...
            </p>
          ) : history.length === 0 ? (
            <p className="text-center text-sm text-gray-400 py-8">
              ลูกค้าท่านนี้ยังไม่เคยแลกของรางวัล
            </p>
          ) : (
            history.map((item) => (
              <div
                key={item.id}
                className="border border-gray-200 bg-gray-50/80 rounded-2xl p-3.5 flex items-start justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-bold text-gray-800 text-sm">
                    {item.reward_title}
                  </div>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {formatThaiDateTime(item.created_at)}
                  </p>
                  {item.redeemed_by_email && (
                    <p className="text-[11px] text-gray-400 mt-0.5 truncate">
                      โดย: {item.redeemed_by_email}
                    </p>
                  )}
                </div>
                <span className="shrink-0 text-xs font-bold bg-red-100 text-red-700 px-2.5 py-1 rounded-full">
                  -{item.points_used} แต้ม
                </span>
              </div>
            ))
          )}
        </div>

        {/* ส่วนท้าย */}
        <div className="p-4 border-t border-gray-100 bg-gray-50 text-right">
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-medium text-gray-600 hover:text-gray-800 px-4 py-2 cursor-pointer"
          >
            ปิดหน้าต่าง
          </button>
        </div>
      </div>
    </div>
  );
}