"use client";

import { useState, useMemo, useEffect } from "react";
import { supabase } from "@/lib/supabase";

type Member = {
  id: string;
  nickname: string;
  contact: string;
  points: number;
};

type AddPointsDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  members: Member[];
  pointsPerBaht: number;
  adminEmail: string;
  onSuccess: (message: string) => void;
};

export default function AddPointsDialog({
  isOpen,
  onClose,
  members,
  pointsPerBaht,
  adminEmail,
  onSuccess,
}: AddPointsDialogProps) {
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [searchText, setSearchText] = useState("");
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);

  // สำหรับสมาชิกใหม่ (ไม่มีมือถือ)
  const [newNickname, setNewNickname] = useState("");
  const [newContact, setNewContact] = useState("");

  // คำนวณแต้ม
  const [calcMode, setCalcMode] = useState<"amount" | "manual">("amount");
  const [purchaseAmount, setPurchaseAmount] = useState("");
  const [manualPoints, setManualPoints] = useState("1");

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    if (isOpen) {
      setErrorMsg("");
      setPurchaseAmount("");
      setManualPoints("1");
      setSearchText("");
      setSelectedMember(null);
      setNewNickname("");
      setNewContact("");
      setMode("existing");
      setCalcMode("amount");
    }
  }, [isOpen]);

  const filteredMembers = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    if (!q) return members.slice(0, 8);
    const qDigits = q.replace(/\D/g, "");
    return members
      .filter(
        (m) =>
          m.nickname.toLowerCase().includes(q) ||
          m.contact.toLowerCase().includes(q) ||
          (qDigits.length > 0 && m.contact.includes(qDigits))
      )
      .slice(0, 8);
  }, [members, searchText]);

  const computedPoints = useMemo(() => {
    if (calcMode === "manual") {
      return Math.max(0, parseInt(manualPoints, 10) || 0);
    }
    const amt = parseFloat(purchaseAmount) || 0;
    const rate = Math.max(1, pointsPerBaht || 50);
    return Math.floor(amt / rate);
  }, [calcMode, manualPoints, purchaseAmount, pointsPerBaht]);

  const handleGenerateNoPhoneId = () => {
    const suffix = Math.floor(1000 + Math.random() * 9000);
    const cleanName = newNickname.trim().replace(/\s+/g, "") || "ลูกค้า";
    setNewContact(`หน้าร้าน-${cleanName}-${suffix}`);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (computedPoints <= 0) {
      setErrorMsg("จำนวนแต้มที่ได้รับต้องมากกว่า 0 แต้มครับ");
      return;
    }

    setSubmitting(true);

    try {
      let targetMemberId = "";
      let targetNickname = "";
      let currentPoints = 0;

      if (mode === "existing") {
        if (!selectedMember) {
          setErrorMsg("กรุณาเลือกรายชื่อสมาชิกเดิมที่ต้องการเพิ่มแต้ม");
          setSubmitting(false);
          return;
        }
        targetMemberId = selectedMember.id;
        targetNickname = selectedMember.nickname;
        currentPoints = selectedMember.points || 0;

        const { error: updErr } = await supabase
          .from("members")
          .update({
            points: currentPoints + computedPoints,
            updated_at: new Date().toISOString(),
          })
          .eq("id", targetMemberId);

        if (updErr) throw updErr;
      } else {
        const nick = newNickname.trim();
        const cont = newContact.trim();
        if (!nick) {
          setErrorMsg("กรุณากรอกชื่อเล่นลูกค้า");
          setSubmitting(false);
          return;
        }
        if (!cont) {
          setErrorMsg("กรุณากรอกเบอร์โทร หรือกดปุ่ม 'สร้างรหัสหน้าร้านอัตโนมัติ'");
          setSubmitting(false);
          return;
        }

        // เช็กว่าเบอร์/รหัสซ้ำหรือไม่
        const existing = members.find(
          (m) => m.contact.toLowerCase() === cont.toLowerCase()
        );
        if (existing) {
          setErrorMsg(
            `มีรหัส/เบอร์ "${cont}" อยู่ในระบบแล้ว (คุณ${existing.nickname}) กรุณาเลือกแท็บ "สมาชิกเดิม" แทนครับ`
          );
          setSubmitting(false);
          return;
        }

        const { data: inserted, error: insErr } = await supabase
          .from("members")
          .insert({
            nickname: nick,
            contact: cont,
            points: computedPoints,
            updated_at: new Date().toISOString(),
          })
          .select("id, nickname, points")
          .single();

        if (insErr) throw insErr;
        targetMemberId = inserted.id;
        targetNickname = inserted.nickname;
      }

      const amtNumber =
        calcMode === "amount" ? parseFloat(purchaseAmount) || null : null;
      const noteText =
        calcMode === "amount" && amtNumber
          ? `แอดมินเพิ่มให้หน้าร้าน (${adminEmail}) • ยอดซื้อ ${amtNumber.toLocaleString()} บาท (+${computedPoints} แต้ม)`
          : `แอดมินเพิ่มให้หน้าร้าน (${adminEmail}) (+${computedPoints} แต้ม)`;

      const { error: logErr } = await supabase.from("point_logs").insert({
        member_id: targetMemberId,
        change_amount: computedPoints,
        purchase_amount: amtNumber,
        approval_status: "approved",
        note: noteText,
      });

      if (logErr) throw logErr;

      onSuccess(
        `✅ เพิ่ม +${computedPoints} แต้ม ให้คุณ${targetNickname} เรียบร้อยแล้ว!`
      );
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "เกิดข้อผิดพลาดในการบันทึก";
      setErrorMsg(msg);
    } finally {
      setSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-gray-800">
              ➕ เพิ่มแต้ม / สมัครแทนลูกค้า
            </h2>
            <p className="text-xs text-gray-500 mt-0.5">
              สำหรับลูกค้าที่ไม่มีมือถือ แอดมิน/พนักงานคีย์ให้ได้ทันที
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600 text-xl font-bold px-1 cursor-pointer"
          >
            ✕
          </button>
        </div>

        {/* สลับแท็บ สมาชิกเดิม / สมาชิกใหม่ */}
        <div className="grid grid-cols-2 bg-gray-100 p-1 rounded-xl gap-1">
          <button
            type="button"
            onClick={() => {
              setMode("existing");
              setErrorMsg("");
            }}
            className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
              mode === "existing"
                ? "bg-white text-orange-600 shadow-sm"
                : "text-gray-600"
            }`}
          >
            👤 สมาชิกเดิม
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("new");
              setErrorMsg("");
            }}
            className={`py-2 text-xs font-bold rounded-lg transition cursor-pointer ${
              mode === "new"
                ? "bg-white text-orange-600 shadow-sm"
                : "text-gray-600"
            }`}
          >
            ✨ สมัครลูกค้าใหม่
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "existing" ? (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-gray-700">
                ค้นหาชื่อเล่น หรือเบอร์/รหัส
              </label>
              <input
                type="text"
                value={searchText}
                onChange={(e) => {
                  setSearchText(e.target.value);
                  setSelectedMember(null);
                }}
                placeholder="พิมพ์ชื่อเล่น หรือเบอร์..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
              />
              {selectedMember ? (
                <div className="flex items-center justify-between bg-orange-50 border border-orange-300 rounded-xl p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-gray-800 truncate">
                      ✅ คุณ{selectedMember.nickname}
                    </p>
                    <p className="text-xs text-gray-600 truncate">
                      {selectedMember.contact} • มี {selectedMember.points} แต้ม
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedMember(null)}
                    className="text-xs text-orange-700 font-semibold underline shrink-0 cursor-pointer"
                  >
                    เปลี่ยน
                  </button>
                </div>
              ) : (
                <div className="max-h-40 overflow-y-auto border border-gray-200 rounded-xl divide-y divide-gray-100">
                  {filteredMembers.length === 0 ? (
                    <p className="p-3 text-center text-xs text-gray-400">
                      ไม่พบรายชื่อ — กดแท็บ &quot;สมัครลูกค้าใหม่&quot; ได้เลย
                    </p>
                  ) : (
                    filteredMembers.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMember(m)}
                        className="w-full text-left px-3 py-2 hover:bg-orange-50 flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-gray-800 truncate">
                            {m.nickname}
                          </p>
                          <p className="text-[11px] text-gray-500 truncate">
                            {m.contact}
                          </p>
                        </div>
                        <span className="text-xs font-bold text-orange-600 shrink-0">
                          {m.points} แต้ม
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  ชื่อเล่นลูกค้า *
                </label>
                <input
                  type="text"
                  value={newNickname}
                  onChange={(e) => setNewNickname(e.target.value)}
                  placeholder="เช่น ป้าแดง, น้องเอ, ลุงสม"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-semibold text-gray-700">
                    เบอร์โทร หรือรหัสหน้าร้าน *
                  </label>
                  <button
                    type="button"
                    onClick={handleGenerateNoPhoneId}
                    className="text-[11px] font-bold text-orange-600 hover:text-orange-700 cursor-pointer"
                  >
                    ⚡ สร้างรหัสหน้าร้านอัตโนมัติ
                  </button>
                </div>
                <input
                  type="text"
                  value={newContact}
                  onChange={(e) => setNewContact(e.target.value)}
                  placeholder="กรอกเบอร์ 10 หลัก หรือกดปุ่มสร้างรหัส"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            </div>
          )}

          {/* โซนกรอกยอดซื้อ / จำนวนแต้ม */}
          <div className="bg-gray-50 border border-gray-200 rounded-2xl p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCalcMode("amount")}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  calcMode === "amount"
                    ? "bg-orange-500 text-white border-orange-500"
                    : "bg-white text-gray-600 border-gray-200"
                }`}
              >
                💵 คิดจากยอดซื้อ
              </button>
              <button
                type="button"
                onClick={() => setCalcMode("manual")}
                className={`flex-1 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  calcMode === "manual"
                    ? "bg-orange-500 text-white border-orange-500"
                    : "bg-white text-gray-600 border-gray-200"
                }`}
              >
                🔢 ระบุแต้มเอง
              </button>
            </div>

            {calcMode === "amount" ? (
              <div>
                <label className="block text-xs text-gray-600 mb-1">
                  ยอดซื้อ (บาท) — ทุกๆ {pointsPerBaht} บาท = 1 แต้ม
                </label>
                <input
                  type="number"
                  min={0}
                  value={purchaseAmount}
                  onChange={(e) => setPurchaseAmount(e.target.value)}
                  placeholder="เช่น 250"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs text-gray-600 mb-1">
                  จำนวนแต้มที่ต้องการเพิ่ม
                </label>
                <input
                  type="number"
                  min={1}
                  value={manualPoints}
                  onChange={(e) => setManualPoints(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-bold text-gray-800 focus:outline-none focus:ring-2 focus:ring-orange-500"
                />
              </div>
            )}

            <div className="flex items-center justify-between pt-1 border-t border-gray-200">
              <span className="text-xs font-semibold text-gray-600">
                แต้มที่จะได้รับ:
              </span>
              <span className="text-lg font-bold text-orange-600">
                +{computedPoints} แต้ม
              </span>
            </div>
          </div>

          {errorMsg && (
            <p className="text-xs text-red-600 font-medium bg-red-50 border border-red-200 rounded-xl p-2.5">
              {errorMsg}
            </p>
          )}

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-sm font-semibold py-2.5 rounded-xl cursor-pointer"
            >
              ยกเลิก
            </button>
            <button
              type="submit"
              disabled={submitting || computedPoints <= 0}
              className="flex-1 bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
            >
              {submitting ? "กำลังบันทึก..." : `ยืนยันเพิ่ม +${computedPoints} แต้ม`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}