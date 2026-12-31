"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { playApproveSound } from "@/lib/sound";


type StoreMode = "points_only" | "raffle_only" | "both";

interface Campaign {
  id: string;
  title: string;
  prize_description: string;
  min_amount: number;
  start_date?: string | null;
  end_date?: string | null;
  status: "open" | "drawn" | "closed";
  created_at: string;
}

interface Member {
  id: string;
  nickname: string;
  contact: string;
  points: number;
}

interface RaffleEntry {
  id: string;
  campaign_id: string;
  member_id?: string | null;
  guest_name?: string | null;
  guest_contact?: string | null;
  purchase_amount: number;
  ticket_count: number;
  receipt_note?: string | null;
  is_winner: boolean;
  won_at?: string | null;
  approval_status?: "pending" | "approved";
  created_by_email?: string | null;
  created_at: string;
  members?: {
    nickname: string;
    contact: string;
  } | null;
}

function formatContact(contact?: string | null) {
  if (!contact) return "-";
  const digits = contact.replace(/\D/g, "");
  if (digits.length === 10 && digits.startsWith("0")) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return contact;
}

function getEntryName(entry: RaffleEntry) {
  if (entry.members?.nickname) return `คุณ${entry.members.nickname}`;
  if (entry.guest_name) return entry.guest_name;
  return "ไม่ระบุชื่อ";
}

function getEntryContact(entry: RaffleEntry) {
  if (entry.members?.contact) return formatContact(entry.members.contact);
  if (entry.guest_contact) return formatContact(entry.guest_contact);
  return "ลูกค้าทั่วไป (ไม่มีเบอร์)";
}

function formatThaiDateTime(dateStr?: string | null) {
  if (!dateStr) return "-";
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return "-";
  return (
    d.toLocaleString("th-TH", {
      day: "2-digit",
      month: "short",
      year: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }) + " น."
  );
}

export default function AdminRafflePage() {
  const [userEmail, setUserEmail] = useState<string>("");
  const [storeMode, setStoreMode] = useState<StoreMode>("points_only");
  const [savingMode, setSavingMode] = useState(false);

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string>("");
  const [members, setMembers] = useState<Member[]>([]);
  const [entries, setEntries] = useState<RaffleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // เปิด/ปิดกล่องประวัติรอบที่ผ่านมา
  const [showHistory, setShowHistory] = useState(false);

  // ฟอร์มสร้าง/แก้ไขรอบจับฉลาก
  const [showCampaignForm, setShowCampaignForm] = useState(false);
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(
    null
  );
  const [campTitle, setCampTitle] = useState("");
  const [campPrize, setCampPrize] = useState("");
  const [campMinAmount, setCampMinAmount] = useState("100");
  const [campStartDate, setCampStartDate] = useState("");
  const [campEndDate, setCampEndDate] = useState("");
  const [savingCampaign, setSavingCampaign] = useState(false);

  // ฟอร์มเพิ่มสิทธิ์ให้ลูกค้า (รองรับทั้งสมาชิก และลูกค้าไม่มีมือถือ)
  const [entryMode, setEntryMode] = useState<"member" | "guest">("member");
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [guestName, setGuestName] = useState("");
  const [guestContact, setGuestContact] = useState("");
  const [purchaseAmount, setPurchaseAmount] = useState("100");
  const [receiptNote, setReceiptNote] = useState("");
  const [savingEntry, setSavingEntry] = useState(false);

  // สถานะสำหรับแก้ไขรายการในตาราง
  const [editingEntry, setEditingEntry] = useState<RaffleEntry | null>(null);
  const [editGuestName, setEditGuestName] = useState("");
  const [editGuestContact, setEditGuestContact] = useState("");
  const [editAmount, setEditAmount] = useState("");
  const [editNote, setEditNote] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  // ระบบสุ่มผู้โชคดี
  const [isDrawing, setIsDrawing] = useState(false);
  const [rollingName, setRollingName] = useState<string>("");
  const [lastWinner, setLastWinner] = useState<RaffleEntry | null>(null);

  const activeCampaigns = useMemo(
    () => campaigns.filter((c) => c.status === "open"),
    [campaigns]
  );
  const pastCampaigns = useMemo(
    () => campaigns.filter((c) => c.status !== "open"),
    [campaigns]
  );

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => c.id === selectedCampaignId) || null,
    [campaigns, selectedCampaignId]
  );

  const loadInitialData = async () => {
    setLoading(true);
    setError("");

    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user?.email) {
      setUserEmail(user.email);
    }

    const [modeRes, campRes, memRes] = await Promise.all([
      supabase
        .from("store_settings")
        .select("active_mode")
        .eq("id", 1)
        .maybeSingle(),
      supabase
        .from("raffle_campaigns")
        .select("*")
        .order("created_at", { ascending: false }),
      supabase
        .from("members")
        .select("id, nickname, contact, points")
        .order("nickname", { ascending: true }),
    ]);

    if (modeRes.data?.active_mode) {
      setStoreMode(modeRes.data.active_mode as StoreMode);
    }

    if (campRes.error) {
      setError(`โหลดรอบจับฉลากไม่สำเร็จ: ${campRes.error.message}`);
    } else if (campRes.data) {
      const list = campRes.data as Campaign[];
      setCampaigns(list);
      if (!selectedCampaignId && list.length > 0) {
        const firstOpen = list.find((c) => c.status === "open");
        setSelectedCampaignId(firstOpen ? firstOpen.id : list[0].id);
      }
    }

    if (memRes.data) {
      setMembers(memRes.data as Member[]);
    }

    setLoading(false);
  };

  useEffect(() => {
    loadInitialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchEntries = async (campaignId: string) => {
    if (!campaignId) {
      setEntries([]);
      return;
    }
    const { data, error: err } = await supabase
      .from("raffle_entries")
      .select("*, members(nickname, contact)")
      .eq("campaign_id", campaignId)
      .order("created_at", { ascending: false });

    if (err) {
      setError(`โหลดรายชื่อสิทธิ์ไม่สำเร็จ: ${err.message}`);
    } else if (data) {
      setEntries(data as RaffleEntry[]);
    }
  };

  useEffect(() => {
    if (selectedCampaignId) {
      fetchEntries(selectedCampaignId);
      setLastWinner(null);
      setRollingName("");
    }
  }, [selectedCampaignId]);

  const showSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(""), 3500);
  };

  // สลับโหมดหน้าร้าน
  const handleChangeStoreMode = async (newMode: StoreMode) => {
    if (newMode === storeMode) return;
    setSavingMode(true);
    setError("");

    const { error: err } = await supabase
      .from("store_settings")
      .update({ active_mode: newMode, updated_at: new Date().toISOString() })
      .eq("id", 1);

    if (err) {
      setError(`เปลี่ยนโหมดหน้าร้านไม่สำเร็จ: ${err.message}`);
    } else {
      setStoreMode(newMode);
      const label =
        newMode === "points_only"
          ? "สะสมแต้มอย่างเดียว"
          : newMode === "raffle_only"
          ? "จับฉลากอย่างเดียว (ปิดรับแต้ม)"
          : "เปิดคู่กัน (รับแต้ม + จับฉลาก)";
      showSuccess(`เปลี่ยนโหมดหน้าลูกค้าเป็น "${label}" เรียบร้อยแล้ว`);
    }
    setSavingMode(false);
  };

  // อนุมัติรายการที่ลูกค้าส่งยอดซื้อเข้ามา
  const handleApproveEntry = async (entryId: string) => {
    setError("");
    const { error: err } = await supabase
      .from("raffle_entries")
      .update({ approval_status: "approved" })
      .eq("id", entryId);

   if (err) {
      setError(`อนุมัติรายการไม่สำเร็จ: ${err.message}`);
    } else if (selectedCampaignId) {
      playApproveSound();
      await fetchEntries(selectedCampaignId);
      showSuccess("อนุมัติสิทธิ์เข้ากล่องสุ่มเรียบร้อยแล้ว");
    }
  }; // <--- เติมบรรทัดนี้ครับ

  const openCreateCampaign = () => {
    setEditingCampaignId(null);
    setCampTitle("");
    setCampPrize("");
    setCampMinAmount("100");
    setCampStartDate(new Date().toISOString().split("T")[0]);
    setCampEndDate("");
    setShowCampaignForm(true);
  };

  const openEditCampaign = (c: Campaign) => {
    setEditingCampaignId(c.id);
    setCampTitle(c.title);
    setCampPrize(c.prize_description);
    setCampMinAmount(String(c.min_amount));
    setCampStartDate(c.start_date || "");
    setCampEndDate(c.end_date || "");
    setShowCampaignForm(true);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!campTitle.trim() || !campPrize.trim()) {
      setError("กรุณากรอกชื่อรอบและรายละเอียดของรางวัล");
      return;
    }

    const minAmt = Math.max(1, parseInt(campMinAmount, 10) || 100);
    setSavingCampaign(true);

    try {
      const payload = {
        title: campTitle.trim(),
        prize_description: campPrize.trim(),
        min_amount: minAmt,
        start_date: campStartDate || null,
        end_date: campEndDate || null,
      };

      if (editingCampaignId) {
        const { error: err } = await supabase
          .from("raffle_campaigns")
          .update(payload)
          .eq("id", editingCampaignId);
        if (err) throw err;
        showSuccess("แก้ไขรอบจับฉลากเรียบร้อย");
      } else {
        const { data, error: err } = await supabase
          .from("raffle_campaigns")
          .insert({ ...payload, status: "open" })
          .select()
          .single();
        if (err) throw err;
        if (data) setSelectedCampaignId(data.id);
        showSuccess("สร้างรอบจับฉลากใหม่เรียบร้อย");
      }

      setShowCampaignForm(false);
      await loadInitialData();
    } catch (err: unknown) {
      const msg =
        (err as { message?: string })?.message || "ไม่สามารถบันทึกรอบได้";
      setError(msg);
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleUpdateCampaignStatus = async (
    id: string,
    status: "open" | "drawn" | "closed",
    title?: string
  ) => {
    if (status === "drawn" || status === "closed") {
      const ok = confirm(
        `ต้องการปิดรอบ "${title || ""}" และย้ายไปเก็บในประวัติใช่หรือไม่?\n(รอบนี้จะไม่แสดงในหน้าลูกค้า แต่ข้อมูลและผู้โชคดียังเก็บไว้ครบ)`
      );
      if (!ok) return;
    }

    const { error: err } = await supabase
      .from("raffle_campaigns")
      .update({ status })
      .eq("id", id);
    if (err) {
      setError(err.message);
    } else {
      await loadInitialData();
      showSuccess(
        status === "open"
          ? "เปิดรับสิทธิ์รอบนี้เรียบร้อย"
          : "ปิดรอบและย้ายเก็บเข้าประวัติเรียบร้อย"
      );
    }
  };

  const handleDeleteCampaign = async (id: string, title: string) => {
    if (
      !confirm(
        `ต้องการลบรอบ "${title}" และรายชื่อสิทธิ์ทั้งหมดในรอบนี้ใช่หรือไม่? (ไม่สามารถกู้คืนได้)`
      )
    )
      return;

    const { error: err } = await supabase
      .from("raffle_campaigns")
      .delete()
      .eq("id", id);
    if (err) {
      setError(err.message);
    } else {
      if (selectedCampaignId === id) setSelectedCampaignId("");
      await loadInitialData();
      showSuccess("ลบรอบจับฉลากเรียบร้อย");
    }
  };

  const calculatedTickets = useMemo(() => {
    if (!selectedCampaign) return 0;
    const amt = parseInt(purchaseAmount, 10) || 0;
    if (amt < selectedCampaign.min_amount) return 0;
    return Math.floor(amt / selectedCampaign.min_amount);
  }, [purchaseAmount, selectedCampaign]);

  const editCalculatedTickets = useMemo(() => {
    if (!selectedCampaign) return 0;
    const amt = parseInt(editAmount, 10) || 0;
    if (amt < selectedCampaign.min_amount) return 0;
    return Math.floor(amt / selectedCampaign.min_amount);
  }, [editAmount, selectedCampaign]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    if (!q) return members.slice(0, 30);
    return members
      .filter(
        (m) =>
          m.nickname.toLowerCase().includes(q) ||
          m.contact.toLowerCase().includes(q)
      )
      .slice(0, 30);
  }, [members, memberSearch]);

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!selectedCampaign) return;

    if (entryMode === "member" && !selectedMemberId) {
      setError("กรุณาเลือกลูกค้าสมาชิกก่อนครับ");
      return;
    }

    if (entryMode === "guest" && !guestName.trim()) {
      setError("กรุณากรอกชื่อลูกค้า (เช่น ป้าแดง, น้องบีม)");
      return;
    }

    const amt = parseInt(purchaseAmount, 10) || 0;
    if (calculatedTickets <= 0) {
      setError(
        `ยอดซื้อต้องอย่างน้อย ${selectedCampaign.min_amount} บาท เพื่อรับ 1 สิทธิ์`
      );
      return;
    }

    setSavingEntry(true);
    try {
      const payload =
        entryMode === "member"
          ? {
              campaign_id: selectedCampaign.id,
              member_id: selectedMemberId,
              guest_name: null,
              guest_contact: null,
              purchase_amount: amt,
              ticket_count: calculatedTickets,
              receipt_note: receiptNote.trim() || null,
              approval_status: "approved",
              created_by_email: userEmail || null,
            }
          : {
              campaign_id: selectedCampaign.id,
              member_id: null,
              guest_name: guestName.trim(),
              guest_contact: guestContact.trim() || null,
              purchase_amount: amt,
              ticket_count: calculatedTickets,
              receipt_note: receiptNote.trim() || null,
              approval_status: "approved",
              created_by_email: userEmail || null,
            };

      const { error: err } = await supabase
        .from("raffle_entries")
        .insert(payload as Record<string, unknown>);
      if (err) throw err;

      setPurchaseAmount(String(selectedCampaign.min_amount));
      setReceiptNote("");
      if (entryMode === "guest") {
        setGuestName("");
        setGuestContact("");
      }
      await fetchEntries(selectedCampaign.id);
      showSuccess(`เพิ่ม ${calculatedTickets} สิทธิ์ให้ลูกค้าเรียบร้อย!`);
    } catch (err: unknown) {
      const msg =
        (err as { message?: string })?.message || "ไม่สามารถเพิ่มสิทธิ์ได้";
      setError(msg);
    } finally {
      setSavingEntry(false);
    }
  };

  const openEditEntry = (entry: RaffleEntry) => {
    setEditingEntry(entry);
    setEditGuestName(entry.guest_name || "");
    setEditGuestContact(entry.guest_contact || "");
    setEditAmount(String(entry.purchase_amount));
    setEditNote(entry.receipt_note || "");
  };

  const handleSaveEditEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEntry || !selectedCampaign) return;

    const amt = Math.max(0, parseInt(editAmount, 10) || 0);
    const tickets =
      amt >= selectedCampaign.min_amount
        ? Math.floor(amt / selectedCampaign.min_amount)
        : 0;

    if (tickets <= 0) {
      setError(
        `ยอดซื้อต้องอย่างน้อย ${selectedCampaign.min_amount} บาท เพื่อรับ 1 สิทธิ์`
      );
      return;
    }

    if (!editingEntry.member_id && !editGuestName.trim()) {
      setError("กรุณากรอกชื่อลูกค้าด้วยครับ");
      return;
    }

    setSavingEdit(true);
    setError("");

    const payload: Record<string, unknown> = {
      purchase_amount: amt,
      ticket_count: tickets,
      receipt_note: editNote.trim() || null,
    };

    if (!editingEntry.member_id) {
      payload.guest_name = editGuestName.trim();
      payload.guest_contact = editGuestContact.trim() || null;
    }

    const { error: err } = await supabase
      .from("raffle_entries")
      .update(payload)
      .eq("id", editingEntry.id);

    if (err) {
      setError(`แก้ไขรายการไม่สำเร็จ: ${err.message}`);
    } else {
      setEditingEntry(null);
      await fetchEntries(selectedCampaign.id);
      showSuccess("แก้ไขข้อมูลรายการเรียบร้อยแล้ว");
    }
    setSavingEdit(false);
  };

  const handleDeleteEntry = async (entryId: string) => {
    if (!confirm("ต้องการลบรายการสิทธิ์นี้ใช่หรือไม่?")) return;
    const { error: err } = await supabase
      .from("raffle_entries")
      .delete()
      .eq("id", entryId);
    if (err) {
      setError(err.message);
    } else if (selectedCampaignId) {
      await fetchEntries(selectedCampaignId);
      showSuccess("ลบรายการสิทธิ์แล้ว");
    }
  };

  const handleResetWinners = async () => {
    if (!selectedCampaign) return;
    if (
      !confirm(
        `ต้องการรีเซ็ตผลการสุ่มทั้งหมดในรอบ "${selectedCampaign.title}" ให้กลับเป็น "รอสุ่ม" ใช่หรือไม่?\n(รายชื่อและสิทธิ์ลูกค้ายังอยู่ครบ)`
      )
    )
      return;

    setError("");
    const { error: err } = await supabase
      .from("raffle_entries")
      .update({ is_winner: false, won_at: null })
      .eq("campaign_id", selectedCampaign.id);

    if (err) {
      setError(`รีเซ็ตผลการสุ่มไม่สำเร็จ: ${err.message}`);
    } else {
      setLastWinner(null);
      setRollingName("");
      await fetchEntries(selectedCampaign.id);
      showSuccess("รีเซ็ตผลการสุ่มเรียบร้อยแล้ว");
    }
  };

  const handleClearAllEntries = async () => {
    if (!selectedCampaign) return;
    if (
      !confirm(
        `⚠️ ต้องการ "ล้างรายชื่อและสิทธิ์ทั้งหมด" (${entries.length} รายการ) ในรอบ "${selectedCampaign.title}" ใช่หรือไม่?\n(ไม่สามารถกู้คืนได้)`
      )
    )
      return;

    setError("");
    const { error: err } = await supabase
      .from("raffle_entries")
      .delete()
      .eq("campaign_id", selectedCampaign.id);

    if (err) {
      setError(`ล้างรายชื่อไม่สำเร็จ: ${err.message}`);
    } else {
      setLastWinner(null);
      setRollingName("");
      await fetchEntries(selectedCampaign.id);
      showSuccess("ล้างรายชื่อทั้งหมดในรอบนี้เรียบร้อยแล้ว");
    }
  };

  // นับเฉพาะรายการที่อนุมัติแล้วเข้ากล่องสุ่ม
  const poolStats = useMemo(() => {
    const pendingEntries = entries.filter(
      (e) => e.approval_status === "pending"
    );
    const approvedEntries = entries.filter(
      (e) => e.approval_status !== "pending"
    );
    const eligibleEntries = approvedEntries.filter((e) => !e.is_winner);
    const totalTickets = approvedEntries.reduce(
      (sum, e) => sum + e.ticket_count,
      0
    );
    const eligibleTickets = eligibleEntries.reduce(
      (sum, e) => sum + e.ticket_count,
      0
    );
    const winners = approvedEntries.filter((e) => e.is_winner);
    return {
      pendingEntries,
      approvedEntries,
      eligibleEntries,
      totalTickets,
      eligibleTickets,
      winners,
    };
  }, [entries]);

  const handleDrawWinner = async () => {
    if (!selectedCampaign) return;
    const pool: RaffleEntry[] = [];
    poolStats.eligibleEntries.forEach((entry) => {
      for (let i = 0; i < entry.ticket_count; i++) {
        pool.push(entry);
      }
    });

    if (pool.length === 0) {
      setError("ยังไม่มีรายชื่อที่มีสิทธิ์สุ่มในรอบนี้ครับ");
      return;
    }

    setError("");
    setIsDrawing(true);
    setLastWinner(null);

    let ticks = 0;
    const maxTicks = 25;
    const timer = setInterval(async () => {
      const rand = pool[Math.floor(Math.random() * pool.length)];
      setRollingName(`${getEntryName(rand)} (${getEntryContact(rand)})`);
      ticks++;

      if (ticks >= maxTicks) {
        clearInterval(timer);
        const winner = pool[Math.floor(Math.random() * pool.length)];
        setRollingName(`🎉 ${getEntryName(winner)} 🎉`);
        setLastWinner(winner);
        setIsDrawing(false);

        const { error: err } = await supabase
          .from("raffle_entries")
          .update({
            is_winner: true,
            won_at: new Date().toISOString(),
          })
          .eq("id", winner.id);

        if (err) {
          setError(`บันทึกผู้โชคดีไม่สำเร็จ: ${err.message}`);
        } else {
          await fetchEntries(selectedCampaign.id);
        }
      }
    }, 90);
  };

  return (
    <main className="min-h-screen bg-[#FFF7ED] p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-3xl shadow-sm border border-orange-100 p-5">
          <div>
            <h1 className="text-2xl font-bold text-gray-800 flex items-center gap-2">
              🎉 ระบบจับฉลากชิงโชค
            </h1>
            <p className="text-sm text-gray-500 mt-0.5">
              เก็บสิทธิ์ตามยอดซื้อ (รองรับทั้งสมาชิกและลูกค้าไม่มีมือถือ)
            </p>
          </div>
          <Link
            href="/admin"
            className="bg-orange-500 hover:bg-orange-600 text-white text-sm font-semibold px-4 py-2.5 rounded-xl transition shadow-sm"
          >
            ← กลับหน้าหลังบ้าน
          </Link>
        </div>

        {error && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md bg-red-600 text-white text-sm px-4 py-3 rounded-2xl shadow-lg text-center font-medium">
            {error}
          </div>
        )}
        {successMsg && (
          <div className="fixed top-4 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md bg-green-600 text-white text-sm px-4 py-3 rounded-2xl shadow-lg text-center font-medium">
            ✅ {successMsg}
          </div>
        )}

        {/* สวิตช์สลับโหมดหน้าลูกค้า */}
        <div className="bg-white rounded-3xl shadow-sm border border-orange-200 p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-gray-800">
                🎛️ โหมดการทำงานหน้าลูกค้าตอนนี้
              </h2>
              <p className="text-xs text-gray-500">
                เลือกเปิดให้ลูกค้าสแกน QR หน้าเคาน์เตอร์ใช้งานได้ตามช่วงแคมเปญของร้าน
              </p>
            </div>
            {savingMode && (
              <span className="text-xs text-orange-600 font-semibold">
                กำลังบันทึก...
              </span>
            )}
          </div>
          <div className="grid sm:grid-cols-3 gap-2.5">
            <button
              type="button"
              disabled={savingMode}
              onClick={() => handleChangeStoreMode("points_only")}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                storeMode === "points_only"
                  ? "border-orange-500 bg-orange-50 ring-2 ring-orange-200"
                  : "border-gray-200 hover:border-orange-300 bg-white"
              }`}
            >
              <div className="font-bold text-sm text-gray-800">
                ⭐ สะสมแต้มอย่างเดียว
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                ปิดช่องกรอกราคาจับฉลากหน้าลูกค้า
              </p>
            </button>
            <button
              type="button"
              disabled={savingMode}
              onClick={() => handleChangeStoreMode("raffle_only")}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                storeMode === "raffle_only"
                  ? "border-purple-500 bg-purple-50 ring-2 ring-purple-200"
                  : "border-gray-200 hover:border-purple-300 bg-white"
              }`}
            >
              <div className="font-bold text-sm text-gray-800">
                🎟️ จับฉลากอย่างเดียว
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                ปิดรับแต้มชั่วคราว ให้กรอกยอดซื้อส่งรอยืนยัน
              </p>
            </button>
            <button
              type="button"
              disabled={savingMode}
              onClick={() => handleChangeStoreMode("both")}
              className={`p-3.5 rounded-2xl border text-left transition cursor-pointer ${
                storeMode === "both"
                  ? "border-green-500 bg-green-50 ring-2 ring-green-200"
                  : "border-gray-200 hover:border-green-300 bg-white"
              }`}
            >
              <div className="font-bold text-sm text-gray-800">
                🎁 เปิดคู่กันทั้ง 2 ระบบ
              </div>
              <p className="text-[11px] text-gray-500 mt-0.5">
                สแกนทีเดียวได้แต้ม + ส่งยอดซื้อรอยืนยันสิทธิ์
              </p>
            </button>
          </div>
        </div>

        {/* ส่วนจัดการรอบจับฉลาก (เฉพาะรอบที่กำลังเปิดอยู่) */}
        <div className="bg-white rounded-3xl shadow-sm border border-orange-100 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold text-gray-800">
              1. รอบจับฉลากที่เปิดรับสิทธิ์ ({activeCampaigns.length})
            </h2>
            <button
              onClick={openCreateCampaign}
              className="bg-gray-800 hover:bg-gray-900 text-white text-xs sm:text-sm font-semibold px-4 py-2 rounded-xl cursor-pointer transition"
            >
              + สร้างรอบจับฉลากใหม่
            </button>
          </div>

          {showCampaignForm && (
            <form
              onSubmit={handleSaveCampaign}
              className="bg-orange-50/70 border border-orange-200 rounded-2xl p-4 space-y-3"
            >
              <h3 className="font-bold text-gray-800 text-sm">
                {editingCampaignId ? "แก้ไขรอบจับฉลาก" : "สร้างรอบจับฉลากใหม่"}
              </h3>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    ชื่อรอบจับฉลาก *
                  </label>
                  <input
                    type="text"
                    value={campTitle}
                    onChange={(e) => setCampTitle(e.target.value)}
                    placeholder="เช่น จับฉลากสิ้นเดือน ม.ค. 2570"
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    ยอดซื้อขั้นต่ำต่อ 1 สิทธิ์ (บาท) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={campMinAmount}
                    onChange={(e) => setCampMinAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  ของรางวัลที่จะแจก *
                </label>
                <input
                  type="text"
                  value={campPrize}
                  onChange={(e) => setCampPrize(e.target.value)}
                  placeholder="เช่น รางวัลที่ 1 พัดลมตั้งพื้น, รางวัลที่ 2 คูปองกินฟรี 500 บาท"
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-sm"
                />
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    วันที่เริ่มเก็บสิทธิ์
                  </label>
                  <input
                    type="date"
                    value={campStartDate}
                    onChange={(e) => setCampStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    วันที่จับรางวัล / สิ้นสุด
                  </label>
                  <input
                    type="date"
                    value={campEndDate}
                    onChange={(e) => setCampEndDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-sm"
                  />
                </div>
              </div>
              <div className="flex gap-2 justify-end pt-1">
                <button
                  type="button"
                  onClick={() => setShowCampaignForm(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 bg-white border border-gray-300 rounded-xl cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingCampaign}
                  className="px-4 py-2 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {savingCampaign ? "กำลังบันทึก..." : "บันทึกรอบจับฉลาก"}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="text-sm text-gray-400">กำลังโหลดข้อมูล...</p>
          ) : activeCampaigns.length === 0 ? (
            <div className="text-center py-8 text-gray-400 text-sm border-2 border-dashed border-gray-200 rounded-2xl">
              ยังไม่มีรอบที่เปิดรับสิทธิ์ กดปุ่ม{" "}
              <b>+ สร้างรอบจับฉลากใหม่</b> เพื่อเริ่มต้นครับ
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {activeCampaigns.map((c) => {
                const isSelected = c.id === selectedCampaignId;
                return (
                  <div
                    key={c.id}
                    onClick={() => setSelectedCampaignId(c.id)}
                    className={`rounded-2xl border p-4 cursor-pointer transition space-y-2 ${
                      isSelected
                        ? "border-orange-500 bg-orange-50/70 ring-2 ring-orange-200"
                        : "border-gray-200 hover:border-orange-300 bg-white"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-bold text-gray-800 text-sm">
                        {c.title}
                      </h3>
                      <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-green-100 text-green-700">
                        เปิดรับสิทธิ์
                      </span>
                    </div>
                    <p className="text-xs text-gray-600 line-clamp-2">
                      🎁 {c.prize_description}
                    </p>
                    <p className="text-xs font-semibold text-orange-600">
                      ทุกๆ {c.min_amount} บาท = 1 สิทธิ์
                    </p>
                    <div
                      className="flex flex-wrap items-center gap-2 pt-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        onClick={() => openEditCampaign(c)}
                        className="text-[11px] text-blue-600 hover:underline cursor-pointer"
                      >
                        แก้ไข
                      </button>
                      <span className="text-gray-300">|</span>
                      <button
                        onClick={() =>
                          handleUpdateCampaignStatus(c.id, "drawn", c.title)
                        }
                        className="text-[11px] font-semibold text-purple-600 hover:underline cursor-pointer"
                      >
                        ✅ ปิดรอบเก็บเข้าประวัติ
                      </button>
                      <span className="text-gray-300">|</span>
                      <button
                        onClick={() => handleDeleteCampaign(c.id, c.title)}
                        className="text-[11px] text-red-500 hover:underline cursor-pointer"
                      >
                        ลบ
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {selectedCampaign && (
          <div className="grid lg:grid-cols-2 gap-6">
            {/* ฝั่งซ้าย: เพิ่มสิทธิ์ให้ลูกค้า */}
            <div className="bg-white rounded-3xl shadow-sm border border-orange-100 p-5 sm:p-6 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold text-gray-800">
                  2. เพิ่มสิทธิ์ให้ลูกค้า
                </h2>
                {selectedCampaign.status !== "open" && (
                  <span className="text-[11px] font-bold bg-purple-100 text-purple-700 px-2.5 py-0.5 rounded-full">
                    กำลังดูประวัติ
                  </span>
                )}
              </div>

              {/* แท็บสลับ สมาชิก vs ลูกค้าไม่มีมือถือ */}
              <div className="grid grid-cols-2 bg-gray-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setEntryMode("member");
                    setError("");
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                    entryMode === "member"
                      ? "bg-white text-orange-600 shadow-sm"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  📱 สมาชิกที่มีเบอร์
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEntryMode("guest");
                    setError("");
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg transition cursor-pointer ${
                    entryMode === "guest"
                      ? "bg-white text-orange-600 shadow-sm"
                      : "text-gray-500 hover:text-gray-700"
                  }`}
                >
                  ✍️ กรอกชื่อเอง (ไม่มีมือถือ)
                </button>
              </div>

              <form onSubmit={handleAddEntry} className="space-y-3">
                {entryMode === "member" ? (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      ค้นหาและเลือกลูกค้า (จากรายชื่อสมาชิก)
                    </label>
                    <input
                      type="text"
                      value={memberSearch}
                      onChange={(e) => setMemberSearch(e.target.value)}
                      placeholder="พิมพ์ชื่อเล่น หรือเบอร์โทร..."
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm mb-2"
                    />
                    <select
                      value={selectedMemberId}
                      onChange={(e) => setSelectedMemberId(e.target.value)}
                      className="w-full px-3 py-2.5 rounded-xl border border-gray-300 text-sm bg-white"
                    >
                      <option value="">-- เลือกลูกค้า --</option>
                      {filteredMembers.map((m) => (
                        <option key={m.id} value={m.id}>
                          คุณ{m.nickname} ({formatContact(m.contact)})
                        </option>
                      ))}
                    </select>
                  </div>
                ) : (
                  <div className="space-y-2.5 bg-orange-50/50 border border-orange-200/70 rounded-2xl p-3">
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        ชื่อลูกค้า / ชื่อเล่น *
                      </label>
                      <input
                        type="text"
                        value={guestName}
                        onChange={(e) => setGuestName(e.target.value)}
                        placeholder="เช่น ป้าแดง บ้านใกล้, น้องบีม"
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-gray-700 mb-1">
                        เบอร์โทร / หมู่บ้าน / จุดสังเกต (เว้นว่างได้)
                      </label>
                      <input
                        type="text"
                        value={guestContact}
                        onChange={(e) => setGuestContact(e.target.value)}
                        placeholder="เช่น ลำไพล, บ้านโคก, 081-xxx-xxxx"
                        className="w-full px-3 py-2 rounded-xl border border-gray-300 bg-white text-sm"
                      />
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      ยอดซื้อจริง (บาท)
                    </label>
                    <input
                      type="number"
                      min={0}
                      value={purchaseAmount}
                      onChange={(e) => setPurchaseAmount(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm"
                    />
                  </div>
                  <div className="bg-orange-50 border border-orange-200 rounded-xl px-3 py-2 flex flex-col justify-center">
                    <span className="text-[11px] text-gray-500">
                      สิทธิ์ที่ได้รับ ({selectedCampaign.min_amount} บ./สิทธิ์)
                    </span>
                    <span className="text-lg font-bold text-orange-600">
                      {calculatedTickets} สิทธิ์
                    </span>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    เลขบิล / หมายเหตุ (ถ้ามี)
                  </label>
                  <input
                    type="text"
                    value={receiptNote}
                    onChange={(e) => setReceiptNote(e.target.value)}
                    placeholder="เช่น โต๊ะ 3, บิล #102"
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm"
                  />
                </div>

                <button
                  type="submit"
                  disabled={savingEntry || calculatedTickets <= 0}
                  className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold py-3 rounded-xl shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  {savingEntry
                    ? "กำลังบันทึก..."
                    : `บันทึก +${calculatedTickets} สิทธิ์เข้ากล่องสุ่ม`}
                </button>
              </form>
            </div>

            {/* ฝั่งขวา: กล่องสุ่มผู้โชคดี */}
            <div className="bg-white rounded-3xl shadow-sm border border-orange-100 p-5 sm:p-6 flex flex-col justify-between space-y-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-gray-800">
                    3. สุ่มผู้โชคดี
                  </h2>
                  {poolStats.winners.length > 0 && (
                    <button
                      onClick={handleResetWinners}
                      className="text-xs font-semibold text-amber-700 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3 py-1 rounded-xl cursor-pointer transition"
                    >
                      🔄 รีเซ็ตผลการสุ่ม
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="bg-gray-50 rounded-2xl p-3">
                    <p className="text-[11px] text-gray-500">อนุมัติแล้ว</p>
                    <p className="text-xl font-bold text-gray-800">
                      {poolStats.totalTickets}
                    </p>
                  </div>
                  <div className="bg-orange-50 rounded-2xl p-3">
                    <p className="text-[11px] text-orange-600">พร้อมสุ่ม</p>
                    <p className="text-xl font-bold text-orange-600">
                      {poolStats.eligibleTickets}
                    </p>
                  </div>
                  <div className="bg-purple-50 rounded-2xl p-3">
                    <p className="text-[11px] text-purple-600">ได้รางวัลแล้ว</p>
                    <p className="text-xl font-bold text-purple-600">
                      {poolStats.winners.length}
                    </p>
                  </div>
                </div>

                {poolStats.pendingEntries.length > 0 && (
                  <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs px-3 py-2 rounded-xl font-medium">
                    ⏳ มี {poolStats.pendingEntries.length} รายการรออนุมัติ
                    (ยังไม่ถูกนับเข้ากล่องสุ่ม) กดปุ่ม <b>อนุมัติ</b> ด้านล่างได้เลยครับ
                  </div>
                )}

                <div className="bg-gradient-to-br from-orange-500 to-amber-500 text-white rounded-2xl p-6 text-center min-h-[120px] flex flex-col items-center justify-center shadow-inner">
                  {rollingName ? (
                    <>
                      <p className="text-xs opacity-90 mb-1">
                        {isDrawing ? "กำลังสุ่มรายชื่อ..." : "ขอแสดงความยินดีกับ"}
                      </p>
                      <p className="text-2xl font-extrabold">{rollingName}</p>
                      {lastWinner && !isDrawing && (
                        <p className="text-xs mt-1 bg-white/20 px-3 py-1 rounded-full">
                          ติดต่อ: {getEntryContact(lastWinner)}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="text-sm opacity-90">
                      กดปุ่มด้านล่างเพื่อเริ่มสุ่มผู้โชคดีจาก{" "}
                      {poolStats.eligibleTickets} สิทธิ์
                    </p>
                  )}
                </div>
              </div>

              <button
                onClick={handleDrawWinner}
                disabled={isDrawing || poolStats.eligibleTickets === 0}
                className="w-full bg-purple-600 hover:bg-purple-700 text-white font-bold py-3.5 rounded-xl shadow-md transition cursor-pointer disabled:opacity-50"
              >
                {isDrawing ? "🎲 กำลังหมุนสุ่ม..." : "🎲 กดสุ่มผู้โชคดี!"}
              </button>
            </div>
          </div>
        )}

        {/* ตารางรายชื่อผู้มีสิทธิ์ในรอบนี้ */}
        {selectedCampaign && (
          <div id="raffle-entries-section" className="bg-white rounded-3xl shadow-sm border border-orange-100 p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-gray-800">
                  รายชื่อผู้เข้าร่วมรอบ &quot;{selectedCampaign.title}&quot; (
                  {entries.length} รายการ)
                </h2>
                {poolStats.pendingEntries.length > 0 && (
                  <span className="bg-amber-100 text-amber-800 text-xs font-bold px-2.5 py-0.5 rounded-full">
                    รออนุมัติ {poolStats.pendingEntries.length}
                  </span>
                )}
              </div>
              {entries.length > 0 && (
                <button
                  onClick={handleClearAllEntries}
                  className="text-xs font-semibold text-red-600 bg-red-50 hover:bg-red-100 border border-red-200 px-3 py-1.5 rounded-xl cursor-pointer transition"
                >
                  🗑️ ล้างรายชื่อทั้งหมดในรอบนี้
                </button>
              )}
            </div>
            {entries.length === 0 ? (
              <p className="text-sm text-gray-400 text-center py-6">
                ยังไม่มีรายชื่อในรอบนี้
              </p>
            ) : (
              <>
                {/* แสดงเฉพาะบนมือถือ: แบบการ์ด อ่านง่าย ไม่ซ้อนกัน */}
                <div className="space-y-3 sm:hidden">
                  {entries.map((entry) => {
                    const isPending = entry.approval_status === "pending";
                    return (
                      <div
                        key={entry.id}
                        className={`p-3.5 rounded-2xl border space-y-2 ${
                          entry.is_winner
                            ? "bg-purple-50/70 border-purple-200"
                            : isPending
                            ? "bg-amber-50/70 border-amber-200"
                            : "bg-orange-50/30 border-orange-100"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-gray-800 text-sm flex flex-wrap items-center gap-1.5">
                              <span>{getEntryName(entry)}</span>
                              {!entry.member_id && (
                                <span className="text-[10px] font-medium bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">
                                  ไม่มีมือถือ
                                </span>
                              )}
                            </div>
                            <div className="text-xs text-gray-500 mt-0.5">
                              {getEntryContact(entry)}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-bold text-gray-800 text-sm">
                              {entry.purchase_amount.toLocaleString()} บ.
                            </div>
                            <span className="inline-block mt-0.5 bg-orange-100 text-orange-700 font-bold text-[11px] px-2.5 py-0.5 rounded-full">
                              {entry.ticket_count} สิทธิ์
                            </span>
                          </div>
                        </div>

                        <div className="pt-2 border-t border-gray-200/60 flex items-center justify-between gap-2 text-[11px] text-gray-500">
                          <span className="truncate">
                            📝 {entry.receipt_note || "-"}
                          </span>
                          <span className="text-gray-400 shrink-0">
                            {formatThaiDateTime(entry.created_at)}
                          </span>
                        </div>

                        <div className="flex items-center justify-between gap-2 pt-1">
                          <div>
                            {entry.is_winner ? (
                              <span className="inline-block bg-purple-600 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                                🏆 ผู้โชคดี
                              </span>
                            ) : isPending ? (
                              <span className="inline-block bg-amber-500 text-white text-[11px] font-bold px-2.5 py-0.5 rounded-full">
                                ⏳ รออนุมัติ
                              </span>
                            ) : (
                              <span className="text-[11px] text-green-600 font-medium">
                                พร้อมสุ่ม
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3">
                            {isPending && (
                              <button
                                onClick={() => handleApproveEntry(entry.id)}
                                className="text-xs font-bold bg-green-600 hover:bg-green-700 text-white px-2.5 py-1 rounded-lg cursor-pointer transition"
                              >
                                ✅ อนุมัติ
                              </button>
                            )}
                            <button
                              onClick={() => openEditEntry(entry)}
                              className="text-xs text-blue-600 hover:underline cursor-pointer"
                            >
                              แก้ไข
                            </button>
                            <button
                              onClick={() => handleDeleteEntry(entry.id)}
                              className="text-xs text-red-500 hover:underline cursor-pointer"
                            >
                              ลบ
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* แสดงบนคอมพิวเตอร์/แท็บเล็ต: แบบตาราง */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full min-w-[680px] text-sm text-left">
                    <thead>
                      <tr className="border-b border-gray-200 text-gray-500 text-xs">
                        <th className="py-2.5 pr-3 whitespace-nowrap">ลูกค้า</th>
                        <th className="py-2.5 px-3 whitespace-nowrap">
                          เบอร์ / ช่องทางติดต่อ
                        </th>
                        <th className="py-2.5 px-3 text-right whitespace-nowrap">
                          ยอดซื้อ
                        </th>
                        <th className="py-2.5 px-3 text-center whitespace-nowrap">
                          สิทธิ์ที่ได้
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap">
                          หมายเหตุ
                        </th>
                        <th className="py-2.5 px-3 whitespace-nowrap">สถานะ</th>
                        <th className="py-2.5 pl-3 text-right whitespace-nowrap">
                          จัดการ
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {entries.map((entry) => {
                        const isPending = entry.approval_status === "pending";
                        return (
                          <tr
                            key={entry.id}
                            className={
                              entry.is_winner
                                ? "bg-purple-50/70"
                                : isPending
                                ? "bg-amber-50/70"
                                : ""
                            }
                          >
                            <td className="py-3 pr-3 font-semibold text-gray-800 whitespace-nowrap">
                              {getEntryName(entry)}
                              {!entry.member_id && (
                                <span className="ml-1.5 inline-block text-[10px] font-medium bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">
                                  ไม่มีมือถือ
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-gray-600 whitespace-nowrap">
                              {getEntryContact(entry)}
                            </td>
                            <td className="py-3 px-3 text-right text-gray-700 whitespace-nowrap">
                              {entry.purchase_amount.toLocaleString()} บ.
                            </td>
                            <td className="py-3 px-3 text-center whitespace-nowrap">
                              <span className="inline-block bg-orange-100 text-orange-700 font-bold text-xs px-2.5 py-0.5 rounded-full">
                                {entry.ticket_count} สิทธิ์
                              </span>
                            </td>
                            <td className="py-3 px-3 text-xs text-gray-500 whitespace-nowrap">
                              {entry.receipt_note || "-"}
                              <div className="text-[10px] text-gray-400">
                                {formatThaiDateTime(entry.created_at)}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              {entry.is_winner ? (
                                <span className="inline-block bg-purple-600 text-white text-xs font-bold px-2.5 py-0.5 rounded-full">
                                  🏆 ผู้โชคดี
                                </span>
                              ) : isPending ? (
                                <span className="inline-block bg-amber-500 text-white text-xs font-bold px-2.5 py-0.5 rounded-full">
                                  ⏳ รออนุมัติ
                                </span>
                              ) : (
                                <span className="text-xs text-green-600 font-medium">
                                  พร้อมสุ่ม
                                </span>
                              )}
                            </td>
                            <td className="py-3 pl-3 text-right whitespace-nowrap space-x-2">
                              {isPending && (
                                <button
                                  onClick={() => handleApproveEntry(entry.id)}
                                  className="text-xs font-bold bg-green-600 hover:bg-green-700 text-white px-2.5 py-1 rounded-lg cursor-pointer transition"
                                >
                                  ✅ อนุมัติ
                                </button>
                              )}
                              <button
                                onClick={() => openEditEntry(entry)}
                                className="text-xs text-blue-600 hover:underline cursor-pointer"
                              >
                                แก้ไข
                              </button>
                              <button
                                onClick={() => handleDeleteEntry(entry.id)}
                                className="text-xs text-red-500 hover:underline cursor-pointer"
                              >
                                ลบ
                              </button>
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

        {/* ประวัติรอบจับฉลากที่ผ่านมา (พับเก็บได้) */}
        <div className="bg-white rounded-3xl shadow-sm border border-gray-200 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowHistory((prev) => !prev)}
            className="w-full p-5 flex items-center justify-between text-left hover:bg-gray-50 transition cursor-pointer"
          >
            <div>
              <h2 className="text-base font-bold text-gray-800 flex items-center gap-2">
                📜 ประวัติรอบจับฉลากที่ผ่านมา ({pastCampaigns.length} รอบ)
              </h2>
              <p className="text-xs text-gray-500 mt-0.5">
                กดเพื่อ{showHistory ? "ซ่อน" : "ขยายดู"}รอบที่ปิดหรือจับรางวัลไปแล้ว
              </p>
            </div>
            <span className="text-xs font-semibold bg-gray-100 text-gray-600 px-3 py-1.5 rounded-xl">
              {showHistory ? "ซ่อน ▲" : "ขยายดู ▼"}
            </span>
          </button>

          {showHistory && (
            <div className="px-5 pb-5 border-t border-gray-100 pt-4">
              {pastCampaigns.length === 0 ? (
                <p className="text-sm text-gray-400 text-center py-4">
                  ยังไม่มีประวัติรอบที่ปิดไปแล้ว
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {pastCampaigns.map((c) => {
                    const isSelected = c.id === selectedCampaignId;
                    return (
                      <div
                        key={c.id}
                        onClick={() => setSelectedCampaignId(c.id)}
                        className={`rounded-2xl border p-4 cursor-pointer transition space-y-2 ${
                          isSelected
                            ? "border-purple-500 bg-purple-50/70 ring-2 ring-purple-200"
                            : "border-gray-200 hover:border-purple-300 bg-gray-50/50"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="font-bold text-gray-800 text-sm">
                            {c.title}
                          </h3>
                          <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                            {c.status === "drawn" ? "จับรางวัลแล้ว" : "ปิดรอบ"}
                          </span>
                        </div>
                        <p className="text-xs text-gray-600 line-clamp-2">
                          🎁 {c.prize_description}
                        </p>
                        <div
                          className="flex items-center gap-2 pt-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            onClick={() =>
                              handleUpdateCampaignStatus(c.id, "open", c.title)
                            }
                            className="text-[11px] text-green-600 hover:underline cursor-pointer"
                          >
                            เปิดรับสิทธิ์ใหม่
                          </button>
                          <span className="text-gray-300">|</span>
                          <button
                            onClick={() => handleDeleteCampaign(c.id, c.title)}
                            className="text-[11px] text-red-500 hover:underline cursor-pointer"
                          >
                            ลบถาวร
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Popup แก้ไขรายการผู้เข้าร่วม */}
        {editingEntry && selectedCampaign && (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
            <form
              onSubmit={handleSaveEditEntry}
              className="bg-white w-full max-w-md rounded-3xl shadow-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-lg font-bold text-gray-800">
                  ✏️ แก้ไขรายการสิทธิ์
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  className="text-gray-400 hover:text-gray-600 text-sm cursor-pointer"
                >
                  ✕
                </button>
              </div>

              {!editingEntry.member_id ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      ชื่อลูกค้า / ชื่อเล่น *
                    </label>
                    <input
                      type="text"
                      value={editGuestName}
                      onChange={(e) => setEditGuestName(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1">
                      เบอร์โทร / หมู่บ้าน / จุดสังเกต
                    </label>
                    <input
                      type="text"
                      value={editGuestContact}
                      onChange={(e) => setEditGuestContact(e.target.value)}
                      placeholder="เช่น ลำไพล, บ้านโคก, 081-xxx-xxxx"
                      className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm"
                    />
                  </div>
                </>
              ) : (
                <div className="bg-gray-50 rounded-xl p-3 text-sm text-gray-700">
                  สมาชิก: <b>{getEntryName(editingEntry)}</b> (
                  {getEntryContact(editingEntry)})
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1">
                    ยอดซื้อ (บาท)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editAmount}
                    onChange={(e) => setEditAmount(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm"
                  />
                </div>
                <div className="bg-orange-50 border border-orange-200 rounded-xl px-3 py-2 flex flex-col justify-center">
                  <span className="text-[11px] text-gray-500">
                    สิทธิ์ใหม่ ({selectedCampaign.min_amount} บ./สิทธิ์)
                  </span>
                  <span className="text-lg font-bold text-orange-600">
                    {editCalculatedTickets} สิทธิ์
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">
                  หมายเหตุ
                </label>
                <input
                  type="text"
                  value={editNote}
                  onChange={(e) => setEditNote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-gray-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingEntry(null)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 bg-gray-100 rounded-xl cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={savingEdit || editCalculatedTickets <= 0}
                  className="px-4 py-2 text-xs font-semibold text-white bg-orange-500 hover:bg-orange-600 rounded-xl cursor-pointer disabled:opacity-60"
                >
                  {savingEdit ? "กำลังบันทึก..." : "บันทึกการแก้ไข"}
                </button>
              </div>
            </form>
          </div>
        )}{/* กระดิ่งลอยมุมขวาล่าง เวลามีรายการรออนุมัติ */}
        {poolStats.pendingEntries.length > 0 && (
          <button
            type="button"
            onClick={() => {
              document
                .getElementById("raffle-entries-section")
                ?.scrollIntoView({ behavior: "smooth" });
            }}
            className="fixed bottom-6 right-5 z-50 flex items-center gap-2 bg-amber-500 hover:bg-amber-600 text-white font-bold px-4 py-3 rounded-full shadow-xl border-2 border-white animate-bounce cursor-pointer transition"
          >
            <span className="text-xl leading-none">🔔</span>
            <span className="text-sm">
              รออนุมัติ {poolStats.pendingEntries.length}
            </span>
          </button>
        )}
      </div>
    </main>
  );
}