"use client"

import { useEffect, useState, Suspense } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import Link from "next/link"
import {
  Bus as BusIcon,
  User,
  LogOut,
  Sun,
  Moon,
  Loader2,
  ShieldAlert,
  ArrowRight,
  Eye,
} from "lucide-react"
import {
  getCurrentUser,
  getStoredToken,
  clearAuthSession,
  type CurrentUser,
} from "@/lib/api"
import DriverDashboard from "@/components/smart-bus/DriverDashboard"

function DriverDashboardContent() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const tabParam = searchParams.get("tab")
  const initialTab =
    tabParam === "gps"
      ? "gps"
      : tabParam === "manifest"
      ? "manifest"
      : tabParam === "cockpit"
      ? "cockpit"
      : "all"

  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null)
  const [loading, setLoading] = useState(true)
  const [unauthorizedRole, setUnauthorizedRole] = useState<string | null>(null)
  const [darkMode, setDarkMode] = useState(true)

  useEffect(() => {
    let isMounted = true

    async function checkDriverAuth() {
      setUnauthorizedRole(null)
      setCurrentUser(null)
      setLoading(true)

      const token = getStoredToken()

      if (!token) {
        clearAuthSession()
        router.replace("/login?message=session_expired")
        return
      }

      let timeoutId: ReturnType<typeof setTimeout> | undefined

      try {
        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(
            () => reject(new Error("Session verification timeout")),
            60000
          )
        })

        const user = await Promise.race([
          getCurrentUser(),
          timeoutPromise
        ])

        if (!isMounted) return

        if (getStoredToken() !== token) {
          router.replace("/login")
          return
        }

        if (!user || !["ADMIN", "DRIVER", "STUDENT"].includes(user.role)) {
          clearAuthSession()
          router.replace("/login?message=session_expired")
          return
        }

        if (user.role !== "DRIVER") {
          setUnauthorizedRole(user.role)
          setCurrentUser(null)
          return
        }

        setCurrentUser(user)


      } catch {
        if (!isMounted) return

        setCurrentUser(null)

        if (getStoredToken() === token) {
          clearAuthSession()
        }

        router.replace("/login?message=session_expired")

      } finally {
        if (timeoutId !== undefined) {
          clearTimeout(timeoutId)
        }

        if (isMounted) {
          setLoading(false)
        }
      }
    }

    checkDriverAuth()

    return () => {
      isMounted = false
    }
  }, [router])

  const handleLogout = () => {
    clearAuthSession()
    setCurrentUser(null)
    router.replace("/login")
  }

  // Loading Screen
  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex flex-col items-center justify-center text-zinc-300 p-4">
        <div className="h-12 w-12 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 mb-4 animate-pulse">
          <BusIcon className="h-6 w-6" />
        </div>
        <div className="flex items-center gap-2 text-sm font-medium">
          <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
          <span>Authenticating Driver Session...</span>
        </div>
      </div>
    )
  }

  // 403 Forbidden Screen: Unauthorized access
  if (unauthorizedRole) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-rose-500/30 bg-zinc-900/90 p-8 text-center shadow-2xl backdrop-blur-md">
          <div className="h-14 w-14 rounded-2xl bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-400 mx-auto mb-4">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold text-white">Access Denied</h2>
          <p className="text-sm font-medium text-rose-400 mt-2">
            You are not authorized to access this section.
          </p>
          <p className="text-xs text-zinc-400 mt-1">
            Driver privileges are required for the cockpit telemetry console. You are currently logged in as a{" "}
            <span className="font-semibold text-white uppercase">{unauthorizedRole}</span>.
          </p>

          <div className="mt-6 space-y-2.5">
            <Link
              href={unauthorizedRole === "ADMIN" ? "/dashboard/admin" : "/dashboard/student"}
              className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm transition flex items-center justify-center gap-2 shadow-lg"
            >
              <span>Go to Your Dashboard</span>
              <ArrowRight className="h-4 w-4" />
            </Link>

            <button
              onClick={handleLogout}
              className="w-full py-2.5 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-semibold transition block text-center cursor-pointer"
            >
              Sign In with Driver Account
            </button>
          </div>
        </div>
      </div>
    )
  }

  if (!currentUser || currentUser.role !== "DRIVER") return null

  return (
    <div className={`min-h-screen transition-colors duration-200 ${darkMode ? "bg-zinc-950 text-zinc-100" : "bg-slate-50 text-slate-900"}`}>
      {/* Universal Top Navigation Header */}
      <header className={`sticky top-0 z-40 border-b backdrop-blur-md transition-colors ${
        darkMode ? "bg-zinc-900/80 border-zinc-800" : "bg-white/80 border-slate-200 shadow-sm"
      }`}>
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2.5 group">
              <div className="h-10 w-10 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400 group-hover:scale-105 transition">
                <BusIcon className="h-5 w-5" />
              </div>
              <div>
                <span className="font-extrabold tracking-tight text-base block leading-tight">
                  SMART BUS <span className="text-amber-400">TRANSIT</span>
                </span>
                <span className="text-[10px] text-zinc-400 font-mono tracking-wider uppercase block">
                  Driver Telemetry Cockpit &bull; {currentUser.assigned_bus || "UNASSIGNED"}
                </span>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {/* Direct Face Recognition Link */}

            {/* User Badge */}
            <div className={`hidden sm:flex items-center gap-2.5 px-3 py-1.5 rounded-xl border ${
              darkMode ? "bg-zinc-900 border-zinc-800" : "bg-slate-100 border-slate-200"
            }`}>
              <User className="h-4 w-4 text-zinc-400" />
              <div className="text-left leading-none">
                <span className="text-xs font-bold block">{currentUser.full_name || currentUser.name || currentUser.username}</span>
                <span className="text-[10px] text-zinc-500 font-mono">{currentUser.username}</span>
              </div>
              <span className="ml-1 px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-amber-500/20 text-amber-400 border border-amber-500/30">
                DRIVER
              </span>
            </div>

            {/* Dark / Light Toggle */}
            <button
              onClick={() => setDarkMode(!darkMode)}
              className={`p-2 rounded-xl border transition cursor-pointer ${
                darkMode ? "bg-zinc-900 border-zinc-800 text-zinc-400 hover:text-white" : "bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900"
              }`}
              title="Toggle theme"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {/* Logout Button */}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-semibold transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Driver Dashboard View */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">

        <DriverDashboard
          user={{
            username: currentUser.username,
            name: currentUser.full_name || currentUser.name,
            email: currentUser.email,
            phone: currentUser.phone,
            assigned_bus: currentUser.assigned_bus || "",
            role: currentUser.role,
          }}
          initialTab={initialTab}
        />
      </main>
    </div>
  )
}

export default function DriverDashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-zinc-950 flex items-center justify-center text-zinc-400">
          <Loader2 className="h-6 w-6 animate-spin text-amber-400 mr-2" />
          <span>Loading Driver Dashboard...</span>
        </div>
      }
    >
      <DriverDashboardContent />
    </Suspense>
  )
}

