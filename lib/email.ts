import nodemailer from "nodemailer"

const smtpPort = Number(process.env.SMTP_PORT || 465)

const smtpTransporter = nodemailer.createTransport({
  connectionTimeout: 5000,
  greetingTimeout: 5000,
  socketTimeout: 8000,
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: smtpPort,
  secure: smtpPort === 465,
  ...(smtpPort === 587 ? { requireTLS: true } : {}),
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

type SmartBusEmail = {
  from?: string
  to: string
  subject: string
  text: string
}


async function sendViaGmail(message: SmartBusEmail) {
  const clientId = process.env.GMAIL_CLIENT_ID
  const clientSecret = process.env.GMAIL_CLIENT_SECRET
  const refreshToken = process.env.GMAIL_REFRESH_TOKEN
  const sender = process.env.GMAIL_USER

  if (!clientId || !clientSecret || !refreshToken || !sender) {
    throw new Error("Gmail API configuration is incomplete.")
  }

  const validEmail = /^[^\s<>@,;]+@[^\s<>@,;]+\.[^\s<>@,;]+$/

  if (
    !validEmail.test(sender) ||
    !validEmail.test(message.to) ||
    /[\r\n]/.test(sender + message.to)
  ) {
    throw new Error("Invalid email address.")
  }

  const signal = AbortSignal.timeout(10000)

  const tokenResponse = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: "refresh_token",
      }),
      signal,
    }
  )

  if (!tokenResponse.ok) {
    throw new Error(
      `Gmail authorization failed (${tokenResponse.status}).`
    )
  }

  const tokenData = await tokenResponse.json()

  if (
    typeof tokenData.access_token !== "string" ||
    !tokenData.access_token
  ) {
    throw new Error("Gmail access token unavailable.")
  }

  const encodedSubject = Buffer
    .from(message.subject, "utf8")
    .toString("base64")

  const encodedBody = Buffer
    .from(message.text, "utf8")
    .toString("base64")
    .match(/.{1,76}/g)?.join("\r\n") || ""

  const mimeMessage = [
    `From: Smart Bus Transit <${sender}>`,
    `To: ${message.to}`,
    `Subject: =?UTF-8?B?${encodedSubject}?=`,
    "MIME-Version: 1.0",
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    encodedBody,
  ].join("\r\n")

  const raw = Buffer
    .from(mimeMessage, "utf8")
    .toString("base64url")

  const response = await fetch(
    "https://gmail.googleapis.com/gmail/v1/users/me/messages/send",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${tokenData.access_token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ raw }),
      signal,
    }
  )

  if (!response.ok) {
    throw new Error(
      `Gmail delivery request failed (${response.status}).`
    )
  }

  return { accepted: [message.to] }
}

const transporter = {
  async sendMail(message: SmartBusEmail) {
    const provider = process.env.EMAIL_PROVIDER ||
      (process.env.RENDER === "true" ? "gmail" : "smtp")

    if (provider === "gmail") {
      return sendViaGmail(message)
    }

    if (provider === "brevo") {
      const apiKey = process.env.BREVO_API_KEY
      const sender = process.env.BREVO_SENDER_EMAIL

      if (!apiKey || !sender) {
        throw new Error("Cloud email service is not configured.")
      }

      const response = await fetch(
        "https://api.brevo.com/v3/smtp/email",
        {
          method: "POST",
          headers: {
            "api-key": apiKey,
            "Content-Type": "application/json",
            "Accept": "application/json",
          },
          body: JSON.stringify({
            sender: {
              name: "Smart Bus Transit",
              email: sender,
            },
            to: [{ email: message.to }],
            subject: message.subject,
            textContent: message.text,
          }),
          signal: AbortSignal.timeout(8000),
        }
      )

      if (!response.ok) {
        throw new Error(
          `Email provider rejected request (${response.status}).`
        )
      }

      return { accepted: [message.to] }
    }

    if (provider !== "smtp") {
      throw new Error("Unsupported email provider.")
    }

    return smtpTransporter.sendMail(message)
  },
}

export default transporter

export async function sendStudentCredentialsEmail(
  name: string,
  studentId: string,
  email: string,
  temporaryPassword: string
): Promise<{ sent: boolean; error?: string }> {
  try {
    await transporter.sendMail({
      from: process.env.SMTP_FROM || process.env.SMTP_USER,
      to: email,
      subject: "Your Smart Bus account is ready",
      text: `Hello ${name},

Your Smart Bus account has been created successfully.

Student ID: ${studentId}
Temporary password: ${temporaryPassword}

Please sign in and change your password after your first login.

Welcome aboard!`,
    })

    return { sent: true }
  } catch (error: any) {
    console.error(
      "Failed to send student credentials email:",
      error?.message || "Unknown email delivery error"
    )

    return {
      sent: false,
      error: error?.message || "Credentials email could not be sent.",
    }
  }
}