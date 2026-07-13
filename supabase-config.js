/* =========================================================
   SI KEAMANAN PTPN 1 REGIONAL 7 — Supabase Config
   =========================================================
   PETUNJUK:
   1. Buat project di https://supabase.com (gratis)
   2. Di dashboard project → Project Settings → API
   3. Copy "Project URL" dan "anon public" key
   4. Paste di bawah ini (ganti dua nilai di antara tanda kutip)
   5. Simpan file, upload ke GitHub Pages, selesai!
========================================================= */

const SUPABASE_URL      = 'https://qhepzrgevvxeitmtudjl.supabase.co';
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFoZXB6cmdldnZ4ZWl0bXR1ZGpsIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODM5MTA4NjUsImV4cCI6MjA5OTQ4Njg2NX0.S-o5RWTBb-lqrCp5_Z7pE4z8TfpEKBWBe2UlGUSTEx0';

/* =========================================================
   Inisialisasi Client (JANGAN DIUBAH)
========================================================= */
const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false },
});

// Ekspor global agar script.js bisa akses
window.__sb = supabaseClient;

/* =========================================================
   Helper API sederhana — wrapper CRUD
   Dipakai oleh script.js
========================================================= */
window.SB = {
  /** SELECT all rows from a table, ordered by id/kode desc */
  async list(table, orderCol = null) {
    let q = supabaseClient.from(table).select('*');
    if (orderCol) q = q.order(orderCol, { ascending: false });
    const { data, error } = await q;
    if (error) { console.error(`[SB.list ${table}]`, error); return []; }
    return data || [];
  },

  /** INSERT one row */
  async insert(table, row) {
    const { data, error } = await supabaseClient.from(table).insert([row]).select();
    if (error) { console.error(`[SB.insert ${table}]`, error); throw error; }
    return data?.[0];
  },

  /** UPDATE row by primary key column */
  async update(table, pkCol, pkVal, patch) {
    const { data, error } = await supabaseClient.from(table).update(patch).eq(pkCol, pkVal).select();
    if (error) { console.error(`[SB.update ${table}]`, error); throw error; }
    return data?.[0];
  },

  /** DELETE row by primary key column */
  async remove(table, pkCol, pkVal) {
    const { error } = await supabaseClient.from(table).delete().eq(pkCol, pkVal);
    if (error) { console.error(`[SB.remove ${table}]`, error); throw error; }
    return true;
  },

  /** LOGIN — cari user di tabel users berdasarkan username+password */
  async login(username, password) {
    const { data, error } = await supabaseClient
      .from('users')
      .select('*')
      .eq('username', username.toLowerCase())
      .eq('password', password)
      .maybeSingle();
    if (error) { console.error('[SB.login]', error); return null; }
    return data;
  },

  /** Update waktu login terakhir */
  async touchLastLogin(username) {
    await supabaseClient.from('users')
      .update({ last_login: new Date().toISOString() })
      .eq('username', username);
  },
};

console.log('%c[Supabase] Client ready', 'color:#4ADE80;font-weight:bold', SUPABASE_URL);