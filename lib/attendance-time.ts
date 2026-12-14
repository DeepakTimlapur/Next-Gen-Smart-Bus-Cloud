type AttendanceTime = {
  timestamp?: unknown
  date?: unknown
  time?: unknown
}

const formatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Kolkata",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: true,
})

export function formatAttendanceIST(record: AttendanceTime): string {
  const raw = record.timestamp
  let parsed: Date | null = null

  if (raw instanceof Date) {
    parsed = raw
  } else if (
    typeof raw === "string" &&
    /(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw.trim())
  ) {
    parsed = new Date(raw)
  }

  if (parsed && Number.isFinite(parsed.getTime())) {
    const parts = formatter.formatToParts(parsed)

    const get = (type: string) =>
      parts.find((p) => p.type === type)?.value ?? ""

    return `${get("year")}-${get("month")}-${get("day")} | ${get("hour")}:${get("minute")} ${get("dayPeriod").toUpperCase()} IST`
  }

  const date = String(record.date ?? "").trim()
  const time = String(record.time ?? "").trim()

  if (date || time) {
    return [date, time].filter(Boolean).join(" | ") +
      " (legacy)"
  }

  return "Timestamp unavailable"
}