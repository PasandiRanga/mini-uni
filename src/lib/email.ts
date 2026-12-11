import nodemailer from "nodemailer";

/**
 * Email delivery helper.
 *
 * In production, set these env vars (any SMTP provider : Gmail, Resend, SendGrid,
 * Mailgun, etc. all expose SMTP):
 *   SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
 *
 * If SMTP is not configured, we fall back to logging the message to the server
 * console so the full verification flow remains testable in local development.
 */

const isSmtpConfigured = () =>
  Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);

let transporter: ReturnType<typeof nodemailer.createTransport> | null = null;

const getTransporter = () => {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: Number(process.env.SMTP_PORT) === 465, // true for 465, false for 587/STARTTLS
    auth: {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS,
    },
  });
  return transporter;
};

interface SendEmailArgs {
  to: string;
  subject: string;
  html: string;
  text: string;
}

/**
 * Sends an email. Returns `true` if it was actually dispatched via SMTP,
 * `false` if it was only logged (dev fallback) : callers can use this to
 * surface the code in the response during local development.
 */
export async function sendEmail({ to, subject, html, text }: SendEmailArgs): Promise<boolean> {
  if (!isSmtpConfigured()) {
    // Dev fallback : no SMTP creds present.
    console.log("\n📧 [email:dev-fallback] SMTP not configured : logging instead of sending");
    console.log(`   To:      ${to}`);
    console.log(`   Subject: ${subject}`);
    console.log(`   Body:    ${text}\n`);
    return false;
  }

  const from = process.env.SMTP_FROM || `MiniUni <${process.env.SMTP_USER}>`;
  await getTransporter().sendMail({ from, to, subject, html, text });
  return true;
}

/** Escapes text from users (names, messages, reasons) before it goes into email HTML. */
export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** Tells a student that a teacher responded to their "looking for a teacher" request. */
export function buildRequestResponseEmail(opts: {
  studentFirstName?: string;
  teacherName: string;
  requestTitle: string;
  message: string;
  link: string;
}) {
  const greeting = opts.studentFirstName ? `Hi ${opts.studentFirstName},` : "Hi there,";
  const subject = `${opts.teacherName} responded to your request on MiniUni`;
  return {
    subject,
    text: `${greeting}\n\n${opts.teacherName} responded to "${opts.requestTitle}":\n\n"${opts.message}"\n\nSee their classes and reply: ${opts.link}`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
        <h1 style="font-size: 20px; margin: 0 0 16px;">A teacher responded to your request</h1>
        <p style="color: #55555f; line-height: 1.6; margin: 0 0 16px;">${escapeHtml(greeting)} <strong>${escapeHtml(opts.teacherName)}</strong> responded to &ldquo;${escapeHtml(opts.requestTitle)}&rdquo;:</p>
        <div style="background: #f3effc; border-radius: 12px; padding: 16px; margin-bottom: 24px; color: #2a2340; white-space: pre-wrap;">${escapeHtml(opts.message)}</div>
        <a href="${escapeHtml(opts.link)}" style="display: inline-block; background: #6d3fd6; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 999px; font-weight: 600;">View and reply</a>
      </div>
    `,
  };
}

/** Tells an admin a teacher's profile is ready for review. */
export function buildTeacherSubmittedEmail(opts: { teacherName: string; resubmitted: boolean; link: string }) {
  const what = opts.resubmitted ? "resubmitted their profile after changes" : "completed their profile";
  return {
    subject: `${opts.teacherName} is ready for review`,
    text: `${opts.teacherName} ${what} and is waiting for approval.\n\nReview it: ${opts.link}`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
        <h1 style="font-size: 20px; margin: 0 0 16px;">A teacher is waiting for review</h1>
        <p style="color: #55555f; line-height: 1.6; margin: 0 0 24px;"><strong>${escapeHtml(opts.teacherName)}</strong> ${what}.</p>
        <a href="${escapeHtml(opts.link)}" style="display: inline-block; background: #6d3fd6; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 999px; font-weight: 600;">Open the review queue</a>
      </div>
    `,
  };
}

/** Tells a teacher they were suspended (with the reason) or reinstated. */
export function buildSuspensionEmail(kind: "SUSPENDED" | "REINSTATED", firstName?: string, reason?: string, cancelledCount = 0) {
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";
  if (kind === "REINSTATED") {
    return {
      subject: "Your MiniUni teaching account is active again",
      text: `${greeting}\n\nYour teacher account has been reinstated. Your classes are visible again and students can book you.`,
      html: `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
          <h1 style="font-size: 20px; margin: 0 0 16px;">You're back</h1>
          <p style="color: #55555f; line-height: 1.6; margin: 0;">${escapeHtml(greeting)} your teacher account has been <strong>reinstated</strong>. Your classes are visible again and students can book you.</p>
        </div>
      `,
    };
  }
  const cancelledLine = cancelledCount > 0 ? ` ${cancelledCount} upcoming class${cancelledCount === 1 ? " was" : "es were"} cancelled and the students refunded.` : "";
  return {
    subject: "Your MiniUni teaching account has been suspended",
    text: `${greeting}\n\nYour teacher account has been suspended.${reason ? ` Reason: ${reason}` : ""}${cancelledLine}\n\nYour classes are hidden and you can't take new bookings. Money you've already earned can still be withdrawn. Reply to this email to contact support.`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
        <h1 style="font-size: 20px; margin: 0 0 16px;">Your teaching account is suspended</h1>
        ${reason ? `<div style="background: #fbeaea; border-radius: 12px; padding: 16px; margin-bottom: 20px; color: #7a2020;"><strong>Reason:</strong> ${escapeHtml(reason)}</div>` : ""}
        <p style="color: #55555f; line-height: 1.6; margin: 0 0 12px;">${escapeHtml(greeting)} your classes are hidden and you can't take new bookings.${escapeHtml(cancelledLine)}</p>
        <p style="color: #55555f; line-height: 1.6; margin: 0;">Money you've already earned can still be withdrawn. Reply to this email to contact support.</p>
      </div>
    `,
  };
}

/** The "reset your password" link email. */
export function buildPasswordResetEmail(link: string, firstName?: string) {
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";
  return {
    subject: "Reset your MiniUni password",
    text: `${greeting}\n\nWe got a request to reset your password. Open this link within 30 minutes to choose a new one:\n\n${link}\n\nIf you didn't ask for this, ignore this email. Your password won't change.`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
        <h1 style="font-size: 20px; margin: 0 0 16px;">Reset your password</h1>
        <p style="color: #55555f; line-height: 1.6; margin: 0 0 24px;">${escapeHtml(greeting)} we got a request to reset your password. The link works for 30 minutes.</p>
        <a href="${escapeHtml(link)}" style="display: inline-block; background: #6d3fd6; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 999px; font-weight: 600;">Choose a new password</a>
        <p style="color: #8a8a94; font-size: 13px; line-height: 1.6; margin: 24px 0 0;">If you didn't ask for this, ignore this email. Your password won't change.</p>
      </div>
    `,
  };
}

/** Confirms a password change, so an owner who didn't do it notices. */
export function buildPasswordChangedEmail(firstName?: string) {
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";
  return {
    subject: "Your MiniUni password was changed",
    text: `${greeting}\n\nYour password was just changed. If this wasn't you, reset it again straight away and reply to this email.`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
        <h1 style="font-size: 20px; margin: 0 0 16px;">Your password was changed</h1>
        <p style="color: #55555f; line-height: 1.6; margin: 0;">${escapeHtml(greeting)} your password was just changed. If this wasn't you, reset it again straight away and reply to this email.</p>
      </div>
    `,
  };
}

/** Builds the teacher verification-decision email (approved or rejected). */
export function buildVerificationStatusEmail(
  status: "APPROVED" | "REJECTED",
  firstName?: string,
  reason?: string
) {
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";

  if (status === "APPROVED") {
    return {
      subject: "You're verified on MiniUni 🎉",
      text: `${greeting}\n\nGreat news : your teacher profile has been approved. You can now post classes and start getting booked.\n\nHead to your dashboard to create your first class.`,
      html: `
        <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
          <h1 style="font-size: 20px; margin: 0 0 16px;">You're verified 🎉</h1>
          <p style="color: #55555f; line-height: 1.6; margin: 0 0 16px;">${greeting} great news : your teacher profile has been <strong>approved</strong>.</p>
          <p style="color: #55555f; line-height: 1.6; margin: 0 0 24px;">You can now post classes and start getting booked. Head to your dashboard to create your first class.</p>
        </div>
      `,
    };
  }

  const reasonLine = reason ? ` Reason: ${reason}` : "";
  return {
    subject: "Your MiniUni verification needs attention",
    text: `${greeting}\n\nYour teacher profile wasn't approved yet.${reasonLine}\n\nPlease review your details and documents, then resubmit from your dashboard.`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
        <h1 style="font-size: 20px; margin: 0 0 16px;">Verification needs attention</h1>
        <p style="color: #55555f; line-height: 1.6; margin: 0 0 16px;">${greeting} your teacher profile wasn't approved yet.</p>
        ${reason ? `<div style="background: #fbeaea; border-radius: 12px; padding: 16px; margin-bottom: 20px; color: #7a2020;"><strong>Reason:</strong> ${escapeHtml(reason)}</div>` : ""}
        <p style="color: #55555f; line-height: 1.6; margin: 0;">Please review your details and documents, then resubmit from your dashboard.</p>
      </div>
    `,
  };
}

/** Builds the OTP verification email content. */
export function buildOtpEmail(code: string, firstName?: string) {
  const greeting = firstName ? `Hi ${firstName},` : "Hi there,";
  return {
    subject: "Your MiniUni verification code",
    text: `${greeting}\n\nYour MiniUni email verification code is: ${code}\n\nIt expires in 10 minutes. If you didn't request this, you can ignore this email.`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
        <h1 style="font-size: 20px; margin: 0 0 16px;">Verify your email</h1>
        <p style="color: #55555f; line-height: 1.6; margin: 0 0 24px;">${greeting} use the code below to verify your MiniUni account.</p>
        <div style="background: #f5f1e8; border-radius: 12px; padding: 20px; text-align: center; margin-bottom: 24px;">
          <span style="font-size: 34px; font-weight: 700; letter-spacing: 8px; color: #2a2563;">${code}</span>
        </div>
        <p style="color: #8a8a93; font-size: 13px; line-height: 1.6; margin: 0;">This code expires in 10 minutes. If you didn't request it, you can safely ignore this email.</p>
      </div>
    `,
  };
}

/** A short notice with one button, used for dispute updates. */
export function buildNoticeEmail(opts: { subject: string; heading: string; body: string; link: string; cta: string }) {
  return {
    subject: opts.subject,
    text: `${opts.body}\n\n${opts.cta}: ${opts.link}`,
    html: `
      <div style="font-family: 'Segoe UI', Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px; color: #1a1a24;">
        <h1 style="font-size: 20px; margin: 0 0 16px;">${escapeHtml(opts.heading)}</h1>
        <p style="color: #55555f; line-height: 1.6; margin: 0 0 24px; white-space: pre-line;">${escapeHtml(opts.body)}</p>
        <a href="${escapeHtml(opts.link)}" style="display: inline-block; background: #6d3fd6; color: #fff; text-decoration: none; padding: 12px 20px; border-radius: 999px; font-weight: 600;">${escapeHtml(opts.cta)}</a>
      </div>
    `,
  };
}
