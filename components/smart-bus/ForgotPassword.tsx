"use client"

import { useState } from "react"
import { Eye, EyeOff, X, LockKeyhole } from "lucide-react"

export default function ForgotPassword({
  initialUsername = "",
}: {
  initialUsername?: string
}) {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState(1)
  const [username, setUsername] = useState("")
  const [otp, setOtp] = useState("")
  const [password, setPassword] = useState("")
  const [confirm, setConfirm] = useState("")
  const [visible, setVisible] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState(false)

  function close() {
    setOpen(false)
    setStep(1)
    setOtp("")
    setPassword("")
    setConfirm("")
    setVisible(false)
    setMessage("")
    setError(false)
  }

  async function requestOtp() {
    if (loading || !username.trim()) return

    setLoading(true)
    setMessage("")
    setError(false)

    try {
      const response = await fetch("/api/v1/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username: username.trim() }),
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || "Request failed.")
      }

      setStep(2)
      setMessage(data.message)
    } catch (e) {
      setError(true)
      setMessage(e instanceof Error ? e.message : "Request failed.")
    } finally {
      setLoading(false)
    }
  }

  async function resetPassword() {
    if (loading) return

    setMessage("")
    setError(false)

    if (!/^\d{6}$/.test(otp)) {
      setError(true)
      setMessage("Enter the six-digit verification code.")
      return
    }

    if (password.length < 8 || password !== confirm) {
      setError(true)
      setMessage("Use at least 8 characters and matching passwords.")
      return
    }

    setLoading(true)

    try {
      const response = await fetch("/api/v1/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          otp,
          new_password: password,
          confirm_password: confirm,
        }),
      })

      const data = await response.json()

      if (!response.ok || !data.success) {
        throw new Error(data.detail || "Password reset failed.")
      }

      setStep(3)
      setOtp("")
      setPassword("")
      setConfirm("")
      setMessage(data.message)
    } catch (e) {
      setError(true)
      setMessage(e instanceof Error ? e.message : "Reset failed.")
    } finally {
      setLoading(false)
    }
  }

  const field = "w-full rounded-lg border border-zinc-700 bg-zinc-950 p-3 text-sm text-white"

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setUsername(initialUsername)
          setOpen(true)
        }}
        className="self-end text-sm font-semibold text-emerald-400 hover:underline"
      >
        Forgot Password?
      </button>

      {open && (
        <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/80 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Password Recovery"
            className="w-full max-w-md space-y-4 rounded-2xl border border-zinc-700 bg-zinc-900 p-6 text-white"
          >
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-xl font-bold">
                <LockKeyhole size={20} />
                Reset Password
              </h2>
              <button
                type="button"
                disabled={loading}
                onClick={close}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            {step === 1 && (
              <>
                <p className="text-sm text-zinc-400">
                  Enter your driver username or student ID.
                </p>
                <input
                  className={field}
                  value={username}
                  onChange={e => setUsername(e.target.value)}
                  placeholder="Username / Student ID"
                  autoComplete="username"
                  maxLength={100}
                />
                <button
                  type="button"
                  disabled={loading || !username.trim()}
                  onClick={requestOtp}
                  className="w-full rounded-lg bg-emerald-600 p-3 font-bold disabled:opacity-50"
                >
                  {loading ? "Sending..." : "Send Email OTP"}
                </button>
              </>
            )}

            {step === 2 && (
              <>
                <p className="text-sm text-zinc-400">
                  Enter the OTP sent to your registered email.
                  The code expires in 5 minutes.
                </p>

                <input
                  className={field}
                  value={otp}
                  onChange={e => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  placeholder="6-digit OTP"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                />

                <input
                  className={field}
                  type={visible ? "text" : "password"}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  placeholder="New Password"
                  autoComplete="new-password"
                />

                <input
                  className={field}
                  type={visible ? "text" : "password"}
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  placeholder="Confirm New Password"
                  autoComplete="new-password"
                />

                <button
                  type="button"
                  onClick={() => setVisible(!visible)}
                  className="flex items-center gap-2 text-sm text-zinc-400"
                >
                  {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                  {visible ? "Hide passwords" : "Show passwords"}
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={resetPassword}
                  className="w-full rounded-lg bg-emerald-600 p-3 font-bold disabled:opacity-50"
                >
                  {loading ? "Processing..." : "Reset Password"}
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={requestOtp}
                  className="w-full text-sm text-emerald-400"
                >
                  Resend OTP (after 60 seconds)
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setStep(1)
                    setOtp("")
                    setPassword("")
                    setConfirm("")
                    setMessage("")
                  }}
                  className="w-full text-sm text-zinc-400"
                >
                  Change username
                </button>
              </>
            )}

            {message && (
              <p
                role="status"
                className={`text-sm ${error ? "text-red-400" : "text-emerald-400"}`}
              >
                {message}
              </p>
            )}

            {step === 3 && (
              <button
                type="button"
                onClick={() => window.location.assign("/login")}
                className="w-full rounded-lg bg-emerald-600 p-3 font-bold"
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