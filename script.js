/* =========================================================
   SI KEAMANAN PTPN 1 REGIONAL 7 — script.js v3.0 (Supabase)
   Modern Dashboard Enterprise — CLOUD DATABASE EDITION
   Designed by Zainal Abidin Basri © 2026
   =========================================================
   Perubahan dari v2.0:
   - LocalStorage → Supabase (PostgreSQL cloud)
   - Data multi-user, multi-device, tersinkron
   - Async/await untuk semua operasi CRUD
   - Tetap kompatibel dengan index.html & style.css yang lama
========================================================= */
'use strict';

/* =========================================================
   0. MAPPING NAMA ENTITY <-> NAMA TABEL SUPABASE
   Karena "field" adalah keyword SQL, tabelnya bernama "field_blok"
========================================================= */
const TABLE_MAP = {
  personel:      'personel',
  laporan:       'laporan',
  afd:           'afd',
  field:         'field_blok',
  kemandoran:    'kemandoran',
  petugas:       'petugas',
  user:          'users',
  laporan_akhir: 'laporan_akhir',
  dokumentasi:   'dokumentasi',
  patroli:       'patroli',
  absensi:       'absensi',
};

// Kolom primary key untuk setiap entity
const PK_MAP = {
  personel:      'id',
  laporan:       'id',
  afd:           'kode',
  field:         'kode',
  kemandoran:    'kode',
  petugas:       'nip',
  user:          'username',
  laporan_akhir: 'id',
  dokumentasi:   'id',
  patroli:       'id',
  absensi:       'id',
};

// Cache data lokal (di-refresh dari Supabase)
const CACHE = {
  personel: [], laporan: [], afd: [], field: [], kemandoran: [],
  petugas: [], user: [], laporan_akhir: [], dokumentasi: [],
  patroli: [], absensi: [],
};

const getTable = (entity) => TABLE_MAP[entity] || entity;
const getPK = (entity) => PK_MAP[entity] || 'id';

/* =========================================================
   1. LOCAL STORAGE HELPER (hanya untuk session & preferensi UI)
========================================================= */
const LS = {
  get: (k, d = null) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem(k, JSON.stringify(v)),
  del: (k) => localStorage.removeItem(k)
};

/* =========================================================
   2. UTILITY
========================================================= */
const BULAN_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const HARI_ID  = ['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];

function tanggalIndonesia(d = new Date()) {
  return `${HARI_ID[d.getDay()]}, ${d.getDate()} ${BULAN_ID[d.getMonth()]} ${d.getFullYear()}`;
}
function jamNow(d = new Date()) { return d.toTimeString().split(' ')[0]; }
function updateClocks() {
  const now = new Date();
  const t = jamNow(now);
  const d = tanggalIndonesia(now);
  const set = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  set('digitalTime', t);
  set('digitalDate', d.split(',')[0]);
  set('todayDate', d);
  set('absensiClock', t);
  set('absensiDate', d);
}
function toast(msg, type = 'success') {
  try {
    Swal.fire({ icon: type, title: msg, toast: true, position: 'top-end', timer: 2000, showConfirmButton: false });
  } catch { alert(msg); }
}
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[m]));
}
function statusBadge(status) {
  const s = String(status || '').toLowerCase();
  let cls = 'secondary';
  if (['aktif','selesai','produktif','hadir'].includes(s)) cls = 'success';
  else if (['proses','peremajaan','terlambat','sedang','cuti'].includes(s)) cls = 'warning';
  else if (['baru','belum menghasilkan','izin','sakit'].includes(s)) cls = 'info';
  else if (['tinggi','kritis','non aktif'].includes(s)) cls = 'danger';
  return `<span class="badge bg-${cls}">${escapeHtml(status)}</span>`;
}
function fmtDateTime(v) {
  if (!v) return '-';
  const d = new Date(v);
  if (isNaN(d)) return v;
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/* =========================================================
   3. LOADING SCREEN
========================================================= */
function hideLoadingScreen() {
  if (window._forceHideLoading) { clearTimeout(window._forceHideLoading); window._forceHideLoading = null; }
  const ls = document.getElementById('loadingScreen');
  if (ls && !ls.classList.contains('hide')) {
    ls.classList.add('hide');
    setTimeout(() => { if (ls.parentNode) ls.parentNode.removeChild(ls); }, 400);
  }
}

/* =========================================================
   4. BOOT
========================================================= */
async function bootApp() {
  try { if (typeof AOS !== 'undefined') AOS.init({ duration: 500, once: true, offset: 20 }); } catch {}
  setInterval(updateClocks, 1000);
  updateClocks();

  // Cek koneksi Supabase
  if (!window.__sb) {
    hideLoadingScreen();
    Swal.fire({ icon:'error', title:'Konfigurasi Belum Lengkap',
      html:'File <b>supabase-config.js</b> belum diisi dengan URL & API Key Supabase Anda.<br><br>Buka file tersebut, ikuti petunjuk di bagian atas file.',
      confirmButtonColor:'#006400' });
    return;
  }

  const session = LS.get('session');
  if (session && session.loggedIn) {
    await showDashboard();
  } else {
    showLogin();
  }
  attachGlobalEvents();
  hideLoadingScreen();
}

/* =========================================================
   5. LOGIN / LOGOUT
========================================================= */
function showLogin() {
  document.getElementById('loginPage').classList.remove('d-none');
  document.getElementById('dashboardPage').classList.add('d-none');
  const remember = LS.get('remember');
  if (remember) {
    document.getElementById('username').value = remember.username || '';
    document.getElementById('rememberMe').checked = true;
  }
}

async function showDashboard() {
  document.getElementById('loginPage').classList.add('d-none');
  document.getElementById('dashboardPage').classList.remove('d-none');
  const user = LS.get('user', {});
  const nama = user.nama || 'Admin';
  const role = user.role || 'Viewer';

  const setText = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  const setVal  = (id, val) => { const el = document.getElementById(id); if (el) el.value = val; };
  setText('welcomeUser', nama);
  setText('userNameTop', nama);
  setVal('setNama', nama);
  const avatar = LS.get('avatar') || `https://ui-avatars.com/api/?name=${encodeURIComponent(nama)}&background=006400&color=fff`;
  const av1 = document.getElementById('userAvatar');   if (av1) av1.src = avatar;
  const av2 = document.getElementById('profilAvatar'); if (av2) av2.src = avatar;
  if (LS.get('darkMode')) document.body.classList.add('dark-mode');

  // Role-Based Access Control
  const isPowerUser = role === 'Super Admin' || role === 'Admin' || user.username === 'admin';
  document.querySelectorAll('.sidebar-menu li a[data-page]').forEach(menu => {
    const page = menu.dataset.page;
    const allowedForUser = ['dashboard', 'absensi', 'patroli', 'laporan', 'statistik', 'pengaturan', 'dokumentasi'];
    if (!isPowerUser && !allowedForUser.includes(page)) {
      menu.parentElement.style.display = 'none';
    } else {
      menu.parentElement.style.display = 'block';
    }
  });

  // Pre-load semua data dari Supabase supaya dashboard bisa langsung menampilkan angka
  await refreshAllData();
  navigate('dashboard');
}

async function refreshAllData() {
  const entities = Object.keys(TABLE_MAP);
  const results = await Promise.all(entities.map(async (ent) => {
    const rows = await window.SB.list(getTable(ent), null);
    CACHE[ent] = rows;
    return [ent, rows];
  }));
  console.log('[Supabase] Data loaded:', Object.fromEntries(results.map(([k, v]) => [k, v.length])));
}

document.addEventListener('DOMContentLoaded', () => {
  const loginForm = document.getElementById('loginForm');
  if (loginForm) loginForm.addEventListener('submit', handleLogin);

  const togglePwd = document.getElementById('togglePassword');
  if (togglePwd) togglePwd.addEventListener('click', () => {
    const p = document.getElementById('password');
    const icon = document.getElementById('eyeIcon');
    if (p.type === 'password') { 
      p.type = 'text'; 
      icon.classList.replace('fa-eye-slash', 'fa-eye'); 
    }
    else { 
      p.type = 'password'; 
      icon.classList.replace('fa-eye', 'fa-eye-slash'); 
    }
  });

  const forgot = document.getElementById('forgotPassword');
  if (forgot) forgot.addEventListener('click', (e) => {
    e.preventDefault();
    Swal.fire({
      icon: 'info', title: 'Lupa Password?',
      html: 'Silakan hubungi <b>Administrator</b> untuk reset password.<br><br>📞 <b>0812-3456-7890</b><br>✉️ <b>admin@ptpn1.co.id</b>',
      confirmButtonColor: '#006400'
    });
  });

  bootApp();
});

async function handleLogin(e) {
  e.preventDefault();
  const u = document.getElementById('username');
  const p = document.getElementById('password');
  let valid = true;
  [u, p].forEach(el => {
    if (!el.value.trim()) { el.classList.add('is-invalid'); valid = false; }
    else el.classList.remove('is-invalid');
  });
  if (!valid) return;

  document.getElementById('loginText').classList.add('d-none');
  document.getElementById('loginLoading').classList.remove('d-none');
  document.getElementById('btnLogin').disabled = true;

  try {
    const foundUser = await window.SB.login(u.value.trim(), p.value);

    if (!foundUser) {
      Swal.fire({ icon: 'error', title: 'Login Gagal!', text: 'Username atau password salah.', confirmButtonColor: '#006400' });
      return;
    }
    if (foundUser.status === 'Non Aktif') {
      Swal.fire({ icon: 'warning', title: 'Login Gagal!', text: 'Akun Anda berstatus Non Aktif. Silakan hubungi admin.', confirmButtonColor: '#006400' });
      return;
    }

    await window.SB.touchLastLogin(foundUser.username);

    LS.set('user', { username: foundUser.username, nama: foundUser.nama, role: foundUser.role });
    if (document.getElementById('rememberMe').checked) LS.set('remember', { username: foundUser.username });
    else LS.del('remember');
    LS.set('session', { loggedIn: true, at: new Date().toISOString() });

    await showDashboard();
    toast('Login berhasil! Selamat datang', 'success');
  } catch (err) {
    console.error(err);
    Swal.fire({ icon: 'error', title: 'Gagal Terhubung ke Server', text: err.message || 'Cek koneksi & konfigurasi Supabase.', confirmButtonColor: '#006400' });
  } finally {
    document.getElementById('loginText').classList.remove('d-none');
    document.getElementById('loginLoading').classList.add('d-none');
    document.getElementById('btnLogin').disabled = false;
  }
}

function doLogout() {
  Swal.fire({
    icon: 'question', title: 'Logout?', text: 'Anda yakin ingin keluar?',
    showCancelButton: true, confirmButtonColor: '#006400',
    cancelButtonColor: '#6b7280', confirmButtonText: 'Ya, Logout'
  }).then(r => {
    if (r.isConfirmed) { LS.del('session'); location.reload(); }
  });
}

/* =========================================================
   6. NAVIGASI
========================================================= */
const PAGE_TITLES = {
  dashboard: 'Dashboard', personel: 'Data Personel', absensi: 'Absensi',
  patroli: 'Patroli', laporan: 'Kelola Laporan',
  afd: 'Kelola AFD', field: 'Kelola Field/Blok', kemandoran: 'Kelola Kemandoran',
  petugas: 'Kelola Petugas', user: 'Kelola User', dokumentasi: 'Dokumentasi',
  peta: 'Peta Lokasi', statistik: 'Statistik', pengaturan: 'Pengaturan', laporan_akhir: 'Laporan Akhir'
};

let mapInstance = null;
let chartInstances = {};

function navigate(page) {
  document.querySelectorAll('.menu-item').forEach(m => m.classList.remove('active'));
  const menu = document.querySelector(`.menu-item[data-page="${page}"]`);
  if (menu) menu.classList.add('active');
  document.querySelectorAll('.page-section').forEach(s => s.classList.remove('active'));
  const sec = document.getElementById(`page-${page}`);
  if (sec) sec.classList.add('active');
  document.getElementById('breadcrumbPage').textContent = PAGE_TITLES[page] || 'Dashboard';
  if (window.innerWidth < 992) closeSidebarMobile();
  renderPage(page);
  try { setTimeout(() => AOS.refresh(), 100); } catch {}
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function renderPage(page) {
  switch (page) {
    case 'dashboard':     renderDashboard();  break;
    case 'personel':      await renderTable('personel');   break;
    case 'absensi':       await renderAbsensi();    break;
    case 'patroli':       await renderPatroli();    break;
    case 'laporan':       await renderTable('laporan');    break;
    case 'afd':           await renderTable('afd');        break;
    case 'field':         await renderTable('field');      break;
    case 'kemandoran':    await renderTable('kemandoran'); break;
    case 'petugas':       await renderTable('petugas');    break;
    case 'user':          await renderTable('user');       break;
    case 'laporan_akhir': await renderTable('laporan_akhir'); break;
    case 'dokumentasi':   await renderDokumentasi();break;
    case 'peta':          renderPeta();       break;
    case 'statistik':     renderStatistik();  break;
  }
}

/* =========================================================
   7. GLOBAL EVENTS
========================================================= */
function attachGlobalEvents() {
  document.querySelectorAll('.menu-item[data-page]').forEach(el => {
    el.addEventListener('click', (e) => { e.preventDefault(); navigate(el.dataset.page); });
  });
  document.querySelectorAll('.dropdown-item[data-page]').forEach(el => {
    el.addEventListener('click', (e) => { e.preventDefault(); navigate(el.dataset.page); });
  });

  const toggleBtn = document.getElementById('toggleSidebar');
  if (toggleBtn) toggleBtn.addEventListener('click', () => {
    if (window.innerWidth < 992) {
      document.getElementById('sidebar').classList.toggle('show');
      const ov = document.getElementById('sidebarOverlay');
      if (ov) ov.classList.toggle('show');
    } else {
      document.getElementById('sidebar').classList.toggle('collapsed');
    }
  });
  const closeBtn = document.getElementById('closeSidebar');
  if (closeBtn) closeBtn.addEventListener('click', closeSidebarMobile);
  const overlay = document.getElementById('sidebarOverlay');
  if (overlay) overlay.addEventListener('click', closeSidebarMobile);

  ['btnLogout','btnLogout2'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('click', (e) => { e.preventDefault(); doLogout(); });
  });

  const btnFS = document.getElementById('btnFullscreen');
  if (btnFS) btnFS.addEventListener('click', toggleFullscreen);
  const btnDM = document.getElementById('btnDarkMode');
  if (btnDM) btnDM.addEventListener('click', toggleDarkMode);
  const btnNotif = document.getElementById('btnNotif');
  if (btnNotif) btnNotif.addEventListener('click', showNotifikasi);

  const btnTop = document.getElementById('backToTop');
  if (btnTop) {
    window.addEventListener('scroll', () => {
      if (window.scrollY > 300) btnTop.classList.add('show');
      else btnTop.classList.remove('show');
    });
    btnTop.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  document.body.addEventListener('click', (e) => {
    const btn = e.target.closest('.ripple');
    if (!btn) return;
    const rect = btn.getBoundingClientRect();
    const r = document.createElement('span');
    r.className = 'ripple-effect';
    const size = Math.max(rect.width, rect.height);
    r.style.width = r.style.height = size + 'px';
    r.style.left = (e.clientX - rect.left - size / 2) + 'px';
    r.style.top  = (e.clientY - rect.top - size / 2) + 'px';
    btn.appendChild(r);
    setTimeout(() => r.remove(), 600);
  });

  // CRUD buttons
  document.body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-crud]');
    if (!btn) return;
    const action = btn.dataset.crud;
    const entity = btn.dataset.entity;
    const id = btn.dataset.id;
    if (action === 'add')         openCrudModal(entity, null);
    else if (action === 'edit')   openCrudModal(entity, id);
    else if (action === 'delete') deleteRow(entity, id);
    else if (action === 'view')   viewRow(entity, id);
  });

  // Export
  document.body.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-export]');
    if (!btn) return;
    exportCSV(btn.dataset.export);
  });

  // Search
  document.body.addEventListener('input', (e) => {
    if (e.target.matches('[data-search]')) {
      const entity = e.target.dataset.search;
      renderTable(entity, e.target.value);
    }
  });

  const btnSave = document.getElementById('btnSaveCrud');
  if (btnSave) btnSave.addEventListener('click', saveCrud);

  const btnIn = document.getElementById('btnCheckIn');
  if (btnIn) btnIn.addEventListener('click', () => doAbsensi('in'));
  const btnOut = document.getElementById('btnCheckOut');
  if (btnOut) btnOut.addEventListener('click', () => doAbsensi('out'));

  const formPatroli = document.getElementById('formPatroli');
  if (formPatroli) formPatroli.addEventListener('submit', savePatroli);

  const formP = document.getElementById('formPengaturan');
  if (formP) formP.addEventListener('submit', savePengaturan);
  const upAv = document.getElementById('uploadAvatar');
  if (upAv) upAv.addEventListener('change', handleAvatarUpload);
  const temaD = document.getElementById('temaDark');
  if (temaD) temaD.addEventListener('change', () => setDarkMode(true));
  const temaL = document.getElementById('temaLight');
  if (temaL) temaL.addEventListener('change', () => setDarkMode(false));

  const qs = document.getElementById('quickSearch');
  if (qs) qs.addEventListener('keyup', (e) => {
    if (e.key === 'Enter') {
      const q = e.target.value.trim().toLowerCase();
      if (!q) return;
      const match = Object.keys(PAGE_TITLES).find(k =>
        k.includes(q) || PAGE_TITLES[k].toLowerCase().includes(q)
      );
      if (match) navigate(match);
      else toast(`"${q}" tidak ditemukan`, 'warning');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.key === 'k') { e.preventDefault(); document.getElementById('quickSearch')?.focus(); }
    if (e.ctrlKey && e.key === 'd') { e.preventDefault(); toggleDarkMode(); }
    if (e.altKey && e.key === 'l')  { e.preventDefault(); doLogout(); }
  });

  window.addEventListener('resize', () => {
    if (window.innerWidth >= 992) closeSidebarMobile();
  });
}

function closeSidebarMobile() {
  document.getElementById('sidebar')?.classList.remove('show');
  document.getElementById('sidebarOverlay')?.classList.remove('show');
}

/* =========================================================
   8. FITUR TAMBAHAN
========================================================= */
function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
  else document.exitFullscreen().catch(() => {});
}
function toggleDarkMode() {
  document.body.classList.toggle('dark-mode');
  LS.set('darkMode', document.body.classList.contains('dark-mode'));
  const icon = document.getElementById('btnDarkMode')?.querySelector('i');
  if (icon) icon.className = document.body.classList.contains('dark-mode') ? 'fas fa-sun' : 'fas fa-moon';
}
function setDarkMode(enabled) {
  document.body.classList.toggle('dark-mode', enabled);
  LS.set('darkMode', enabled);
}
function showNotifikasi() {
  Swal.fire({
    icon: 'info', title: 'Notifikasi',
    html: '<div class="text-start">' +
      '<p><span class="badge bg-danger me-2">Baru</span> Alarm kebakaran lantai 2 aktif</p>' +
      '<p><span class="badge bg-warning me-2">Proses</span> Pergantian shift malam pending</p>' +
      '<p><span class="badge bg-info me-2">Info</span> Jadwal patroli hari ini diperbarui</p>' +
      '</div>', confirmButtonColor: '#006400'
  });
}

/* =========================================================
   9. DASHBOARD RENDER
========================================================= */
function renderDashboard() {
  // Angka stat card dinamis dari CACHE
  const stats = {
    'stat-personel': CACHE.personel.length,
    'stat-personel-aktif': CACHE.personel.filter(p => p.status === 'Aktif').length,
    'stat-personel-tugas': CACHE.absensi.filter(a => a.status === 'Hadir').length,
    'stat-laporan-hari': CACHE.laporan.filter(l => new Date(l.tanggal).toDateString() === new Date().toDateString()).length,
    'stat-patroli-hari': CACHE.patroli.filter(p => new Date(p.waktu).toDateString() === new Date().toDateString()).length,
    'stat-afd': CACHE.afd.length,
    'stat-field': CACHE.field.length,
    'stat-alarm': 2,
  };

  document.querySelectorAll('[data-count]').forEach((el, idx) => {
    const target = parseInt(el.dataset.count) || 0;
    // Timpa data-count dari CACHE bila ada mapping
    const stValues = [
      CACHE.personel.length,
      CACHE.personel.filter(p => p.status === 'Aktif').length,
      CACHE.absensi.filter(a => a.status === 'Hadir').length,
      CACHE.laporan.filter(l => new Date(l.tanggal).toDateString() === new Date().toDateString()).length,
      CACHE.patroli.filter(p => new Date(p.waktu).toDateString() === new Date().toDateString()).length,
      CACHE.afd.length,
      CACHE.field.length,
      2,
    ];
    const value = stValues[idx] !== undefined ? stValues[idx] : target;
    animateCounter(el, value);
  });

  try {
    if (typeof Chart === 'undefined') return;
    renderChart('chartLaporan', 'bar', {
      labels: ['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'],
      datasets: [{ label:'Laporan Masuk', data:[12,19,8,15,22,18,CACHE.laporan.length,20,17,25,20,16], backgroundColor:'rgba(0,100,0,0.6)', borderColor:'#006400', borderWidth:2, borderRadius:4 }]
    });
    renderChart('chartStatus', 'doughnut', {
      labels: ['Aman','Waspada','Siaga'],
      datasets: [{ data:[65,25,10], backgroundColor:['#28a745','#ffc107','#dc3545'] }]
    });
    renderChart('chartKehadiran', 'line', {
      labels: ['Sen','Sel','Rab','Kam','Jum','Sab','Min'],
      datasets: [
        { label:'Hadir', data:[42,38,44,40,35,28,20], borderColor:'#006400', backgroundColor:'rgba(0,100,0,0.1)', fill:true, tension:0.4 },
        { label:'Izin',  data:[3,5,2,4,6,2,1],       borderColor:'#ffc107', backgroundColor:'rgba(255,193,7,0.1)', fill:true, tension:0.4 }
      ]
    });
    renderChart('chartPatroli', 'line', {
      labels: ['Sen','Sel','Rab','Kam','Jum','Sab','Min'],
      datasets: [{ label:'Patroli', data:[12,15,10,18,14,8,6], borderColor:'#006400', backgroundColor:'rgba(0,100,0,0.1)', fill:true, tension:0.4 }]
    });
  } catch(e) { console.warn('Chart error:', e.message); }
}

function animateCounter(el, target) {
  let current = 0;
  const step = Math.max(1, Math.floor(target / 30));
  const interval = setInterval(() => {
    current += step;
    if (current >= target) { current = target; clearInterval(interval); }
    el.textContent = current;
  }, 30);
}

function renderChart(id, type, data) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  if (chartInstances[id]) chartInstances[id].destroy();
  chartInstances[id] = new Chart(canvas.getContext('2d'), {
    type, data,
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: type !== 'bar', position:'bottom', labels:{ boxWidth:12, padding:10, font:{size:11} } } },
      scales: type !== 'doughnut' ? {
        y: { beginAtZero:true, grid:{color:'rgba(0,0,0,0.05)'}, ticks:{font:{size:10}} },
        x: { grid:{display:false}, ticks:{font:{size:10}} }
      } : undefined
    }
  });
}

/* =========================================================
   10. UNIVERSAL CRUD SCHEMA
========================================================= */
const CRUD_SCHEMA = {
  personel: {
    title: 'Data Personel',
    fields: [
      { name: 'nama',    label: 'Nama Lengkap', type: 'text',   required: true },
      { name: 'nik',     label: 'NIK',          type: 'text',   required: true },
      { name: 'jabatan', label: 'Jabatan',      type: 'select', options: ['Komandan','Wakil','Anggota','Staff'], required: true },
      { name: 'shift',   label: 'Shift',        type: 'select', options: ['Pagi','Siang','Malam'], required: true },
      { name: 'hp',      label: 'No HP',        type: 'text',   required: true },
      { name: 'status',  label: 'Status',       type: 'select', options: ['Aktif','Cuti','Non Aktif'], required: true }
    ],
    columns: ['id','nama','nik','jabatan','shift','hp','status']
  },
  laporan: {
    title: 'Laporan Kejadian',
    fields: [
      { name: 'tanggal',   label: 'Tanggal & Jam', type: 'datetime-local', required: true },
      { name: 'lokasi',    label: 'Lokasi',        type: 'text',   required: true },
      { name: 'jenis',     label: 'Jenis',         type: 'select', options: ['Kerusakan','Pencurian','Kebakaran','Perkelahian','Kecelakaan','Lainnya'], required: true },
      { name: 'prioritas', label: 'Prioritas',     type: 'select', options: ['Rendah','Sedang','Tinggi','Kritis'], required: true },
      { name: 'status',    label: 'Status',        type: 'select', options: ['Baru','Proses','Selesai'], required: true },
      { name: 'petugas',   label: 'Petugas',       type: 'text',   required: true },
      { name: 'deskripsi', label: 'Deskripsi',     type: 'textarea', required: false }
    ],
    columns: ['id','tanggal','lokasi','jenis','prioritas','status','petugas']
  },
  afd: {
    title: 'Afdeling',
    fields: [
      { name: 'kode',    label: 'Kode AFD',  type: 'text', required: true, placeholder: 'AFD-XX' },
      { name: 'nama',    label: 'Nama AFD',  type: 'text', required: true },
      { name: 'luas',    label: 'Luas (Ha)', type: 'number', required: true },
      { name: 'manager', label: 'Manager',   type: 'text', required: true },
      { name: 'lokasi',  label: 'Lokasi',    type: 'text', required: true },
      { name: 'status',  label: 'Status',    type: 'select', options: ['Aktif','Non Aktif'], required: true }
    ],
    columns: ['kode','nama','luas','manager','lokasi','status']
  },
  field: {
    title: 'Field/Blok',
    fields: [
      { name: 'kode',   label: 'Kode Blok',   type: 'text', required: true, placeholder: 'BLK-XXX' },
      { name: 'nama',   label: 'Nama Field',  type: 'text', required: true },
      { name: 'afd',    label: 'AFD',         type: 'text', required: true, placeholder: 'AFD-01' },
      { name: 'luas',   label: 'Luas (Ha)',   type: 'number', required: true },
      { name: 'tahun',  label: 'Tahun Tanam', type: 'text', required: true },
      { name: 'status', label: 'Status',      type: 'select', options: ['Produktif','Peremajaan','Belum Menghasilkan'], required: true }
    ],
    columns: ['kode','nama','afd','luas','tahun','status']
  },
  kemandoran: {
    title: 'Kemandoran',
    fields: [
      { name: 'kode',    label: 'Kode',            type: 'text', required: true, placeholder: 'KMD-XX' },
      { name: 'nama',    label: 'Nama Kemandoran', type: 'text', required: true },
      { name: 'mandor',  label: 'Mandor',          type: 'text', required: true },
      { name: 'afd',     label: 'AFD',             type: 'text', required: true },
      { name: 'anggota', label: 'Jumlah Anggota',  type: 'number', required: true },
      { name: 'status',  label: 'Status',          type: 'select', options: ['Aktif','Non Aktif'], required: true }
    ],
    columns: ['kode','nama','mandor','afd','anggota','status']
  },
  petugas: {
    title: 'Petugas',
    fields: [
      { name: 'nip',     label: 'NIP',     type: 'text', required: true, placeholder: 'PTG-XXX' },
      { name: 'nama',    label: 'Nama',    type: 'text', required: true },
      { name: 'jabatan', label: 'Jabatan', type: 'select', options: ['Komandan Regu','Wakil Komandan','Anggota','Staff'], required: true },
      { name: 'wilayah', label: 'Wilayah', type: 'text', required: true },
      { name: 'hp',      label: 'No HP',   type: 'text', required: true },
      { name: 'status',  label: 'Status',  type: 'select', options: ['Aktif','Non Aktif'], required: true }
    ],
    columns: ['nip','nama','jabatan','wilayah','hp','status']
  },
  user: {
    title: 'User',
    fields: [
      { name: 'username', label: 'Username',     type: 'text',     required: true },
      { name: 'nama',     label: 'Nama Lengkap', type: 'text',     required: true },
      { name: 'email',    label: 'Email',        type: 'email',    required: true },
      { name: 'password', label: 'Password',     type: 'password', required: true, placeholder: 'Masukkan password' },
      { name: 'role',     label: 'Role',         type: 'select',   options: ['Super Admin','Admin','Komandan','Operator','Viewer'], required: true },
      { name: 'status',   label: 'Status',       type: 'select',   options: ['Aktif','Non Aktif'], required: true }
    ],
    columns: ['username','nama','email','role','last_login','status']
  },
  laporan_akhir: {
    title: 'Laporan Akhir',
    fields: [
      { name: 'judul',     label: 'Judul Laporan',    type: 'text',     required: true },
      { name: 'periode',   label: 'Periode Laporan',  type: 'text',     required: true, placeholder: 'Contoh: Juli 2026 atau Q2 2026' },
      { name: 'penyusun',  label: 'Penyusun',         type: 'text',     required: true },
      { name: 'tanggal',   label: 'Tanggal Dibuat',   type: 'date',     required: true },
      { name: 'status',    label: 'Status',           type: 'select',   options: ['Baru','Proses','Selesai'], required: true },
      { name: 'deskripsi', label: 'Ringkasan Laporan', type: 'textarea', required: false }
    ],
    columns: ['id','judul','periode','penyusun','tanggal','status']
  },
  dokumentasi: {
    title: 'Dokumentasi',
    fields: [
      { name: 'judul',     label: 'Judul',     type: 'text',   required: true },
      { name: 'kategori',  label: 'Kategori',  type: 'select', options: ['Patroli','Kegiatan','Pelatihan','Inspeksi','Lainnya'], required: true },
      { name: 'tanggal',   label: 'Tanggal',   type: 'date',   required: true },
      { name: 'deskripsi', label: 'Deskripsi', type: 'textarea', required: false }
    ],
    columns: ['id','judul','kategori','tanggal']
  }
};

/* =========================================================
   11. RENDER TABLE
========================================================= */
async function renderTable(entity, searchQuery = '') {
  const schema = CRUD_SCHEMA[entity];
  if (!schema) return;

  // Refresh dari Supabase supaya data selalu segar
  const rows = await window.SB.list(getTable(entity), null);
  CACHE[entity] = rows;

  const q = String(searchQuery || '').toLowerCase().trim();
  const filtered = q
    ? rows.filter(row => Object.values(row).some(v => String(v ?? '').toLowerCase().includes(q)))
    : rows;

  const bodyId = 'body' + entity.charAt(0).toUpperCase() + entity.slice(1);
  const tbody = document.getElementById(bodyId);
  if (!tbody) return;

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${schema.columns.length + 1}" class="text-center py-4 text-muted"><i class="fas fa-inbox me-2"></i>Tidak ada data</td></tr>`;
    return;
  }

  const pk = getPK(entity);
  tbody.innerHTML = filtered.map(row => {
    const pkVal = row[pk];
    const cells = schema.columns.map(col => {
      let val = row[col];
      if (col === 'tanggal' || col === 'last_login') val = fmtDateTime(val);
      if (col === 'status' || col === 'prioritas' || col === 'jenis' || col === 'jabatan' || col === 'role') {
        return `<td>${statusBadge(val)}</td>`;
      }
      return `<td>${escapeHtml(val ?? '-')}</td>`;
    }).join('');
    return `<tr>
      ${cells}
      <td>
        <button class="btn-action btn-view"   data-crud="view"   data-entity="${entity}" data-id="${escapeHtml(pkVal)}" title="Lihat"><i class="fas fa-eye"></i></button>
        <button class="btn-action btn-edit"   data-crud="edit"   data-entity="${entity}" data-id="${escapeHtml(pkVal)}" title="Edit"><i class="fas fa-pen"></i></button>
        <button class="btn-action btn-delete" data-crud="delete" data-entity="${entity}" data-id="${escapeHtml(pkVal)}" title="Hapus"><i class="fas fa-trash"></i></button>
      </td>
    </tr>`;
  }).join('');
}

/* =========================================================
   12. CRUD MODAL
========================================================= */
let editingEntity = null;
let editingId = null;

function ensureCrudModal() {
  if (document.getElementById('crudModal')) return;
  const html = `
  <div class="modal fade" id="crudModal" tabindex="-1" aria-hidden="true">
    <div class="modal-dialog modal-lg modal-dialog-centered modal-dialog-scrollable">
      <div class="modal-content">
        <div class="modal-header bg-success text-white">
          <h5 class="modal-title" id="crudModalTitle"><i class="fas fa-edit me-2"></i>Form Data</h5>
          <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
        </div>
        <div class="modal-body" id="crudModalBody"></div>
        <div class="modal-footer">
          <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Batal</button>
          <button type="button" class="btn btn-success" id="btnSaveCrud"><i class="fas fa-save me-2"></i>Simpan</button>
        </div>
      </div>
    </div>
  </div>`;
  document.body.insertAdjacentHTML('beforeend', html);
  document.getElementById('btnSaveCrud').addEventListener('click', saveCrud);
}

function openCrudModal(entity, id) {
  ensureCrudModal();
  const schema = CRUD_SCHEMA[entity];
  if (!schema) return;
  editingEntity = entity;
  editingId = id;

  const rows = CACHE[entity] || [];
  const pk = getPK(entity);
  const row = id ? rows.find(r => String(r[pk]) === String(id)) : {};

  document.getElementById('crudModalTitle').innerHTML =
    `<i class="fas fa-${id ? 'edit' : 'plus-circle'} me-2"></i>${id ? 'Edit' : 'Tambah'} ${schema.title}`;

  const body = document.getElementById('crudModalBody');
  body.innerHTML = schema.fields.map(f => {
    const val = row?.[f.name] ?? '';
    let input;
    if (f.type === 'select') {
      input = `<select class="form-select" name="${f.name}" ${f.required ? 'required' : ''}>
        <option value="">-- Pilih --</option>
        ${(f.options || []).map(o => `<option value="${escapeHtml(o)}" ${String(val) === o ? 'selected' : ''}>${escapeHtml(o)}</option>`).join('')}
      </select>`;
    } else if (f.type === 'textarea') {
      input = `<textarea class="form-control" name="${f.name}" rows="3" ${f.required ? 'required' : ''}>${escapeHtml(val)}</textarea>`;
    } else if (f.type === 'datetime-local') {
      let dv = val;
      if (val) { try { dv = new Date(val).toISOString().slice(0,16); } catch {} }
      input = `<input type="datetime-local" class="form-control" name="${f.name}" value="${escapeHtml(dv || '')}" ${f.required ? 'required' : ''}>`;
    } else if (f.type === 'date') {
      let dv = val;
      if (val) { try { dv = new Date(val).toISOString().slice(0,10); } catch {} }
      input = `<input type="date" class="form-control" name="${f.name}" value="${escapeHtml(dv || '')}" ${f.required ? 'required' : ''}>`;
    } else {
      input = `<input type="${f.type}" class="form-control" name="${f.name}" value="${escapeHtml(val)}"
        ${f.placeholder ? `placeholder="${escapeHtml(f.placeholder)}"` : ''} ${f.required ? 'required' : ''}
        ${entity === 'user' && f.name === 'username' && id ? 'readonly' : ''}
        ${['afd','field','kemandoran','petugas'].includes(entity) && f.name === 'kode' && id ? 'readonly' : ''}
        ${entity === 'petugas' && f.name === 'nip' && id ? 'readonly' : ''}>`;
    }
    return `<div class="crud-field"><label>${f.label}${f.required ? ' <span class="text-danger">*</span>' : ''}</label>${input}</div>`;
  }).join('');

  const modal = new bootstrap.Modal(document.getElementById('crudModal'));
  modal.show();
}

async function saveCrud() {
  const entity = editingEntity;
  const schema = CRUD_SCHEMA[entity];
  if (!schema) return;
  const body = document.getElementById('crudModalBody');
  const data = {};
  let valid = true;
  schema.fields.forEach(f => {
    const el = body.querySelector(`[name="${f.name}"]`);
    if (!el) return;
    let v = el.value;
    if (f.required && !String(v).trim()) { el.classList.add('is-invalid'); valid = false; }
    else el.classList.remove('is-invalid');
    if (f.type === 'number') v = v === '' ? null : Number(v);
    if (f.type === 'datetime-local' && v) v = new Date(v).toISOString();
    data[f.name] = v;
  });
  if (!valid) return;

  // Fix nama field: last_login untuk user
  if (entity === 'user' && !editingId) {
    data.last_login = new Date().toISOString();
  }

  const btnSave = document.getElementById('btnSaveCrud');
  btnSave.disabled = true;
  btnSave.innerHTML = '<span class="spinner-border spinner-border-sm me-2"></span>Menyimpan...';

  try {
    if (editingId) {
      await window.SB.update(getTable(entity), getPK(entity), editingId, data);
      toast('Data berhasil diperbarui', 'success');
    } else {
      await window.SB.insert(getTable(entity), data);
      toast('Data berhasil ditambahkan', 'success');
    }
    bootstrap.Modal.getInstance(document.getElementById('crudModal')).hide();
    await renderTable(entity);
  } catch (err) {
    Swal.fire({ icon:'error', title:'Gagal Simpan', text: err.message || 'Terjadi kesalahan', confirmButtonColor:'#006400' });
  } finally {
    btnSave.disabled = false;
    btnSave.innerHTML = '<i class="fas fa-save me-2"></i>Simpan';
  }
}

async function deleteRow(entity, id) {
  const r = await Swal.fire({
    icon: 'warning', title: 'Hapus data ini?', text: 'Data akan dihapus permanen dari database.',
    showCancelButton: true, confirmButtonColor: '#dc3545', cancelButtonColor: '#6b7280',
    confirmButtonText: 'Ya, Hapus'
  });
  if (!r.isConfirmed) return;
  try {
    await window.SB.remove(getTable(entity), getPK(entity), id);
    toast('Data berhasil dihapus', 'success');
    await renderTable(entity);
  } catch (err) {
    Swal.fire({ icon:'error', title:'Gagal Hapus', text: err.message, confirmButtonColor:'#006400' });
  }
}

function viewRow(entity, id) {
  const rows = CACHE[entity] || [];
  const pk = getPK(entity);
  const row = rows.find(r => String(r[pk]) === String(id));
  if (!row) return;
  const html = Object.entries(row)
    .filter(([k]) => !['created_at'].includes(k))
    .map(([k, v]) => {
      let disp = v;
      if (k === 'tanggal' || k === 'last_login') disp = fmtDateTime(v);
      return `<div class="row mb-2"><div class="col-4 text-muted small">${escapeHtml(k)}</div><div class="col-8"><strong>${escapeHtml(disp ?? '-')}</strong></div></div>`;
    }).join('');
  Swal.fire({
    title: `<i class="fas fa-eye"></i> Detail Data`,
    html: `<div class="text-start">${html}</div>`,
    confirmButtonColor: '#006400', width: 600
  });
}

/* =========================================================
   13. EXPORT CSV
========================================================= */
function exportCSV(entity) {
  const schema = CRUD_SCHEMA[entity];
  const rows = CACHE[entity] || [];
  if (!schema || rows.length === 0) { toast('Tidak ada data untuk export', 'warning'); return; }
  const cols = schema.columns;
  const csv = [
    cols.join(','),
    ...rows.map(r => cols.map(c => {
      let v = r[c];
      if (v === null || v === undefined) return '';
      v = String(v).replace(/"/g, '""');
      return `"${v}"`;
    }).join(','))
  ].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `${entity}-${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  toast('File CSV diunduh', 'success');
}

/* =========================================================
   14. ABSENSI
========================================================= */
async function renderAbsensi() {
  const today = new Date().toISOString().slice(0,10);
  const rows = await window.SB.list('absensi');
  CACHE.absensi = rows;
  const todays = rows.filter(a => String(a.tanggal).startsWith(today));

  const tbody = document.getElementById('bodyAbsensi');
  if (!tbody) return;
  if (todays.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="text-center py-4 text-muted"><i class="fas fa-inbox me-2"></i>Belum ada absensi hari ini</td></tr>`;
    return;
  }
  tbody.innerHTML = todays.map(a => `
    <tr>
      <td><strong>${escapeHtml(a.nama)}</strong></td>
      <td>${escapeHtml(a.masuk || '-')}</td>
      <td>${escapeHtml(a.keluar || '-')}</td>
      <td>${statusBadge(a.status)}</td>
    </tr>
  `).join('');
}

async function doAbsensi(type) {
  const user = LS.get('user', {});
  const nama = user.nama || 'Admin';
  const now = new Date();
  const time = jamNow(now);
  const today = now.toISOString().slice(0,10);

  const rows = await window.SB.list('absensi');
  const existing = rows.find(a => a.nama === nama && String(a.tanggal).startsWith(today));

  try {
    if (type === 'in') {
      if (existing) { toast('Anda sudah check-in hari ini', 'warning'); return; }
      await window.SB.insert('absensi', { nama, tanggal: today, masuk: time, keluar: null, status: 'Hadir' });
      toast(`Check-in berhasil pukul ${time}`, 'success');
    } else {
      if (!existing) { toast('Silakan check-in terlebih dahulu', 'warning'); return; }
      await window.SB.update('absensi', 'id', existing.id, { keluar: time });
      toast(`Check-out berhasil pukul ${time}`, 'success');
    }
    await renderAbsensi();
  } catch (err) {
    Swal.fire({ icon:'error', title:'Gagal Absensi', text: err.message, confirmButtonColor:'#006400' });
  }
}

/* =========================================================
   15. PATROLI
========================================================= */
async function renderPatroli() {
  const rows = await window.SB.list('patroli', 'waktu');
  CACHE.patroli = rows;
  const list = document.getElementById('patroliList');
  if (!list) return;
  if (rows.length === 0) {
    list.innerHTML = `<div class="text-center py-4 text-muted"><i class="fas fa-inbox me-2"></i>Belum ada catatan patroli</div>`;
    return;
  }
  list.innerHTML = rows.map(p => `
    <div class="patroli-item">
      <div class="no-img"><i class="fas fa-route"></i></div>
      <div class="patroli-item-body">
        <h6>${escapeHtml(p.petugas)} · ${escapeHtml(p.lokasi)}</h6>
        <small><i class="far fa-clock"></i> ${fmtDateTime(p.waktu)}</small>
        <p class="mb-0 small mt-1">${escapeHtml(p.catatan || '-')}</p>
      </div>
    </div>
  `).join('');
}

async function savePatroli(e) {
  e.preventDefault();
  const petugas = document.getElementById('patroliPetugas').value.trim();
  const lokasi  = document.getElementById('patroliLokasi').value;
  const catatan = document.getElementById('patroliCatatan').value.trim();
  if (!petugas) { toast('Nama petugas wajib diisi', 'warning'); return; }
  try {
    await window.SB.insert('patroli', { petugas, lokasi, catatan, waktu: new Date().toISOString() });
    toast('Patroli berhasil dicatat', 'success');
    document.getElementById('formPatroli').reset();
    await renderPatroli();
  } catch (err) {
    Swal.fire({ icon:'error', title:'Gagal Simpan', text: err.message, confirmButtonColor:'#006400' });
  }
}

/* =========================================================
   16. DOKUMENTASI (Grid)
========================================================= */
async function renderDokumentasi() {
  const rows = await window.SB.list('dokumentasi', 'id');
  CACHE.dokumentasi = rows;
  const grid = document.getElementById('gridDokumentasi');
  if (!grid) return;
  if (rows.length === 0) {
    grid.innerHTML = `<div class="col-12 text-center py-4 text-muted"><i class="fas fa-inbox me-2"></i>Belum ada dokumentasi</div>`;
    return;
  }
  grid.innerHTML = rows.map(d => `
    <div class="col-md-6 col-lg-4">
      <div class="dok-card">
        <div class="dok-thumb">
          ${d.foto_url ? `<img src="${escapeHtml(d.foto_url)}" alt="${escapeHtml(d.judul)}">` : `<i class="fas fa-${escapeHtml(d.icon || 'image')}"></i>`}
        </div>
        <div class="dok-body">
          <h6>${escapeHtml(d.judul)}</h6>
          <p>${escapeHtml(d.deskripsi || '-')}</p>
          <div class="dok-meta">
            <span><i class="fas fa-tag me-1"></i>${escapeHtml(d.kategori)}</span>
            <span><i class="far fa-calendar me-1"></i>${escapeHtml(d.tanggal)}</span>
          </div>
        </div>
      </div>
    </div>
  `).join('');
}

/* =========================================================
   17. PETA (Leaflet)
========================================================= */
const LOKASI_PETA = [
  { nama: 'Pos Utama',   lat: -5.4295, lng: 105.2610, ket: 'Pos komando keamanan utama' },
  { nama: 'Gudang',      lat: -5.4315, lng: 105.2635, ket: 'Gudang penyimpanan hasil' },
  { nama: 'Kebun AFD-1', lat: -5.4265, lng: 105.2590, ket: 'Area perkebunan AFD 1' },
  { nama: 'Pabrik',      lat: -5.4340, lng: 105.2670, ket: 'Pabrik pengolahan' },
  { nama: 'Kantor',      lat: -5.4300, lng: 105.2620, ket: 'Kantor regional' },
  { nama: 'Gerbang',     lat: -5.4310, lng: 105.2600, ket: 'Gerbang masuk utama' }
];

function renderPeta() {
  const el = document.getElementById('mapPeta');
  if (!el || typeof L === 'undefined') return;
  if (mapInstance) { mapInstance.remove(); mapInstance = null; }
  mapInstance = L.map('mapPeta').setView([-5.4300, 105.2620], 15);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap'
  }).addTo(mapInstance);
  LOKASI_PETA.forEach(l => {
    L.marker([l.lat, l.lng]).addTo(mapInstance)
      .bindPopup(`<b>${l.nama}</b><br>${l.ket}`);
  });
  setTimeout(() => mapInstance.invalidateSize(), 200);
}

/* =========================================================
   18. STATISTIK
========================================================= */
function renderStatistik() {
  try {
    if (typeof Chart === 'undefined') return;
    renderChart('chartStatLaporan', 'line', {
      labels: ['Jan','Feb','Mar','Apr','Mei','Jun','Jul'],
      datasets: [{ label:'Laporan', data:[12,19,8,15,22,18,CACHE.laporan.length], borderColor:'#006400', backgroundColor:'rgba(0,100,0,0.1)', fill:true, tension:0.4 }]
    });
    const jenisMap = {};
    CACHE.laporan.forEach(l => { jenisMap[l.jenis] = (jenisMap[l.jenis] || 0) + 1; });
    renderChart('chartStatJenis', 'pie', {
      labels: Object.keys(jenisMap).length ? Object.keys(jenisMap) : ['-'],
      datasets: [{ data: Object.values(jenisMap).length ? Object.values(jenisMap) : [1], backgroundColor:['#006400','#dc3545','#ffc107','#17a2b8','#6f42c1','#fd7e14'] }]
    });
    renderChart('chartStatHadir', 'doughnut', {
      labels: ['Hadir','Izin','Sakit','Alfa'],
      datasets: [{ data:[
        CACHE.absensi.filter(a => a.status === 'Hadir').length || 1,
        CACHE.absensi.filter(a => a.status === 'Izin').length,
        CACHE.absensi.filter(a => a.status === 'Sakit').length,
        CACHE.absensi.filter(a => a.status === 'Terlambat').length,
      ], backgroundColor:['#28a745','#ffc107','#17a2b8','#dc3545'] }]
    });
    renderChart('chartStatPatroli', 'bar', {
      labels: ['Sen','Sel','Rab','Kam','Jum','Sab','Min'],
      datasets: [{ label:'Patroli', data:[12,15,10,18,14,8,CACHE.patroli.length], backgroundColor:'rgba(0,100,0,0.6)' }]
    });
  } catch(e) { console.warn('Statistik chart error:', e.message); }
}

/* =========================================================
   19. PENGATURAN
========================================================= */
async function savePengaturan(e) {
  e.preventDefault();
  const user = LS.get('user', {});
  const nama = document.getElementById('setNama').value.trim();
  const pass = document.getElementById('setPassword').value.trim();
  const patch = {};
  if (nama) patch.nama = nama;
  if (pass) patch.password = pass;
  if (Object.keys(patch).length === 0) { toast('Tidak ada perubahan', 'info'); return; }
  try {
    await window.SB.update('users', 'username', user.username, patch);
    if (nama) { user.nama = nama; LS.set('user', user); }
    toast('Pengaturan berhasil disimpan', 'success');
    document.getElementById('setPassword').value = '';
    document.getElementById('welcomeUser').textContent = user.nama;
    document.getElementById('userNameTop').textContent = user.nama;
  } catch (err) {
    Swal.fire({ icon:'error', title:'Gagal Simpan', text: err.message, confirmButtonColor:'#006400' });
  }
}

function handleAvatarUpload(e) {
  const file = e.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = (ev) => {
    const url = ev.target.result;
    LS.set('avatar', url);
    document.getElementById('userAvatar').src = url;
    document.getElementById('profilAvatar').src = url;
    toast('Foto profil diperbarui (lokal)', 'success');
  };
  reader.readAsDataURL(file);
}