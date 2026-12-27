'use client';

import { useEffect, useState, useRef } from 'react';
import { supabase } from '@/lib/supabase';

type Member = {
  id: string;
  nickname: string;
  contact: string;
  points: number;
  updated_at: string;
};

export default function AdminPage() {
  const [members, setMembers] = useState<Member[]>([]);
  const [status, setStatus] = useState('● กำลังเชื่อมต่อแจ้งเตือนสด...');
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [liveAlert, setLiveAlert] = useState<string | null>(null);
  const soundRef = useRef(false);

  const playBeep = () => {
    if (!soundRef.current) return;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.25);
  };

  const enableSound = () => {
    soundRef.current = true;
    setSoundEnabled(true);
    playBeep();
  };

  const loadMembers = async () => {
    const { data } = await supabase
      .from('members')
      .select('*')
      .order('updated_at', { ascending: false });
    if (data) setMembers(data);
  };

  const adjustPoint = async (id: string, currentPoints: number, diff: number) => {
    const newPoints = Math.max(0, currentPoints + diff);
    await supabase
      .from('members')
      .update({ points: newPoints, updated_at: new Date().toISOString() })
      .eq('id', id);
    loadMembers();
  };

  useEffect(() => {
    loadMembers();

    const channel = supabase
      .channel('realtime-points')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'point_logs' },
        async (payload: any) => {
          playBeep();
          const { data: member } = await supabase
            .from('members')
            .select('*')
            .eq('id', payload.new.member_id)
            .single();

          if (member) {
            setLiveAlert(`คุณ${member.nickname} (${member.contact}) • ตอนนี้มี ${member.points} แต้ม`);
            setTimeout(() => setLiveAlert(null), 6000);
          }
          loadMembers();
        }
      )
      .subscribe((subStatus) => {
        if (subStatus === 'SUBSCRIBED') {
          setStatus('● เชื่อมต่อแจ้งเตือนสดพร้อมใช้งาน');
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  return (
    <main className="min-h-screen bg-gray-100 p-4 font-sans">
      <div className="max-w-3xl mx-auto space-y-6">
        <div className="bg-white p-5 rounded-2xl shadow flex flex-wrap justify-between items-center gap-4">
          <div>
            <h1 className="text-xl font-bold text-gray-800">🍢 หลังบ้าน: ร้านนัดพบชาบูเสียบไม้</h1>
            <p className="text-sm text-green-600 font-medium">{status}</p>
          </div>
          <button
            onClick={enableSound}
            className={`${
              soundEnabled ? 'bg-green-600' : 'bg-orange-500 hover:bg-orange-600'
            } text-white px-4 py-2 rounded-xl text-sm font-medium shadow transition`}
          >
            {soundEnabled ? '🔔 เปิดเสียงแจ้งเตือนแล้ว' : '🔔 กดเปิดเสียงแจ้งเตือน'}
          </button>
        </div>

        {liveAlert && (
          <div className="bg-green-600 text-white p-4 rounded-2xl shadow-lg animate-bounce">
            <p className="font-bold text-lg">🎉 มีลูกค้าสแกนรับแต้มใหม่!</p>
            <p className="text-sm">{liveAlert}</p>
          </div>
        )}

        <div className="bg-white p-5 rounded-2xl shadow">
          <div className="flex justify-between items-center mb-4">
            <h2 className="font-bold text-gray-800">รายชื่อสมาชิก & แต้มสะสม</h2>
            <button onClick={loadMembers} className="text-sm text-orange-600 hover:underline">
              รีเฟรช
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm text-gray-800">
              <thead>
                <tr className="border-b text-gray-500">
                  <th className="py-2">ชื่อเล่น</th>
                  <th className="py-2">เบอร์ / อีเมล</th>
                  <th className="py-2 text-center">แต้ม</th>
                  <th className="py-2 text-right">จัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {members.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-4 text-center text-gray-400">
                      ยังไม่มีข้อมูลลูกค้า
                    </td>
                  </tr>
                ) : (
                  members.map((m) => (
                    <tr key={m.id}>
                      <td className="py-3 font-medium">{m.nickname}</td>
                      <td className="py-3 text-gray-600">{m.contact}</td>
                      <td className="py-3 text-center font-bold text-orange-600 text-lg">{m.points}</td>
                      <td className="py-3 text-right space-x-1">
                        <button
                          onClick={() => adjustPoint(m.id, m.points, 1)}
                          className="bg-green-100 text-green-700 px-2 py-1 rounded text-xs font-medium"
                        >
                          +1
                        </button>
                        <button
                          onClick={() => adjustPoint(m.id, m.points, -1)}
                          className="bg-red-100 text-red-700 px-2 py-1 rounded text-xs font-medium"
                        >
                          -1
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </main>
  );
}