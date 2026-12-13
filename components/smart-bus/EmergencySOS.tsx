"use client"

import { useRef, useState } from "react"
import { Siren, Phone, X } from "lucide-react"
import { getStoredToken } from "@/lib/api"

export default function EmergencySOS() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [type, setType] = useState("General SOS")
  const [description, setDescription] = useState("")
  const [test, setTest] = useState(false)
  const [notice, setNotice] = useState("")
  const [success, setSuccess] = useState(false)

  const sending = useRef(false)
  const requestId = useRef("")

  const types = [
    "General SOS",
    "Medical Emergency",
    "Bus Accident",
    "Fire or Smoke",
    "Safety Threat",
    "Vehicle Breakdown",
    "Other Emergency"
  ]

  async function sendSOS() {
    if (sending.current) return

    sending.current = true
    setBusy(true)
    setNotice("")
    setSuccess(false)

    try {
      const token = getStoredToken()

      if (!token) {
        throw new Error("Session expired. Please log in again.")
      }

      if (!requestId.current) {
        requestId.current =
          Date.now().toString(36) + "-" +
          Math.random().toString(36).slice(2) + "-" +
          Math.random().toString(36).slice(2)
      }

      const location = await new Promise<{
        latitude: number
        longitude: number
      } | null>((resolve) => {
        if (!navigator.geolocation) {
          resolve(null)
          return
        }

        const timer = window.setTimeout(() => resolve(null), 1200)

        navigator.geolocation.getCurrentPosition(
          (position) => {
            window.clearTimeout(timer)
            resolve({
              latitude: position.coords.latitude,
              longitude: position.coords.longitude
            })
          },
          () => {
            window.clearTimeout(timer)
            resolve(null)
          },
          {
            enableHighAccuracy: false,
            timeout: 1000,
            maximumAge: 30000
          }
        )
      })

      const response = await fetch(
        "/api/v1/smart-bus/emergencies",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            request_id: requestId.current,
            type,
            description,
            test,
            ...location
          }),
          signal: AbortSignal.timeout(12000)
        }
      )

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.detail || "SOS delivery not confirmed")
      }

      setSuccess(true)
      setNotice(
        test
          ? "TEST SOS recorded successfully."
          : "SOS recorded. Awaiting administrator response."
      )

    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Delivery not confirmed. Retry or call 112."
      )
    } finally {
      sending.current = false
      setBusy(false)
    }
  }

  function openSOS() {
    requestId.current = ""
    setSuccess(false)
    setNotice("")
    setDescription("")
    setType("General SOS")
    setTest(false)
    setOpen(true)
  }

  return (
    <div className="flex w-full justify-start">
      <button
        type="button"
        onClick={openSOS}
        className="inline-flex w-auto min-h-[44px] items-center justify-center gap-2 rounded-xl border border-red-500 bg-red-700 px-4 py-2.5 text-sm font-bold hover:bg-red-600 transition-colors"
        style={{ color: "#ffffff" }}
      >
        <Siren className="h-5 w-5" />
        <span style={{ color: "#ffffff" }}>
          SOS
        </span>
      </button>

      {open && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center overflow-y-auto bg-black/80 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="Emergency SOS"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-red-500/50 bg-zinc-950 p-6 shadow-2xl"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xl font-bold text-red-400">
                <Siren className="h-5 w-5" />
                Emergency SOS
              </h2>

              <button
                type="button"
                aria-label="Close emergency dialog"
                disabled={busy}
                onClick={() => setOpen(false)}
                className="text-zinc-400"
              >
                <X className="h-6 w-6" />
              </button>
            </div>

            {!success && (
              <div className="space-y-4">
                <p className="text-sm text-zinc-300">
                  Send an emergency alert to the transport administrator.
                </p>

                <label className="block text-sm text-zinc-300">
                  Emergency type
                  <select
                    value={type}
                    disabled={busy}
                    onChange={(e) => setType(e.target.value)}
                    className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-900 p-3 text-white"
                  >
                    {types.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>

                <textarea
                  value={description}
                  disabled={busy}
                  maxLength={500}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Additional details (optional)"
                  className="w-full rounded-lg border border-zinc-700 bg-zinc-900 p-3 text-white"
                  rows={3}
                />

                <label className="flex items-center gap-2 text-sm text-amber-300">
                  <input
                    type="checkbox"
                    checked={test}
                    disabled={busy}
                    onChange={(e) => setTest(e.target.checked)}
                  />
                  Test alert - demonstration only
                </label>

                <button
                  type="button"
                  disabled={busy}
                  onClick={sendSOS}
                  className="w-full rounded-xl bg-red-700 p-4 font-bold disabled:opacity-50"
                  style={{ color: "#ffffff" }}
                >
                  {busy
                    ? "Sending SOS..."
                    : test
                      ? "SEND TEST SOS"
                      : "CONFIRM AND SEND SOS"}
                </button>
              </div>
            )}

            {notice && (
              <p
                role="status"
                className={`mt-4 rounded-lg border p-3 text-sm ${
                  success
                    ? "border-emerald-700 text-emerald-400"
                    : "border-red-700 text-red-400"
                }`}
              >
                {notice}
              </p>
            )}

            <a
              href="tel:112"
              className="mt-4 flex items-center justify-center gap-2 rounded-xl border border-zinc-700 p-3 font-semibold text-white"
            >
              <Phone className="h-4 w-4" />
              Call Emergency Services - 112
            </a>

            <p className="mt-3 text-xs text-zinc-400">
              Do not wait for an app response in a life-threatening emergency.
            </p>
          </section>
        </div>
      )}
    </div>
  )
}