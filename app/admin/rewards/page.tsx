"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";

type Reward = {
  id: string;
  title: string;
  description: string;
  points_required: number;
  start_date: string;
  end_date: string | null;
  is_active: boolean;
  created_at: string;
};

export default function AdminRewardsPage() {
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // State สำหรับเช็กว่ากำลังแก้ไขรายการไหนอยู่ (null = เพิ่มใหม่)
  const [editingId, setEditingId] = useState<string | null>(null);

  // ฟอร์มเพิ่ม/แก้ไขของรางวัล
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pointsRequired, setPointsRequired] = useState("10");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const fetchRewards = async () => {
    setLoading(true);
    setError("");
    const { data, error: fetchError } = await supabase
      .from("rewards")
      .select("*")
      .order("created_at", { ascending: false });

    if (fetchError) {
      setError(`โหลดข้อมูลไม่สำเร็จ: ${fetchError.message}`);
    } else {
      setRewards(data || []);
    }
    setLoading(false);
  };

  useEffect(() => {
    setStartDate(new Date().toISOString().split("T")[0]);
    fetchRewards();
  }, []);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setDescription("");
    setPointsRequired("10");
    setStartDate(new Date().toISOString().split("T")[0]);
    setEndDate("");
  };

  const handleStartEdit = (item: Reward) => {
    setError("");
    setSuccess("");
    setEditingId(item.id);
    setTitle(item.title);
    setDescription(item.description || "");
    setPointsRequired(String(item.points_required));
    setStartDate(item.start_date || new Date().toISOString().split("T")[0]);
    setEndDate(item.end_date || "");
    // เลื่อนหน้าจอขึ้นไปที่ฟอร์มด้านบนให้แก้ไขง่ายๆ
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSaveReward = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccess("");

    const pts = parseInt(pointsRequired, 10);
    if (!title.trim() || isNaN(pts) || pts <= 0) {
      setError("กรุณากรอกชื่อของรางวัลและจำนวนแต้มให้ถูกต้อง");
      return;
    }

    setSaving(true);
    const payload = {
      title: title.trim(),
      description: description.trim(),
      points_required: pts,
      start_date: startDate || new Date().toISOString().split("T")[0],
      end_date: endDate || null,
    };

    if (editingId) {
      const { error: updateError } = await supabase
        .from("rewards")
        .update(payload)
        .eq("id", editingId);

      if (updateError) {
        setError(`แก้ไขไม่สำเร็จ: ${updateError.message}`);
      } else {
        setSuccess("บันทึกการแก้ไขของรางวัลเรียบร้อยแล้วครับ!");
        resetForm();
        fetchRewards();
      }
    } else {
      const { error: insertError } = await supabase.from("rewards").insert({
        ...payload,
        is_active: true,
      });

      if (insertError) {
        setError(`บันทึกไม่สำเร็จ: ${insertError.message}`);
      } else {
        setSuccess("เพิ่มของรางวัล/โปรโมชันเรียบร้อยแล้วครับ!");
        resetForm();
        fetchRewards();
      }
    }
    setSaving(false);
  };

  const toggleActive = async (reward: Reward) => {
    const { error: updateError } = await supabase
      .from("rewards")
      .update({ is_active: !reward.is_active })
      .eq("id", reward.id);

    if (updateError) {
      setError(`อัปเดตสถานะไม่สำเร็จ: ${updateError.message}`);
    } else {
      setRewards((prev) =>
        prev.map((r) =>
          r.id === reward.id ? { ...r, is_active: !r.is_active } : r
        )
      );
    }
  };

  const isExpired = (end: string | null) => {
    if (!end) return false;
    const today = new Date().toISOString().split("T")[0];
    return end < today;
  };

  return (
    <main className="min-h-screen bg-[#FFF7ED] p-4 sm:p-6">
      <div className="max-w-3xl mx-auto space-y-6">
        {/* ส่วนหัว */}
        <div className="bg-white rounded-2xl shadow-md border-t-4 border-orange-500 p-5 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-gray-800">
              จัดการของรางวัล & โปรโมชัน
            </h1>
            <p className="text-sm text-gray-500">
              กำหนดรายการสินค้าที่ใช้แต้มแลกและช่วงเวลาโปรโมชัน
            </p>
          </div>
          <Link
            href="/admin"
            className="shrink-0 bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold px-4 py-2 rounded-xl shadow-sm transition"
          >
            ← กลับหน้าแอดมิน
          </Link>
        </div>

        {/* ฟอร์มเพิ่ม / แก้ไขรายการ */}
        <div className="bg-white rounded-2xl shadow-md p-6">
          <div className="flex items-center justify-between gap-2 mb-4">
            <h2 className="text-lg font-bold text-gray-800">
              {editingId ? "✏️ แก้ไขของรางวัล" : "+ เพิ่มของรางวัลใหม่"}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-medium text-gray-500 hover:text-gray-700 underline cursor-pointer"
              >
                ยกเลิกการแก้ไข
              </button>
            )}
          </div>

          <form onSubmit={handleSaveReward} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  ชื่อของรางวัล / โปรโมชัน *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="เช่น ฟรีชาบูเสียบไม้ 5 ไม้"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  ใช้กี่แต้มแลก *
                </label>
                <input
                  type="number"
                  min="1"
                  value={pointsRequired}
                  onChange={(e) => setPointsRequired(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                รายละเอียดเพิ่มเติม (ไม่บังคับ)
              </label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="เช่น เลือกได้เฉพาะไม้ละ 10 บาท"
                className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  วันที่เริ่มโปรโมชัน
                </label>
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                />
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  วันที่หมดเขต (เว้นว่าง = ไม่จำกัดเวลา)
                </label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                />
              </div>
            </div>

            {error && <p className="text-red-500 text-sm">{error}</p>}
            {success && <p className="text-green-600 text-sm">{success}</p>}

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={saving}
                className="w-full sm:w-auto bg-orange-500 hover:bg-orange-600 text-white font-bold px-6 py-2.5 rounded-xl shadow transition disabled:opacity-60 cursor-pointer"
              >
                {saving
                  ? "กำลังบันทึก..."
                  : editingId
                  ? "บันทึกการแก้ไข"
                  : "บันทึกของรางวัล"}
              </button>
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="w-full sm:w-auto bg-gray-200 hover:bg-gray-300 text-gray-700 font-medium px-5 py-2.5 rounded-xl transition cursor-pointer"
                >
                  ยกเลิก
                </button>
              )}
            </div>
          </form>
        </div>

        {/* รายการของรางวัลทั้งหมด */}
        <div className="bg-white rounded-2xl shadow-md p-6">
          <h2 className="text-lg font-bold text-gray-800 mb-4">
            รายการของรางวัลทั้งหมด ({rewards.length})
          </h2>

          {loading ? (
            <p className="text-gray-500 text-sm text-center py-6">
              กำลังโหลดข้อมูล...
            </p>
          ) : rewards.length === 0 ? (
            <p className="text-gray-400 text-sm text-center py-6">
              ยังไม่มีรายการของรางวัล
            </p>
          ) : (
            <div className="space-y-3">
              {rewards.map((item) => {
                const expired = isExpired(item.end_date);
                const isEditingThis = editingId === item.id;
                return (
                  <div
                    key={item.id}
                    className={`border rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                      isEditingThis
                        ? "bg-orange-50 border-orange-400 ring-2 ring-orange-200"
                        : !item.is_active || expired
                        ? "bg-gray-50 border-gray-200 opacity-75"
                        : "bg-orange-50/40 border-orange-100"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-gray-800">
                          {item.title}
                        </span>
                        <span className="text-xs font-bold bg-orange-100 text-orange-700 px-2.5 py-0.5 rounded-full">
                          {item.points_required} แต้ม
                        </span>
                        {expired && (
                          <span className="text-xs bg-red-100 text-red-600 px-2 py-0.5 rounded-full">
                            หมดเขตแล้ว
                          </span>
                        )}
                      </div>
                      {item.description && (
                        <p className="text-xs text-gray-600 mt-1">
                          {item.description}
                        </p>
                      )}
                      <p className="text-xs text-gray-400 mt-1">
                        ระยะเวลา: {item.start_date} ถึง{" "}
                        {item.end_date ? item.end_date : "ไม่กำหนด"}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleStartEdit(item)}
                        className="text-xs font-semibold px-3.5 py-2 rounded-xl bg-amber-100 text-amber-800 hover:bg-amber-200 transition cursor-pointer"
                      >
                        ✏️ แก้ไข
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleActive(item)}
                        className={`text-xs font-semibold px-4 py-2 rounded-xl transition cursor-pointer ${
                          item.is_active
                            ? "bg-green-100 text-green-700 hover:bg-green-200"
                            : "bg-gray-200 text-gray-600 hover:bg-gray-300"
                        }`}
                      >
                        {item.is_active
                          ? "เปิดใช้งานอยู่ (กดเพื่อปิด)"
                          : "ปิดอยู่ (กดเพื่อเปิด)"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}