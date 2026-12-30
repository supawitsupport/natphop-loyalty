"use client";

import { useState, useEffect } from "react";
import { supabase } from "@/lib/supabase";
import CustomerInstallPrompt from "@/app/components/CustomerInstallPrompt";

type StoreMode = "points_only" | "raffle_only" | "both";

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

interface OpenCampaign {
  id: string;
  title: string;
  prize_description: string;
  min_amount: number;
}

interface RaffleSummary {
  campaignId: string;
  title: string;
  prizeDescription: string;
  minAmount: number;
  totalTickets: number;
  pendingTickets: number;
  isWinner: boolean;
}

interface GuestResultItem {
  guestName: string;
  guestContact: string;
  campaignTitle: string;
  prizeDescription: string;
  totalTickets: number;
  pendingTickets: number;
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
  const [storeMode, setStoreMode] = useState<StoreMode>("points_only");
  const [pointsPerBaht, setPointsPerBaht] = useState<number>(50);
  const [activeCampaign, setActiveCampaign] = useState<OpenCampaign | null>(
    null
  );

  const [nickname, setNickname] = useState("");
  const [contact, setContact] = useState("");
  const [purchaseAmount, setPurchaseAmount] = useState("");
  const [checkQuery, setCheckQuery] = useState("");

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
  const [guestResults, setGuestResults] = useState<GuestResultItem[]>([]);

  const [memberChoices, setMemberChoices] = useState<
    { id: string; nickname: string; contact: string; points: number }[]
  >([]);
  
  const [result, setResult] = useState<{
    nickname: string;
    contact: string;
    points: number;
    pendingPoints?: number;
    submittedPoints?: number;
    checkOnly?: boolean;
    guestOnly?: boolean;
    raffleSubmittedTickets?: number;
    raffleOnlyMode?: boolean;
  } | null>(null);

  // โหลดข้อมูลล่าสุดที่เคยสแกน + โหมดหน้าร้าน + เรทแต้ม + ของรางวัล + รอบจับฉลากที่เปิดอยู่
  useEffect(() => {
    const raw = localStorage.getItem("natphop_last_member");
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed?.contact) {
          setSavedUser(parsed);
          setCheckQuery(parsed.contact);
          setNickname(parsed.nickname || "");
          setContact(parsed.contact || "");
        }
      } catch {
        // ข้ามหากข้อมูลเสีย
      }
    }

    const fetchInitial = async () => {
      const today = new Date().toISOString().split("T")[0];

      const [modeRes, campRes, rewardRes, ppbRes] = await Promise.all([
        supabase
          .from("store_settings")
          .select("active_mode")
          .eq("id", 1)
          .maybeSingle(),
        supabase
          .from("raffle_campaigns")
          .select("id, title, prize_description, min_amount")
          .eq("status", "open")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from("rewards")
          .select("*")
          .eq("is_active", true)
          .order("points_required", { ascending: true }),
        supabase
          .from("settings")
          .select("value")
          .eq("key", "points_per_baht")
          .maybeSingle(),
      ]);

      if (modeRes.data?.active_mode) {
        setStoreMode(modeRes.data.active_mode as StoreMode);
      }

      if (ppbRes.data?.value) {
        const parsed = parseInt(String(ppbRes.data.value), 10);
        if (!isNaN(parsed) && parsed > 0) {
          setPointsPerBaht(parsed);
        }
      }

      if (campRes.data) {
        setActiveCampaign(campRes.data as OpenCampaign);
      }

      if (rewardRes.data) {
        const validRewards = rewardRes.data.filter((r: Reward) => {
          const started = !r.start_date || r.start_date <= today;
          const notExpired = !r.end_date || r.end_date >= today;
          return started && notExpired;
        });
        setRewards(validRewards);
      }
    };

    fetchInitial();
  }, []);

  // ดึงยอดแต้มที่ยังรออนุมัติของสมาชิกคนนั้น
  const fetchPendingPoints = async (memberId: string) => {
    const { data, error: err } = await supabase
      .from("point_logs")
      .select("change_amount")
      .eq("member_id", memberId)
      .eq("approval_status", "pending");

    if (err || !data) return 0;
    return data.reduce((sum, row) => sum + (row.change_amount || 0), 0);
  };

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

  // ดึงสิทธิ์จับฉลากในรอบที่เปิดอยู่ของสมาชิกคนนั้น (แยกอนุมัติแล้ว / รออนุมัติ)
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
      .select("campaign_id, ticket_count, is_winner, approval_status")
      .eq("member_id", memberId)
      .in("campaign_id", campaignIds);

    const summaries: RaffleSummary[] = campaigns.map((camp) => {
      const matched = (entries || []).filter((e) => e.campaign_id === camp.id);
      const approved = matched.filter((e) => e.approval_status !== "pending");
      const pending = matched.filter((e) => e.approval_status === "pending");

      const totalTickets = approved.reduce(
        (sum, e) => sum + (e.ticket_count || 0),
        0
      );
      const pendingTickets = pending.reduce(
        (sum, e) => sum + (e.ticket_count || 0),
        0
      );
      const isWinner = approved.some((e) => e.is_winner);
      return {
        campaignId: camp.id,
        title: camp.title,
        prizeDescription: camp.prize_description,
        minAmount: camp.min_amount,
        totalTickets,
        pendingTickets,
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
    setCheckQuery(normalizedContact);
  };

  // ฟังก์ชันเปิดดูแต้มและสิทธิ์ของสมาชิก 1 คน
  const openMemberResult = async (member: {
    id: string;
    nickname: string;
    contact: string;
    points: number;
  }) => {
    setMemberChoices([]);
    setLoading(true);
    try {
      const [, , pendingPts] = await Promise.all([
        fetchRedemptionHistory(member.id),
        fetchRaffleSummaries(member.id),
        fetchPendingPoints(member.id),
      ]);
      setResult({
        nickname: member.nickname,
        contact: member.contact,
        points: member.points || 0,
        pendingPoints: pendingPts,
        checkOnly: true,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "ไม่สามารถดึงข้อมูลได้";
      setError(`เกิดข้อผิดพลาด: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  // เช็คแต้มหรือสิทธิ์จับฉลาก (รองรับทั้งเบอร์โทร/อีเมล และชื่อลูกค้าไม่มีมือถือ)
  const handleCheckPoints = async (targetQuery?: string) => {
    setError("");
    setResult(null);
    setRedemptionHistory([]);
    setRaffleSummaries([]);
    setGuestResults([]);
    setMemberChoices([]);

    const rawQuery = (targetQuery ?? checkQuery).trim();
    if (!rawQuery) {
      setError("กรุณากรอกเบอร์มือถือ, อีเมล หรือชื่อที่ร้านลงทะเบียนไว้ครับ");
      return;
    }

    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawQuery);
    const digitsOnly = rawQuery.replace(/\D/g, "");
    const isPhone = digitsOnly.length === 10 && digitsOnly.startsWith("0");

    setLoading(true);

    try {
      // กรณีกรอกเบอร์โทรหรืออีเมล -> ค้นหาจากสมาชิก
      if (isEmail || isPhone) {
        const normalizedContact = isEmail ? rawQuery.toLowerCase() : digitsOnly;
        const { data: existingMember, error: fetchError } = await supabase
          .from("members")
          .select("id, nickname, contact, points")
          .eq("contact", normalizedContact)
          .maybeSingle();

        if (fetchError) throw fetchError;

        if (!existingMember) {
          setError(
            "ไม่พบข้อมูลสมาชิก กรุณาตรวจสอบเบอร์มือถือหรืออีเมลอีกครั้งครับ"
          );
        } else {
          await openMemberResult(existingMember);
        }
      } else {
        // ป้องกันการพิมพ์สั้นเกินไปจนรายชื่อเยอะเกิน
        if (rawQuery.length < 3) {
          setError(
            "กรุณาพิมพ์ชื่ออย่างน้อย 3 ตัวอักษร (เช่น ป้าแดง) หรือกรอกเบอร์โทร 10 หลักครับ"
          );
          setLoading(false);
          return;
        }

        // 1. ค้นหาจากสมาชิกทั้งหมดที่ชื่อตรงคำค้นหา (ไม่ใช้ limit(1))
        const { data: matchedMembers, error: memberErr } = await supabase
          .from("members")
          .select("id, nickname, contact, points")
          .ilike("nickname", `%${rawQuery}%`)
          .order("nickname", { ascending: true })
          .limit(20);

        if (memberErr) throw memberErr;

        if (matchedMembers && matchedMembers.length === 1) {
          // เจอคนเดียว -> เปิดหน้าแต้มทันที
          await openMemberResult(matchedMembers[0]);
        } else if (matchedMembers && matchedMembers.length > 1) {
          // เจอหลายคน -> ให้ลูกค้าจิ้มเลือกเองว่าตัวเองคือคนไหน
          setMemberChoices(matchedMembers);
        } else {
          // 2. ถ้าไม่พบในสมาชิก -> ค้นหาสิทธิ์จับฉลากของลูกค้าทั่วไป (ไม่มีมือถือ)
          const { data: campaigns } = await supabase
            .from("raffle_campaigns")
            .select("id, title, prize_description")
            .eq("status", "open");

          if (!campaigns || campaigns.length === 0) {
            setError(
              `ไม่พบรายชื่อ "${rawQuery}" ในระบบสะสมแต้มครับ (และยังไม่มีรอบจับฉลากที่เปิดอยู่)`
            );
            setLoading(false);
            return;
          }

          const campMap = new Map(campaigns.map((c) => [c.id, c]));
          const { data: entries, error: entErr } = await supabase
            .from("raffle_entries")
            .select(
              "campaign_id, guest_name, guest_contact, ticket_count, is_winner, approval_status"
            )
            .is("member_id", null)
            .ilike("guest_name", `%${rawQuery}%`)
            .in(
              "campaign_id",
              campaigns.map((c) => c.id)
            );

          if (entErr) throw entErr;

          if (!entries || entries.length === 0) {
            setError(
              `ไม่พบรายชื่อ "${rawQuery}" ทั้งในระบบสะสมแต้มและรอบจับฉลากที่เปิดอยู่ครับ (หากเป็นสมาชิกกรุณากรอกเบอร์โทร 10 หลัก)`
            );
          } else {
            // รวมยอดแยกตาม ชื่อ + ช่องทางติดต่อ + รอบ (ป้องกันคนชื่อซ้ำเหมารวมกัน)
            const grouped = new Map<string, GuestResultItem>();
            entries.forEach((e) => {
              const camp = campMap.get(e.campaign_id);
              if (!camp) return;
              const gName = (e.guest_name || rawQuery).trim();
              const gContact =
                (e.guest_contact || "").trim() || "ไม่ระบุที่อยู่/เบอร์";
              const key = `${gName.toLowerCase()}__${gContact.toLowerCase()}__${e.campaign_id}`;
              const prev = grouped.get(key) || {
                guestName: gName,
                guestContact: gContact,
                campaignTitle: camp.title,
                prizeDescription: camp.prize_description,
                totalTickets: 0,
                pendingTickets: 0,
                isWinner: false,
              };
              if (e.approval_status === "pending") {
                prev.pendingTickets += e.ticket_count || 0;
              } else {
                prev.totalTickets += e.ticket_count || 0;
                if (e.is_winner) prev.isWinner = true;
              }
              grouped.set(key, prev);
            });

            setGuestResults(Array.from(grouped.values()));
            setResult({
              nickname: rawQuery,
              contact: "ลูกค้าทั่วไป",
              points: 0,
              checkOnly: true,
              guestOnly: true,
            });
          }
        }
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
    setGuestResults([]);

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

    const parsedAmt = parseInt(purchaseAmount, 10) || 0;
    const needsPointsInput = storeMode === "points_only" || storeMode === "both";
    const needsRaffleInput =
      (storeMode === "raffle_only" || storeMode === "both") && activeCampaign;

    const calculatedPoints =
      needsPointsInput && parsedAmt >= pointsPerBaht
        ? Math.floor(parsedAmt / pointsPerBaht)
        : 0;

    const calculatedTickets =
      needsRaffleInput && activeCampaign && parsedAmt >= activeCampaign.min_amount
        ? Math.floor(parsedAmt / activeCampaign.min_amount)
        : 0;

    if (needsPointsInput && calculatedPoints <= 0) {
      setError(
        `กรุณากรอกยอดซื้ออย่างน้อย ${pointsPerBaht} บาท เพื่อรับ 1 แต้มครับ`
      );
      return;
    }

    if (storeMode === "raffle_only" && activeCampaign && calculatedTickets <= 0) {
      setError(
        `กรุณากรอกยอดซื้อจริงอย่างน้อย ${activeCampaign.min_amount} บาท เพื่อรับ 1 สิทธิ์ครับ`
      );
      return;
    }

    const normalizedContact = isEmail ? rawContact.toLowerCase() : digitsOnly;
    setLoading(true);

    try {
      // ค้นหาหรือสร้างสมาชิกเดิม (สมาชิกใหม่เริ่มที่ 0 แต้ม รออนุมัติจากร้านก่อน)
      const { data: existingMember, error: fetchError } = await supabase
        .from("members")
        .select("*")
        .eq("contact", normalizedContact)
        .maybeSingle();

      if (fetchError) throw fetchError;

      let memberRecord = existingMember;

      if (existingMember) {
        const existingName = (existingMember.nickname || "")
          .trim()
          .toLowerCase();
        if (existingName !== cleanNickname.toLowerCase()) {
          setError(
            "เบอร์นี้ลงทะเบียนไว้แล้วในชื่ออื่น กรุณาตรวจสอบชื่อเล่นและเบอร์โทรให้ตรงกับที่เคยลงทะเบียนไว้ครับ"
          );
          setLoading(false);
          return;
        }
      } else {
        const { data: newMember, error: insertError } = await supabase
          .from("members")
          .insert({
            nickname: cleanNickname,
            contact: normalizedContact,
            points: 0,
          })
          .select()
          .single();

        if (insertError) throw insertError;
        memberRecord = newMember;
      }

      // ส่งยอดซื้อขอรับแต้มเข้า point_logs (สถานะ รออนุมัติ)
      let submittedPoints = 0;
      if (needsPointsInput && calculatedPoints > 0) {
        const { error: ptErr } = await supabase.from("point_logs").insert({
          member_id: memberRecord.id,
          change_amount: calculatedPoints,
          purchase_amount: parsedAmt,
          note: `ลูกค้ากรอกยอดซื้อ ${parsedAmt.toLocaleString()} บาท (ขอรับ +${calculatedPoints} แต้ม)`,
          approval_status: "pending",
        });
        if (ptErr) throw ptErr;
        submittedPoints = calculatedPoints;
      }

      // ส่งยอดซื้อเข้าระบบจับฉลาก (สถานะ รออนุมัติ) หากอยู่ในโหมด raffle_only หรือ both
      let submittedTickets = 0;
      if (needsRaffleInput && activeCampaign && calculatedTickets > 0) {
        const { error: rafErr } = await supabase
          .from("raffle_entries")
          .insert({
            campaign_id: activeCampaign.id,
            member_id: memberRecord.id,
            guest_name: null,
            guest_contact: null,
            purchase_amount: parsedAmt,
            ticket_count: calculatedTickets,
            receipt_note: "ลูกค้ากรอกยอดเองผ่านหน้าเว็บ",
            approval_status: "pending",
          });
        if (rafErr) throw rafErr;
        submittedTickets = calculatedTickets;
      }

      // ยิงแจ้งเตือน Web Push ไปยังเครื่องแอดมิน/พนักงานทุกคน (ทำงานแม้ปิดหน้าจอหรือปิดแอป)
      if (submittedPoints > 0 || submittedTickets > 0) {
        const parts: string[] = [];
        if (submittedPoints > 0) parts.push(`+${submittedPoints} แต้ม`);
        if (submittedTickets > 0) parts.push(`+${submittedTickets} สิทธิ์จับฉลาก`);

        fetch("/api/push/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: "⏳ มีรายการรออนุมัติใหม่!",
            body: `คุณ${memberRecord.nickname} ยอดซื้อ ${parsedAmt.toLocaleString()} บาท (${parts.join(" และ ")})`,
            url: "/admin",
          }),
        }).catch(() => {});
      }

      saveMemberToDevice(memberRecord.nickname, memberRecord.contact);
      setPurchaseAmount("");
      const [, , pendingPts] = await Promise.all([
        fetchRedemptionHistory(memberRecord.id),
        fetchRaffleSummaries(memberRecord.id),
        fetchPendingPoints(memberRecord.id),
      ]);

      setResult({
        nickname: memberRecord.nickname,
        contact: memberRecord.contact,
        points: memberRecord.points || 0,
        pendingPoints: pendingPts,
        submittedPoints,
        raffleSubmittedTickets: submittedTickets,
        raffleOnlyMode: storeMode === "raffle_only",
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "ไม่สามารถบันทึกข้อมูลได้";
      setError(`เกิดข้อผิดพลาด: ${message}`);
    } finally {
      setLoading(false);
    }
  };

  const eligibleRewardsCount =
    result && !result.guestOnly
      ? rewards.filter((r) => result.points >= r.points_required).length
      : 0;

  const previewAmount = parseInt(purchaseAmount, 10) || 0;
  const previewPoints =
    (storeMode === "points_only" || storeMode === "both") &&
    previewAmount >= pointsPerBaht
      ? Math.floor(previewAmount / pointsPerBaht)
      : 0;
  const previewTickets =
    (storeMode === "raffle_only" || storeMode === "both") &&
    activeCampaign &&
    previewAmount >= activeCampaign.min_amount
      ? Math.floor(previewAmount / activeCampaign.min_amount)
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
            By ครูเต๊าะ •{" "}
            {storeMode === "raffle_only"
              ? "กิจกรรมจับฉลากชิงโชค"
              : storeMode === "both"
              ? "สะสมแต้ม & จับฉลากชิงโชค"
              : "บัตรสะสมแต้ม"}
          </p>
        </div>

        {result ? (
          <div className="text-center space-y-5">
            <div
              className={`w-16 h-16 mx-auto rounded-full flex items-center justify-center text-3xl ${
                result.checkOnly
                  ? "bg-orange-100 text-orange-600"
                  : "bg-green-100 text-green-600"
              }`}
            >
              {result.checkOnly ? "🔍" : "✓"}
            </div>

            <div>
              <h2 className="text-xl font-bold text-gray-800">
                {result.guestOnly
                  ? "ผลการค้นหาสิทธิ์จับฉลาก"
                  : result.checkOnly
                  ? "ข้อมูลแต้มสะสม & สิทธิ์ของคุณ"
                  : "ส่งยอดซื้อเรียบร้อยแล้ว!"}
              </h2>
              <p className="text-sm text-gray-600 mt-1">
                {result.guestOnly ? (
                  <>คำค้นหา: &quot;{result.nickname}&quot;</>
                ) : (
                  <>
                    {result.checkOnly ? "สมาชิก " : "ขอบคุณครับ "}
                    คุณ{result.nickname} (
                    {result.checkOnly
                      ? maskContact(result.contact)
                      : formatContact(result.contact)}
                    )
                  </>
                )}
              </p>

              {(result.submittedPoints || 0) > 0 && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2.5 mt-3 font-medium">
                  ⏳ ส่งยอดขอรับ <b>+{result.submittedPoints} แต้มสะสม</b> แล้ว
                  <br />
                  รอทางร้านกดยืนยันสักครู่นะครับ
                </p>
              )}

              {(result.raffleSubmittedTickets || 0) > 0 && (
                <p className="text-xs text-purple-800 bg-purple-50 border border-purple-200 rounded-xl px-3 py-2.5 mt-2 font-medium">
                  ⏳ ส่งยอดรับ{" "}
                  <b>{result.raffleSubmittedTickets} สิทธิ์จับฉลาก</b> แล้ว
                  <br />
                  รอทางร้านกดยืนยันสักครู่นะครับ
                </p>
              )}
            </div>

            {/* กล่องแสดงแต้ม (ซ่อนถ้าค้นหาเฉพาะลูกค้าไม่มีมือถือ) */}
            {!result.guestOnly && (
              <div className="bg-orange-50 border border-orange-100 rounded-2xl p-5">
                <p className="text-sm text-gray-600">แต้มสะสมปัจจุบันของคุณ</p>
                <p className="text-4xl font-bold text-orange-600 mt-1">
                  {result.points}{" "}
                  <span className="text-base font-medium text-gray-600">
                    แต้ม
                  </span>
                </p>
                {(result.pendingPoints || 0) > 0 && (
                  <p className="text-xs font-semibold text-amber-700 bg-amber-100/80 inline-block px-3 py-1 rounded-full mt-2">
                    ⏳ รออนุมัติ +{result.pendingPoints} แต้ม
                  </p>
                )}
                {eligibleRewardsCount > 0 ? (
                  <p className="text-xs text-green-700 font-medium mt-2">
                    🎉 คุณมีสิทธิ์แลกของรางวัลได้{" "}
                    <span className="font-bold">
                      {eligibleRewardsCount} รายการ
                    </span>{" "}
                    แจ้งหน้าร้านเพื่อใช้สิทธิ์ได้เลยครับ!
                  </p>
                ) : (
                  <p className="text-xs text-gray-500 mt-2">
                    สะสมแต้มเพิ่มเพื่อรับของรางวัลสุดคุ้มจากทางร้านนะครับ
                  </p>
                )}
              </div>
            )}

            {/* ผลการค้นหาสิทธิ์สำหรับลูกค้าทั่วไป (ไม่มีมือถือ) */}
            {result.guestOnly && guestResults.length > 0 && (
              <div className="text-left space-y-2.5 pt-1">
                <h3 className="text-sm font-bold text-purple-800 flex items-center gap-1.5">
                  🎟️ สิทธิ์จับฉลากที่พบ ({guestResults.length} รายการ)
                </h3>
                <div className="space-y-2">
                  {guestResults.map((item, idx) => (
                    <div
                      key={idx}
                      className="rounded-2xl border border-purple-200 bg-purple-50/50 p-3.5 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-gray-800 truncate">
                          {item.guestName}{" "}
                          <span className="text-xs font-normal text-gray-500">
                            ({item.guestContact})
                          </span>
                        </p>
                        <p className="text-xs text-gray-600 truncate">
                          {item.campaignTitle}
                        </p>
                        <p className="text-[11px] text-gray-500 truncate mt-0.5">
                          🎁 {item.prizeDescription}
                        </p>
                      </div>
                      <div className="shrink-0 text-right space-y-1">
                        {item.isWinner ? (
                          <span className="inline-block bg-purple-600 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                            🏆 ผู้โชคดี!
                          </span>
                        ) : (
                          <span className="inline-block bg-purple-600 text-white text-xs font-bold px-2.5 py-1 rounded-full">
                            มี {item.totalTickets} สิทธิ์
                          </span>
                        )}
                        {item.pendingTickets > 0 && (
                          <div className="text-[10px] text-amber-700 font-semibold">
                            รออนุมัติ +{item.pendingTickets}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* สิทธิ์จับฉลากชิงโชคของสมาชิก */}
            {!result.guestOnly && raffleSummaries.length > 0 && (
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
                      <div className="shrink-0 text-right space-y-1">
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
                        {raffle.pendingTickets > 0 && (
                          <div className="text-[10px] text-amber-700 font-semibold">
                            รออนุมัติ +{raffle.pendingTickets}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* รายการของรางวัลและโปรโมชันที่ลูกค้าแลกได้ */}
            {!result.guestOnly && rewards.length > 0 && (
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
            {!result.guestOnly && redemptionHistory.length > 0 && (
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
                setGuestResults([]);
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
                  <div className="text-gray-500">ลืมดูแต้มหรือสิทธิ์ไหม?</div>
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
                  ดูข้อมูลล่าสุด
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
                {storeMode === "raffle_only"
                  ? "ส่งยอดจับฉลาก"
                  : storeMode === "both"
                  ? "รับแต้ม & สิทธิ์"
                  : "รับแต้มสะสม"}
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
                เช็คแต้ม / สิทธิ์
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

                {/* ช่องกรอกยอดซื้อจริง (ใช้คำนวณแต้มสะสม และ/หรือ สิทธิ์จับฉลาก) */}
                <div
                  className={`rounded-2xl p-4 space-y-2 border ${
                    storeMode === "raffle_only"
                      ? "bg-purple-50 border-purple-200"
                      : "bg-orange-50 border-orange-200"
                  }`}
                >
                  <p
                    className={`text-xs font-bold ${
                      storeMode === "raffle_only"
                        ? "text-purple-800"
                        : "text-orange-800"
                    }`}
                  >
                    {storeMode === "raffle_only" && activeCampaign
                      ? `🎟️ รอบจับฉลาก: ${activeCampaign.title}`
                      : storeMode === "both" && activeCampaign
                      ? `⭐ สะสมแต้ม & 🎟️ ${activeCampaign.title}`
                      : `⭐ สะสมแต้ม: ทุกๆ ${pointsPerBaht} บาท = 1 แต้ม`}
                  </p>
                  <label className="block text-xs font-medium text-gray-700">
                    ยอดซื้อครั้งนี้ (บาท) <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={purchaseAmount}
                    onChange={(e) => setPurchaseAmount(e.target.value)}
                    placeholder={
                      storeMode === "raffle_only" && activeCampaign
                        ? `ขั้นต่ำ ${activeCampaign.min_amount} บาท`
                        : `ขั้นต่ำ ${pointsPerBaht} บาท`
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border bg-white focus:outline-none focus:ring-2 text-gray-800 text-sm ${
                      storeMode === "raffle_only"
                        ? "border-purple-300 focus:ring-purple-500"
                        : "border-orange-300 focus:ring-orange-500"
                    }`}
                  />

                  {/* แสดงพรีวิวแต้ม/สิทธิ์ที่จะได้รับแบบเรียลไทม์ */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    {(storeMode === "points_only" || storeMode === "both") && (
                      <span className="inline-block bg-white border border-orange-200 text-orange-700 text-xs font-bold px-2.5 py-1 rounded-full">
                        จะได้รับ +{previewPoints} แต้ม
                      </span>
                    )}
                    {(storeMode === "raffle_only" || storeMode === "both") &&
                      activeCampaign && (
                        <span className="inline-block bg-white border border-purple-200 text-purple-700 text-xs font-bold px-2.5 py-1 rounded-full">
                          จะได้รับ +{previewTickets} สิทธิ์จับฉลาก
                        </span>
                      )}
                  </div>
                  <p className="text-[11px] text-gray-500">
                    ส่งยอดแล้วรอทางร้านกดยืนยันสักครู่นะครับ
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-orange-500 hover:bg-orange-600 text-white font-bold py-3.5 rounded-xl shadow-md transition disabled:opacity-60 cursor-pointer"
                >
                  {loading
                    ? "กำลังบันทึก..."
                    : storeMode === "raffle_only"
                    ? "ส่งยอดขอรับสิทธิ์จับฉลาก"
                    : storeMode === "both"
                    ? "ส่งยอดรับแต้ม & สิทธิ์จับฉลาก"
                    : "ส่งยอดขอรับแต้มสะสม"}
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
                    เบอร์มือถือ, อีเมล หรือชื่อ (กรณีไม่มีมือถือ){" "}
                    <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={checkQuery}
                    onChange={(e) => setCheckQuery(e.target.value)}
                    placeholder="เช่น 081-234-5678 หรือ ป้าแดง"
                    className="w-full px-4 py-3 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-orange-500 text-gray-800"
                  />
                  <p className="text-xs text-gray-400 mt-1">
                    สมาชิกกรอกเบอร์โทร • ลูกค้าไม่มีมือถือพิมพ์ชื่อที่ร้านลงให้ได้เลยครับ
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gray-800 hover:bg-gray-900 text-white font-bold py-3.5 rounded-xl shadow-md transition disabled:opacity-60 cursor-pointer"
                >
                  {loading ? "กำลังตรวจสอบ..." : "ตรวจสอบแต้ม & สิทธิ์"}
                </button>
{memberChoices.length > 0 && (
                  <div className="bg-orange-50 border border-orange-200 rounded-2xl p-3.5 space-y-2 text-left">
                    <p className="text-xs font-bold text-orange-800">
                      พบ {memberChoices.length} รายการ กรุณาเลือกรายชื่อของคุณ:
                    </p>
                    <div className="space-y-1.5 max-h-60 overflow-y-auto">
                      {memberChoices.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => openMemberResult(m)}
                          className="w-full text-left bg-white hover:bg-orange-100/70 border border-orange-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 transition cursor-pointer"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-bold text-gray-800 truncate">
                              คุณ{m.nickname}
                            </div>
                            <div className="text-xs text-gray-500 truncate">
                              {maskContact(m.contact)}
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-orange-600 shrink-0">
                            ดูแต้ม →
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {error && (
                  <p className="text-red-500 text-sm text-center">{error}</p>
                )}
              </form>
            )}
          </>
        )}<CustomerInstallPrompt />
      </div>
    </main>
  );
}