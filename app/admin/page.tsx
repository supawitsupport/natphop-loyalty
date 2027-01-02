"use client";

import { useEffect, useState, useRef, useMemo } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import type { User } from "@supabase/supabase-js";
import RedeemRewardDialog from "@/app/components/RedeemRewardDialog";
import AdminInstallPrompt from "@/app/components/AdminInstallPrompt";
import AddPointsDialog from "@/app/components/AddPointsDialog";
import PushNotificationButton from "../components/PushNotificationButton";
import { playApproveSound, playRejectSound } from "@/lib/sound";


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
  purchase_amount?: number | null;
  approval_status?: "pending" | "approved" | null;
  note: string | null;
  created_at: string;
};

type AdminUser = {
  email: string;
  name: string | null;
  role: "admin" | "staff" | "pending";
  created_at?: string;
};

const PRIMARY_ADMIN_EMAIL = "supawit.support@gmail.com";
const APP_VERSION = "2027-01-02-v1.0.1"; // เปลี่ยนเลขนี้ทุกครั้งที่อยากบังคับทุกเครื่องรีเฟรช อัพเดทระบบ

function getTeamRoleBadge(t: AdminUser) {
  if (t.role === "admin") {
    if (t.email.toLowerCase() === PRIMARY_ADMIN_EMAIL) {
      return {
        label: "👑 Administrator",
        className: "bg-purple-100 text-purple-700",
      };
    }
    return {
      label: "🏠 เจ้าของร้าน/หุ้นส่วน",
      className: "bg-orange-100 text-orange-700",
    };
  }
  if (t.role === "staff") {
    return {
      label: "🧑‍🍳 พนักงาน",
      className: "bg-blue-100 text-blue-700",
    };
  }
  return {
    label: "⏳ รออนุมัติ",
    className: "bg-amber-100 text-amber-800",
  };
}
// จัดรูปแบบเบอร์โทรเป็น 081-234-5678 (ถ้าเป็นอีเมลจะแสดงตามเดิม)
function formatContact(contact: string) {
  const digits = contact.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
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
// แปลง ISO String เป็นรูปแบบ YYYY-MM-DDTHH:mm สำหรับช่อง <input type="datetime-local">
function toDateTimeLocalValue(dateStr?: string | null) {
  const date = dateStr ? new Date(dateStr) : new Date();
  if (isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const LIMIT_OPTIONS = [
  { value: 1, label: "วันละ 1 ครั้ง" },
  { value: 2, label: "วันละ 2 ครั้ง" },
  { value: 3, label: "วันละ 3 ครั้ง" },
  { value: 5, label: "วันละ 5 ครั้ง" },
  { value: 0, label: "ไม่จำกัด" },
];

export default function AdminPage() {
  const [authLoading, setAuthLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [role, setRole] = useState<"admin" | "staff" | "pending" | null>(null);
  const [authError, setAuthError] = useState("");
  const [pendingRaffleCount, setPendingRaffleCount] = useState(0);

  const [members, setMembers] = useState<Member[]>([]);
  const [logs, setLogs] = useState<PointLog[]>([]);
  const [pendingPointLogs, setPendingPointLogs] = useState<PointLog[]>([]);
  const [lifetimePointsMap, setLifetimePointsMap] = useState(new Map());

  const [totalPurchaseMap, setTotalPurchaseMap] = useState(new Map<string, number>());

  const [team, setTeam] = useState<AdminUser[]>([]);
  const [showTeam, setShowTeam] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [statusText, setStatusText] = useState("กำลังเชื่อมต่อแจ้งเตือนสด...");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [latestAlert, setLatestAlert] = useState<string | null>(null);

  const [dailyLimit, setDailyLimit] = useState<number>(1);
  const [savingLimit, setSavingLimit] = useState(false);

  const [pointsPerBaht, setPointsPerBaht] = useState<string>("50");
  const [savingRate, setSavingRate] = useState(false);

  const [showLogs, setShowLogs] = useState(false);
  const [showAddPointsDialog, setShowAddPointsDialog] = useState(false);

  const [showStaffQR, setShowStaffQR] = useState(false);
  const [showCustomerQR, setShowCustomerQR] = useState(false);

  const [editingMember, setEditingMember] = useState<Member | null>(null);
  const [editNickname, setEditNickname] = useState("");
  const [editContact, setEditContact] = useState("");
  const [editPoints, setEditPoints] = useState<string>("0");
  const [editUpdatedAt, setEditUpdatedAt] = useState<string>("");
  const [savingEdit, setSavingEdit] = useState(false);

  // State สำหรับแก้ไขรายการแต้มย้อนหลัง
  const [editingLog, setEditingLog] = useState<PointLog | null>(null);
  const [editLogAmount, setEditLogAmount] = useState<string>("0");
  const [editLogPurchase, setEditLogPurchase] = useState<string>("0");
  const [editLogNote, setEditLogNote] = useState<string>("");
  const [editLogDate, setEditLogDate] = useState<string>("");
  const [savingLogEdit, setSavingLogEdit] = useState(false);

  const [selectedMemberForRedeem, setSelectedMemberForRedeem] =
    useState<Member | null>(null);
  const [minPointsRequired, setMinPointsRequired] = useState<number | null>(
    null
  );

  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    const savedSound = localStorage.getItem("natphop_admin_sound");
    if (savedSound === "false") {
      setSoundEnabled(false);
    } else {
      setSoundEnabled(true);
    }
  }, []);

  useEffect(() => {
    const unlockAudio = () => {
      try {
        const AudioContextClass =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext })
            .webkitAudioContext;
        if (!AudioContextClass) return;
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioContextClass();
        }
        if (audioCtxRef.current.state === "suspended") {
          audioCtxRef.current.resume().catch(() => {});
        }
      } catch {
        // ข้ามหากเบราว์เซอร์ไม่รองรับ
      }
    };
    

    window.addEventListener("pointerdown", unlockAudio, { once: true });
    window.addEventListener("touchstart", unlockAudio, { once: true });
    window.addEventListener("keydown", unlockAudio, { once: true });

    return () => {
      window.removeEventListener("pointerdown", unlockAudio);
      window.removeEventListener("touchstart", unlockAudio);
      window.removeEventListener("keydown", unlockAudio);
    };
    
  }, []);
  // บังคับรีเฟรชและล้าง Cache อัตโนมัติเมื่อมีการอัปเดตเวอร์ชันใหม่
useEffect(() => {
  if (typeof window === "undefined") return;
  const savedVersion = localStorage.getItem("natphop_admin_version");

  if (savedVersion !== APP_VERSION) {
    localStorage.setItem("natphop_admin_version", APP_VERSION);

    if (savedVersion) {
      if (typeof caches !== "undefined") {
        caches
          .keys()
          .then((names) => Promise.all(names.map((n) => caches.delete(n))))
          .finally(() => window.location.reload());
      } else {
        window.location.reload();
      }
    }
  }
}, []);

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
    setPendingPointLogs([]);
    setTeam([]);
  };

  const handleCopyStaffInvite = async () => {
  const url = `${window.location.origin}/admin`;
  const shareText = `ลิงก์ติดตั้งแอปหลังร้าน (นัดพบชาบูเสียบไม้ By ครูเต๊าะ)\nกดเปิดลิงก์นี้แล้วเลือก "ติดตั้งแอปหลังร้าน" หรือ "เพิ่มไปยังหน้าจอโฮม" ได้เลย:`;

  // ถ้าเป็นมือถือหรือเบราว์เซอร์ที่รองรับเมนูแชร์ (Web Share API)
  if (typeof navigator !== "undefined" && navigator.share) {
    try {
      await navigator.share({
        title: "ติดตั้งแอปหลังร้าน นัดพบชาบูเสียบไม้",
        text: shareText,
        url,
      });
      return;
    } catch {
      // กรณีผู้ใช้กดยกเลิกหน้าต่างแชร์ ไม่ต้องทำอะไร
      return;
    }
  }

  // Fallback สำหรับคอมพิวเตอร์ที่ไม่มีเมนูแชร์ -> คัดลอกให้อัตโนมัติ
  const fullText = `${shareText}\n${url}`;
  try {
    await navigator.clipboard.writeText(fullText);
    setLatestAlert("📋 คัดลอกลิงก์แล้ว (อุปกรณ์นี้ไม่รองรับเมนูแชร์) นำไปวางส่งได้เลย");
    setTimeout(() => setLatestAlert(null), 5000);
  } catch {
    window.prompt("คัดลอกข้อความนี้ไปส่งให้พนักงาน:", fullText);
  }
};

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
    const today = new Date().toISOString().split("T")[0];
    const [
      membersRes,
      logsRes,
      pendingRes,
      earnedRes,
      settingRes,
      ppbRes,
      rewardsRes,
          ] = await Promise.all([
      supabase
        .from("members")
        .select("*")
        .order("points", { ascending: false }),
      supabase
        .from("point_logs")
        .select("*")
        .neq("approval_status", "pending")
        .order("created_at", { ascending: false })
        .limit(50),
      supabase
        .from("point_logs")
        .select("*")
        .eq("approval_status", "pending")
        .order("created_at", { ascending: true }),
      supabase
        .from("point_logs")
        .select("member_id, change_amount, approval_status, purchase_amount")
        .gt("change_amount", 0),
      supabase
        .from("settings")
        .select("value")
        .eq("key", "daily_scan_limit")
        .maybeSingle(),
      supabase
        .from("settings")
        .select("value")
        .eq("key", "points_per_baht")
        .maybeSingle(),
      supabase
        .from("rewards")
        .select("points_required, start_date, end_date, is_active")
        .eq("is_active", true),
        
    ]);
    if (!membersRes.error && membersRes.data) {
      setMembers(membersRes.data);
    }
    if (!logsRes.error && logsRes.data) {
      setLogs(logsRes.data as PointLog[]);
    }
    if (!pendingRes.error && pendingRes.data) {
      setPendingPointLogs(pendingRes.data as PointLog[]);
    }
    if (!earnedRes.error && earnedRes.data) {
      const map = new Map<string, number>();
      const purchaseMap = new Map<string, number>();
      for (const row of earnedRes.data) {
        if (row.approval_status === "pending") continue;
        const prev = map.get(row.member_id) || 0;
        map.set(row.member_id, prev + (row.change_amount || 0));

        const prevPurchase = purchaseMap.get(row.member_id) || 0;
        purchaseMap.set(
          row.member_id,
          prevPurchase + (Number(row.purchase_amount) || 0)
        );
      }
      setLifetimePointsMap(map);
      setTotalPurchaseMap(purchaseMap);
    }

    if (!logsRes.error && logsRes.data) {
      setLogs(logsRes.data as PointLog[]);
    }
    if (!pendingRes.error && pendingRes.data) {
      setPendingPointLogs(pendingRes.data as PointLog[]);
    }
    if (!earnedRes.error && earnedRes.data) {
      const map = new Map<string, number>();
      for (const row of earnedRes.data) {
        if (row.approval_status === "pending") continue;
        const prev = map.get(row.member_id) || 0;
        map.set(row.member_id, prev + (row.change_amount || 0));
      }
      setLifetimePointsMap(map);
    }
    if (!settingRes.error && settingRes.data?.value !== undefined) {
      const parsed = parseInt(String(settingRes.data.value), 10);
      if (!isNaN(parsed)) setDailyLimit(parsed);
    }
    if (!ppbRes.error && ppbRes.data?.value !== undefined) {
      setPointsPerBaht(String(ppbRes.data.value));
    }
    if (!rewardsRes.error && rewardsRes.data) {
      const activeRewards = rewardsRes.data.filter((r) => {
        const started = !r.start_date || r.start_date <= today;
        const notExpired = !r.end_date || r.end_date >= today;
        return started && notExpired;
      });
      if (activeRewards.length > 0) {
        const minPts = Math.min(...activeRewards.map((r) => r.points_required));
        setMinPointsRequired(minPts);
        
      } else {
        setMinPointsRequired(null);
      }
    }
    const { count: pendingRaffle } = await supabase
      .from("raffle_entries")
      .select("id", { count: "exact", head: true })
      .eq("approval_status", "pending");

    setPendingRaffleCount(pendingRaffle || 0);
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
      .channel("admin-realtime")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "point_logs" },
        (payload) => {
          fetchMembersAndLogs();
          const isPending = payload.new?.approval_status === "pending";
          const note = payload.new?.note || "มีการอัปเดตแต้มใหม่";
          const amount = payload.new?.change_amount ?? 0;
          setLatestAlert(
            isPending
              ? `⏳ มีรายการขอรับแต้มรออนุมัติใหม่: ${note}`
              : `${note} (${amount > 0 ? `+${amount}` : amount} แต้ม)`
          );
          setTimeout(() => setLatestAlert(null), 6000);
          if (soundEnabled) {
            playNotificationSound();
          }
        }
      )
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "admin_users" },
        (payload) => {
          if (role === "admin") {
            fetchTeam();
            const newEmail = payload.new?.email || "พนักงานใหม่";
            setLatestAlert(`👤 มีพนักงานลงทะเบียนรออนุมัติ: ${newEmail}`);
            if (soundEnabled) {
              playNotificationSound();
            }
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
    localStorage.setItem("natphop_admin_sound", String(next));
    if (next) {
      playNotificationSound();
    }
  };

  const handleSaveDailyLimit = async (newLimit: number) => {
    if (role !== "admin") return;
    setSavingLimit(true);
    setDailyLimit(newLimit);

    const { error } = await supabase
      .from("settings")
      .upsert(
        { key: "daily_scan_limit", value: String(newLimit) },
        { onConflict: "key" }
      );

    if (error) {
      alert(`บันทึกการตั้งค่าไม่สำเร็จ: ${error.message}`);
    }
    setSavingLimit(false);
  };

  const handleSavePointsRate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (role !== "admin") return;
    const val = Math.max(1, parseInt(pointsPerBaht, 10) || 50);
    setSavingRate(true);

    const { error } = await supabase
      .from("settings")
      .upsert(
        { key: "points_per_baht", value: String(val) },
        { onConflict: "key" }
      );

    if (error) {
      alert(`บันทึกเรทแต้มไม่สำเร็จ: ${error.message}`);
    } else {
      setPointsPerBaht(String(val));
      setLatestAlert(`บันทึกเงื่อนไขใหม่เรียบร้อย: ทุกๆ ${val} บาท = 1 แต้ม`);
      setTimeout(() => setLatestAlert(null), 4000);
    }
    setSavingRate(false);
  };

  // อนุมัติแต้มจากยอดซื้อที่ลูกค้าส่งเข้ามา
  const handleApprovePointLog = async (log: PointLog) => {
    const member = members.find((m) => m.id === log.member_id);
    if (!member) {
      alert("ไม่พบข้อมูลสมาชิกของรายการนี้");
      return;
    }

    const newPoints = (member.points || 0) + log.change_amount;

    const { error: memErr } = await supabase
      .from("members")
      .update({
        points: newPoints,
        updated_at: new Date().toISOString(),
      })
      .eq("id", member.id);

    if (memErr) {
      alert(`อัปเดตแต้มสมาชิกไม่สำเร็จ: ${memErr.message}`);
      return;
    }

    const { error: logErr } = await supabase
      .from("point_logs")
      .update({
        approval_status: "approved",
        note: `อนุมัติแล้ว: ยอดซื้อ ${(log.purchase_amount || 0).toLocaleString()} บาท (+${log.change_amount} แต้ม)`,
      })
      .eq("id", log.id);

    if (logErr) {
      alert(`อัปเดตสถานะรายการไม่สำเร็จ: ${logErr.message}`);
      return;
    }
playApproveSound();
    setLatestAlert(
      `✅ อนุมัติ +${log.change_amount} แต้ม ให้คุณ${member.nickname} เรียบร้อย!`
    );
    setTimeout(() => setLatestAlert(null), 4000);
    fetchMembersAndLogs();
  };

  // ปฏิเสธ/ลบรายการขอรับแต้มที่รออนุมัติ
  const handleRejectPointLog = async (log: PointLog) => {
    const ok = window.confirm(
      `ต้องการปฏิเสธและลบรายการขอรับ +${log.change_amount} แต้มนี้ใช่หรือไม่?`
    );
    if (!ok) return;

    const { error } = await supabase
      .from("point_logs")
      .delete()
      .eq("id", log.id);

    if (error) {
      alert(`ลบรายการไม่สำเร็จ: ${error.message}`);
      return;
    }
playRejectSound();
    fetchMembersAndLogs();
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
      .update({
        points: newPoints,
        updated_at: new Date().toISOString(),
      })
      .eq("id", member.id);

    if (updateError) {
      alert(`อัปเดตแต้มไม่สำเร็จ: ${updateError.message}`);
      return;
    }

    await supabase.from("point_logs").insert({
      member_id: member.id,
      change_amount: delta,
      note,
      approval_status: "approved",
    });

    fetchMembersAndLogs();
  };

  const handleResetMemberPoints = async (member: Member) => {
    if (role !== "admin" || member.points === 0) return;
    const confirmed = window.confirm(
      `ยืนยันรีเซ็ตแต้มของ "${member.nickname} (${formatContact(
        member.contact
      )})" จาก ${member.points} แต้ม เป็น 0 แต้ม หรือไม่?`
    );
    if (!confirmed) return;

    const { error } = await supabase
      .from("members")
      .update({
        points: 0,
        updated_at: new Date().toISOString(),
      })
      .eq("id", member.id);

    if (error) {
      alert(`รีเซ็ตแต้มไม่สำเร็จ: ${error.message}`);
      return;
    }

    await supabase.from("point_logs").insert({
      member_id: member.id,
      change_amount: -member.points,
      note: "แอดมินรีเซ็ตแต้มเป็น 0",
      approval_status: "approved",
    });

    fetchMembersAndLogs();
  };

  const handleDeleteMember = async (member: Member) => {
    if (role !== "admin") return;
    const confirmed = window.confirm(
      `ยืนยันลบรายชื่อ "${member.nickname} (${formatContact(
        member.contact
      )})" ออกจากระบบหรือไม่?`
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

  const openEditMember = (member: Member) => {
    setEditingMember(member);
    setEditNickname(member.nickname);
    setEditContact(member.contact);
    setEditPoints(String(member.points || 0));
    setEditUpdatedAt(toDateTimeLocalValue(member.updated_at || member.created_at));
  };

  const handleSaveEditMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember || role !== "admin") return;

    const cleanName = editNickname.trim();
    const rawContact = editContact.trim();
    const parsedPoints = Math.max(0, parseInt(editPoints, 10) || 0);
    const updatedAtIso = editUpdatedAt
      ? new Date(editUpdatedAt).toISOString()
      : new Date().toISOString();

    if (!cleanName || !rawContact) {
      alert("กรุณากรอกชื่อเล่นและเบอร์โทร/อีเมลให้ครบถ้วน");
      return;
    }

    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawContact);
    const digitsOnly = rawContact.replace(/\D/g, "");
    const isPhone = digitsOnly.length === 10 && digitsOnly.startsWith("0");
    const normalizedContact = isEmail
      ? rawContact.toLowerCase()
      : isPhone
      ? digitsOnly
      : rawContact;

    setSavingEdit(true);

    if (normalizedContact !== editingMember.contact) {
      const { data: dup } = await supabase
        .from("members")
        .select("id, nickname")
        .eq("contact", normalizedContact)
        .neq("id", editingMember.id)
        .maybeSingle();

      if (dup) {
        alert(`เบอร์/อีเมลนี้ถูกใช้งานแล้วโดยคุณ "${dup.nickname}" ครับ`);
        setSavingEdit(false);
        return;
      }
    }

    const { error } = await supabase
      .from("members")
      .update({
        nickname: cleanName,
        contact: normalizedContact,
        points: parsedPoints,
        updated_at: updatedAtIso,
      })
      .eq("id", editingMember.id);

    setSavingEdit(false);

    if (error) {
      alert(`แก้ไขข้อมูลไม่สำเร็จ: ${error.message}`);
      return;
    }

    setLatestAlert(`✅ อัปเดตข้อมูลคุณ "${cleanName}" เรียบร้อยแล้ว!`);
    setTimeout(() => setLatestAlert(null), 4000);
    setEditingMember(null);
    fetchMembersAndLogs();
  };

  // เปิดหน้าต่างแก้ไขรายการแต้ม (ย้อนหลังได้)
  const openEditLog = (log: PointLog) => {
    setEditingLog(log);
    setEditLogAmount(String(log.change_amount ?? 0));
    setEditLogPurchase(String(log.purchase_amount ?? 0));
    setEditLogNote(log.note || "");
    setEditLogDate(toDateTimeLocalValue(log.created_at));
  };

  // บันทึกการแก้ไขรายการแต้ม พร้อมคำนวณส่วนต่างให้แต้มคงเหลือสมาชิกอัตโนมัติ
  const handleSaveEditLog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingLog || role !== "admin") return;

    const newAmount = parseInt(editLogAmount, 10) || 0;
    const newPurchase = Math.max(0, parseFloat(editLogPurchase) || 0);
    const oldAmount = editingLog.change_amount || 0;
    const diff = newAmount - oldAmount;
    const newCreatedAt = editLogDate
      ? new Date(editLogDate).toISOString()
      : editingLog.created_at;

    setSavingLogEdit(true);

    const { error: logErr } = await supabase
      .from("point_logs")
      .update({
        change_amount: newAmount,
        purchase_amount: newPurchase,
        note: editLogNote.trim() || null,
        created_at: newCreatedAt,
      })
      .eq("id", editingLog.id);

    if (logErr) {
      alert(`แก้ไขรายการแต้มไม่สำเร็จ: ${logErr.message}`);
      setSavingLogEdit(false);
      return;
    }

    // ถ้าจำนวนแต้มเปลี่ยน ให้ปรับแต้มคงเหลือของสมาชิกด้วยส่วนต่าง
    if (diff !== 0) {
      const member = members.find((m) => m.id === editingLog.member_id);
      if (member) {
        const nextPoints = Math.max(0, (member.points || 0) + diff);
        await supabase
          .from("members")
          .update({ points: nextPoints })
          .eq("id", member.id);
      }
    }

    setSavingLogEdit(false);
    setLatestAlert("✅ แก้ไขรายการแต้มและอัปเดตยอดรวมเรียบร้อยแล้ว!");
    setTimeout(() => setLatestAlert(null), 4000);
    setEditingLog(null);
    fetchMembersAndLogs();
  };

  // ลบรายการแต้ม (เช่น กรณีสแกนซ้ำ) พร้อมหักแต้มออกจากยอดคงเหลือของสมาชิก
  const handleDeleteLog = async (log: PointLog) => {
    if (role !== "admin") return;
    const member = members.find((m) => m.id === log.member_id);
    const ok = window.confirm(
      `ยืนยันลบรายการแต้ม (${
        log.change_amount > 0 ? `+${log.change_amount}` : log.change_amount
      } แต้ม) นี้ใช่หรือไม่?\n${
        member
          ? `ระบบจะปรับแต้มคงเหลือของคุณ "${member.nickname}" ให้อัตโนมัติ`
          : ""
      }`
    );
    if (!ok) return;

    const { error } = await supabase
      .from("point_logs")
      .delete()
      .eq("id", log.id);

    if (error) {
      alert(`ลบรายการไม่สำเร็จ: ${error.message}`);
      return;
    }

    if (member && log.approval_status !== "pending") {
      const nextPoints = Math.max(
        0,
        (member.points || 0) - (log.change_amount || 0)
      );
      await supabase
        .from("members")
        .update({ points: nextPoints })
        .eq("id", member.id);
    }

    setLatestAlert("🗑️ ลบรายการแต้มและปรับยอดรวมเรียบร้อยแล้ว!");
    setTimeout(() => setLatestAlert(null), 4000);
    fetchMembersAndLogs();
  };

 const handleResetAllPoints = async () => {
  const confirmText = window.prompt(
    `⚠️ ยืนยันรีเซ็ตแต้มสมาชิกทุกคน (${members.length} คน) ให้เป็น 0 หรือไม่?\n\nพิมพ์คำว่า "RESET" เพื่อยืนยัน:`
  );
  if (confirmText !== "RESET") {
    if (confirmText !== null) alert("คำยืนยันไม่ถูกต้อง ยกเลิกการรีเซ็ตแต้มแล้วครับ");
    return;
  }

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
  const confirmText = window.prompt(
    `🚨 อันตราย! ข้อมูลลูกค้าทั้งหมด (${members.length} คน) และประวัติแต้มจะถูกลบถาวร\n\nพิมพ์คำว่า "DELETE" เพื่อยืนยัน:`
  );
  if (confirmText !== "DELETE") {
    if (confirmText !== null) alert("คำยืนยันไม่ถูกต้อง ยกเลิกการล้างข้อมูลแล้วครับ");
    return;
  }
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

  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.id, m])),
    [members]
  );

  const lastActivityMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const log of logs) {
      if (!map.has(log.member_id)) {
        map.set(log.member_id, log.created_at);
      }
    }
    return map;
  }, [logs]);

  const filteredMembers = members.filter((m) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const qDigits = q.replace(/\D/g, "");
    return (
      m.nickname.toLowerCase().includes(q) ||
      m.contact.toLowerCase().includes(q) ||
      formatContact(m.contact).toLowerCase().includes(q) ||
      (qDigits.length > 0 && m.contact.includes(qDigits))
    );
  });

  const totalPoints = members.reduce((sum, m) => sum + (m.points || 0), 0);
  const pendingCount = team.filter((t) => t.role === "pending").length;

  // รวมจำนวนรายการที่ค้างดำเนินการทั้งหมด (แต้มรออนุมัติ + พนักงานรออนุมัติ)
  const totalPendingAlerts =
    pendingPointLogs.length + (role === "admin" ? pendingCount : 0);

  // อัปเดตตัวเลขสีแดง (Badge) บนไอคอนแอปบนหน้าจอมือถือ/คอมพิวเตอร์
  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const nav = navigator as Navigator & {
      setAppBadge?: (count?: number) => Promise<void>;
      clearAppBadge?: () => Promise<void>;
    };

    if (totalPendingAlerts > 0 && nav.setAppBadge) {
      nav.setAppBadge(totalPendingAlerts).catch(() => {});
    } else if (nav.clearAppBadge) {
      nav.clearAppBadge().catch(() => {});
    }
  }, [totalPendingAlerts]);

  if (authLoading) {
    return (
      <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
        <p className="text-gray-600 font-medium">
          กำลังตรวจสอบสิทธิ์เข้าใช้งาน...
        </p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
        <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl border-t-4 border-orange-500 p-8 text-center">
          <div className="text-4xl mb-2">🍢</div>
          <h1 className="text-xl font-bold text-gray-800">
            ระบบหลังร้าน: นัดพบชาบูเสียบไม้ By ครูเต๊าะ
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
        </div><AdminInstallPrompt />
      </main>
    );
  }

  if (role === "pending" || !role) {
    return (
      <main className="min-h-screen bg-[#FFF7ED] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border-t-4 border-amber-500 p-8 text-center">
          <div className="text-4xl mb-2">⏳</div>
          <h1 className="text-xl font-bold text-gray-800">
            รอเจ้าของร้านอนุมัติสิทธิ์
          </h1>
          <p className="text-sm text-gray-600 mt-2">
            บัญชี{" "}
            <span className="font-semibold text-gray-800">{user.email}</span>{" "}
            ได้ส่งคำขอเข้าใช้งานระบบหลังบ้านแล้ว
          </p>
          <p className="text-xs text-gray-500 mt-2 mb-6">
            กรุณาแจ้งเจ้าของร้านหรือแอดมินให้อนุมัติสิทธิ์ให้คุณ จากนั้นกดปุ่มรีเฟรชด้านล่าง
          </p>
          <div className="flex flex-wrap gap-2 justify-center">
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

  return (
    <main className="min-h-screen bg-gray-100 p-3 sm:p-5 md:p-8 overflow-x-hidden">
      <div className="w-full max-w-6xl mx-auto space-y-4 sm:space-y-5">
        {/* แจ้งเตือนลอย (Toast ลอยติดขอบบนกลางจอ ไม่ว่าจะเลื่อนลงไปตรงไหนก็เห็น) */}
        {latestAlert && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-lg bg-green-600 text-white px-4 py-3 rounded-2xl shadow-2xl flex items-center justify-between gap-2 text-sm">
            <span className="font-medium break-words">🔔 {latestAlert}</span>
            <button
              onClick={() => setLatestAlert(null)}
              className="text-xs underline shrink-0 cursor-pointer"
            >
              ปิด
            </button>
          </div>
        )}

        {/* แถบเตือนพนักงานลงทะเบียนใหม่รออนุมัติ */}
        {isAdmin && pendingCount > 0 && (
          <div className="bg-amber-50 border border-amber-300 text-amber-900 px-4 py-3 rounded-2xl shadow-sm flex items-center justify-between gap-2 text-sm">
            <span className="font-semibold">
              ⏳ มีพนักงานลงทะเบียนรออนุมัติสิทธิ์ {pendingCount} คน
              (เลื่อนลงไปกดอนุมัติที่ส่วนจัดการทีมงานได้เลย)
            </span>
          </div>
        )}

        {/* ส่วนหัว (Header) */}
        <div className="bg-white rounded-2xl shadow p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-lg sm:text-2xl font-bold text-gray-800 leading-tight">
                🍢 ระบบหลังร้าน: นัดพบชาบูเสียบไม้ By ครูเต๊าะ
              </h1>
              <span
                className={`text-xs font-bold px-2.5 py-0.5 rounded-full whitespace-nowrap ${
                  isAdmin
                    ? user.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL
                      ? "bg-purple-100 text-purple-700"
                      : "bg-orange-100 text-orange-700"
                    : "bg-blue-100 text-blue-700"
                }`}
              >
                {isAdmin
                  ? user.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL
                    ? "👑 Admin/ผูดูแลระบบ"
                    : "🏠 เจ้าของร้าน/หุ้นส่วน"
                  : "🧑‍🍳 พนักงานร้าน"}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-green-600 font-medium mt-1.5 break-all">
              ● {statusText} • {user.email}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 lg:pt-0">
            {isAdmin && (
              <Link
                href="/admin/rewards"
                className="flex-1 sm:flex-none text-center px-3.5 py-2 rounded-xl font-medium text-xs sm:text-sm bg-orange-500 hover:bg-orange-600 text-white transition whitespace-nowrap"
              >
                🎁 จัดการของรางวัล
              </Link>
            )}
            <Link
  href="/admin/raffle"
  className="relative bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold px-4 py-2.5 rounded-xl transition shadow-sm"
>
  🎉 ระบบจับฉลาก
  {pendingRaffleCount > 0 && (
    <span className="absolute -top-2 -right-2 min-w-[22px] h-[22px] px-1 flex items-center justify-center rounded-full bg-red-600 text-white text-xs font-bold shadow-md">
      {pendingRaffleCount}
    </span>
  )}
</Link>
            
            <button
              onClick={handleToggleSound}
              className={`flex-1 sm:flex-none px-3.5 py-2 rounded-xl font-medium text-xs sm:text-sm cursor-pointer whitespace-nowrap transition ${
                soundEnabled
                  ? "bg-green-100 text-green-700 border border-green-300"
                  : "bg-gray-200 text-gray-600"
              }`}
            >
              {soundEnabled ? "🔊 เปิดเสียงแจ้งเตือนแล้ว" : "🔇 ปิดเสียงแจ้งเตือน"}
            </button>
            <button
              onClick={handleLogout}
              className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl font-medium text-xs sm:text-sm bg-gray-200 hover:bg-gray-300 text-gray-700 cursor-pointer whitespace-nowrap"
            >
              ออกจากระบบ
            </button>
          </div>
        </div>

        {/* สรุปยอด */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl shadow p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-gray-500">สมาชิกทั้งหมด</p>
            <p className="text-2xl sm:text-3xl font-bold text-gray-800 mt-1">
              {members.length}{" "}
              <span className="text-sm sm:text-base font-normal text-gray-500">
                คน
              </span>
            </p>
          </div>
          <div className="bg-white rounded-2xl shadow p-4 sm:p-5">
            <p className="text-xs sm:text-sm text-gray-500">
              แต้มคงเหลือรวม
            </p>
            <p className="text-2xl sm:text-3xl font-bold text-orange-600 mt-1">
              {totalPoints}{" "}
              <span className="text-sm sm:text-base font-normal text-gray-500">
                แต้ม
              </span>
            </p>
          </div>
          <div className="bg-white rounded-2xl shadow p-4 sm:p-5 col-span-2 sm:col-span-1">
            <p className="text-xs sm:text-sm text-gray-500">
              รายการขอรับแต้มรออนุมัติ
            </p>
            <p
              className={`text-2xl sm:text-3xl font-bold mt-1 ${
                pendingPointLogs.length > 0 ? "text-amber-600" : "text-gray-400"
              }`}
            >
              {pendingPointLogs.length}{" "}
              <span className="text-sm sm:text-base font-normal text-gray-500">
                รายการ
              </span>
            </p>
          </div>
        </div>

        {/* กล่องอนุมัติแต้มจากยอดซื้อ (แสดงเด่นด้านบนเมื่อมีรายการรออนุมัติ) */}
        {pendingPointLogs.length > 0 && (
          <div className="bg-amber-50 border-2 border-amber-300 rounded-2xl shadow p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-bold text-amber-900">
                ⏳ อนุมัติแต้มจากยอดซื้อ ({pendingPointLogs.length} รายการ)
              </h2>
              <button
                onClick={fetchMembersAndLogs}
                className="text-xs font-semibold text-amber-800 bg-white border border-amber-300 px-3 py-1 rounded-xl cursor-pointer"
              >
                รีเฟรช
              </button>
            </div>
            <div className="space-y-2">
              {pendingPointLogs.map((log) => {
                const m = memberMap.get(log.member_id);
                return (
                  <div
                    key={log.id}
                    className="bg-white border border-amber-200 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-gray-800 text-sm">
                        {m
                          ? `คุณ${m.nickname} (${formatContact(m.contact)})`
                          : "ไม่พบข้อมูลสมาชิก"}
                      </p>
                      <p className="text-xs text-gray-600 mt-0.5">
                        ยอดซื้อ:{" "}
                        <b className="text-gray-800">
                          {(log.purchase_amount || 0).toLocaleString()} บาท
                        </b>{" "}
                        • ขอรับ{" "}
                        <b className="text-orange-600">
                          +{log.change_amount} แต้ม
                        </b>
                      </p>
                      <p className="text-[11px] text-gray-400 mt-0.5">
                        {formatThaiDateTime(log.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => handleApprovePointLog(log)}
                        className="flex-1 sm:flex-none bg-green-600 hover:bg-green-700 text-white text-xs font-bold px-4 py-2 rounded-xl cursor-pointer transition"
                      >
                        ✅ อนุมัติ +{log.change_amount} แต้ม
                      </button>
                      <button
                        onClick={() => handleRejectPointLog(log)}
                        className="bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 text-xs font-semibold px-3 py-2 rounded-xl cursor-pointer transition"
                      >
                        ปฏิเสธ
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ตั้งค่าเรทแต้ม & ป้องกันสแกนซ้ำ (เฉพาะ Admin) */}
        {isAdmin && (
          <div className="grid md:grid-cols-2 gap-4">
            <form
              onSubmit={handleSavePointsRate}
              className="bg-white rounded-2xl shadow p-4 sm:p-5 space-y-3"
            >
              <div>
                <h2 className="text-base font-bold text-gray-800">
                  💰 ตั้งค่าอัตราการให้แต้มสะสม
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  ลูกค้าซื้อครบกี่บาทจะได้ 1 แต้ม (ค่าเริ่มต้น 50 บาท = 1 แต้ม)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm text-gray-600 whitespace-nowrap">
                  ทุกๆ
                </span>
                <input
                  type="number"
                  min={1}
                  value={pointsPerBaht}
                  onChange={(e) => setPointsPerBaht(e.target.value)}
                  className="w-24 px-3 py-2 rounded-xl border border-gray-300 text-sm font-bold text-center text-gray-800"
                />
                <span className="text-sm text-gray-600 whitespace-nowrap">
                  บาท = 1 แต้ม
                </span>
                <button
                  type="submit"
                  disabled={savingRate}
                  className="ml-auto bg-orange-500 hover:bg-orange-600 text-white text-xs font-semibold px-4 py-2 rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {savingRate ? "กำลังบันทึก..." : "บันทึก"}
                </button>
              </div>
            </form>

            <div className="bg-white rounded-2xl shadow p-4 sm:p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                <div>
                  <h2 className="text-base font-bold text-gray-800">
                    🛡️ จำกัดการสแกนต่อวัน (โหมดเก่า)
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {savingLimit
                      ? "กำลังบันทึก..."
                      : dailyLimit === 0
                      ? "ปัจจุบัน: ไม่จำกัด"
                      : `ปัจจุบัน: วันละ ${dailyLimit} ครั้ง`}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                {LIMIT_OPTIONS.map((opt) => {
                  const isActive = dailyLimit === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      disabled={savingLimit}
                      onClick={() => handleSaveDailyLimit(opt.value)}
                      className={`py-2 px-2 rounded-xl text-[11px] font-semibold transition cursor-pointer border ${
                        isActive
                          ? "bg-orange-500 text-white border-orange-500 shadow-sm"
                          : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-orange-50"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* รายชื่อสมาชิก & แต้มสะสม */}
        <div className="bg-white rounded-2xl shadow p-4 sm:p-5">
          <div className="flex flex-col gap-3 mb-4">
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-gray-800">
                รายชื่อสมาชิก & แต้มสะสม
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                แสดงทั้ง &quot;แต้มคงเหลือ&quot; และ &quot;แต้มสะสมรวม&quot;
                (ไม่ถูกหักตอนแลกส่วนลด 50 บาท)
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหาชื่อเล่น หรือเบอร์โทร..."
                className="w-full sm:flex-1 sm:max-w-xs px-3.5 py-2 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
              />
              <div className="flex flex-wrap items-center gap-2">
                <button
                  onClick={fetchMembersAndLogs}
                  className="text-xs sm:text-sm font-medium text-orange-600 hover:text-orange-700 bg-orange-50 px-3 py-2 rounded-xl whitespace-nowrap cursor-pointer"
                >
                  รีเฟรช
                </button>
                <button
                  onClick={() => setShowAddPointsDialog(true)}
                  className="flex-1 sm:flex-none text-xs sm:text-sm font-bold text-white bg-orange-500 hover:bg-orange-600 px-3 py-2 rounded-xl whitespace-nowrap cursor-pointer shadow-sm"
                >
                  + เพิ่มแต้มหน้าร้าน
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowStaffQR(false);
                    setShowCustomerQR(true);
                  }}
                  className="flex-1 sm:flex-none text-xs sm:text-sm font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 border border-orange-200 px-3 py-2 rounded-xl whitespace-nowrap cursor-pointer"
                >
                  📱 QR ลูกค้า
                </button>
              </div>
            </div>
             </div>
          
          {loading ? (
            <p className="py-8 text-center text-gray-400 text-sm">
              กำลังโหลดข้อมูล...
            </p>
          ) : filteredMembers.length === 0 ? (
            <p className="py-8 text-center text-gray-400 text-sm">
              ไม่พบข้อมูลสมาชิก
            </p>
          ) : (
            <>
              {/* มุมมองมือถือ */}
              <div className="grid grid-cols-1 gap-3 md:hidden">
                {filteredMembers.map((member) => {
                  const lastTime =
                    lastActivityMap.get(member.id) ||
                    member.updated_at ||
                    member.created_at;
                  const lifetimePts =
                    lifetimePointsMap.get(member.id) || member.points || 0;
                  const totalPurchase = totalPurchaseMap.get(member.id) || 0;
                  const canRedeem =
                    minPointsRequired !== null &&
                    (member.points || 0) >= minPointsRequired;
                  const redeemCount =
                    minPointsRequired !== null && minPointsRequired > 0
                      ? Math.floor((member.points || 0) / minPointsRequired)
                      : 0;
                  return (
                    <div
                      key={member.id}
                      className="border border-gray-200 rounded-2xl p-3.5 bg-gray-50/70 space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-gray-800 text-base truncate">
                            {member.nickname}
                          </p>
                          <p className="text-sm text-gray-600 break-all">
                            {formatContact(member.contact)}
                          </p>
                          <p className="text-xs text-purple-700 font-semibold mt-0.5">
                            สะสมรวมทั้งหมด: {lifetimePts} แต้ม 
                          </p>
                          <p className="text-xs text-emerald-700 font-semibold mt-0.5">
                                ยอดซื้อรวม: {totalPurchase.toLocaleString()} บาท
                                </p>
                          <p className="text-xs text-gray-400 mt-0.5">
                            ล่าสุด: {formatThaiDateTime(lastTime)}
                          </p>
                        </div>
                        <div className="bg-orange-100 text-orange-700 font-bold rounded-xl px-3 py-1.5 text-center shrink-0">
                          <div className="text-lg leading-none">
                            {member.points}
                          </div>
                          <div className="text-[10px] font-medium mt-0.5">
                            คงเหลือ
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 pt-2 border-t border-gray-200">
                       <button
                          onClick={() => setSelectedMemberForRedeem(member)}
                          className={`relative w-full font-bold text-xs py-2.5 rounded-lg cursor-pointer shadow-sm transition ${
                            canRedeem
                              ? "bg-orange-500 active:bg-orange-600 text-white"
                              : "bg-gray-200 active:bg-gray-300 text-gray-600"
                          }`}
                        >
                          🎁 แลกของรางวัล
                          {redeemCount > 0 && (
                            <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-[20px] px-1 flex items-center justify-center rounded-full bg-red-600 text-white text-[11px] font-bold shadow-md ring-2 ring-white">
                              {redeemCount}
                            </span>
                          )}
                        </button>

                        {isAdmin && (
                          <>
                            <button
                              onClick={() =>
                                handleUpdatePoints(
                                  member,
                                  1,
                                  "แอดมินเพิ่มแต้ม (+1)"
                                )
                              }
                              className="flex-1 bg-green-100 active:bg-green-200 text-green-700 font-bold text-xs py-2 rounded-lg cursor-pointer"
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
                              className="flex-1 bg-green-100 active:bg-green-200 text-green-800 font-bold text-xs py-2 rounded-lg cursor-pointer"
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
                              className="flex-1 bg-red-100 active:bg-red-200 text-red-700 font-bold text-xs py-2 rounded-lg cursor-pointer"
                            >
                              -1
                            </button>
                            <button
                              onClick={() => handleResetMemberPoints(member)}
                              className="flex-1 bg-amber-100 active:bg-amber-200 text-amber-800 text-xs py-2 px-2 rounded-lg whitespace-nowrap cursor-pointer"
                            >
                              รีเซ็ต 0
                            </button>
                            <button
  type="button"
  onClick={() => openEditMember(member)}
  className="bg-blue-100 hover:bg-blue-200 text-blue-700 text-xs py-2 px-2.5 rounded-lg cursor-pointer whitespace-nowrap"
>
  ✏️ แก้ไข
</button>
                            <button
                              onClick={() => handleDeleteMember(member)}
                              className="flex-1 bg-gray-200 active:bg-red-600 active:text-white text-gray-600 text-xs py-2 px-2 rounded-lg cursor-pointer"
                            >
                              ลบ
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* มุมมองแท็บเล็ต & คอมพิวเตอร์ */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 text-sm text-gray-500">
                      <th className="py-3 px-2">ชื่อเล่น</th>
                      <th className="py-3 px-2">เบอร์ / อีเมล</th>
                      <th className="py-3 px-2 text-center">แต้มคงเหลือ</th>
                        <th className="py-3 px-2 text-center">สะสมรวม</th>
                        <th className="py-3 px-2 text-center">ยอดซื้อรวม</th>
                      <th className="py-3 px-2">อัปเดตล่าสุด</th>
                      <th className="py-3 px-2 text-right">จัดการ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.map((member) => {
                      const lastTime =
                        lastActivityMap.get(member.id) ||
                        member.updated_at ||
                        member.created_at;
                      const lifetimePts =
                        lifetimePointsMap.get(member.id) || member.points || 0;
                      const totalPurchase = totalPurchaseMap.get(member.id) || 0;
                     const canRedeem =
                        minPointsRequired !== null &&
                        (member.points || 0) >= minPointsRequired;
                      const redeemCount =
                        minPointsRequired !== null && minPointsRequired > 0
                          ? Math.floor((member.points || 0) / minPointsRequired)
                          : 0;
                      return (
                        
                    
                        <tr
                          key={member.id}
                          className="border-b border-gray-100 hover:bg-gray-50"
                        >
                         <td className="py-3 px-2 font-medium text-gray-800">
                            {member.nickname}
                          </td>
                          <td className="py-3 px-2 text-gray-600 whitespace-nowrap">
                            {formatContact(member.contact)}
                          </td>
                          <td className="py-3 px-2 text-center font-bold text-orange-600 text-lg">
                            {member.points}
                          </td>
                          <td className="py-3 px-2 text-center font-semibold text-purple-700">
                            {lifetimePts}
                          </td>
                          <td className="py-3 px-2 text-center font-semibold text-emerald-700 whitespace-nowrap">
                            {totalPurchase.toLocaleString()} ฿
                          </td>
                          <td className="py-3 px-2 text-xs text-gray-500 whitespace-nowrap">
                            {formatThaiDateTime(lastTime)}
                          </td>
                          <td className="py-3 px-2 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
                              <button
                                onClick={() =>
                                  setSelectedMemberForRedeem(member)
                                }
                                className={`relative font-bold text-xs px-2.5 py-1.5 rounded-lg cursor-pointer shadow-sm transition ${
                                  canRedeem
                                    ? "bg-orange-500 hover:bg-orange-600 text-white"
                                    : "bg-gray-200 hover:bg-gray-300 text-gray-600"
                                }`}
                              >
                                🎁 แลกของรางวัล
                                {redeemCount > 0 && (
                                  <span className="absolute -top-2 -right-2 min-w-[18px] h-[18px] px-1 flex items-center justify-center rounded-full bg-red-600 text-white text-[10px] font-bold shadow-md ring-2 ring-white">
                                    {redeemCount}
                                  </span>
                                )}
                              </button>
                              {isAdmin && (
                                <>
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
                                  <button
                                    onClick={() =>
                                      handleResetMemberPoints(member)
                                    }
                                    className="bg-amber-100 hover:bg-amber-200 text-amber-800 text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
                                  >
                                    รีเซ็ต 0
                                  </button>
                                  <button
  type="button"
  onClick={() => openEditMember(member)}
  className="bg-blue-100 hover:bg-blue-200 text-blue-700 text-xs py-2 px-2.5 rounded-lg cursor-pointer whitespace-nowrap"
>
  ✏️ แก้ไข
</button>
                                  <button
                                    onClick={() => handleDeleteMember(member)}
                                    className="bg-gray-200 hover:bg-red-600 hover:text-white text-gray-600 text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer"
                                  >
                                    ลบ
                                  </button>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>

        {/* ประวัติการทำรายการแต้มล่าสุด (มีปุ่มย่อเก็บ/ขยาย) */}
        <div className="bg-white rounded-2xl shadow p-4 sm:p-5">
          <button
            onClick={() => setShowLogs(!showLogs)}
            className="w-full flex items-center justify-between gap-2 text-left cursor-pointer"
          >
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-gray-800">
                🕒 ประวัติการทำรายการแต้มล่าสุด
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                {showLogs
                  ? `กำลังแสดง ${logs.length} รายการล่าสุด`
                  : `กดเพื่อขยายดูทั้งหมด (${logs.length} รายการ)`}
              </p>
            </div>
            <span className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 transition">
              {showLogs ? "ย่อเก็บ ▲" : "ขยายดู ▼"}
            </span>
          </button>

         {showLogs && (
            <div className="mt-4 pt-3 border-t border-gray-100">
              {logs.length === 0 ? (
                <p className="py-6 text-center text-gray-400 text-sm">
                  ยังไม่มีประวัติการทำรายการ
                </p>
              ) : (
                <>
                  {/* มือถือ */}
                  <div className="grid grid-cols-1 gap-2 md:hidden max-h-96 overflow-y-auto pr-1">
                    {logs.map((log) => {
                      const m = memberMap.get(log.member_id);
                      const isPositive = log.change_amount > 0;
                      return (
                        <div
                          key={log.id}
                          className="border border-gray-100 bg-gray-50 rounded-xl p-3 flex items-start justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs text-gray-400">
                              {formatThaiDateTime(log.created_at)}
                            </p>
                            <p className="text-sm font-semibold text-gray-800 mt-0.5 truncate">
                              {m
                                ? `${m.nickname} (${formatContact(m.contact)})`
                                : "สมาชิกที่ถูกลบแล้ว"}
                            </p>
                            <p className="text-xs text-gray-600 mt-0.5 break-words">
                              {log.note || "-"}
                            </p>
                          </div>
                          <div className="flex flex-col items-end gap-1.5 shrink-0">
                            <span
                              className={`font-bold px-2.5 py-1 rounded-full text-xs ${
                                isPositive
                                  ? "bg-green-100 text-green-700"
                                  : "bg-red-100 text-red-700"
                              }`}
                            >
                              {isPositive
                                ? `+${log.change_amount}`
                                : log.change_amount}
                            </span>
                            {isAdmin && (
                              <div className="flex gap-1">
                                <button
                                  type="button"
                                  onClick={() => openEditLog(log)}
                                  className="text-[11px] bg-blue-100 text-blue-700 px-2 py-0.5 rounded-md cursor-pointer"
                                >
                                  แก้ไข
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLog(log)}
                                  className="text-[11px] bg-red-50 text-red-600 px-2 py-0.5 rounded-md cursor-pointer"
                                >
                                  ลบ
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* แท็บเล็ต/คอม */}
                  <div className="hidden md:block overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="sticky top-0 bg-white">
                        <tr className="border-b border-gray-200 text-sm text-gray-500">
                          <th className="py-2.5 px-2">วันที่ / เวลา</th>
                          <th className="py-2.5 px-2">ลูกค้า</th>
                          <th className="py-2.5 px-2 text-center">จำนวนแต้ม</th>
                          <th className="py-2.5 px-2">หมายเหตุ</th>
                          <th className="py-2.5 px-2 text-right">จัดการ</th>
                        </tr>
                      </thead>
                      <tbody>
                        {logs.map((log) => {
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
                              <td className="py-2.5 px-2 font-medium text-gray-800 whitespace-nowrap">
                                {m
                                  ? `${m.nickname} (${formatContact(m.contact)})`
                                  : "สมาชิกที่ถูกลบแล้ว"}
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
                              </td><td className="py-2.5 px-2 text-right whitespace-nowrap">
  {isAdmin && (
    <div className="inline-flex gap-1.5">
      <button
        type="button"
        onClick={() => openEditLog(log)}
        className="bg-blue-100 hover:bg-blue-200 text-blue-700 text-xs px-2.5 py-1 rounded-lg cursor-pointer"
      >
        ✏️ แก้ไข
      </button>
      <button
        type="button"
        onClick={() => handleDeleteLog(log)}
        className="bg-red-50 hover:bg-red-100 text-red-600 text-xs px-2.5 py-1 rounded-lg cursor-pointer"
      >
        ลบ
      </button>
    </div>
  )}
</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
{/* โซนจัดการทีมงาน & สิทธิ์ (แสดงเฉพาะ Admin) */}
        {isAdmin && (
          <div className="bg-white rounded-2xl shadow p-4 sm:p-5">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
  <div className="min-w-0">
    <div className="flex items-center gap-2 flex-wrap">
      <h2 className="text-base sm:text-lg font-bold text-gray-800">
        👥 จัดการสิทธิ์และพนักงาน
      </h2>
      {pendingCount > 0 && (
        <span className="bg-red-500 text-white text-xs font-bold px-2.5 py-0.5 rounded-full">
          รออนุมัติ {pendingCount} คน
        </span>
      )}
    </div>
    <p className="text-xs text-gray-500 mt-0.5">
      {showTeam
        ? `กำลังแสดง ${team.length} รายชื่อ`
        : `กดเพื่อขยายดูทั้งหมด (${team.length} รายชื่อ)`}
    </p>
  </div>

  <div className="flex items-center gap-2 flex-wrap sm:shrink-0">
    {showTeam && (
      <button
        onClick={fetchTeam}
        className="text-xs sm:text-sm font-medium text-orange-600 hover:text-orange-700 cursor-pointer whitespace-nowrap px-2 py-1"
      >
        รีเฟรช
      </button>
    )}
    <button
      type="button"
      onClick={handleCopyStaffInvite}
      className="flex-1 sm:flex-none text-xs font-semibold px-3 py-2 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition cursor-pointer whitespace-nowrap"
    >
      📤ส่งลิงก์จัดการร้าน
    </button>
    <button
      type="button"
      onClick={() => {
    setShowCustomerQR(false);
    setShowStaffQR(true);
  }}
      className="flex-1 sm:flex-none text-xs font-semibold px-3 py-2 rounded-xl bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 transition cursor-pointer whitespace-nowrap"
    >
      📱QR Code
    </button>
    <button
      onClick={() => setShowTeam((prev) => !prev)}
      className="text-xs font-semibold px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-700 transition cursor-pointer whitespace-nowrap"
    >
      {showTeam ? "ย่อเก็บ ▲" : "ขยายดู ▼"}
    </button>
  </div>
</div>

            {showTeam && (
              <div className="mt-4 pt-3 border-t border-gray-100">
                <div className="grid grid-cols-1 gap-3 md:hidden">
                  {team.map((t) => (
                    <div
                      key={t.email}
                      className="border border-gray-200 rounded-2xl p-3.5 bg-gray-50/70 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-bold text-gray-800 text-sm truncate">
                            {t.name || "-"}
                          </p>
                          <p className="text-xs text-gray-600 break-all">
                            {t.email}
                          </p>
                        </div>
                       {(() => {
  const badge = getTeamRoleBadge(t);
  return (
    <span
      className={`shrink-0 text-[11px] font-bold px-2.5 py-1 rounded-full ${badge.className}`}
    >
      {badge.label}
    </span>
  );
})()}
                      </div>
                     <div className="flex flex-wrap gap-1.5 pt-1 border-t border-gray-200">
  {t.role !== "staff" && t.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL && (
    <button
      onClick={() => handleChangeTeamRole(t.email, "staff")}
      className="flex-1 bg-blue-100 active:bg-blue-200 text-blue-800 text-xs py-2 rounded-lg cursor-pointer"
    >
      ให้เป็นพนักงาน
    </button>
  )}
  {t.role !== "admin" && (
    <button
      onClick={() => handleChangeTeamRole(t.email, "admin")}
      className="flex-1 bg-orange-100 active:bg-orange-200 text-orange-800 text-xs py-2 rounded-lg cursor-pointer"
    >
      ให้เป็นเจ้าของร้าน
    </button>
  )}
  {t.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL &&
    t.email !== user.email?.toLowerCase() && (
      <button
        onClick={() => handleDeleteTeamMember(t.email)}
        className="bg-gray-200 active:bg-red-600 active:text-white text-gray-600 text-xs py-2 px-3 rounded-lg cursor-pointer"
      >
        ลบออก
      </button>
    )}
  {t.email.toLowerCase() === PRIMARY_ADMIN_EMAIL && (
    <span className="text-xs text-gray-400 font-medium px-2 py-1">
      🔒 บัญชีระบบ
    </span>
  )}
</div>
                    </div>
                  ))}
                </div>

                <div className="hidden md:block overflow-x-auto">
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
                            {(() => {
  const badge = getTeamRoleBadge(t);
  return (
    <span
      className={`text-xs font-bold px-2.5 py-1 rounded-full ${badge.className}`}
    >
      {badge.label}
    </span>
  );
})()}
                          </td>
                          <td className="py-3 px-2 text-right">
                            <div className="flex items-center justify-end gap-1.5 flex-wrap">
  {t.role !== "staff" && t.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL && (
    <button
      onClick={() => handleChangeTeamRole(t.email, "staff")}
      className="bg-blue-100 hover:bg-blue-200 text-blue-800 text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
    >
      ให้เป็นพนักงาน
    </button>
  )}
  {t.role !== "admin" && (
    <button
      onClick={() => handleChangeTeamRole(t.email, "admin")}
      className="bg-orange-100 hover:bg-orange-200 text-orange-800 text-xs px-2.5 py-1.5 rounded-lg cursor-pointer"
    >
      ให้เป็นเจ้าของร้าน
    </button>
  )}
  {t.email.toLowerCase() !== PRIMARY_ADMIN_EMAIL &&
    t.email !== user.email?.toLowerCase() && (
      <button
        onClick={() => handleDeleteTeamMember(t.email)}
        className="bg-gray-200 hover:bg-red-600 hover:text-white text-gray-600 text-xs px-2.5 py-1.5 rounded-lg transition cursor-pointer"
      >
        ลบออก
      </button>
    )}
  {t.email.toLowerCase() === PRIMARY_ADMIN_EMAIL && (
    <span className="text-xs text-gray-400 font-medium px-2 py-1">
      🔒 บัญชีระบบ
    </span>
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
          </div>
        )}       
            
          </div>
        
        {/* โซนล้าง/เคลียร์ข้อมูลทั้งระบบ (แสดงเฉพาะ Admin) */}
        {user?.email?.toLowerCase() === PRIMARY_ADMIN_EMAIL && (
          <div className="bg-white rounded-2xl shadow p-4 sm:p-5 border border-red-100">
            <h3 className="text-sm font-bold text-red-600 mb-3">
              ⚠️ จัดการข้อมูลทั้งระบบ (ระมัดระวังก่อนกด)
            </h3>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <button
                onClick={handleResetAllPoints}
                disabled={members.length === 0}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-medium bg-amber-100 hover:bg-amber-200 text-amber-900 disabled:opacity-50 cursor-pointer"
              >
                🔄 รีเซ็ตแต้มทุกคนเป็น 0
              </button>
              <button
                onClick={handleClearAllData}
                disabled={members.length === 0}
                className="w-full sm:w-auto px-4 py-2.5 rounded-xl text-sm font-medium bg-red-600 hover:bg-red-700 text-white disabled:opacity-50 cursor-pointer"
              >
                🗑️ ล้างข้อมูลทั้งหมด (ลบทุกชื่อ)
              </button>
            </div>
          </div>
             )}
      {/* หน้าต่างแลกของรางวัล */}
      <RedeemRewardDialog
        isOpen={selectedMemberForRedeem !== null}
        member={selectedMemberForRedeem}
        onClose={() => setSelectedMemberForRedeem(null)}
        onSuccess={(_newPoints, rewardTitle) => {
          setLatestAlert(
            `แลก "${rewardTitle}" ให้คุณ ${
              selectedMemberForRedeem?.nickname || ""
            } สำเร็จ!`
          );
          setTimeout(() => setLatestAlert(null), 5000);
          fetchMembersAndLogs();
        }}
      /><AddPointsDialog
  isOpen={showAddPointsDialog}
  onClose={() => setShowAddPointsDialog(false)}
  members={members}
  pointsPerBaht={parseInt(pointsPerBaht, 10) || 50}
  adminEmail={user.email || "admin"}
  onSuccess={(msg) => {
    setLatestAlert(msg);
    setTimeout(() => setLatestAlert(null), 5000);
    fetchMembersAndLogs();
  }}
/>
{showStaffQR && (
  <div
    className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    onClick={() => setShowStaffQR(false)}
  >
    <div
      className="bg-white rounded-3xl shadow-2xl w-full max-w-xs p-6 text-center space-y-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div>
        <h3 className="text-lg font-bold text-gray-800">
          📱 QR Code หลังร้าน
        </h3>
        <p className="text-xs text-gray-500 mt-1">
          ให้พนักงานสแกนเพื่อเข้าสู่ระบบและติดตั้งแอป
        </p>
      </div>
      

      <div className="bg-white border-2 border-orange-200 rounded-2xl p-3 inline-block">
        <img
          src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
            `${window.location.origin}/admin`
          )}`}
          alt="QR Code สำหรับพนักงานเข้าสู่ระบบหลังร้าน"
          className="w-52 h-52 mx-auto"
        />
      </div>

      <p className="text-[11px] text-gray-400 break-all">
        {typeof window !== "undefined" ? `${window.location.origin}/admin` : ""}
      </p>

      <button
        type="button"
        onClick={() => setShowStaffQR(false)}
        className="w-full bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold py-2.5 rounded-xl cursor-pointer transition"
      >
        ปิดหน้าต่าง
      </button>
    </div>
  </div>
)}
{showCustomerQR && (
  <div
    className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    onClick={() => setShowCustomerQR(false)}
  >
    <div
      className="bg-white rounded-3xl shadow-2xl w-full max-w-xs p-6 text-center space-y-4"
      onClick={(e) => e.stopPropagation()}
    >
      <div>
        <h3 className="text-lg font-bold text-gray-800">
          📱 QR Code สำหรับลูกค้า
        </h3>
        <p className="text-xs text-gray-500 mt-1">
          ให้ลูกค้าสแกนเพื่อสมัครสมาชิก เช็กแต้ม หรือรับแต้มสะสม
        </p>
      </div>

      <div className="bg-white border-2 border-orange-200 rounded-2xl p-3 inline-block">
        <img
          src={`https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(
            window.location.origin
          )}`}
          alt="QR Code หน้าลูกค้า นัดพบชาบูเสียบไม้"
          className="w-52 h-52 mx-auto"
        />
      </div>

      <p className="text-[11px] text-gray-400 break-all">
        {typeof window !== "undefined" ? window.location.origin : ""}
      </p>

      <button
        type="button"
        onClick={() => setShowCustomerQR(false)}
        className="w-full bg-orange-500 hover:bg-orange-600 text-white text-sm font-bold py-2.5 rounded-xl cursor-pointer transition"
      >
        ปิดหน้าต่าง
      </button>
    </div>
  </div>
)}
{editingMember && (
  <div
    className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    onClick={() => setEditingMember(null)}
  >
    <form
      onSubmit={handleSaveEditMember}
      onClick={(e) => e.stopPropagation()}
      className="bg-white rounded-3xl shadow-2xl w-full max-w-md max-h-[90vh] overflow-y-auto p-6 space-y-4"
    >
      <div>
        <h3 className="text-lg font-bold text-gray-800">
          ✏️ แก้ไขข้อมูลสมาชิก
        </h3>
        <p className="text-xs text-gray-500 mt-1">
          แก้ชื่อเล่น เบอร์โทร แต้มคงเหลือ หรือวันที่/เวลาอัปเดตล่าสุดได้
        </p>
      </div>

      <div className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            ชื่อเล่น
          </label>
          <input
            type="text"
            value={editNickname}
            onChange={(e) => setEditNickname(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            เบอร์มือถือ (10 หลัก) หรือ อีเมล
          </label>
          <input
            type="text"
            value={editContact}
            onChange={(e) => setEditContact(e.target.value)}
            placeholder="เช่น 081-234-5678"
            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              แต้มคงเหลือ
            </label>
            <input
              type="number"
              min={0}
              value={editPoints}
              onChange={(e) => setEditPoints(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-bold text-orange-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              วันที่/เวลาอัปเดต
            </label>
            <input
              type="datetime-local"
              value={editUpdatedAt}
              onChange={(e) => setEditUpdatedAt(e.target.value)}
              className="w-full px-2.5 py-2.5 rounded-xl border border-gray-300 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
            />
          </div>
        </div>
      </div>

      {/* ประวัติรายการล่าสุดของสมาชิกคนนี้ */}
      <div className="pt-3 border-t border-gray-100 space-y-2">
        <p className="text-xs font-bold text-gray-700">
          🕒 รายการแต้มล่าสุดของ {editingMember.nickname}
        </p>
        <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
          {logs.filter((l) => l.member_id === editingMember.id).length === 0 ? (
            <p className="text-[11px] text-gray-400">ยังไม่มีรายการล่าสุด</p>
          ) : (
            logs
              .filter((l) => l.member_id === editingMember.id)
              .map((log) => (
                <div
                  key={log.id}
                  className="bg-gray-50 border border-gray-100 rounded-xl p-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] text-gray-400">
                      {formatThaiDateTime(log.created_at)}
                    </p>
                    <p className="font-semibold text-gray-800 truncate">
                      {log.change_amount > 0
                        ? `+${log.change_amount}`
                        : log.change_amount}{" "}
                      แต้ม • {log.note || "-"}
                    </p>
                  </div>
                  <div className="flex gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingMember(null);
                        openEditLog(log);
                      }}
                      className="bg-blue-100 text-blue-700 px-2 py-1 rounded-lg text-[11px] cursor-pointer"
                    >
                      แก้
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteLog(log)}
                      className="bg-red-50 text-red-600 px-2 py-1 rounded-lg text-[11px] cursor-pointer"
                    >
                      ลบ
                    </button>
                  </div>
                </div>
              ))
          )}
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={() => setEditingMember(null)}
          className="flex-1 bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-semibold py-2.5 rounded-xl cursor-pointer transition"
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          disabled={savingEdit}
          className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold py-2.5 rounded-xl cursor-pointer transition disabled:opacity-60"
        >
          {savingEdit ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
        </button>
      </div>
    </form>
  </div>
)}

{editingLog && (
  <div
    className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
    onClick={() => setEditingLog(null)}
  >
    <form
      onSubmit={handleSaveEditLog}
      onClick={(e) => e.stopPropagation()}
      className="bg-white rounded-3xl shadow-2xl w-full max-w-sm p-6 space-y-4"
    >
      <div>
        <h3 className="text-lg font-bold text-gray-800">
          ✏️ แก้ไขรายการแต้มย้อนหลัง
        </h3>
        <p className="text-xs text-gray-500 mt-1">
          ปรับแต้ม ยอดซื้อ หมายเหตุ หรือวัน/เวลาเดิมได้ ระบบจะปรับยอดรวมสมาชิกให้อัตโนมัติ
        </p>
      </div>

      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              จำนวนแต้ม (+/-)
            </label>
            <input
              type="number"
              value={editLogAmount}
              onChange={(e) => setEditLogAmount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm font-bold text-orange-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-gray-700 mb-1">
              ยอดซื้อ (บาท)
            </label>
            <input
  type="number"
  min={0}
  step="0.01"
  value={editLogPurchase}
  onChange={(e) => {
    const val = e.target.value;
    setEditLogPurchase(val);

    const purchaseNum = parseFloat(val);
    if (!isNaN(purchaseNum) && purchaseNum >= 0) {
      const rate = Math.max(1, parseInt(pointsPerBaht, 10) || 50);
      const calcPoints = Math.floor(purchaseNum / rate);

      // อัปเดตช่องจำนวนแต้มให้อัตโนมัติ
      setEditLogAmount(String(calcPoints));

      // อัปเดตช่องหมายเหตุให้อัตโนมัติ
      setEditLogNote(
        `อนุมัติแล้ว: ยอดซื้อ ${purchaseNum.toLocaleString()} บาท (+${calcPoints} แต้ม)`
      );
    }
  }}
  className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
/>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            วันที่ / เวลาของรายการ
          </label>
          <input
            type="datetime-local"
            value={editLogDate}
            onChange={(e) => setEditLogDate(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
            required
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-gray-700 mb-1">
            หมายเหตุ
          </label>
          <input
            type="text"
            value={editLogNote}
            onChange={(e) => setEditLogNote(e.target.value)}
            placeholder="เช่น แก้ไขยอดซื้อจริง 150 บาท"
            className="w-full px-3.5 py-2.5 rounded-xl border border-gray-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 text-gray-800"
          />
        </div>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          type="button"
          onClick={() => setEditingLog(null)}
          className="flex-1 bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-semibold py-2.5 rounded-xl cursor-pointer transition"
        >
          ยกเลิก
        </button>
        <button
          type="submit"
          disabled={savingLogEdit}
          className="flex-1 bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold py-2.5 rounded-xl cursor-pointer transition disabled:opacity-60"
        >
          {savingLogEdit ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
        </button>
      </div>
    </form>
  </div>
)}
<AdminInstallPrompt />
{/* ปุ่มกระดิ่งเตือนลอยมุมขวาบน แสดงเฉพาะเมื่อมีรายการค้าง */}
      {totalPendingAlerts > 0 && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
          className="fixed top-4 right-4 z-40 flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white px-4 py-2.5 rounded-full shadow-2xl transition cursor-pointer animate-bounce"
          title="มีรายการค้างดำเนินการ กดเพื่อเลื่อนขึ้นไปดู"
        >
          <span className="text-xl leading-none">🔔</span>
          <span className="font-bold text-sm">{totalPendingAlerts}</span>
        </button>
      )}
      {/* Footer: เวอร์ชัน & เครดิตผู้พัฒนา */}
<footer className="mt-8 pb-6 text-center text-[11px] text-gray-400 space-y-1">
  <p>
    © 2027 นัดพบชาบูเสียบไม้ By ครูเต๊าะ </p>
      <p> <span className="font-mono">•อัพเดท{" "}</span></p>
    <p>Made with ♥ Supawit_Emdoo •{APP_VERSION}</p>
</footer>
    </main>
  );
}