import React, { useState } from "react";
import { LalaLogo } from "../components/common/LalaLogo";
import { useApp } from "../context/AppContext";
import { useRouter, Link } from "../components/Router";
import { UserRole } from "../types/domain";
import { AuthService } from "../services/authService";
import { ProfileSecurityModal } from "../components/ProfileSecurityModal";
import { isSupabaseConfigured } from "../lib/supabase";
import { isFullAppDemoEnabled, isLocalPatientDemoEnabled } from "../utils/localPatientDemo";
import {
  LayoutDashboard,
  Users,
  CalendarRange,
  ListOrdered,
  Activity,
  Receipt,
  CreditCard,
  Percent,
  DollarSign,
  ArrowDownRight,
  Briefcase,
  Tag,
  Hourglass,
  FileText,
  MapPin,
  UserCheck,
  Settings,
  Menu,
  X,
  ChevronDown,
  Lock,
  RefreshCw,
  LogOut,
  User,
  Building2,
  BookOpen,
  Search,
  Bell,
  Sparkles,
  Trash2,
  AlertTriangle,
  PhoneCall,
  BarChart3,
  PanelsTopLeft,
  Boxes,
  ClipboardList,
  Plus,
  Pill,
  Clock3,
  FlaskConical,
  type LucideIcon
} from "lucide-react";

interface AdminLayoutProps {
  children: React.ReactNode;
}

interface SidebarMenuItem {
  name: string;
  path: string;
  icon: LucideIcon;
  children?: SidebarMenuItem[];
}

interface SidebarMenuGroup {
  title: string;
  items: SidebarMenuItem[];
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({ children }) => {
  const {
    currentUser,
    setCurrentUser,
    selectedBranchId,
    setSelectedBranchId,
    branches,
    branding,
    loading,
    loadWarnings,
    refreshData,
    realtimeSyncStatus
  } = useApp();

  const { path, navigate } = useRouter();
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showSecurityModal, setShowSecurityModal] = useState(false);
  const [expandedMenuPaths, setExpandedMenuPaths] = useState<string[]>([]);

  if (!currentUser) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="bg-white p-8 rounded-xl shadow-sm border border-slate-100 max-w-md w-full text-center">
          <Building2 className="w-12 h-12 text-[#c5a059] mx-auto mb-4" />
          <h2 className="text-xl font-bold text-[#17233C]">Sesi Berakhir</h2>
          <p className="text-slate-500 mt-2 mb-6">Silakan masuk kembali untuk mengakses Web Admin.</p>
          <button
            onClick={() => navigate("/login")}
            className="w-full bg-[#c5a059] hover:bg-[#b88a2a] text-white font-semibold py-2.5 px-4 rounded-lg transition-colors shadow-sm"
          >
            Masuk Sekarang
          </button>
        </div>
      </div>
    );
  }

  const isSuper = currentUser.role === UserRole.SUPER_ADMIN;
  const currentBranch = branches.find((b) => b.id === (selectedBranchId || currentUser.assignedBranchId));

  const getHomePath = () => {
    if (currentUser.role === UserRole.SUPER_ADMIN) return "/super-admin/dashboard";
    if (currentUser.role === UserRole.BRANCH_ADMIN) return "/branch-admin/dashboard";
    if (currentUser.role === UserRole.DOCTOR) return "/doctor/queue";
    if (currentUser.role === UserRole.DOCTOR_ASSISTANT) return "/assistant/queue";
    if (currentUser.role === UserRole.PATIENT) return "/patient/queue";
    return "/login";
  };

  const handleLogout = async () => {
    setShowProfileMenu(false);
    await AuthService.signOut();
    setCurrentUser(null);
    navigate("/login");
  };
  
  // Prioritize active branch custom logo or clinic branding logo
  const activeLogo =
    (currentBranch?.logoUrl && currentBranch.logoUrl !== "/logo-lala.svg" ? currentBranch.logoUrl : null) ||
    (branding?.logoUrl && branding.logoUrl !== "/logo-lala.svg" ? branding.logoUrl : null) ||
    currentBranch?.logoUrl ||
    branding?.logoUrl ||
    "/logo-lala.svg";

  const displayClinicName = branding?.name || "Lala Dentist";
  const displayTagline = branding?.tagline || "Senyum Indah dimulai di Laladentist";

  // Super Admin sees the patient workflow first, followed by administration.
  const superAdminMenu: SidebarMenuGroup[] = [
    {
      title: "DASHBOARD",
      items: [{ name: "Dashboard", path: "/super-admin/dashboard", icon: LayoutDashboard }]
    },
    {
      title: "ALUR PASIEN",
      items: [
        { name: "Jadwal Pasien", path: "/super-admin/bookings", icon: CalendarRange },
        { name: "Check-In Pasien", path: "/super-admin/check-in", icon: UserCheck },
        { name: "Antrean Klinik", path: "/super-admin/queue", icon: ListOrdered },
        { name: "Daftar Treatment", path: "/super-admin/treatments", icon: Activity }
      ]
    },
    {
      title: "KASIR",
      items: [
        { name: "Invoice & Tagihan", path: "/super-admin/invoices", icon: Receipt },
        { name: "Riwayat Pembayaran & Kwitansi", path: "/super-admin/payments", icon: CreditCard },
        { name: "Pengeluaran", path: "/super-admin/expenses", icon: ArrowDownRight },
        { name: "Kontrol Laboratorium", path: "/super-admin/lab", icon: FlaskConical }
      ]
    },
    {
      title: "INVENTORI STOK",
      items: [
        {
          name: "Inventori Stok",
          path: "/super-admin/inventory",
          icon: Boxes,
          children: [
            { name: "Daftar Stok", path: "/super-admin/inventory", icon: Boxes },
            { name: "Tambah Barang", path: "/super-admin/inventory/new", icon: Plus },
            { name: "Resep Bahan Tindakan", path: "/super-admin/inventory/recipes", icon: ClipboardList },
            { name: "Riwayat Perubahan", path: "/super-admin/inventory/history", icon: Clock3 },
            { name: "Stok Menipis", path: "/super-admin/inventory/low-stock", icon: AlertTriangle }
          ]
        }
      ]
    },
    {
      title: "FOLLOW UP & TINDAK LANJUT",
      items: [
        { name: "Konfirmasi Booking H-1", path: "/super-admin/h1-confirmation", icon: PhoneCall },
        { name: "Kontrol & Perawatan Lanjutan", path: "/super-admin/hot-prospect", icon: PhoneCall }
      ]
    },
    {
      title: "PROMOSI & WEBSITE",
      items: [
        { name: "Media Promosi", path: "/super-admin/configuration?tab=promotions", icon: Sparkles },
        { name: "Kelola Website", path: "/super-admin/website", icon: PanelsTopLeft }
      ]
    },
    {
      title: "SDM",
      items: [
        {
          name: "Manajemen SDM",
          path: "/super-admin/hr",
          icon: Users,
          children: [
            { name: "Jadwal Dokter", path: "/super-admin/hr?tab=schedules", icon: CalendarRange },
            { name: "Jadwal Admin & Asisten", path: "/super-admin/hr?tab=shifts", icon: Clock3 },
            { name: "Pendapatan Staf", path: "/super-admin/hr/income", icon: DollarSign }
          ]
        },
        { name: "Payroll", path: "/super-admin/payroll", icon: DollarSign },
        { name: "Kompensasi Dokter", path: "/super-admin/compensation", icon: Percent }
      ]
    },
    {
      title: "LAPORAN & ANALISA",
      items: [
        { name: "Rekapan Super Admin", path: "/super-admin/recaps", icon: ClipboardList },
        { name: "Laporan Keuangan", path: "/super-admin/accounting", icon: BookOpen },
        { name: "Inbox Cek Selisih", path: "/super-admin/finance-review-requests", icon: FileText },
        { name: "Analisa Kunjungan", path: "/super-admin/analytics", icon: BarChart3 }
      ]
    },
    {
      title: "PENGATURAN SISTEM",
      items: [
        { name: "Penomoran RM Cabang", path: "/super-admin/configuration?tab=rm", icon: Settings },
        { name: "Identitas Dokumen", path: "/super-admin/configuration?tab=branding", icon: FileText }
      ]
    },
    {
      title: "MASTER DATA",
      items: [
        { name: "Data Pasien", path: "/super-admin/patients", icon: Users },
        { name: "Cabang Klinik", path: "/super-admin/configuration?tab=branches", icon: Building2 },
        { name: "Dokter", path: "/super-admin/configuration?tab=doctors", icon: UserCheck },
        { name: "Layanan & Tindakan", path: "/super-admin/configuration?tab=services", icon: Briefcase },
        { name: "Tarif Cabang", path: "/super-admin/configuration?tab=tariffs", icon: Tag }
      ]
    }
  ];

  // Branch Admin is ordered around a patient's visit and checkout.
  const branchAdminMenu: SidebarMenuGroup[] = [
    {
      title: "BERANDA",
      items: [{ name: "Dashboard", path: "/branch-admin/dashboard", icon: LayoutDashboard }]
    },
    {
      title: "ALUR PASIEN",
      items: [
        { name: "Jadwal Pasien", path: "/branch-admin/bookings", icon: CalendarRange },
        { name: "Check-In Pasien", path: "/branch-admin/check-in", icon: UserCheck },
        { name: "Antrean Klinik", path: "/branch-admin/queue", icon: ListOrdered },
        { name: "Daftar Treatment", path: "/branch-admin/treatments", icon: Activity }
      ]
    },
    {
      title: "KASIR",
      items: [
        { name: "Invoice & Tagihan", path: "/branch-admin/invoices", icon: Receipt },
        { name: "Riwayat Pembayaran & Kwitansi", path: "/branch-admin/payments", icon: CreditCard },
        { name: "Pengeluaran", path: "/branch-admin/expenses", icon: ArrowDownRight },
        { name: "Kontrol Laboratorium", path: "/branch-admin/lab", icon: FlaskConical }
      ]
    },
    {
      title: "INVENTORI STOK",
      items: [
        {
          name: "Inventori Stok",
          path: "/branch-admin/inventory",
          icon: Boxes,
          children: [
            { name: "Daftar Stok", path: "/branch-admin/inventory", icon: Boxes },
            { name: "Tambah Barang", path: "/branch-admin/inventory/new", icon: Plus },
            { name: "Resep Bahan Tindakan", path: "/branch-admin/inventory/recipes", icon: ClipboardList },
            { name: "Riwayat Perubahan", path: "/branch-admin/inventory/history", icon: Clock3 },
            { name: "Stok Menipis", path: "/branch-admin/inventory/low-stock", icon: AlertTriangle }
          ]
        }
      ]
    },
    {
      title: "FOLLOW UP & TINDAK LANJUT",
      items: [
        { name: "Konfirmasi Booking H-1", path: "/branch-admin/h1-confirmation", icon: PhoneCall },
        { name: "Kontrol & Perawatan Lanjutan", path: "/branch-admin/hot-prospect", icon: PhoneCall }
      ]
    },
    {
      title: "LAPORAN",
      items: [
        { name: "Insentif Saya", path: "/branch-admin/incentives", icon: DollarSign },
        { name: "Ajukan Cek Selisih", path: "/branch-admin/finance-review-requests", icon: FileText }
      ]
    },
    {
      title: "PENGATURAN CABANG",
      items: [
        { name: "Profil Cabang", path: "/branch-admin/configuration?tab=branches", icon: Building2 },
        { name: "Penomoran RM", path: "/branch-admin/configuration?tab=rm", icon: Settings }
      ]
    },
    {
      title: "MASTER DATA",
      items: [
        { name: "Data Pasien", path: "/branch-admin/patients", icon: Users }
      ]
    }
  ];

  const doctorMenu: SidebarMenuGroup[] = [
    {
      title: "PRAKTIK DOKTER",
      items: [
        { name: "Dashboard", path: "/doctor/queue", icon: LayoutDashboard },
        { name: "Antrean Pasien", path: "/doctor/queue/manage", icon: ListOrdered },
        { name: "Tindakan & Perawatan", path: "/doctor/treatments", icon: Activity },
        { name: "Master Obat Resep", path: "/doctor/prescription-medicines", icon: Pill }
      ]
    },
    {
      title: "LAINNYA",
      items: [
        { name: "Persetujuan Resep Bahan", path: "/doctor/inventory/recipes", icon: ClipboardList },
        { name: "Pasien & Rekam Medis", path: "/doctor/patients", icon: FileText }
      ]
    }
  ];

  const assistantMenu: SidebarMenuGroup[] = [
    {
      title: "ASISTEN DOKTER",
      items: [
        { name: "Antrean Klinik", path: "/assistant/queue", icon: ListOrdered },
        { name: "Pasien", path: "/assistant/patients", icon: Users },
        { name: "Treatment", path: "/assistant/treatments", icon: Activity },
        { name: "Insentif Saya", path: "/assistant/incentives", icon: DollarSign },
        {
          name: "Inventori Stok",
          path: "/assistant/inventory",
          icon: Boxes,
          children: [
            { name: "Daftar Stok", path: "/assistant/inventory", icon: Boxes },
            { name: "Usulan Resep Bahan", path: "/assistant/inventory/recipes", icon: ClipboardList },
            { name: "Riwayat Perubahan Stok", path: "/assistant/inventory/history", icon: Clock3 },
            { name: "Stok Menipis", path: "/assistant/inventory/low-stock", icon: AlertTriangle }
          ]
        }
      ]
    }
  ];

  const patientMenu: SidebarMenuGroup[] = [
    {
      title: "PORTAL PASIEN",
      items: [{ name: "Antrean Saya", path: "/patient/queue", icon: ListOrdered }]
    }
  ];

  let activeMenu = branchAdminMenu;
  if (currentUser.role === UserRole.SUPER_ADMIN) activeMenu = superAdminMenu;
  else if (currentUser.role === UserRole.DOCTOR) activeMenu = doctorMenu;
  else if (currentUser.role === UserRole.DOCTOR_ASSISTANT) activeMenu = assistantMenu;
  else if (currentUser.role === UserRole.PATIENT) activeMenu = patientMenu;

  const currentBranchName = branches.find((b) => b.id === selectedBranchId)?.name || "Semua Cabang";
  const isMenuItemActive = (item: SidebarMenuItem) => {
    if (item.path.includes("?tab=")) {
      const [basePath, queryStr] = item.path.split("?");
      return path === basePath && window.location.search.includes(queryStr);
    }
    return path === item.path;
  };

  return (
    <div className="min-h-screen bg-[#fafaf8] text-slate-800 font-sans flex flex-col" id="app-container">
      
      {/* 1. PREMIUM FULL-WIDTH NAVIGATION HEADER WITH GOLDEN SILK GRADIENT */}
      <header className="h-20 bg-gradient-to-r from-[#916b1c] via-[#ebd4a8] via-[#e1b951] to-[#916b1c] flex items-center justify-between px-3 sm:px-6 sticky top-0 z-50 shadow-md relative">
        
        {/* Absolute Shimmering Silk Wave Lines & Decorators in a clipped wrapper container */}
        <div className="absolute inset-0 overflow-hidden pointer-events-none">
          <div className="absolute inset-0 opacity-40">
            <svg className="w-full h-full" viewBox="0 0 1000 80" fill="none" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="none">
              <path d="M-100,60 C150,-10 350,90 550,20 C750,-50 850,100 1150,40" stroke="url(#silkWhiteGradient)" strokeWidth="2.5" fill="none" />
              <path d="M-50,70 C200,10 400,100 600,30 C800,-40 900,110 1200,50" stroke="url(#silkWhiteGradient)" strokeWidth="1" fill="none" />
              <defs>
                <linearGradient id="silkWhiteGradient" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#ffffff" stopOpacity="0.1" />
                  <stop offset="50%" stopColor="#ffffff" stopOpacity="0.6" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.1" />
                </linearGradient>
              </defs>
            </svg>
          </div>
          <div className="absolute left-1/3 top-0 bottom-0 w-1/4 bg-gradient-to-r from-transparent via-white/15 to-transparent skew-x-12" />
        </div>

        {/* Brand & Branch Selector (Left Area) */}
        <div className="flex items-center gap-2 sm:gap-6 relative z-10">
          
          {/* Mobile Menu Trigger */}
          <button
            onClick={() => setIsSidebarOpen(!isSidebarOpen)}
            className="p-1 text-slate-300 hover:text-white md:hidden"
            aria-label="Buka Menu"
          >
            <Menu className="w-6 h-6" />
          </button>

          {/* Logo Brand exactly as requested */}
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => navigate(getHomePath())}>
            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center shadow-sm shrink-0 p-1">
              <LalaLogo src={activeLogo} className="w-7 h-7" />
            </div>
            <div className="hidden sm:block">
              <h1 className="text-base font-extrabold text-white leading-none tracking-tight">{displayClinicName}</h1>
              <span className="text-[9px] text-[#ebd4a8] font-medium block mt-0.5 tracking-wider">{displayTagline}</span>
            </div>
          </div>

          {/* White Capsule Branch Context Selector */}
          <div className="hidden md:flex items-center gap-2 bg-white/95 backdrop-blur-sm border border-[#ebd4a8]/50 py-1.5 px-4 rounded-full shadow-sm">
            <span className="text-[10px] text-[#8a6f27] font-extrabold tracking-wider uppercase">Cabang:</span>
            {isSuper ? (
              <select
                value={selectedBranchId || ""}
                onChange={(e) => setSelectedBranchId(e.target.value || null)}
                className="bg-transparent text-xs font-bold text-[#17233C] border-none focus:outline-none focus:ring-0 pr-6 cursor-pointer"
                aria-label="Pilih Cabang"
              >
                <option value="">Semua Cabang</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            ) : (
              <span className="text-xs font-bold text-[#17233C] flex items-center gap-1.5">
                {currentBranchName}
                <Lock className="w-3 h-3 text-[#c5a059]" />
              </span>
            )}
          </div>

        </div>

        {/* Global Search and Personal Controls (Middle-Right Area) */}
        <div className="flex items-center gap-1 sm:gap-5 relative z-10">
          
          {/* Main White Capsule Search Bar */}
          <div className="relative hidden lg:block w-96">
            <span className="absolute inset-y-0 left-0 flex items-center pl-4 pointer-events-none">
              <Search className="w-4 h-4 text-slate-400" />
            </span>
            <input
              type="text"
              placeholder="Cari pasien, booking, atau nomor antrean..."
              className="w-full pl-11 pr-4 py-2 text-xs bg-white border border-slate-200 focus:border-[#ebd4a8] rounded-full focus:outline-none focus:ring-2 focus:ring-[#ebd4a8]/20 text-[#17233C] placeholder-slate-400 transition-all font-semibold shadow-sm"
              readOnly
            />
          </div>

          {/* Utility Action Buttons */}
          <div className="hidden items-center gap-1 sm:flex">
            {/* Notification Bell */}
            <div className="relative">
              <button className="p-2 text-slate-300 hover:text-[#ebd4a8] rounded-full hover:bg-white/5 transition-colors relative" aria-label="Notifikasi">
                <Bell className="w-5 h-5" />
                <span className="absolute top-1 right-1 bg-[#E11D48] text-white text-[9px] font-extrabold w-4.5 h-4.5 rounded-full flex items-center justify-center border-2 border-[#17233C] leading-none">
                  3
                </span>
              </button>
            </div>

            {/* Grid Icon Launcher */}
            <button className="p-2 text-slate-300 hover:text-white rounded-full hover:bg-white/5 transition-colors hidden sm:flex items-center justify-center" aria-label="Menu Aplikasi">
              <div className="grid grid-cols-3 gap-0.5 w-4 h-4">
                {[...Array(9)].map((_, i) => (
                  <span key={i} className="w-1.0 h-1.0 bg-current rounded-sm" />
                ))}
              </div>
            </button>
          </div>

          {loading && (
            <span className="text-[10px] text-[#ebd4a8] bg-white/5 px-2.5 py-1 rounded-md border border-[#ebd4a8]/20 animate-pulse flex items-center gap-1.5 font-bold">
              <RefreshCw className="w-3 h-3 animate-spin text-[#ebd4a8]" /> SINKRONISASI
            </span>
          )}

          {isLocalPatientDemoEnabled ? (
            <div className="flex items-center gap-1">
              <span className="text-[10px] text-white/90 bg-white/5 px-2.5 py-1 rounded-md border border-white/15 font-bold">
                DEMO LOKAL
              </span>
              {isFullAppDemoEnabled && (
                <button
                  type="button"
                  onClick={() => window.location.assign("/login")}
                  className="rounded-md border border-amber-200/30 px-2 py-1 text-[10px] font-bold text-amber-100 hover:bg-white/10"
                >
                  Keluar Demo
                </button>
              )}
            </div>
          ) : isSupabaseConfigured && (
            <span
              title={realtimeSyncStatus.error || realtimeSyncStatus.channelName || "Menunggu koneksi realtime Supabase"}
              className="text-[10px] text-white/90 bg-white/5 px-2.5 py-1 rounded-md border border-white/15 flex items-center gap-1.5 font-bold"
            >
              <span className={`w-1.5 h-1.5 rounded-full ${realtimeSyncStatus.isConnected ? "bg-emerald-300" : "bg-amber-300 animate-pulse"}`} />
              {realtimeSyncStatus.isConnected ? "REALTIME AKTIF" : "REALTIME MENYAMBUNG"}
            </span>
          )}

          {/* User Profile Block */}
          <div className="relative border-l border-white/10 pl-2 sm:pl-5">
            <button
              onClick={() => setShowProfileMenu(!showProfileMenu)}
              className="flex items-center gap-3 p-1 rounded-full hover:bg-white/5 transition-colors"
              aria-label="Menu Profil"
            >
              <div className="w-9 h-9 rounded-full bg-gradient-to-br from-[#ebd4a8] via-[#ebd4a8] to-[#c5a059] flex items-center justify-center text-[#17233C] font-black text-sm border border-white/30 shadow-sm overflow-hidden">
                {currentUser.name ? currentUser.name.charAt(0).toUpperCase() : "U"}
              </div>
              <div className="hidden md:block text-left">
                <p className="text-xs font-bold text-white leading-none">{currentUser.name.replace(" (Super Admin)", "")}</p>
                <span className="text-[9px] text-[#ebd4a8] font-bold mt-1.5 block uppercase tracking-wider">
                  {currentUser.role.replace("_", " ")}
                </span>
              </div>
              <ChevronDown className="w-3.5 h-3.5 text-slate-300 hidden md:block" />
            </button>

            {/* Profile Dropdown Container */}
            {showProfileMenu && (
              <>
                <div className="fixed inset-0 z-10" onClick={() => setShowProfileMenu(false)} />
                <div className="absolute right-0 mt-3 w-56 bg-white border border-[#ebd4a8]/40 rounded-xl shadow-lg py-1.5 z-20">
                  <div className="px-4 py-2.5 border-b border-slate-100 text-xs">
                    <p className="text-slate-400 font-medium">Sesi Aktif</p>
                    <p className="font-bold text-[#17233C] mt-0.5">{currentUser.name}</p>
                    <p className="text-[#c5a059] font-bold mt-0.5 uppercase text-[9px] tracking-wider">{currentUser.role}</p>
                  </div>
                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowSecurityModal(true);
                    }}
                    className="w-full text-left px-4 py-2 text-xs text-[#17233C] hover:bg-[#faf6ec] flex items-center gap-2 font-semibold"
                  >
                    <User className="w-3.5 h-3.5 text-[#c5a059]" /> Profil &amp; Keamanan
                  </button>
                  <button
                    onClick={() => {
                      setShowProfileMenu(false);
                      setShowSecurityModal(true);
                    }}
                    className="w-full text-left px-4 py-2 text-xs text-slate-700 hover:bg-[#faf6ec] flex items-center gap-2 font-semibold"
                  >
                    <Lock className="w-3.5 h-3.5 text-[#c5a059]" /> Ubah Password
                  </button>
                  <button
                    onClick={handleLogout}
                    className="w-full text-left px-4 py-2 text-xs text-rose-600 hover:bg-rose-50 flex items-center gap-2 border-t border-slate-100 font-semibold"
                  >
                    <LogOut className="w-3.5 h-3.5 text-rose-500" /> Keluar Sesi
                  </button>
                </div>
              </>
            )}
          </div>

        </div>

      </header>

      {/* 2. LOWER REGION: SIDEBAR (LEFT) + WORKSPACE (RIGHT) */}
      <div className="flex-1 flex relative" id="lower-workspace">
        
        {/* SIDEBAR NAVIGATION (Starts exactly beneath the top header) */}
        <aside
          id="sidebar"
          className={`fixed md:sticky top-20 bottom-0 left-0 z-40 bg-[#FAFAF8] border-r border-[#ebd4a8]/25 flex flex-col transition-all duration-300 shrink-0
            ${isCollapsed ? "w-20" : "w-64"}
            ${isSidebarOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
          `}
          style={{ height: "calc(100vh - 80px)" }}
        >
          {/* Sidebar Navigation Items list */}
          <div className="flex-1 overflow-y-auto py-3 px-3 space-y-3">
            {activeMenu.map((group, groupIdx) => (
              <div key={groupIdx} className="space-y-1">
                {!isCollapsed && (
                  <h3 className="text-[9px] font-extrabold text-slate-400 uppercase tracking-[0.12em] px-3">
                    {group.title}
                  </h3>
                )}
                <ul className="space-y-0.5">
                  {group.items.map((item, itemIdx) => {
                    const childIsActive = item.children?.some(isMenuItemActive) || false;
                    const isActive = isMenuItemActive(item) || childIsActive;
                    const isExpanded = expandedMenuPaths.includes(item.path) || childIsActive;

                    return (
                      <li key={itemIdx}>
                        <div className="flex items-center">
                          <Link
                            to={item.path}
                            className={`flex min-w-0 flex-1 items-center gap-3 px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-all relative group
                              ${isActive
                                ? "bg-[#faf6ec] text-[#8a6f27] border-l-4 border-[#c5a059]"
                                : "text-[#5f6673] hover:bg-[#faf6ec]/50 hover:text-[#17233C]"
                              }
                            `}
                            title={item.name}
                            onClick={() => setIsSidebarOpen(false)}
                          >
                            <item.icon className={`w-4 h-4 shrink-0 ${isActive ? "text-[#c5a059]" : "text-slate-400 group-hover:text-[#c5a059] transition-colors"}`} />
                            {!isCollapsed && <span className="truncate">{item.name}</span>}
                          </Link>
                          {item.children && !isCollapsed && (
                            <button
                              type="button"
                              aria-label={`${isExpanded ? "Tutup" : "Buka"} submenu ${item.name}`}
                              aria-expanded={isExpanded}
                              onClick={() => setExpandedMenuPaths((current) => isExpanded
                                ? current.filter((menuPath) => menuPath !== item.path)
                                : [...current, item.path])}
                              className="mr-1 rounded p-1 text-slate-400 hover:bg-[#faf6ec] hover:text-[#8a6f27]"
                            >
                              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                            </button>
                          )}
                        </div>
                        {item.children && isExpanded && !isCollapsed && (
                          <ul className="ml-5 mt-0.5 space-y-0.5 border-l border-slate-200 pl-2">
                            {item.children.map((child) => {
                              const isChildActive = isMenuItemActive(child);
                              return (
                                <li key={child.path}>
                                  <Link
                                    to={child.path}
                                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[10px] font-semibold transition-colors
                                      ${isChildActive
                                        ? "bg-[#faf6ec] text-[#8a6f27]"
                                        : "text-[#5f6673] hover:bg-[#faf6ec]/50 hover:text-[#17233C]"
                                      }
                                    `}
                                    title={child.name}
                                    onClick={() => setIsSidebarOpen(false)}
                                  >
                                    <child.icon className={`h-3.5 w-3.5 shrink-0 ${isChildActive ? "text-[#c5a059]" : "text-slate-400"}`} />
                                    <span className="truncate">{child.name}</span>
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>

          {/* Logout Action at the Bottom of Sidebar */}
          <div className="p-4 border-t border-slate-100">
            <button
              onClick={handleLogout}
              className="w-full flex items-center gap-3.5 px-3 py-2 rounded-xl text-xs font-bold text-rose-600 hover:bg-rose-50 transition-colors"
              title="Keluar"
            >
              <LogOut className="w-4 h-4 shrink-0" />
              {!isCollapsed && <span>Keluar</span>}
            </button>
          </div>
        </aside>

        {/* Sidebar Backdrop (Mobile Only) */}
        {isSidebarOpen && (
          <div
            className="fixed inset-0 bg-slate-900/40 z-30 md:hidden top-20"
            onClick={() => setIsSidebarOpen(false)}
          />
        )}

        {/* 3. MAIN SCROLLABLE CONTENT BODY */}
        <main className="flex-1 min-w-0 p-6 md:p-8 overflow-y-auto">
          {loadWarnings && loadWarnings.length > 0 && (
            <div className="mb-6 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs shadow-sm">
              <div className="flex items-center gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Sebagian data gagal dimuat: <strong>{loadWarnings.join(", ")}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => refreshData()}
                disabled={loading}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 active:bg-amber-800 text-white rounded-lg font-semibold text-xs transition-colors shrink-0 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                <span>Coba lagi</span>
              </button>
            </div>
          )}
          {children}
        </main>

      </div>

      {/* Profile & Security Modal */}
      <ProfileSecurityModal
        isOpen={showSecurityModal}
        onClose={() => setShowSecurityModal(false)}
      />

    </div>
  );
};
