import nodemailer from "nodemailer"

const smtpPort = Number(process.env.SMTP_PORT || 465)

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || "smtp.gmail.com",
  port: smtpPort,
  secure: smtpPort === 465,
  ...(smtpPort === 587 ? { requireTLS: true } : {}),
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
})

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
      error?.message || "Unknown SMTP error"
    )

    return {
      sent: false,
      error: error?.message || "Credentials email could not be sent.",
    }
  }
}