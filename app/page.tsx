'use client';

import { useState } from 'react';
import { supabase } from '@/lib/supabase';

export default function Home() {
  const [nickname, setNickname] = useState('');
  const [contact, setContact] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{ nickname: string; contact: string; points: number } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const cleanNickname = nickname.trim();
    const cleanContact = contact.trim().toLowerCase();

    try {
      // 1. เช็กว่ามีลูกค้าคนนี้ในระบบหรือยัง
      const { data: existing, error: findErr } = await supabase
        .from('members')
        .select('*')
        .eq('contact', cleanContact)
        .maybeSingle();

      if (findErr) throw findErr;

      let member = existing;
      let newPoints = 1;

      if (!member) {
        // 2A. ถ้ายังไม่มี -> สร้างสมาชิกใหม่ + ให้ 1 แต้ม
        const { data: inserted, error: insErr } = await supabase
          .from('members')
          .insert([{ nickname: cleanNickname, contact: cleanContact, points: 1 }])
          .select()
          .single();
        if (insErr) throw insErr;
        member = inserted;
      } else {
        // 2B. ถ้ามีแล้ว -> บวกแต้มเพิ่ม +1 และอัปเดตชื่อเล่นล่าสุด
        newPoints = (member.points || 0) + 1;
        const { error: updErr } = await supabase
          .from('members')
          .update({ points: newPoints, nickname: cleanNickname, updated_at: new Date().toISOString() })
          .eq('id', member.id);
        if (updErr) throw updErr;
      }

      // 3. บันทึกประวัติลง point_logs (เพื่อให้หน้าหลังบ้านร้านเด้งแจ้งเตือน)
      const { error: logErr } = await supabase
        .from('point_logs')
        .insert([{ member_id: member.id, change_amount: 1, note: 'สแกนรับแต้มหน้าร้าน' }]);
      if (logErr) throw logErr;

      setResult({ nickname: cleanNickname, contact: cleanContact, points: newPoints });
    } catch (err: any) {
      setError('เกิดข้อผิดพลาด: ' + (err?.message || 'กรุณาลองใหม่อีกครั้ง'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-orange-50 flex items-center justify-center p-4 font-sans">
      <div className="bg-white w-full max-w-md rounded-2xl shadow-xl p-6 border-t-4 border-orange-500">
        <div className="text-center mb-6">
          <div className="text-4xl mb-2">🍢</div>
          <h1 className="text-xl font-bold text-gray-800">ร้านนัดพบชาบูเสียบไม้</h1>
          <p className="text-sm text-orange-600 font-medium">(By ครูเต๊าะ) • บัตรสะสมแต้ม</p>
        </div>

        {!result ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                ชื่อเล่น <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="เช่น น้องเอ, พี่บี"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 text-gray-800 focus:ring-2 focus:ring-orange-500 outline-none"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                เบอร์มือถือ หรือ อีเมล <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                required
                value={contact}
                onChange={(e) => setContact(e.target.value)}
                placeholder="เช่น 0812345678"
                className="w-full px-4 py-3 rounded-xl border border-gray-300 text-gray-800 focus:ring-2 focus:ring-orange-500 outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-orange-500 hover:bg-orange-600 disabled:bg-orange-300 text-white font-semibold py-3 rounded-xl shadow-md transition"
            >
              {loading ? 'กำลังบันทึก...' : 'บันทึก & รับแต้มสะสม'}
            </button>

            {error && <p className="text-red-500 text-sm text-center">{error}</p>}
          </form>
        ) : (
          <div className="text-center space-y-4 py-4">
            <div className="w-16 h-16 bg-green-100 text-green-600 rounded-full flex items-center justify-center mx-auto text-3xl">
              ✓
            </div>
            <h2 className="text-xl font-bold text-gray-800">บันทึกสำเร็จ!</h2>
            <p className="text-gray-600">
              ขอบคุณครับ คุณ{result.nickname} ({result.contact})
            </p>
            <div className="bg-orange-50 rounded-xl p-4 border border-orange-200">
              <p className="text-sm text-gray-600">แต้มสะสมปัจจุบันของคุณ</p>
              <p className="text-4xl font-bold text-orange-600 my-1">
                {result.points} <span className="text-lg">แต้ม</span>
              </p>
            </div>
            <button
              onClick={() => {
                setResult(null);
                setNickname('');
                setContact('');
              }}
              className="text-sm text-gray-500 underline"
            >
              กลับหน้าฟอร์ม
            </button>
          </div>
        )}
      </div>
    </main>
  );
}