import nodemailer from "nodemailer";
import { env } from "../config/env.js";

const transporter = env.SMTP_HOST
    ? nodemailer.createTransport({
          host: env.SMTP_HOST,
          port: env.SMTP_PORT,
          secure: env.SMTP_PORT === 465,
          auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      })
    : null;

export async function sendOtpEmail(to: string, otp: string): Promise<void> {
    if (!transporter) {
        if (env.NODE_ENV !== "production") {
            console.log(`[DEV EMAIL] Password reset OTP for ${to}: ${otp}`);
            return;
        }
        throw new Error("SMTP is not configured — set SMTP_HOST/PORT/USER/PASS/FROM in .env");
    }

    await transporter.sendMail({
        from: env.SMTP_FROM,
        to,
        subject: "Your password reset code",
        text: `Your one-time password (OTP) is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
    });
}
