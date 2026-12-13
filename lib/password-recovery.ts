import { randomInt, randomBytes, createHmac, timingSafeEqual } from "node:crypto"
import transporter from "@/lib/email"

type RecoveryRecord = {
  digest: Buffer
  expires: number
  attempts: number
  sentAt: number
  passwordHash: string
}

const recoveryGlobal = globalThis as typeof globalThis & {
  smartBusRecovery?: {
    records: Map<string, RecoveryRecord>
    secret: Buffer
    requests: number[]
  }
}

const state = recoveryGlobal.smartBusRecovery ??= {
  records: new Map<string, RecoveryRecord>(),
  secret: randomBytes(32),
  requests: [],
}

function digest(username: string, otp: string) {
  return createHmac("sha256", state.secret)
    .update(username + ":" + otp)
    .digest()
}

export function allowRecoveryRequest() {
  const now = Date.now()

  state.requests = state.requests.filter(t => now - t < 60000)

  if (state.requests.length >= 20) return false

  state.requests.push(now)
  return true
}

export async function sendRecoveryOtp(
  username: string,
  email: string,
  passwordHash: string
) {
  const now = Date.now()

  for (const [key, record] of state.records) {
    if (record.expires <= now) state.records.delete(key)
  }

  const previous = state.records.get(username)

  if (previous && now - previous.sentAt < 60000) return

  if (state.records.size >= 1000) return

  const otp = randomInt(0, 1000000)
    .toString()
    .padStart(6, "0")

  const record: RecoveryRecord = {
    digest: digest(username, otp),
    expires: now + 300000,
    attempts: 0,
    sentAt: now,
    passwordHash,
  }

  state.records.set(username, record)

  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: email,
      subject: "Smart Bus - Password Reset OTP",
      text: `Your Smart Bus password reset code is ${otp}.

This code expires in 5 minutes.

Do not share this code with anyone.

If you did not request a password reset, ignore this email.`,
    })
  } catch {
    if (state.records.get(username) === record) {
      state.records.delete(username)
    }

    console.error("[Password Recovery] Email delivery failed")
  }
}

export function consumeRecoveryOtp(
  username: string,
  otp: string,
  passwordHash: string
): boolean {
  const record = state.records.get(username)

  if (!record) return false

  if (
    Date.now() >= record.expires ||
    record.attempts >= 5 ||
    record.passwordHash !== passwordHash
  ) {
    state.records.delete(username)
    return false
  }

  record.attempts += 1

  const valid = timingSafeEqual(
    record.digest,
    digest(username, otp)
  )

  if (valid || record.attempts >= 5) {
    state.records.delete(username)
  }

  return valid
}