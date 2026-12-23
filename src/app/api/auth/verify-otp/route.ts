export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";
import { hit, reset } from "@/lib/rateLimit";

/** Wrong guesses allowed on one code before it's thrown away. */
const MAX_WRONG_CODES = 5;

export async function POST(request: Request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { code } = await request.json();
    if (!code || typeof code !== "string") {
      return NextResponse.json({ error: "Code is required" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.sub },
      select: { id: true, emailVerified: true, emailOtp: true, emailOtpExpiry: true },
    });

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }
    if (user.emailVerified) {
      return NextResponse.json({ verified: true });
    }
    // A pending password-reset link isn't a verification code.
    if (!user.emailOtp || !user.emailOtpExpiry || user.emailOtp.startsWith("reset:")) {
      return NextResponse.json({ error: "No code requested. Please request a new one." }, { status: 400 });
    }
    if (user.emailOtpExpiry < new Date()) {
      return NextResponse.json({ error: "Code expired. Please request a new one." }, { status: 400 });
    }

    const matches = await bcrypt.compare(code.trim(), user.emailOtp);
    if (!matches) {
      // After a few wrong guesses the code is wiped in the database, so it can't
      // be brute-forced (only 1,000,000 possibilities) : a new one must be sent.
      const key = `otp:${user.id}`;
      if (hit(key, 10 * 60 * 1000) >= MAX_WRONG_CODES) {
        reset(key);
        await prisma.user.update({ where: { id: user.id }, data: { emailOtp: null, emailOtpExpiry: null } });
        return NextResponse.json({ error: "Too many wrong codes. Please request a new one.", code: "TOO_MANY_ATTEMPTS" }, { status: 429 });
      }
      return NextResponse.json({ error: "Incorrect code" }, { status: 400 });
    }
    reset(`otp:${user.id}`);

    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: true, emailOtp: null, emailOtpExpiry: null },
    });

    return NextResponse.json({ verified: true });
  } catch (error) {
    console.error("verify-otp error:", error);
    return NextResponse.json({ error: "Failed to verify code" }, { status: 500 });
  }
}
