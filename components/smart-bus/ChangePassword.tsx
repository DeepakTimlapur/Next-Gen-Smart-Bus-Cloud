"use client"

import { useState } from "react"
import { Eye, EyeOff, LockKeyhole, X } from "lucide-react"
import { getStoredToken, clearAuthSession } from "@/lib/api"

export default function ChangePassword({ minLength = 8 }: { minLength?: number }) {
  const [open, setOpen] = useState(false)
  const [current, setCurrent] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [visible, setVisible] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState("")
  const [success, setSuccess] = useState(false)

  function close() {
    setOpen(false)
    setCurrent("")
    setPassword("")
    setConfirm("")
    setMessage("")
    setVisible(false)
    setSuccess(false)
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (loading) return

    setMessage("")
    setSuccess(false)

    if (password !== confirm) {
      setMessage("New passwords do not match.")
      return
    }

    if (password.length < minLength) {
      setMessage(`Use at least ${minLength} characters.`)
      return
    }

    if (password !== password.trim() ||
        new TextEncoder().encode(password).length > 72) {
      setMessage("Invalid password length or surrounding spaces.")
      return
    }

    if (password === current) {
      setMessage("New password must differ from current password.")
      return
    }

    const token = getStoredToken()

    if (!token) {
      setMessage("Please log in again.")
      return
    }

    setLoading(true)

    try {
      const response = await fetch("/api/v1/auth/change-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          current_password: current,
          new_password: password,
          confirm_password: confirm,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.detail || "Password update failed.")
      }

      setSuccess(true)
      setMessage("Password changed successfully. Please sign in again.")
      setCurrent("")
      setPassword("")
      setConfirm("")
      clearAuthSession()

    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "Password update failed."
      )
    } finally {
      setLoading(false)
    }
  }

  const inputClass =
    "w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-white"

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-lg border border-zinc-700 px-3 py-2 text-sm"
      >
        <LockKeyhole size={16} />
        Change Password
      </button>

      {open && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Change Password"
            className="w-full max-w-md rounded-2xl border border-zinc-700 bg-zinc-900 p-6 text-white"
          >
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-bold">
                Change Password
              </h2>

              {!success && (
                <button
                  type="button"
                  onClick={close}
                  disabled={loading}
                  aria-label="Close"
                >
                  <X size={20} />
                </button>
              )}
            </div>

            {!success && (
              <form onSubmit={submit} className="space-y-4">
                <label className="block space-y-1">
                  <span>Current Password</span>
                  <input
                    className={inputClass}
                    type={visible ? "text" : "password"}
                    value={current}
                    onChange={e => setCurrent(e.target.value)}
                    autoComplete="current-password"
                    required
                  />
                </label>

                <label className="block space-y-1">
                  <span>New Password</span>
                  <input
                    className={inputClass}
                    type={visible ? "text" : "password"}
                    value={password}
                    onChange={e => setPassword(e.target.value)}
                    autoComplete="new-password"
                    minLength={minLength}
                    required
                  />
                </label>

                <label className="block space-y-1">
                  <span>Confirm New Password</span>
                  <input
                    className={inputClass}
                    type={visible ? "text" : "password"}
                    value={confirm}
                    onChange={e => setConfirm(e.target.value)}
                    autoComplete="new-password"
                    required
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setVisible(!visible)}
                  className="flex items-center gap-2 text-sm text-zinc-400"
                >
                  {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                  {visible ? "Hide passwords" : "Show passwords"}
                </button>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full rounded-lg bg-emerald-600 p-3 font-bold text-white disabled:opacity-50"
                >
                  {loading ? "Updating..." : "Update Password"}
                </button>
              </form>
            )}

            {message && (
              <p
                role="status"
                className={`mt-4 text-sm ${
                  success ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {message}
              </p>
            )}

            {success && (
              <button
                type="button"
                onClick={() => window.location.assign("/login")}
                className="mt-4 w-full rounded-lg bg-emerald-600 p-3 font-bold"
              >
                Return to Login
              </button>
            )}
          </div>
        </div>
      )}
    </>
  )
}