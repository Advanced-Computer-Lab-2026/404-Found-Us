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

// Dev-only redirect, MAIL_TEST_TO takes precedence over MAIL_TEST_DOMAIN:
//   MAIL_TEST_TO=me@gmail.com  advising1@student.guc.edu.eg -> me+advising1-student-guc-edu-eg@gmail.com
//   MAIL_TEST_DOMAIN=my.dev    advising1@student.guc.edu.eg -> advising1+student-guc-edu-eg@my.dev
function redirectToTestInbox(to: string): string {
    if (env.NODE_ENV === "production") return to;
    const [local = "", domain = ""] = to.split("@");
    const tag = domain.replaceAll(".", "-");
    if (env.MAIL_TEST_TO) {
        const [testLocal = "", testDomain = ""] = env.MAIL_TEST_TO.split("@");
        return `${testLocal}+${local}-${tag}@${testDomain}`;
    }
    if (env.MAIL_TEST_DOMAIN) return `${local}+${tag}@${env.MAIL_TEST_DOMAIN}`;
    return to;
}

function otpEmailHtml(otp: string): string {
    const digits = otp
        .split("")
        .map(
            (d) =>
                `<td style="width:48px;height:52px;border:1px solid #e1e4ea;border-radius:12px;text-align:center;font-size:20px;font-weight:600;color:#151515;background:#ffffff;">${d}</td>`,
        )
        .join('<td style="width:8px;"></td>');

    return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#eef1f6;font-family:Urbanist,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="496" cellspacing="0" cellpadding="0" style="max-width:496px;width:100%;background:#ffffff;border-radius:24px;padding:48px;box-shadow:0 4px 12px rgba(13,36,87,0.12);">
          <tr>
            <td>
              <p style="margin:0 0 6px;font-size:11px;font-weight:600;letter-spacing:0.66px;text-transform:uppercase;color:#3a76d6;">Step 2 of 2</p>
              <p style="margin:0 0 6px;font-size:28px;font-weight:600;line-height:1.2;color:#151515;">Reset your password</p>
              <p style="margin:0 0 24px;font-size:13px;line-height:1.45;color:#80858e;">Use the code below to reset your password. It expires in 10 minutes.</p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">
                <tr>${digits}</tr>
              </table>
              <p style="margin:0;font-size:12px;line-height:1.35;color:#80858e;">If you did not request this, you can safely ignore this email.</p>
            </td>
          </tr>
        </table>
        <p style="margin:24px 0 0;font-size:12px;color:#80858e;">German University in Cairo</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export interface MailOptions {
    to: string;
    subject: string;
    text: string;
    html?: string;
}

export async function sendMail({ to, subject, text, html }: MailOptions): Promise<void> {
    const recipient = redirectToTestInbox(to);

    if (env.NODE_ENV !== "production") {
        const redirected = recipient === to ? "" : ` (redirected to ${recipient})`;
        console.log(`[DEV EMAIL] To: ${to}${redirected} | Subject: ${subject}\n${text}`);
    }

    if (!transporter) {
        if (env.NODE_ENV !== "production") return;
        throw new Error("SMTP is not configured — set SMTP_HOST/PORT/USER/PASS/FROM in .env");
    }

    await transporter.sendMail({ from: env.SMTP_FROM, to: recipient, subject, text, html });
}

export async function sendOtpEmail(to: string, otp: string): Promise<void> {
    await sendMail({
        to,
        subject: "Your password reset code",
        text: `Your one-time password (OTP) is ${otp}. It expires in 10 minutes. If you did not request this, you can ignore this email.`,
        html: otpEmailHtml(otp),
    });
}

function escapeHtml(value: string): string {
    return value
        .replaceAll("&", "&amp;")
        .replaceAll("<", "&lt;")
        .replaceAll(">", "&gt;");
}

function advisingDeadlineReminderEmailHtml(
    fullName: string,
    intro: string,
    students: readonly string[],
    more: number,
): string {
    const items = students
        .map((line) => `<li style="margin:0 0 6px;">${escapeHtml(line)}</li>`)
        .join("");
    const moreLine =
        more > 0
            ? `<p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#555;">and ${more} more. Open the portal to see the full list.</p>`
            : "";

    return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#eef1f6;font-family:Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="496" cellspacing="0" cellpadding="0" style="max-width:496px;width:100%;background:#ffffff;border-radius:24px;padding:48px;">
          <tr>
            <td>
              <p style="margin:0 0 6px;font-size:11px;font-weight:600;letter-spacing:0.66px;text-transform:uppercase;color:#d6563a;">Reminder</p>
              <p style="margin:0 0 6px;font-size:28px;font-weight:600;line-height:1.2;color:#151515;">The advising deadline is approaching</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#555;">Dear ${escapeHtml(fullName)},</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#555;">${escapeHtml(intro)}</p>
              <ul style="margin:0 0 16px;padding-left:20px;font-size:14px;line-height:1.5;color:#555;">${items}</ul>
              ${moreLine}
            </td>
          </tr>
        </table>
        <p style="margin:24px 0 0;font-size:12px;color:#80858e;">German University in Cairo</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/** Req 121: the email half of the advising deadline reminder. */
export async function sendAdvisingDeadlineReminderEmail(input: {
    to: string;
    fullName: string;
    intro: string;
    students: readonly string[];
    more: number;
}): Promise<void> {
    const list = input.students.map((line) => `- ${line}`).join("\n");
    const moreText = input.more > 0 ? `\n...and ${input.more} more.` : "";

    await sendMail({
        to: input.to,
        subject: "Reminder: the advising deadline is approaching",
        text: `Dear ${input.fullName},\n\n${input.intro}\n\n${list}${moreText}`,
        html: advisingDeadlineReminderEmailHtml(
            input.fullName,
            input.intro,
            input.students,
            input.more,
        ),
    });
}

/** Req 118: the warning after a second consecutive semester on probation. */
export async function sendProbationWarningEmail(input: {
    to: string;
    fullName: string;
}): Promise<void> {
    const message =
        "You have remained on academic probation for two consecutive semesters. " +
        "If you do not leave probation in the following semester, you may be exposed to termination from the university.";

    await sendMail({
        to: input.to,
        subject: "Academic warning: two consecutive semesters on probation",
        text: `Dear ${input.fullName},\n\n${message}\n\nPlease contact your academic advisor.`,
        html: `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#eef1f6;font-family:Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="496" cellspacing="0" cellpadding="0" style="max-width:496px;width:100%;background:#ffffff;border-radius:24px;padding:48px;">
          <tr>
            <td>
              <p style="margin:0 0 6px;font-size:11px;font-weight:600;letter-spacing:0.66px;text-transform:uppercase;color:#d6563a;">Academic warning</p>
              <p style="margin:0 0 16px;font-size:28px;font-weight:600;line-height:1.2;color:#151515;">Two semesters on probation</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#555;">Dear ${escapeHtml(input.fullName)},</p>
              <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#555;">${escapeHtml(message)}</p>
              <p style="margin:0;font-size:14px;line-height:1.5;color:#555;">Please contact your academic advisor.</p>
            </td>
          </tr>
        </table>
        <p style="margin:24px 0 0;font-size:12px;color:#80858e;">German University in Cairo</p>
      </td>
    </tr>
  </table>
</body>
</html>`,
    });
}

function advisorStatusEmailHtml(
    fullName: string,
    added: boolean,
): string {
    const title = added
        ? "You were added to the advising system, your initial password is Password123!, please change it"
        : "You were removed from the advising system";

    const message = added
        ? "A Coordinator has added you as an advisor in the University Schedule Management System. You can now view and support advising students."
        : "A Coordinator has removed you from the advising system. Your previous actions remain in the schedule activity history.";

    return `<!DOCTYPE html>
<html>
<body style="margin:0;padding:0;background:#eef1f6;font-family:Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:40px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="496" cellspacing="0" cellpadding="0" style="max-width:496px;width:100%;background:#ffffff;border-radius:24px;padding:48px;">
          <tr>
            <td>
              <p style="margin:0 0 6px;font-size:28px;font-weight:600;line-height:1.2;color:#151515;">${title}</p>
              <p style="margin:0 0 24px;font-size:14px;line-height:1.5;color:#555;">Dear ${escapeHtml(fullName)},</p>
              <p style="margin:0;font-size:14px;line-height:1.5;color:#555;">${message}</p>
            </td>
          </tr>
        </table>
        <p style="margin:24px 0 0;font-size:12px;color:#80858e;">German University in Cairo</p>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export async function sendAdvisorStatusEmail(
    to: string,
    fullName: string,
    status: "added" | "removed",
): Promise<void> {
    const added = status === "added";

    const subject = added
        ? "You have been added to the advising system"
        : "You have been removed from the advising system";

    const text = added
        ? `Dear ${fullName}, a Coordinator has added you to the advising system.`
        : `Dear ${fullName}, a Coordinator has removed you from the advising system.`;

    if (!transporter) {
        if (env.NODE_ENV !== "production") {
            console.log(`[DEV EMAIL] Advisor ${status} email for ${to}`);
            return;
        }

        throw new Error(
            "SMTP is not configured - set SMTP_HOST/PORT/USER/PASS/FROM in .env",
        );
    }

    await transporter.sendMail({
        from: env.SMTP_FROM,
        to: redirectToTestInbox(to),
        subject,
        text,
        html: advisorStatusEmailHtml(fullName, added),
    });
}
