"use client";

import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";

type Member = {
  id: string;
  nickname: string;
  contact: string;
  points: number;
  created_at?: string;
  updated_at?: string;
};

type PointLog = {
  id: string;
  member_id: string;
  change_amount: number;
  note: string | null;
  created_at: string;
};

type AdminUser = {
  email: string;
  name: string | null;
  role: "admin" | "staff" | "pending";
  created_at?: string;
};

// ฟังก์ชันแปลงวันที่/เวลาเป็นภาษาไทย (เช่น 28 ธ.ค. 69 04:20 น.)
function formatThaiDateTime(dateStr?: string | null) {
  if (!dateStr) return "-";
  const date = new Date(dateStr);
  if (isNaN(date.getTime())) return "-";
  return date.toLocaleString("th-TH", {
    day: "2-digit",
    month: "short",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }) + " น.";
}

export default function AdminPage() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<"admin" | "staff" | "pending" | null>(null);
  const [authError, setAuthError] = useState("");

  const [members, setMembers] = useState<Member[]>([]);
  const [logs, setLogs] = useState<PointLog[]>([]);
  const [team, setTeam] = useState<AdminUser[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [statusText, setStatusText] = useState("กำลังเชื่อมต่อแจ้งเตือนสด...");
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [latestAlert, setLatestAlert] = useState<string | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);

  // ตรวจสอบสิทธิ์จากตาราง admin_users
  const checkUserRole = async (currentUser: User) => {
    const email = currentUser.email?.toLowerCase();
    if (!email) {
      setRole("pending");
      setAuthLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from("admin_users")
      .select("*")
      .eq("email", email)
      .maybeSingle();

    if (error) {
      setAuthError(`ตรวจสอบสิทธิ์ไม่สำเร็จ: ${error.message}`);
      setRole(null);
      setAuthLoading(false);
      return;
    }

    if (data) {
      setRole(data.role as "admin" | "staff" | "pending");
    } else {
      const displayName =
        currentUser.user_metadata?.full_name ||
        currentUser.user_metadata?.name ||
        email.split("@")[0];

      await supabase.from("admin_users").insert({
        email,
        name: displayName,
        role: "pending",
      });
      setRole("pending");
    }

    setAuthLoading(false);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser(session.user);
        checkUserRole(session.user);
      } else {
        setAuthLoading(false);
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setUser(session.user);
        checkUserRole(session.user);
      } else {
        setUser(null);
        setRole(null);
        setAuthLoading(false);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleGoogleLogin = async () => {
    setAuthError("");
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/admin`,
      },
    });
    if (error) {
      setAuthError(`เข้าสู่ระบบไม่สำเร็จ: ${error.message}`);
    }
  };

  const handleLogout = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setRole(null);
    setMembers([]);
    setLogs([]);
    setTeam([]);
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

  const fetchMembersAndLogs = async () => {
    setLoading(true);
    const [membersRes, logsRes] = await Promise.all([
      supabase
        .from("members")
        .select("*")
        .order("points", { ascending: false }),
      supabase
        .from("point_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(50),
    ]);

    if (!membersRes.error && membersRes.data) {
      setMembers(membersRes.data);
    }
    if (!logsRes.error && logsRes.data) {
      setLogs(logsRes.data as PointLog[]);
    }
    setLoading(false);
  };

  const fetchTeam = async () => {
    const { data, error } = await supabase
      .from("admin_users")
      .select("*")
      .order("created_at", { ascending: false });

    if (!error && data) {
      setTeam(data as AdminUser[]);
    }
  };

  useEffect(() => {
    if (role !== "admin" && role !== "staff") return;

    fetchMembersAndLogs();
    if (role === "admin") {
      fetchTeam();
    }

    const channel = supabase
      .channel("admin-point-logs")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "point_logs" },
        (payload) => {
          fetchMembersAndLogs();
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
  }, [role, soundEnabled]);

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
    if (role !== "admin") return;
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

    fetchMembersAndLogs();
  };

  const handleResetMemberPoints = async (member: Member) => {
    if (role !== "admin" || member.points === 0) return;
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
      note: "แอดมินรีเซ็ตแต้มเป็น 0",
    });

    fetchMembersAndLogs();
  };

  const handleDeleteMember = async (member: Member) => {
    if (role !== "admin") return;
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

    fetchMembersAndLogs();
  };

  const handleResetAllPoints = async () => {
    if (role !== "admin" || members.length === 0) return;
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
    fetchMembersAndLogs();
  };

  const handleClearAllData = async () => {
    if (role !== "admin" || members.length === 0) return;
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
    fetchMembersAndLogs();
  };

  // จัดการสิทธิ์ทีมงาน (เฉพาะ Admin)
  const handleChangeTeamRole = async (
    targetEmail: string,
    newRole: "admin" | "staff" | "pending"
  ) => {
    if (role !== "admin") return;
    if (targetEmail === user?.email?.toLowerCase() && newRole !== "admin") {
      alert("ไม่สามารถลดสิทธิ์บัญชีของตัวเองที่กำลังใช้งานอยู่ได้ครับ");
      return;
    }

    const { error } = await supabase
      .from("admin_users")
      .update({ role: newRole })
      .eq("email", targetEmail);

    if (error) {
      alert(`อัปเดตสิทธิ์ไม่สำเร็จ: ${error.message}`);
      return;
    }

    fetchTeam();
  };

  const handleDeleteTeamMember = async (targetEmail: string) => {
    if (role !== "admin") return;
    if (targetEmail === user?.email?.toLowerCase()) {
      alert("ไม่สามารถลบบัญชีของตัวเองที่กำลังใช้งานอยู่ได้ครับ");
      return;
    }

    const confirmed = window.confirm(
      `ยืนยันลบบัญชี "${targetEmail}" ออกจากทีมงานหรือไม่?`
    );
    if (!confirmed) return;

    const { error } = await supabase
      .from("admin_users")
      .delete()
      .eq("email", targetEmail);

    if (error) {
      alert(`ลบไม่สำเร็จ: ${error.message}`);
      return;
    }

    fetchTeam();
  };

  // จับคู่ข้อมูล member_id เพื่อดึงชื่อและเวลาล่าสุด
  const memberMap = new Map(members.map((m) => [m.id, m]));
  const lastActivityMap = new Map<string, string>();
  for (const log of logs) {
    if (!lastActivityMap.has(log.member_id)) {
      lastActivityMap.set(log.member_id, log.created_at);
    }
  }

  const filteredMembers = members.filter((m) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      m.nickname.toLowerCase().includes(q) ||
      m.contact.toLowerCase().includes(q)
    );
  });

  const totalPoints = members.reduce((sum, m) => sum + (m.points || 0), 0);

  // 1. กำลังตรวจสอบสถานะล็อกอิน
  if (authLoading) {
    return (
      <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
        <p className="text-gray-600 font-medium">กำลังตรวจสอบสิทธิ์เข้าใช้งาน...</p>
      </main>
    );
  }

  // 2. ยังไม่ได้ล็อกอิน
  if (!user) {
    return (
      <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border-t-4 border-orange-500 p-8 text-center">
          <div className="text-4xl mb-2">🍢</div>
          <h1 className="text-xl font-bold text-gray-800">
            หลังบ้าน: ร้านนัดพบชาบูเสียบไม้ By ครูเต๊าะ
          </h1>
          <p className="text-sm text-gray-500 mt-1 mb-6">
            เข้าสู่ระบบด้วยบัญชี Google (Gmail) สำหรับเจ้าของร้านและพนักงาน
          </p>

          {authError && (
            <p className="text-red-500 text-sm mb-4">{authError}</p>
          )}

          <button
            onClick={handleGoogleLogin}
            className="w-full flex items-center justify-center gap-3 bg-white hover:bg-gray-50 text-gray-800 font-semibold py-3 px-4 rounded-xl border border-gray-300 shadow-sm transition cursor-pointer"
          >
            <svg className="w-5 h-5" viewBox="0 0 24 24">
              <path
                fill="#4285F4"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
              />
              <path
                fill="#34A853"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
              />
              <path
                fill="#FBBC05"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
              />
              <path
                fill="#EA4335"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
              />
            </svg>
            เข้าสู่ระบบด้วย Google
          </button>
        </div>
      </main>
    );
  }

  // 3. ล็อกอินแล้ว แต่สถานะยังรออนุมัติ (Pending)
  if (role === "pending" || !role) {
    return (
      <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border-t-4 border-amber-500 p-8 text-center">
          <div className="text-4xl mb-2">⏳</div>
          <h1 className="text-xl font-bold text-gray-800">
            รอเจ้าของร้านอนุมัติสิทธิ์
          </h1>
          <p className="text-sm text-gray-600 mt-2">
            บัญชี <span className="font-semibold text-gray-800">{user.email}</span>{" "}
            ได้ส่งคำขอเข้าใช้งานระบบหลังบ้านแล้ว
          </p>
          <p className="text-xs text-gray-500 mt-2 mb-6">
            กรุณาแจ้งเจ้าของร้านหรือแอดมินให้อนุมัติสิทธิ์ให้คุณ จากนั้นกดปุ่มรีเฟรชด้านล่าง
          </p>
          <div className="flex gap-2 justify-center">
            <button
              onClick={() => checkUserRole(user)}
              className="px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-white font-medium text-sm cursor-pointer"
            >
              รีเฟรชตรวจสอบสิทธิ์
            </button>
            <button
              onClick={handleLogout}
              className="px-4 py-2.5 rounded-xl bg-gray-200 hover:bg-gray-300 text-gray-700 font-medium text-sm cursor-pointer"
            >
              ออกจากระบบ
            </button>
          </div>
        </div>
      </main>
    );
  }

  const isAdmin = role === "admin";

  // 4. เข้าสู่หน้าหลังบ้านสำเร็จ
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
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-gray-800">
                🍢 หลังบ้าน: ร้านนัดพบชาบูเสียบไม้ By ครูเต๊าะ
              </h1>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                  isAdmin
                    ? "bg-orange-100 text-orange-700"
                    : "bg-blue-100 text-blue-700"
                }`}
              >
                {isAdmin
                  ? "👑 แอดมิน (จัดการได้ทั้งหมด)"
                  : "🧑‍🍳 พนักงานร้าน (ดูข้อมูลอย่างเดียว)"}
              </span>
            </div>
            <p className="text-sm text-green-600 font-medium mt-1">
              ● {statusText} • ผู้ใช้งาน: {user.email}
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
              onClick={handleLogout}
              className="px-4 py-2 rounded-xl font-medium text-sm bg-gray-200 hover:bg-gray-300 text-gray-700 cursor-pointer"
            >
              ออกจากระบบ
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

        {/* ตารางรายชื่อ + ช่องค้นหา + วันที่/เวลาล่าสุด */}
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
                onClick={fetchMembersAndLogs}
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
                  <th className="py-3 px-2">อัปเดตล่าสุด</th>
                  {isAdmin && <th className="py-3 px-2 text-right">จัดการ</th>}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 5 : 4}
                      className="py-8 text-center text-gray-400"
                    >
                      กำลังโหลดข้อมูล...
                    </td>
                  </tr>
                ) : filteredMembers.length === 0 ? (
                  <tr>
                    <td
                      colSpan={isAdmin ? 5 : 4}
                      className="py-8 text-center text-gray-400"
                    >
                      ไม่พบข้อมูลสมาชิก
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((member) => {
                    const lastTime =
                      lastActivityMap.get(member.id) ||
                      member.updated_at ||
                      member.created_at;
                    return (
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
                        <td className="py-3 px-2 text-xs text-gray-500 whitespace-nowrap">
                          {formatThaiDateTime(lastTime)}
                        </td>
                        {isAdmin && (
                          <td className="py-3 px-2 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() =>
                                  handleUpdatePoints(
                                    member,
                                    1,
                                    "แอดมินเพิ่มแต้ม (+1)"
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
                                    "แอดมินเพิ่มแต้ม (+5)"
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
                                    "แอดมินลดแต้ม (-1)"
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
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* ตารางประวัติการทำรายการแต้ม (แสดงวันที่/เวลาทุกรายการ) */}
        <div className="bg-white rounded-2xl shadow p-5">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-bold text-gray-800">
              🕒 ประวัติการทำรายการแต้มล่าสุด
            </h2>
            <span className="text-xs text-gray-500">
              แสดงล่าสุด {logs.length} รายการ
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-gray-200 text-sm text-gray-500">
                  <th className="py-2.5 px-2">วันที่ / เวลา</th>
                  <th className="py-2.5 px-2">ลูกค้า</th>
                  <th className="py-2.5 px-2 text-center">จำนวนแต้ม</th>
                  <th className="py-2.5 px-2">หมายเหตุ</th>
                </tr>
              </thead>
              <tbody>
                {logs.length === 0 ? (
                  <tr>
                    <td
                      colSpan={4}
                      className="py-6 text-center text-gray-400 text-sm"
                    >
                      ยังไม่มีประวัติการทำรายการ
                    </td>
                  </tr>
                ) : (
                  logs.map((log) => {
                    const m = memberMap.get(log.member_id);
                    const isPositive = log.change_amount > 0;
                    return (
                      <tr
                        key={log.id}
                        className="border-b border-gray-100 hover:bg-gray-50 text-sm"
                      >
                        <td className="py-2.5 px-2 text-gray-500 whitespace-nowrap text-xs">
                          {formatThaiDateTime(log.created_at)}
                        </td>
                        <td className="py-2.5 px-2 font-medium text-gray-800">
                          {m ? `${m.nickname} (${m.contact})` : "สมาชิกที่ถูกลบแล้ว"}
                        </td>
                        <td className="py-2.5 px-2 text-center">
                          <span
                            className={`font-bold px-2 py-0.5 rounded-full text-xs ${
                              isPositive
                                ? "bg-green-100 text-green-700"
                                : "bg-red-100 text-red-700"
                            }`}
                          >
                            {isPositive
                              ? `+${log.change_amount}`
                              : log.change_amount}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 text-gray-600">
                          {log.note || "-"}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* โซนจัดการทีมงาน & สิทธิ์ (แสดงเฉพาะ Admin) */}
        {isAdmin && (
          <div className="bg-white rounded-2xl shadow p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-bold text-gray-800">
                👥 จัดการทีมงานและสิทธิ์การใช้งาน
              </h2>
              <button
                onClick={fetchTeam}
                className="text-sm font-medium text-orange-600 hover:text-orange-700 cursor-pointer"
              >
                รีเฟรชรายชื่อทีม
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-gray-200 text-sm text-gray-500">
                    <th className="py-2.5 px-2">ชื่อ</th>
                    <th className="py-2.5 px-2">อีเมล (Gmail)</th>
                    <th className="py-2.5 px-2 text-center">สิทธิ์ปัจจุบัน</th>
                    <th className="py-2.5 px-2 text-right">ปรับสิทธิ์</th>
                  </tr>
                </thead>
                <tbody>
                  {team.map((t) => (
                    <tr
                      key={t.email}
                      className="border-b border-gray-100 hover:bg-gray-50"
                    >
                      <td className="py-3 px-2 font-medium text-gray-800">
                        {t.name || "-"}
                      </td>
                      <td className="py-3 px-2 text-gray-600 text-sm">
                        {t.email}
                      </td>
                      <td className="py-3 px-2 text-center">
                        <span
                          className={`text-xs font-bold px-2.5 py-1 rounded-full ${
                            t.role === "admin"
                              ? "bg-orange-100 text-orange-700"
                              : t.role === "staff"
                              ? "bg-blue-100 text-blue-700"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {t.role === "admin"
                            ? "👑 แอดมิน"
                            : t.role === "staff"
                            ? "🧑‍🍳 พนักงาน"
                            : "⏳ รออนุมัติ"}
                        </span>
                      </td>
                      <td className="py-3 px-2 text-right">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          {t.role !== "staff" && (
                            <button
                              onClick={() =>
                                handleChangeTeamRole(t.email, "staff")
                              }
                              className="bg-blue-100 hover:bg-blue-200 text-blue-800 text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                            >
                              ให้เป็นพนักงาน
                            </button>
                          )}
                          {t.role !== "admin" && (
                            <button
                              onClick={() =>
                                handleChangeTeamRole(t.email, "admin")
                              }
                              className="bg-orange-100 hover:bg-orange-200 text-orange-800 text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                            >
                              ให้เป็นแอดมิน
                            </button>
                          )}
                          {t.email !== user.email?.toLowerCase() && (
                            <button
                              onClick={() => handleDeleteTeamMember(t.email)}
                              className="bg-gray-200 hover:bg-red-600 hover:text-white text-gray-600 text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                            >
                              ลบออก
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* โซนล้าง/เคลียร์ข้อมูลทั้งระบบ (แสดงเฉพาะ Admin) */}
        {isAdmin && (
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
        )}
      </div>
    </main>
  );
}