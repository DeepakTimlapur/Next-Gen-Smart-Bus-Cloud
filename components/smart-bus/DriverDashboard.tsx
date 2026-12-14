"use client"


import { formatAttendanceIST } from "@/lib/attendance-time"
import ChangePassword from "@/components/smart-bus/ChangePassword"
import EmergencySOS from "./EmergencySOS"
import { useState, useEffect, useRef } from "react"
import {
  Bus as BusIcon,
  Users,
  UserCheck,
  MapPin,
  Clock,
  Radio,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Send,
  RefreshCw,
  Phone,
  Shield,
  Eye,
  Navigation,
} from "lucide-react"
import {
  recordAttendanceEvent,
  getBusLocation,
  getBuses,
  getAttendance,
  getManagedStudents,
  startBusTrip,
  stopBusTrip,
  getIotDevices,
  updateIotCameraRole,
  type IoTDevice,
  type Bus,
  type Attendance,
  type AttendanceEventResult,
  type ManagedStudent,
} from "@/lib/api"
import DriverGPS from "./DriverGPS"

interface DriverDashboardProps {
  user: {
    username: string
    name?: string | null
    email?: string | null
    phone?: string | null
    assigned_bus?: string | null
    role: string
  }
  initialTab?: "all" | "cockpit" | "gps" | "manifest"
}

export default function DriverDashboard({ user, initialTab = "all" }: DriverDashboardProps) {
  const assignedBusId = (user.assigned_bus || "").trim()
  const [activeTab, setActiveTab] = useState<"all" | "cockpit" | "gps" | "manifest">(initialTab)

  const [busDetails, setBusDetails] = useState<Bus | null>(null)
  const [attendanceList, setAttendanceList] = useState<Attendance[]>([])

  const [attendanceAddresses, setAttendanceAddresses] = useState<Record<string, string>>({})
  const attendanceAddressCache = useRef<Record<string, string>>({})
  const attendanceAddressInFlight = useRef<Record<string, boolean>>({})

  useEffect(() => {
    const resolveAttendanceStops = async () => {
      const coordinateStops = Array.from(
        new Set(
          attendanceList
            .map((log) => log.stop?.trim() || "")
            .filter((stop) =>
              /^\s*(?:GPS\s*)?\(?\s*-?\d{1,3}(?:\.\d+)?\s*,\s*-?\d{1,3}(?:\.\d+)?\s*\)?\s*$/i.test(stop)
            )
        )
      ).filter(
        (stop) =>
          !attendanceAddressCache.current[stop] &&
          !attendanceAddressInFlight.current[stop]
      )

      for (const stop of coordinateStops) {
        const coordinateMatch = stop.match(
          /^\s*(?:GPS\s*)?\(?\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*\)?\s*$/i
        )

        if (!coordinateMatch) continue

        const lat = Number(coordinateMatch[1])
        const lon = Number(coordinateMatch[2])

        if (
          !Number.isFinite(lat) ||
          !Number.isFinite(lon) ||
          Math.abs(lat) > 90 ||
          Math.abs(lon) > 180
        ) {
          continue
        }

        attendanceAddressInFlight.current[stop] = true

        try {
          const response = await fetch(
            `/api/geocode/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
            { cache: "no-store" }
          )

          if (!response.ok) {
            throw new Error(`Geocoding failed: HTTP ${response.status}`)
          }

          const address = await response.json()
          const readableAddress = [
            address.area,
            address.city,
            address.state
          ].filter(Boolean).join(", ") || address.display_name

          if (readableAddress) {
            attendanceAddressCache.current[stop] = readableAddress

            setAttendanceAddresses((previous) => ({
              ...previous,
              [stop]: readableAddress
            }))
          }
        } catch (error) {
          console.warn("Unable to resolve attendance stop:", stop, error)
        } finally {
          delete attendanceAddressInFlight.current[stop]
        }
      }
    }

    void resolveAttendanceStops()
  }, [attendanceList])
  const [assignedStudents, setAssignedStudents] = useState<ManagedStudent[]>([])
  const [loading, setLoading] = useState(false)

  // Terminal State
  const [studentIdInput, setStudentIdInput] = useState("")
  const [actionInput, setActionInput] = useState<"AUTO" | "BOARDED" | "EXITED" | "DENIED">("AUTO")
  const [stopInput, setStopInput] = useState("Main Campus Gate")
  const [terminalLoading, setTerminalLoading] = useState(false)
  const [terminalResult, setTerminalResult] = useState<AttendanceEventResult | null>(null)
  const [tripProcessing, setTripProcessing] = useState(false)
  const [tripNotice, setTripNotice] = useState("")
  const [cameraDevice, setCameraDevice] = useState<IoTDevice | null>(null)
  const [cameraRoleLoading, setCameraRoleLoading] = useState(false)
  const [cameraRoleNotice, setCameraRoleNotice] = useState("")

  const loadBusData = async () => {
    setLoading(true)
    try {
      const [allBuses, allAttendance, allStudents] = await Promise.all([
        getBuses().catch(() => []),
        getAttendance().catch(() => []),
        getManagedStudents().catch(() => []),
      ])

      const found = assignedBusId ? allBuses.find((b) => b.bus_id === assignedBusId) : undefined
      if (!found) {
      setBusDetails(null)
      setAttendanceList([])
      setAssignedStudents([])
      setTripNotice("No matching bus is assigned to this driver. Ask the administrator to verify the driver assignment.")
      return
    }
    setBusDetails(found)

      const deviceResponse = await getIotDevices().catch(() => ({
        devices: [],
        count: 0,
      }))

      const assignedCamera = deviceResponse.devices.find(
        (device) => device.bus_id === found.bus_id &&
          device.device_type === "RASPBERRY_PI"
      )

      setCameraDevice(assignedCamera || null)

      // Use the bus actually displayed, including the fallback bus.
      const effectiveBusId = found.bus_id

      // Filter attendance and students against the same bus.
      const forBus = allAttendance.filter((a) => a.bus_id === effectiveBusId)
      setAttendanceList(forBus)

      const myStudents = allStudents.filter((s) => s.assigned_bus === effectiveBusId)
      setAssignedStudents(myStudents)
    } catch (err) {
      console.error("Failed to load driver data:", err)
    } finally {
      setLoading(false)
    }
  }

  const handleDashboardStartTrip = async () => {
    setTripProcessing(true)
    setTripNotice("")
    try {
      const result = await startBusTrip(assignedBusId)
      if (!result.success) {
        throw new Error(result.message || "Unable to start trip.")
      }
      setTripNotice(`Trip started successfully. Trip ID: ${result.trip_id}`)
      await loadBusData()
    } catch (error: any) {
      setTripNotice(error?.message || "Failed to start trip.")
    } finally {
      setTripProcessing(false)
    }
  }

  const handleDashboardStopTrip = async () => {
    if (!window.confirm("Confirm that the bus has reached its destination and ALL passengers have departed. This will automatically record their exits and complete the trip.")) {
      return
    }

    setTripProcessing(true)
    setTripNotice("")
    try {
      const result = await stopBusTrip(assignedBusId)
      if (!result.success) {
        throw new Error(result.message || "Unable to stop trip.")
      }
      setTripNotice(result.message || "Trip stopped successfully.")
      window.alert(result.message || "Trip stopped successfully.")
      await loadBusData()
    } catch (error: any) {
      setTripNotice(error?.message || "Failed to stop trip.")
      window.alert(error?.message || "Failed to stop trip.")
    } finally {
      setTripProcessing(false)
    }
  }

  useEffect(() => {
    let active = true

    const refresh = async () => {
      if (active) {
        await loadBusData()
      }
    }

    void refresh()
    const timer = window.setInterval(() => {
      void refresh()
    }, 3000)

    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [assignedBusId])

  // Handle Non-QR Attendance Submission
  const handleRecordAttendance = async (studentIdToUse?: string, actionOverride?: "BOARDED" | "EXITED" | "DENIED") => {
    const targetId = (studentIdToUse || studentIdInput).trim()
    if (!targetId) {
      alert("Please specify or select a Student ID.")
      return
    }

    setTerminalLoading(true)
    setTerminalResult(null)

    const selectedAction = actionOverride || (actionInput === "AUTO" ? undefined : actionInput)

    try {
                  // Manual attendance with optional live GPS.
      let attendanceStop = "GPS unavailable"

      try {
        const busLocation = await getBusLocation(assignedBusId)

        const gps = busLocation as typeof busLocation & {
          last_gps_time?: string
        }

        const lat = gps.latitude
        const lon = gps.longitude

        const gpsAge = gps.last_gps_time
          ? Date.now() - Date.parse(gps.last_gps_time)
          : Infinity

        if (
          typeof lat === "number" &&
          typeof lon === "number" &&
          Number.isFinite(lat) &&
          Number.isFinite(lon) &&
          Math.abs(lat) <= 90 &&
          Math.abs(lon) <= 180 &&
          gpsAge >= -5000 &&
          gpsAge <= 30000
        ) {
          attendanceStop = `GPS (${lat}, ${lon})`

          try {
            const response = await fetch(
              `/api/geocode/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`,
              {
                cache: "no-store",
                signal: AbortSignal.timeout(4000),
              }
            )

            if (response.ok) {
              const address = await response.json()

              const locationName = [
                address.area,
                address.city,
                address.state
              ].filter(Boolean).join(", ")

              attendanceStop =
                locationName ||
                address.display_name ||
                attendanceStop
            }
          } catch {
            // Preserve valid coordinates if geocoding fails.
          }
        }
      } catch {
        // GPS failure must not block attendance.
      }

const res = await recordAttendanceEvent(
        targetId,
        assignedBusId,
        attendanceStop,
        selectedAction
      )

      setTerminalResult(res)

      // Refresh bus passengers and logs immediately
      await loadBusData()

      if (!studentIdToUse) {
        setStudentIdInput("")
      }
    } catch (err: any) {
      setTerminalResult({
        success: false,
        action: "DENIED",
        student_id: targetId,
        message: err?.message || "Failed to record entry event.",
      })
    } finally {
      setTerminalLoading(false)
    }
  }

  const handleCameraRoleChange = async (nextRole: "ENTRY" | "EXIT") => {
    if (!cameraDevice) {
      setCameraRoleNotice("No Raspberry Pi camera is registered for your assigned bus.")
      return
    }

    if (cameraDevice.camera_role === nextRole) {
      setCameraRoleNotice(`Camera is already in ${nextRole} mode.`)
      return
    }

    if (!window.confirm(`Switch ${assignedBusId} camera to ${nextRole} mode?`)) {
      return
    }

    setCameraRoleLoading(true)
    setCameraRoleNotice("Updating camera mode...")

    try {
      const result = await updateIotCameraRole(
        cameraDevice.device_id,
        nextRole
      )

      if (!result.success) {
        throw new Error(result.message || "Camera role update failed.")
      }

      setCameraDevice(result.device)
      setCameraRoleNotice(
        `${result.message} Waiting for the Python daemon to synchronize.`
      )

      // Confirm the server's current device state.
      const refreshed = await getIotDevices()
      const latest = refreshed.devices.find(
        (device) => device.device_id === cameraDevice.device_id
      )

      if (latest) setCameraDevice(latest)
    } catch (error: any) {
      setCameraRoleNotice(error?.message || "Unable to update camera mode.")
    } finally {
      setCameraRoleLoading(false)
    }
  }
  const currentPassengers = busDetails?.current_passengers ?? 0
  const isTripActive = (busDetails as any)?.trip_active ?? (busDetails?.status?.toUpperCase() === "IN_TRANSIT")
  const capacity = busDetails?.capacity ?? 40
  const availableSeats = Math.max(0, capacity - currentPassengers)
  const occupancyPercent = capacity > 0 ? Math.round((currentPassengers / capacity) * 100) : 0

  return (
    <div className="space-y-6">
      <EmergencySOS />

      {/* Driver Identity Banner */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="h-16 w-16 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-center text-amber-400">
            <BusIcon className="h-8 w-8" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-2xl font-bold text-white">
                {user.name || "Transit Driver"}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                Driver Command
              </span>
            </div>
            <p className="text-sm text-zinc-400 mt-1">
              Username: <span className="font-mono text-zinc-200 font-semibold">{user.username}</span> | Assigned Fleet Unit:{" "}
              <span className="font-bold text-emerald-400 font-mono">{assignedBusId}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={loadBusData}
            disabled={loading}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-sm font-medium border border-zinc-700 transition"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin text-amber-400" : ""}`} />
            Sync Fleet State
          </button>
          <ChangePassword />

          <button
            id="dashboard-start-trip"
            type="button"
            onClick={handleDashboardStartTrip}
            disabled={tripProcessing || !busDetails || isTripActive}
            title={isTripActive ? "A trip is already active" : "Start a new trip"}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold border border-emerald-500 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {tripProcessing ? "Processing..." : "Start Trip"}
          </button>

          <button
            id="dashboard-stop-trip"
            type="button"
            onClick={handleDashboardStopTrip}
            disabled={tripProcessing || !busDetails || !isTripActive}
            title="End boarding and initiate passenger exit processing"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-sm font-semibold border border-rose-500 disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {tripProcessing
              ? "Processing..."
              : (busDetails as any)?.trip_phase === "EXIT"
                ? "Stop Trip"
                : "Stop Trip"}
          </button>
        </div>

        {tripNotice && (
          <p role="status" className="mt-3 text-xs text-amber-300">
            {tripNotice}
          </p>
        )}
      </div>

      {/* Python Face Recognition Camera Controls */}
      <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 text-lg font-bold text-white">
              <Radio className="h-5 w-5 text-emerald-400" />
              Camera Operation
            </h3>
            <p className="mt-1 text-xs text-zinc-400">
              Control the Python face-recognition camera for your assigned bus.
            </p>
          </div>

          <span className="rounded-lg bg-zinc-800 px-3 py-2 text-xs text-zinc-300">
            {cameraDevice?.device_id || "Camera not found"}
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={() => handleCameraRoleChange("ENTRY")}
            disabled={
              cameraRoleLoading ||
              !cameraDevice ||
              cameraDevice.camera_role === "ENTRY"
            }
            className={`rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
              cameraDevice?.camera_role === "ENTRY"
                ? "border-emerald-500 bg-emerald-500/10"
                : "border-zinc-700 bg-zinc-950/50 hover:border-emerald-500"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">ENTRY MODE</span>
              {cameraDevice?.camera_role === "ENTRY" && (
                <CheckCircle2 className="h-5 w-5 text-emerald-400" />
              )}
            </div>
            <p className="mt-2 text-xs text-zinc-400">
              Recognize boarding passengers and record BOARDED attendance.
            </p>
            <p className="mt-3 text-xs font-semibold text-emerald-400">
              {cameraDevice?.camera_role === "ENTRY" ? "ACTIVE" : "Switch to ENTRY"}
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleCameraRoleChange("EXIT")}
            disabled={
              cameraRoleLoading ||
              !cameraDevice ||
              cameraDevice.camera_role === "EXIT"
            }
            className={`rounded-xl border p-4 text-left transition disabled:cursor-not-allowed disabled:opacity-50 ${
              cameraDevice?.camera_role === "EXIT"
                ? "border-blue-500 bg-blue-500/10"
                : "border-zinc-700 bg-zinc-950/50 hover:border-blue-500"
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="font-bold text-white">EXIT MODE</span>
              {cameraDevice?.camera_role === "EXIT" && (
                <CheckCircle2 className="h-5 w-5 text-blue-400" />
              )}
            </div>
            <p className="mt-2 text-xs text-zinc-400">
              Recognize departing passengers and record EXITED attendance.
            </p>
            <p className="mt-3 text-xs font-semibold text-blue-400">
              {cameraDevice?.camera_role === "EXIT" ? "ACTIVE" : "Switch to EXIT"}
            </p>
          </button>
        </div>

        <div className="mt-4 flex items-center justify-between gap-3">
          <span className="text-xs text-zinc-400">
            Server role:{" "}
            <strong className="text-white">
              {cameraDevice?.camera_role || "UNKNOWN"}
            </strong>
          </span>
          <button
            type="button"
            onClick={loadBusData}
            disabled={loading || cameraRoleLoading}
            className="text-xs text-amber-400 hover:text-amber-300 disabled:opacity-50"
          >
            Refresh
          </button>
        </div>

        {cameraRoleNotice && (
          <p role="status" className="mt-3 text-xs text-amber-300">
            {cameraRoleNotice}
          </p>
        )}

        <p className="mt-3 text-[11px] text-zinc-500">
          Face detection, liveness, recognition and attendance processing
          remain in Python. This dashboard only controls the camera role.
        </p>
      </section>
      {/* Driver Dashboard Navigation Tab Bar */}
      <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-zinc-900/80 border border-zinc-800">

        <button
          id="tab-cockpit"
          onClick={() => setActiveTab("cockpit")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
            activeTab === "cockpit"
              ? "bg-amber-600 text-white shadow-md shadow-amber-950/40"
              : "text-zinc-400 hover:text-white hover:bg-zinc-800"
          }`}
        >
          <BusIcon className="h-4 w-4 text-amber-400" />
          <span>Cockpit & Occupancy</span>
        </button>

        <button
          id="tab-gps"
          onClick={() => setActiveTab("gps")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
            activeTab === "gps"
              ? "bg-indigo-600 text-white shadow-md shadow-indigo-950/40"
              : "text-zinc-400 hover:text-white hover:bg-zinc-800"
          }`}
        >
          <Radio className="h-4 w-4 text-indigo-400" />
          <span>GPS Telemetry</span>
        </button>

        <button
          id="tab-manifest"
          onClick={() => setActiveTab("manifest")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold transition ${
            activeTab === "manifest"
              ? "bg-sky-600 text-white shadow-md shadow-sky-950/40"
              : "text-zinc-400 hover:text-white hover:bg-zinc-800"
          }`}
        >
          <Users className="h-4 w-4 text-sky-400" />
          <span>Student Manifest</span>
        </button>

        <button
          id="tab-all-views"
          onClick={() => setActiveTab("all")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold ml-auto transition ${
            activeTab === "all"
              ? "bg-zinc-800 text-zinc-100 border border-zinc-700"
              : "text-zinc-500 hover:text-zinc-300 hover:bg-zinc-900"
          }`}
        >
          <span>All Views</span>
        </button>
      </div>

      {/* Restored Bus Cockpit & Occupancy Panel */}
      {activeTab === "cockpit" && (
        <div id="section-cockpit" className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-bold text-white flex items-center gap-2">
              <Users className="h-5 w-5 text-amber-400" />
              Bus Occupancy & Capacity Meter
            </h3>
            <span className="px-3 py-1 rounded-full text-xs font-mono font-semibold bg-zinc-800 text-zinc-300 border border-zinc-700">
              {assignedBusId}
            </span>
          </div>

          <p className="text-xs text-zinc-400 mt-1">
            Synchronized passenger tally based on verified entry and exit events
          </p>

          <div className="mt-6 grid grid-cols-1 sm:grid-cols-3 gap-3 text-center">
            <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800">
              <span className="text-xs text-zinc-500 block">Onboard</span>
              <span className="text-3xl font-extrabold font-mono text-emerald-400 mt-1 block">
                {currentPassengers}
              </span>
              <span className="text-[11px] text-zinc-500">Boarded Pax</span>
            </div>

            <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800">
              <span className="text-xs text-zinc-500 block">Max Seats</span>
              <span className="text-3xl font-extrabold font-mono text-zinc-200 mt-1 block">
                {capacity}
              </span>
              <span className="text-[11px] text-zinc-500">Capacity</span>
            </div>

            <div className="p-4 rounded-xl bg-zinc-950/60 border border-zinc-800">
              <span className="text-xs text-zinc-500 block">Available</span>
              <span className="text-3xl font-extrabold font-mono text-amber-400 mt-1 block">
                {availableSeats}
              </span>
              <span className="text-[11px] text-zinc-500">Open Seats</span>
            </div>
          </div>

          <div className="mt-5">
            <div className="flex justify-between text-xs text-zinc-400 mb-1.5 font-medium">
              <span>Occupancy Load</span>
              <span>{occupancyPercent}% Filled</span>
            </div>
            <div className="h-3 w-full bg-zinc-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-500 ${
                  occupancyPercent > 90
                    ? "bg-rose-500"
                    : occupancyPercent > 70
                    ? "bg-amber-500"
                    : "bg-emerald-500"
                }`}
                style={{ width: `${Math.min(100, occupancyPercent)}%` }}
              />
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-zinc-800/80 text-xs text-zinc-400 flex flex-wrap items-center justify-between gap-2">
            <span>Route: {busDetails?.route || "Campus Shuttle Route"}</span>
            <span>Bus Status: {busDetails?.status || "Loading"}</span>
          </div>
        </div>
      )}
      {/* GPS Broadcaster Component */}
      {(
        <div hidden={activeTab !== "gps" && activeTab !== "all"} id="section-gps" className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4 sm:p-5">
          <h3 className="text-lg font-bold text-white mb-2 flex items-center gap-2">
            <Radio className="h-5 w-5 text-emerald-400 animate-pulse" />
            Live GPS Telemetry Broadcaster
          </h3>
          <p className="text-xs text-zinc-400 mb-4">
            Broadcast high-accuracy GPS coordinates, speed, and heading to the transit operations center.
          </p>
          <DriverGPS busId={assignedBusId} />
        </div>
      )}

      {/* Assigned Students Roster & Attendance Logs */}
      {(activeTab === "manifest" || activeTab === "all") && (
        <>
          {/* Assigned Students Roster (Quick 1-Click Boarding) */}
          <div id="section-manifest" className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-white">
              Assigned Students Roster ({assignedStudents.length})
            </h3>
            <p className="text-xs text-zinc-400">
              Students registered for this vehicle. Use quick actions to record boarding.
            </p>
          </div>
        </div>

        {assignedStudents.length === 0 ? (
          <p className="text-sm text-zinc-500 text-center py-6">
            No students currently assigned to {assignedBusId}.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-400 uppercase tracking-wider border-b border-zinc-800 bg-zinc-950/50">
                <tr>
                  <th className="py-3 px-4">Student ID</th>
                  <th className="py-3 px-4">Name</th>
                  <th className="py-3 px-4">Dept</th>
                  <th className="py-3 px-4">Fee Clearance</th>
                  <th className="py-3 px-4">Transit Status</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                {assignedStudents.map((st) => {
                  const isBoarded = st.is_boarded
                  const isFeePaid = st.fee_status === "PAID"

                  return (
                    <tr key={st.student_id} className="hover:bg-zinc-800/30 transition">
                      <td className="py-3 px-4 font-mono font-semibold text-white">
                        {st.student_id}
                      </td>
                      <td className="py-3 px-4">{st.name}</td>
                      <td className="py-3 px-4 text-xs text-zinc-400">{st.department || "Engineering"}</td>
                      <td className="py-3 px-4 text-xs">
                        <span
                          className={`px-2 py-0.5 rounded-full font-semibold ${
                            isFeePaid
                              ? "bg-emerald-500/20 text-emerald-400"
                              : "bg-rose-500/20 text-rose-400"
                          }`}
                        >
                          {st.fee_status || "PAID"}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                            isBoarded
                              ? "bg-emerald-500/20 text-emerald-400"
                              : "bg-zinc-800 text-zinc-400"
                          }`}
                        >
                          {isBoarded ? "ON BUS" : "OFF BUS"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        {!isBoarded ? (
                          <button
                            onClick={() => handleRecordAttendance(st.student_id, "BOARDED")}
                            disabled={terminalLoading}
                            className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition"
                          >
                            Board
                          </button>
                        ) : (
                          <button
                            onClick={() => handleRecordAttendance(st.student_id, "EXITED")}
                            disabled={terminalLoading}
                            className="px-3 py-1 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition"
                          >
                            Exit
                          </button>
                        )}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Recent Attendance Logs for this Bus */}
      <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6">
        <h3 className="text-lg font-bold text-white mb-1">
          Recent Entry & Exit Logs ({assignedBusId})
        </h3>
        <p className="text-xs text-zinc-400 mb-4">
          Audit trail of boarding, exit, and denied attempts for this vehicle.
        </p>

        {attendanceList.length === 0 ? (
          <p className="text-sm text-zinc-500 text-center py-6">
            No transit events recorded yet for this bus today.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-zinc-400 uppercase tracking-wider border-b border-zinc-800 bg-zinc-950/50">
                <tr>
                  <th className="py-3 px-4">Timestamp (IST)</th>
                  <th className="py-3 px-4">Student</th>
                  <th className="py-3 px-4">Stop</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4">Fee Clearance</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-800/60 text-zinc-300">
                {attendanceList.slice(0, 10).map((log, idx) => (
                  <tr key={idx} className="hover:bg-zinc-800/30 transition">
                    <td className="py-3 px-4 font-mono text-xs">
                      {formatAttendanceIST(log)}
                    </td>
                    <td className="py-3 px-4 font-semibold text-white">
                      {log.name || log.student_id}
                    </td>
                    <td className="py-3 px-4 text-zinc-400">{(log.stop && attendanceAddresses[log.stop.trim()]) || log.stop || "Campus Terminal"}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                          log.status === "BOARDED"
                            ? "bg-emerald-500/20 text-emerald-400"
                            : log.status === "DENIED"
                            ? "bg-rose-500/20 text-rose-400"
                            : "bg-blue-500/20 text-blue-400"
                        }`}
                      >
                        {log.status || "BOARDED"}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs font-mono">{log.fee_status || "PAID"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      </>
      )}
    </div>
  )
}








