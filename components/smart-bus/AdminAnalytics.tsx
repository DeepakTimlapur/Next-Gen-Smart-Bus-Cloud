"use client"

import { useState } from "react"
import {
  Users,
  Bus,
  Wallet,
  Activity,
  BarChart3,
  GraduationCap,
  CalendarDays,
  Gauge,
  ShieldCheck,
} from "lucide-react"

import type {
  ManagedStudent,
  ManagedBus,
  Attendance,
} from "@/lib/api"

interface AnalyticsProps {
  students: ManagedStudent[]
  buses: ManagedBus[]
  attendance: Attendance[]
}

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value)

const number = (value: unknown) => {
  const n = Number(value)
  return Number.isFinite(n) ? Math.max(0, n) : 0
}

const percent = (value: number, total: number) =>
  total > 0 ? Math.round((value / total) * 100) : 0

const normalize = (value: unknown) =>
  String(value ?? "").trim().toUpperCase()

const dateKey = (date: Date) => {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date)
}

const academicYear = (value: unknown) => {
  const text = String(value ?? "").trim().toLowerCase()

  if (/^(1|1st|first)(\s*year)?$/.test(text)) return "1st Year"
  if (/^(2|2nd|second)(\s*year)?$/.test(text)) return "2nd Year"
  if (/^(3|3rd|third)(\s*year)?$/.test(text)) return "3rd Year"
  if (/^(4|4th|fourth)(\s*year)?$/.test(text)) return "4th Year"

  return "Unassigned"
}

function ProgressBar({
  value,
  color = "bg-emerald-500",
}: {
  value: number
  color?: string
}) {
  return (
    <div className="h-2.5 w-full overflow-hidden rounded-full bg-zinc-800">
      <div
        className={`h-full rounded-full transition-all duration-500 ${color}`}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  )
}

export default function AdminAnalytics({
  students,
  buses,
  attendance,
}: AnalyticsProps) {

  const [period, setPeriod] = useState(7)

  const totalStudents = students.length
  const totalBuses = buses.length

  const totalFees = students.reduce(
    (sum, s) => sum + number(s.fee_total), 0
  )

  const collectedFees = students.reduce(
    (sum, s) => sum + number(s.fee_paid), 0
  )

  const pendingFees = students.reduce(
    (sum, s) => sum + number(s.fee_pending), 0
  )

  const collectionRate = percent(collectedFees, totalFees)

  const paidStudents = students.filter(
    s => normalize(s.fee_status) === "PAID"
  ).length

  const partialStudents = students.filter(
    s => normalize(s.fee_status) === "PARTIAL"
  ).length

  const pendingStudents = students.filter(
    s => normalize(s.fee_status) === "PENDING"
  ).length

  const unknownFees =
    totalStudents - paidStudents - partialStudents - pendingStudents

  const boardedStudents = students.filter(
    s => s.is_boarded
  ).length

  const registeredFaces = students.filter(
    s => s.face_registered
  ).length

  const yearDistribution = [
    "1st Year",
    "2nd Year",
    "3rd Year",
    "4th Year",
    "Unassigned",
  ].map(year => ({
    label: year,
    count: students.filter(
      s => academicYear(s.year) === year
    ).length,
  }))

  const departments = new Map<string, number>()

  students.forEach(student => {
    const department =
      normalize(student.department) || "UNASSIGNED"

    departments.set(
      department,
      (departments.get(department) || 0) + 1
    )
  })

  const departmentDistribution =
    Array.from(departments.entries())
      .sort((a, b) => b[1] - a[1])

  const days = Array.from({ length: period }, (_, index) => {
    const date = new Date(
      Date.now() - (period - 1 - index) * 86400000
    )

    return {
      key: dateKey(date),
      label: date.toLocaleDateString("en-IN", {
        timeZone: "Asia/Kolkata",
        day: "numeric",
        month: "short",
      }),
      boardings: 0,
      exits: 0,
    }
  })

  const dayMap = new Map(days.map(day => [day.key, day]))

  let unknownEvents = 0
  let undatedEvents = 0

  attendance.forEach(record => {
    const event = record as unknown as Record<string, unknown>

    const rawDate = String(event.timestamp ?? "")
    const parsedDate = new Date(rawDate)

    const fallbackDate = String(event.date ?? "")

    const key = Number.isFinite(parsedDate.getTime())
      ? dateKey(parsedDate)
      : /^\d{4}-\d{2}-\d{2}$/.test(fallbackDate)
        ? fallbackDate
        : ""

    if (!key) {
      undatedEvents++
      return
    }

    const day = dayMap.get(key)

    if (!day) return

    const type = normalize(
      event.event_type ?? event.status
    )

    if (["BOARDED", "BOARDING", "ENTRY", "IN"].includes(type)) {
      day.boardings++
    } else if (
      ["EXITED", "EXIT", "DEBOARDED", "ALIGHTED", "OUT"].includes(type)
    ) {
      day.exits++
    } else {
      unknownEvents++
    }
  })

  const totalBoardings = days.reduce(
    (sum, day) => sum + day.boardings, 0
  )

  const totalExits = days.reduce(
    (sum, day) => sum + day.exits, 0
  )

  const chartMax = Math.max(
    1,
    ...days.map(day => Math.max(day.boardings, day.exits))
  )

  const fleet = buses.map(bus => {
    const record = bus as unknown as Record<string, unknown>

    const capacity = number(record.capacity)

    const assigned = students.filter(
      s => normalize(s.assigned_bus) === normalize(bus.bus_id)
    )

    const boarded = assigned.filter(
      s => s.is_boarded
    ).length

    return {
      id: bus.bus_id,
      capacity,
      assigned: assigned.length,
      boarded,
      utilization: percent(boarded, capacity),
    }
  })

  const totalCapacity = fleet.reduce(
    (sum, bus) => sum + bus.capacity, 0
  )

  const knownCapacityOccupancy = fleet
    .filter(bus => bus.capacity > 0)
    .reduce((sum, bus) => sum + bus.boarded, 0)

  const fleetUtilization = percent(
    knownCapacityOccupancy, totalCapacity
  )

  const kpis = [
    {
      label: "Registered Students",
      value: totalStudents,
      icon: Users,
      color: "text-blue-400",
    },
    {
      label: "Registered Buses",
      value: totalBuses,
      icon: Bus,
      color: "text-emerald-400",
    },
    {
      label: "Currently Boarded",
      value: boardedStudents,
      icon: Activity,
      color: "text-amber-400",
    },
    {
      label: "Fee Collection Rate",
      value: totalFees > 0 ? `${collectionRate}%` : "N/A",
      icon: Wallet,
      color: "text-violet-400",
    },
    {
      label: "Fleet Utilization",
      value: totalCapacity > 0 ? `${fleetUtilization}%` : "N/A",
      icon: Gauge,
      color: "text-cyan-400",
    },
    {
      label: "Face Registration",
      value: totalStudents > 0
        ? `${percent(registeredFaces, totalStudents)}%`
        : "N/A",
      icon: ShieldCheck,
      color: "text-emerald-400",
    },
  ]

  const panel =
    "rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5"

  return (
    <div className="space-y-6">

      {/* Analytics Header */}
      <div>
        <h2 className="flex items-center gap-2 text-xl font-bold text-white">
          <BarChart3 className="h-6 w-6 text-emerald-400" />
          Smart Bus Analytics Dashboard
        </h2>

        <p className="mt-1 text-xs text-zinc-400">
          Student, fleet, attendance and financial insights
          calculated from the loaded system records.
        </p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        {kpis.map(kpi => (
          <div key={kpi.label} className={panel}>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-zinc-400">
                {kpi.label}
              </span>
              <kpi.icon className={`h-5 w-5 ${kpi.color}`} />
            </div>

            <div className={`mt-3 text-2xl font-bold ${kpi.color}`}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Attendance Analytics */}
      <div className={panel}>
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="flex items-center gap-2 font-bold text-white">
              <CalendarDays className="h-5 w-5 text-blue-400" />
              Attendance Trends
            </h3>

            <p className="mt-1 text-xs text-zinc-400">
              Available attendance records, India Standard Time
            </p>
          </div>

          <select
            aria-label="Attendance period"
            value={period}
            onChange={e => setPeriod(Number(e.target.value))}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs text-white"
          >
            <option value={7}>Last 7 Days</option>
            <option value={14}>Last 14 Days</option>
            <option value={30}>Last 30 Days</option>
          </select>
        </div>

        <div className="mb-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-emerald-500/10 p-4">
            <p className="text-xs text-emerald-400">Boardings</p>
            <p className="mt-1 text-2xl font-bold text-white">
              {totalBoardings}
            </p>
          </div>

          <div className="rounded-xl bg-blue-500/10 p-4">
            <p className="text-xs text-blue-400">Exits</p>
            <p className="mt-1 text-2xl font-bold text-white">
              {totalExits}
            </p>
          </div>
        </div>

        {totalBoardings + totalExits === 0 ? (
          <p className="py-12 text-center text-sm text-zinc-500">
            No recognized attendance events in this period.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <div
              className="flex items-end gap-2"
              style={{ minWidth: period * 35 }}
            >
              {days.map(day => (
                <div
                  key={day.key}
                  className="min-w-0 flex-1"
                  title={`${day.label}: ${day.boardings} boardings, ${day.exits} exits`}
                >
                  <div className="flex h-44 items-end justify-center gap-1">
                    <div
                      className="w-2/5 rounded-t bg-emerald-500"
                      style={{
                        height: `${day.boardings / chartMax * 100}%`
                      }}
                    />

                    <div
                      className="w-2/5 rounded-t bg-blue-500"
                      style={{
                        height: `${day.exits / chartMax * 100}%`
                      }}
                    />
                  </div>

                  <p className="mt-2 text-center text-[10px] text-zinc-400">
                    {day.label}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="mt-4 flex flex-wrap gap-4 text-xs text-zinc-400">
          <span className="text-emerald-400">Boardings</span>
          <span className="text-blue-400">Exits</span>
          <span>{attendance.length} loaded records</span>
        </div>

        {(unknownEvents > 0 || undatedEvents > 0) && (
          <p className="mt-2 text-xs text-amber-400">
            Unclassified events in period: {unknownEvents}.
            Undated loaded records: {undatedEvents}.
          </p>
        )}

        <p className="mt-2 text-[11px] text-zinc-500">
          Historical coverage depends on the attendance API.
          Missing records do not establish zero activity.
        </p>
      </div>

      {/* Financial Analytics */}
      <div className="grid gap-4 lg:grid-cols-2">

        <div className={panel}>
          <h3 className="mb-5 flex items-center gap-2 font-bold text-white">
            <Wallet className="h-5 w-5 text-emerald-400" />
            Fee Collection Analysis
          </h3>

          <div className="flex flex-wrap items-center gap-6">
            <div
              className="flex h-36 w-36 shrink-0 items-center justify-center rounded-full"
              style={{
                background: totalFees > 0
                  ? `conic-gradient(#10b981 ${Math.min(100, collectionRate)}%, #3f3f46 0)`
                  : "#3f3f46"
              }}
            >
              <div className="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-zinc-900">
                <span className="text-2xl font-bold text-white">
                  {totalFees > 0 ? `${collectionRate}%` : "N/A"}
                </span>
                <span className="text-xs text-zinc-400">
                  Collected
                </span>
              </div>
            </div>

            <div className="min-w-0 flex-1 space-y-3">
              <div>
                <p className="text-xs text-zinc-400">Assessed Fees</p>
                <p className="text-lg font-bold text-white">
                  {money(totalFees)}
                </p>
              </div>

              <div>
                <p className="text-xs text-zinc-400">Collected</p>
                <p className="text-lg font-bold text-emerald-400">
                  {money(collectedFees)}
                </p>
              </div>

              <div>
                <p className="text-xs text-zinc-400">Outstanding</p>
                <p className="text-lg font-bold text-amber-400">
                  {money(pendingFees)}
                </p>
              </div>
            </div>
          </div>

          {Math.abs(totalFees - collectedFees - pendingFees) > 0.01 && (
            <p className="mt-3 text-xs text-amber-400">
              Recorded fee totals require reconciliation.
            </p>
          )}

          <p className="mt-4 text-xs text-zinc-500">
            Current student fee balances, not historical cash flow.
          </p>
        </div>

        <div className={panel}>
          <h3 className="mb-5 font-bold text-white">
            Student Fee Status
          </h3>

          <div className="space-y-5">
            {[
              { label: "Fully Paid", count: paidStudents, color: "bg-emerald-500" },
              { label: "Partially Paid", count: partialStudents, color: "bg-amber-500" },
              { label: "Pending", count: pendingStudents, color: "bg-rose-500" },
              { label: "Unknown", count: unknownFees, color: "bg-zinc-500" },
            ].map(item => (
              <div key={item.label}>
                <div className="mb-2 flex justify-between text-xs">
                  <span className="text-zinc-300">{item.label}</span>
                  <span className="font-bold text-white">
                    {item.count} students
                  </span>
                </div>

                <ProgressBar
                  value={percent(item.count, totalStudents)}
                  color={item.color}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Student Distribution */}
      <div className="grid gap-4 lg:grid-cols-2">

        <div className={panel}>
          <h3 className="mb-5 flex items-center gap-2 font-bold text-white">
            <GraduationCap className="h-5 w-5 text-violet-400" />
            Year-wise Student Distribution
          </h3>

          <div className="space-y-4">
            {yearDistribution.map(item => (
              <div key={item.label}>
                <div className="mb-2 flex justify-between text-xs">
                  <span className="text-zinc-300">{item.label}</span>
                  <span className="font-bold text-white">
                    {item.count}
                  </span>
                </div>

                <ProgressBar
                  value={percent(item.count, totalStudents)}
                  color="bg-violet-500"
                />
              </div>
            ))}
          </div>
        </div>

        <div className={panel}>
          <h3 className="mb-5 font-bold text-white">
            Department-wise Distribution
          </h3>

          <div className="max-h-80 space-y-4 overflow-y-auto">
            {departmentDistribution.length === 0 && (
              <p className="text-xs text-zinc-500">
                No student records available.
              </p>
            )}

            {departmentDistribution.map(([department, count]) => (
              <div key={department}>
                <div className="mb-2 flex justify-between gap-2 text-xs">
                  <span className="text-zinc-300">{department}</span>
                  <span className="font-bold text-white">{count}</span>
                </div>

                <ProgressBar
                  value={percent(count, totalStudents)}
                  color="bg-blue-500"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Fleet Analytics */}
      <div className={panel}>
        <h3 className="flex items-center gap-2 font-bold text-white">
          <Bus className="h-5 w-5 text-cyan-400" />
          Bus-wise Capacity Utilization
        </h3>

        <p className="mb-5 mt-1 text-xs text-zinc-400">
          Occupancy estimated from assigned students marked as boarded.
        </p>

        <div className="mb-5 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-zinc-950/60 p-4">
            <p className="text-xs text-zinc-400">Known Fleet Capacity</p>
            <p className="mt-1 text-xl font-bold text-white">
              {totalCapacity}
            </p>
          </div>

          <div className="rounded-xl bg-zinc-950/60 p-4">
            <p className="text-xs text-zinc-400">Current Utilization</p>
            <p className="mt-1 text-xl font-bold text-emerald-400">
              {totalCapacity > 0 ? `${fleetUtilization}%` : "N/A"}
            </p>
          </div>
        </div>

        <div className="max-h-96 space-y-4 overflow-y-auto pr-1">
          {fleet.length === 0 && (
            <p className="text-xs text-zinc-500">
              No registered buses available.
            </p>
          )}

          {fleet.map(bus => (
            <div key={bus.id} className="rounded-xl border border-zinc-800 p-3">
              <div className="mb-2 flex flex-wrap justify-between gap-2 text-xs">
                <span className="font-bold text-white">{bus.id}</span>

                <span className="text-zinc-400">
                  {bus.boarded}/{bus.capacity || "?"} boarded
                  {" | "}
                  {bus.assigned} assigned
                  {" | "}
                  {bus.capacity > 0 ? `${bus.utilization}%` : "N/A"}
                </span>
              </div>

              <ProgressBar
                value={bus.utilization}
                color={
                  bus.utilization >= 100
                    ? "bg-rose-500"
                    : bus.utilization >= 80
                      ? "bg-amber-500"
                      : "bg-emerald-500"
                }
              />
            </div>
          ))}
        </div>
      </div>

      {/* Face Registration Analytics */}
      <div className={panel}>
        <h3 className="mb-4 flex items-center gap-2 font-bold text-white">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          Biometric Enrollment Coverage
        </h3>

        <div className="mb-3 flex justify-between text-sm">
          <span className="text-zinc-400">
            Registered: {registeredFaces} of {totalStudents}
          </span>

          <span className="font-bold text-emerald-400">
            {percent(registeredFaces, totalStudents)}%
          </span>
        </div>

        <ProgressBar
          value={percent(registeredFaces, totalStudents)}
        />

        <p className="mt-3 text-xs text-zinc-500">
          Enrollment status only. No biometric templates are displayed.
        </p>
      </div>

    </div>
  )
}