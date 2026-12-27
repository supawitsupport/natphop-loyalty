"use client";

import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase";

type Member = {
  id: string;
  nickname: string;
  contact: string;
  points: number;
  created_at?: string;
};

export default function AdminPage() {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [adminPin, setAdminPin] = useState<string>("1234");
  const [pinLoading, setPinLoading] = useState(true);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState("");

  // สำหรับหน้าต่างเปลี่ยน PIN
  const [showPinModal, setShowPinModal] = useState(false);
  const [oldPinInput, setOldPinInput] = useState("");
  const [newPinInput, setNewPinInput] = useState("");
  const [confirmPinInput, setConfirmPinInput] = useState("");
  const [pinChangeMsg, setPinChangeMsg] = useState<{
    type: "error" | "success";
    text: string;
  } | null>(null);
  const [savingPin, setSavingPin] = useState(false);

  const [members, setMembers] = useState<Member[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [statusText, setStatusText] = useState("กำลังเชื่อมต่อแจ้งเตือนสด...");
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [latestAlert, setLatestAlert] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);

  // ดึงรหัส PIN จากตาราง settings ใน Supabase
  const fetchAdminPin = async () => {
    setPinLoading(true);
    const { data, error } = await supabase
      .from("settings")
      .select("value")
      .eq("key", "admin_pin")
      .maybeSingle();

    if (!error && data?.value) {
      setAdminPin(data.value);
    }
    setPinLoading(false);
  };

  useEffect(() => {
    fetchAdminPin();
    const savedAuth = sessionStorage.getItem("natphop_admin_auth");
    if (savedAuth === "true") {
      setIsUnlocked(true);
    }
  }, []);

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    if (pinLoading) return;
    if (pinInput === adminPin) {
      setIsUnlocked(true);
      sessionStorage.setItem("natphop_admin_auth", "true");
      setPinError("");
    } else {
      setPinError("รหัส PIN ไม่ถูกต้อง กรุณาลองใหม่");
      setPinInput("");
    }
  };

  const handleLock = () => {
    setIsUnlocked(false);
    sessionStorage.removeItem("natphop_admin_auth");
    setPinInput("");
  };

  const handleChangePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinChangeMsg(null);

    if (oldPinInput !== adminPin) {
      setPinChangeMsg({ type: "error", text: "รหัส PIN เดิมไม่ถูกต้อง" });
      return;
    }
    if (!/^\d{4}$/.test(newPinInput)) {
      setPinChangeMsg({
        type: "error",
        text: "รหัส PIN ใหม่ต้องเป็นตัวเลข 4 หลักเท่านั้น",
      });
      return;
    }
    if (newPinInput !== confirmPinInput) {
      setPinChangeMsg({
        type: "error",
        text: "รหัส PIN ใหม่และการยืนยันไม่ตรงกัน",
      });
      return;
    }

    setSavingPin(true);
    const { error } = await supabase
      .from("settings")
      .upsert(
        {
          key: "admin_pin",
          value: newPinInput,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      );
    setSavingPin(false);

    if (error) {
      setPinChangeMsg({
        type: "error",
        text: `บันทึกรหัสไม่สำเร็จ: ${error.message}`,
      });
      return;
    }

    setAdminPin(newPinInput);
    setPinChangeMsg({
      type: "success",
      text: "เปลี่ยนรหัส PIN เรียบร้อยแล้ว!",
    });
    setOldPinInput("");
    setNewPinInput("");
    setConfirmPinInput("");

    setTimeout(() => {
      setShowPinModal(false);
      setPinChangeMsg(null);
    }, 1200);
  };

  // สร้างเสียงแจ้งเตือนแบบ Beep
  const playNotificationSound = () => {
    try {
      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioContextClass();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === "suspended") {
        ctx.resume();
      }
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(1320, ctx.currentTime + 0.15);
      gain.gain.setValueAtTime(0.3, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.35);
    } catch {
      // ข้ามถ้าเบราว์เซอร์บล็อกเสียง
    }
  };

  const fetchMembers = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("members")
      .select("*")
      .order("points", { ascending: false });

    if (!error && data) {
      setMembers(data);
    }
    setLoading(false);
  };

  useEffect(() => {
    if (!isUnlocked) return;

    fetchMembers();

    const channel = supabase
      .channel("admin-point-logs")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "point_logs" },
        (payload) => {
          fetchMembers();
          const note = payload.new?.note || "มีการอัปเดตแต้มใหม่";
          const amount = payload.new?.change_amount ?? 0;
          setLatestAlert(`${note} (${amount > 0 ? `+${amount}` : amount} แต้ม)`);
          setTimeout(() => setLatestAlert(null), 5000);
          if (soundEnabled) {
            playNotificationSound();
          }
        }
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setStatusText("เชื่อมต่อแจ้งเตือนสดพร้อมใช้งาน");
        } else {
          setStatusText("กำลังเชื่อมต่อแจ้งเตือนสด...");
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [isUnlocked, soundEnabled]);

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      playNotificationSound();
    }
  };

  const handleUpdatePoints = async (
    member: Member,
    delta: number,
    note: string
  ) => {
    const newPoints = Math.max(0, (member.points || 0) + delta);
    if (newPoints === member.points) return;

    const { error: updateError } = await supabase
      .from("members")
      .update({ points: newPoints })
      .eq("id", member.id);

    if (updateError) {
      alert(`อัปเดตแต้มไม่สำเร็จ: ${updateError.message}`);
      return;
    }

    await supabase.from("point_logs").insert({
      member_id: member.id,
      change_amount: delta,
      note,
    });

    fetchMembers();
  };

  const handleResetMemberPoints = async (member: Member) => {
    if (member.points === 0) return;
    const confirmed = window.confirm(
      `ยืนยันรีเซ็ตแต้มของ "${member.nickname} (${member.contact})" จาก ${member.points} แต้ม เป็น 0 แต้ม หรือไม่?`
    );
    if (!confirmed) return;

    const { error } = await supabase
      .from("members")
      .update({ points: 0 })
      .eq("id", member.id);

    if (error) {
      alert(`รีเซ็ตแต้มไม่สำเร็จ: ${error.message}`);
      return;
    }

    await supabase.from("point_logs").insert({
      member_id: member.id,
      change_amount: -member.points,
      note: "ร้านค้ารีเซ็ตแต้มเป็น 0",
    });

    fetchMembers();
  };

  const handleDeleteMember = async (member: Member) => {
    const confirmed = window.confirm(
      `ยืนยันลบรายชื่อ "${member.nickname} (${member.contact})" ออกจากระบบหรือไม่?`
    );
    if (!confirmed) return;

    await supabase.from("point_logs").delete().eq("member_id", member.id);

    const { error } = await supabase
      .from("members")
      .delete()
      .eq("id", member.id);
    if (error) {
      alert(`ลบไม่สำเร็จ: ${error.message}`);
      return;
    }

    fetchMembers();
  };

  const handleResetAllPoints = async () => {
    if (members.length === 0) return;
    const confirmed = window.confirm(
      `⚠️ ยืนยันรีเซ็ตแต้มของลูกค้าทั้งหมด (${members.length} คน) ให้เป็น 0 แต้มหรือไม่?\n(รายชื่อและเบอร์โทรจะยังอยู่เหมือนเดิม)`
    );
    if (!confirmed) return;

    const { error } = await supabase
      .from("members")
      .update({ points: 0 })
      .neq("id", "00000000-0000-0000-0000-000000000000");

    if (error) {
      alert(`รีเซ็ตแต้มไม่สำเร็จ: ${error.message}`);
      return;
    }

    await supabase
      .from("point_logs")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");

    alert("รีเซ็ตแต้มทุกคนเป็น 0 เรียบร้อยแล้ว!");
    fetchMembers();
  };

  const handleClearAllData = async () => {
    if (members.length === 0) return;
    const confirmed = window.confirm(
      `🚨 คำเตือน: ยืนยันลบรายชื่อลูกค้าทั้งหมด (${members.length} คน) และประวัติแต้มทั้งหมดออกจากระบบหรือไม่?\n\nการกระทำนี้ไม่สามารถกู้คืนได้!`
    );
    if (!confirmed) return;

    await supabase
      .from("point_logs")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");

    const { error } = await supabase
      .from("members")
      .delete()
      .neq("id", "00000000-0000-0000-0000-000000000000");

    if (error) {
      alert(`ล้างข้อมูลไม่สำเร็จ: ${error.message}`);
      return;
    }

    alert("ล้างข้อมูลทั้งหมดเรียบร้อยแล้ว!");
    fetchMembers();
  };

  const filteredMembers = members.filter((m) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      m.nickname.toLowerCase().includes(q) ||
      m.contact.toLowerCase().includes(q)
    );
  });

  const totalPoints = members.reduce((sum, m) => sum + (m.points || 0), 0);

  // หน้าจอล็อกรหัส PIN
  if (!isUnlocked) {
    return (
      <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border-t-4 border-orange-500 p-8 text-center">
          <div className="text-4xl mb-2">🔒</div>
          <h1 className="text-xl font-bold text-gray-800">
            หลังบ้าน: ร้านนัดพบชาบูเสียบไม้ By ครูเต๊าะ
          </h1>
          <p className="text-sm text-gray-500 mt-1 mb-6">
            กรุณากรอกรหัส PIN 4 หลักเพื่อเข้าจัดการระบบ
          </p>

          <form onSubmit={handleUnlock} className="space-y-4">
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
              placeholder="••••"
              disabled={pinLoading}
              className="w-full text-center text-2xl tracking-[0.5em] px-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800 disabled:bg-gray-100"
              autoFocus
            />
            {pinError && <p className="text-red-500 text-sm">{pinError}</p>}
            <button
              type="submit"
              disabled={pinLoading}
              className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold py-3 rounded-xl transition cursor-pointer disabled:opacity-50"
            >
              {pinLoading ? "กำลังโหลดระบบ..." : "เข้าสู่ระบบหลังบ้าน"}
            </button>
          </form>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-100 p-4 md:p-8">
      <div className="max-w-5xl mx-auto space-y-5">
        {/* แจ้งเตือนลอยเมื่อมีลูกค้าเช็กอิน */}
        {latestAlert && (
          <div className="bg-green-600 text-white px-5 py-3 rounded-2xl shadow-lg flex items-center justify-between animate-bounce">
            <span className="font-medium">🔔 {latestAlert}</span>
            <button
              onClick={() => setLatestAlert(null)}
              className="text-sm underline ml-4 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        )}

        {/* ส่วนหัว */}
        <div className="bg-white rounded-2xl shadow p-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-800">
              🍢 หลังบ้าน: ร้านนัดพบชาบูเสียบไม้
            </h1>
            <p className="text-sm text-green-600 font-medium mt-1">
              ● {statusText}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleToggleSound}
              className={`px-4 py-2 rounded-xl font-medium text-sm text-white transition cursor-pointer ${
                soundEnabled
                  ? "bg-green-600 hover:bg-green-700"
                  : "bg-gray-500 hover:bg-gray-600"
              }`}
            >
              {soundEnabled
                ? "🔔 เปิดเสียงแจ้งเตือนแล้ว"
                : "🔕 ปิดเสียงแจ้งเตือนอยู่"}
            </button>
            <button
              onClick={() => {
                setPinChangeMsg(null);
                setOldPinInput("");
                setNewPinInput("");
                setConfirmPinInput("");
                setShowPinModal(true);
              }}
              className="px-4 py-2 rounded-xl font-medium text-sm bg-orange-100 hover:bg-orange-200 text-orange-800 cursor-pointer"
            >
              ⚙️ เปลี่ยนรหัส PIN
            </button>
            <button
              onClick={handleLock}
              className="px-4 py-2 rounded-xl font-medium text-sm bg-gray-200 hover:bg-gray-300 text-gray-700 cursor-pointer"
            >
              ล็อกหน้าจอ
            </button>
          </div>
        </div>

        {/* สรุปยอด */}
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-white rounded-2xl shadow p-5">
            <p className="text-sm text-gray-500">สมาชิกทั้งหมด</p>
            <p className="text-3xl font-bold text-gray-800 mt-1">
              {members.length}{" "}
              <span className="text-base font-normal text-gray-500">คน</span>
            </p>
          </div>
          <div className="bg-white rounded-2xl shadow p-5">
            <p className="text-sm text-gray-500">แต้มสะสมรวมในระบบ</p>
            <p className="text-3xl font-bold text-orange-600 mt-1">
              {totalPoints}{" "}
              <span className="text-base font-normal text-gray-500">แต้ม</span>
            </p>
          </div>
        </div>

        {/* ตารางรายชื่อ + ช่องค้นหา */}
        <div className="bg-white rounded-2xl shadow p-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 mb-4">
            <h2 className="text-lg font-bold text-gray-800">
              รายชื่อสมาชิก & แต้มสะสม
            </h2>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อเล่น หรือเบอร์โทร..."
                className="px-4 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800 w-full md:w-64"
              />
              <button
                onClick={fetchMembers}
                className="text-sm font-medium text-orange-600 hover:text-orange-700 whitespace-nowrap px-2 cursor-pointer"
              >
                รีเฟรช
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-sm text-gray-500">
                  <th className="py-3 px-2">ชื่อเล่น</th>
                  <th className="py-3 px-2">เบอร์ / อีเมล</th>
                  <th className="py-3 px-2 text-center">แต้ม</th>
                  <th className="py-3 px-2 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-gray-400">
                      กำลังโหลดข้อมูล...
                    </td>
                  </tr>
                ) : filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-gray-400">
                      ไม่พบข้อมูลสมาชิก
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((member) => (
                    <tr
                      key={member.id}
                      className="border-b border-gray-100 hover:bg-gray-50"
                    >
                      <td className="py-3 px-2 font-medium text-gray-800">
                        {member.nickname}
                      </td>
                      <td className="py-3 px-2 text-gray-600">
                        {member.contact}
                      </td>
                      <td className="py-3 px-2 text-center font-bold text-orange-600 text-lg">
                        {member.points}
                      </td>
                      <td className="py-3 px-2 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <button
                            onClick={() =>
                              handleUpdatePoints(
                                member,
                                1,
                                "ร้านค้าเพิ่มแต้ม (+1)"
                              )
                            }
                            className="bg-green-100 hover:bg-green-200 text-green-700 font-bold text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                          >
                            +1
                          </button>
                          <button
                            onClick={() =>
                              handleUpdatePoints(
                                member,
                                5,
                                "ร้านค้าเพิ่มแต้ม (+5)"
                              )
                            }
                            className="bg-green-100 hover:bg-green-200 text-green-800 font-bold text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                          >
                            +5
                          </button>
                          <button
                            onClick={() =>
                              handleUpdatePoints(
                                member,
                                -1,
                                "ร้านค้าลดแต้ม (-1)"
                              )
                            }
                            className="bg-red-100 hover:bg-red-200 text-red-700 font-bold text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                          >
                            -1
                          </button>
                          {member.points >= 10 && (
                            <button
                              onClick={() =>
                                handleUpdatePoints(
                                  member,
                                  -10,
                                  "ลูกค้าแลกของรางวัลฟรี (-10 แต้ม)"
                                )
                              }
                              className="bg-orange-500 hover:bg-orange-600 text-white font-bold text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                            >
                              แลกฟรี (-10)
                            </button>
                          )}
                          <button
                            onClick={() => handleResetMemberPoints(member)}
                            className="bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                          >
                            รีเซ็ต 0
                          </button>
                          <button
                            onClick={() => handleDeleteMember(member)}
                            className="bg-gray-200 hover:bg-red-600 hover:text-white text-gray-600 text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                          >
                            ลบ
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* โซนล้าง/เคลียร์ข้อมูลทั้งระบบ */}
        <div className="bg-white rounded-2xl shadow p-5 border border-red-100">
          <h3 className="text-sm font-bold text-red-600 mb-3">
            ⚠️ จัดการข้อมูลทั้งระบบ (ระมัดระวังก่อนกด)
          </h3>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={handleResetAllPoints}
              disabled={members.length === 0}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-amber-100 hover:bg-amber-200 text-amber-900 disabled:opacity-50 cursor-pointer"
            >
              🔄 รีเซ็ตแต้มทุกคนเป็น 0
            </button>
            <button
              onClick={handleClearAllData}
              disabled={members.length === 0}
              className="px-4 py-2 rounded-xl text-sm font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 cursor-pointer"
            >
              🗑️ ล้างข้อมูลทั้งหมด (ลบทุกชื่อ)
            </button>
          </div>
        </div>
      </div>

      {/* หน้าต่าง (Modal) เปลี่ยนรหัส PIN */}
      {showPinModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6">
            <h2 className="text-lg font-bold text-gray-800 mb-1">
              ⚙️ ตั้งค่าเปลี่ยนรหัส PIN
            </h2>
            <p className="text-xs text-gray-500 mb-4">
              รหัสใหม่จะถูกบันทึกในระบบทันที (ต้องเป็นตัวเลข 4 หลัก)
            </p>

            <form onSubmit={handleChangePinSubmit} className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  รหัส PIN เดิม
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={oldPinInput}
                  onChange={(e) => setOldPinInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  รหัส PIN ใหม่ (4 หลัก)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={newPinInput}
                  onChange={(e) => setNewPinInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  ยืนยันรหัส PIN ใหม่อีกครั้ง
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={confirmPinInput}
                  onChange={(e) => setConfirmPinInput(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 text-center text-lg tracking-widest focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                  required
                />
              </div>

              {pinChangeMsg && (
                <p
                  className={`text-sm font-medium text-center ${
                    pinChangeMsg.type === "error"
                      ? "text-red-500"
                      : "text-green-600"
                  }`}
                >
                  {pinChangeMsg.text}
                </p>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowPinModal(false)}
                  className="flex-1 py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-700 font-medium text-sm cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingPin}
                  className="flex-1 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
                >
                  {savingPin ? "กำลังบันทึก..." : "บันทึกรหัสใหม่"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}