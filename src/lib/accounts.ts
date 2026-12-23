import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import prisma from "./prisma";
import { forgetPasswordChange } from "./auth";
import { cancelBooking, OPEN_BOOKING_STATUSES } from "./bookings";
import { createNotification } from "./notifications";
import { deleteImage } from "./blob";
import { formatMoney } from "./currency";

/**
 * What's still open on an account. A class, dispute, withdrawal or top-up in
 * flight, or money in the wallet, has to be settled before the account can be
 * deleted (or its currency changed).
 */
export async function accountBlockers(userId: string): Promise<string[]> {
  const [wallet, openBookings, openDisputes, pendingWithdrawals, pendingTopUps] = await Promise.all([
    prisma.wallet.findUnique({ where: { userId }, select: { releasedBalance: true, pendingBalance: true } }),
    prisma.booking.count({
      where: {
        OR: [{ studentId: userId }, { teacherId: userId }],
        status: { notIn: ["CANCELLED"] },
        NOT: { status: "COMPLETED", settlementOutcome: { not: null } },
      },
    }),
    prisma.dispute.count({ where: { status: "OPEN", booking: { OR: [{ studentId: userId }, { teacherId: userId }] } } }),
    prisma.withdrawal.count({ where: { wallet: { userId }, status: { in: ["PENDING", "PROCESSING"] } } }),
    prisma.walletTransaction.count({ where: { wallet: { userId }, type: "TOP_UP", status: "PENDING" } }),
  ]);
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { currency: true, role: true } });
  const blockers: string[] = [];
  const released = new Prisma.Decimal(wallet?.releasedBalance ?? 0);
  const pending = new Prisma.Decimal(wallet?.pendingBalance ?? 0);
  if (openBookings) {
    blockers.push(
      openBookings === 1
        ? "You have a class that isn't finished or settled yet. Cancel it or wait until it settles."
        : `You have ${openBookings} classes that aren't finished or settled yet. Cancel them or wait until they settle.`
    );
  }
  if (openDisputes) blockers.push("A reported class is still being reviewed.");
  if (pendingWithdrawals) blockers.push("A withdrawal is still being processed.");
  if (pendingTopUps) blockers.push("A wallet top-up is still waiting for approval.");
  if (!pending.isZero()) blockers.push(`${formatMoney(pending.toNumber(), user?.currency)} of earnings is still on hold.`);
  if (released.gt(0)) {
    const amount = formatMoney(released.toNumber(), user?.currency);
    blockers.push(
      user?.role === "TEACHER"
        ? `Your wallet still holds ${amount}. Withdraw it first.`
        : `Your wallet still holds ${amount}. Use it for a class, or contact support about a refund, first.`
    );
  }
  if (released.lt(0)) blockers.push(`Your wallet owes ${formatMoney(released.abs().toNumber(), user?.currency)}. Contact support to settle it first.`);
  return blockers;
}

export class AccountError extends Error {
  constructor(public code: string, public detail?: string[]) {
    super(code);
  }
}

/**
 * Deletes an account at the user's request: personal data is wiped and the
 * user can't sign in again. Class, payment and review records stay (with the
 * name replaced) because the other side and the accounts still need them.
 * Confirms with the password, or with the text "DELETE" for Google-only accounts.
 */
export async function deleteOwnAccount(userId: string, confirm: { password?: unknown; confirmText?: unknown }) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, password: true, deletedAt: true, teacherProfile: { select: { id: true, verificationDocs: { select: { documentUrl: true } } } } },
  });
  if (!user || user.deletedAt) throw new AccountError("NOT_FOUND");
  if (user.role === "ADMIN") throw new AccountError("ADMIN");

  if (user.password) {
    const ok = typeof confirm.password === "string" && (await bcrypt.compare(confirm.password, user.password));
    if (!ok) throw new AccountError("WRONG_PASSWORD");
  } else if (confirm.confirmText !== "DELETE") {
    throw new AccountError("CONFIRM_TEXT");
  }

  const blockers = await accountBlockers(userId);
  if (blockers.length) throw new AccountError("BLOCKED", blockers);

  const now = new Date();
  const docUrls = user.teacherProfile?.verificationDocs.map((d) => d.documentUrl) ?? [];

  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: userId },
      data: {
        email: `deleted-${userId}@deleted.miniuni.invalid`,
        firstName: "Deleted",
        lastName: "user",
        phone: null,
        password: null,
        emailOtp: null,
        emailOtpExpiry: null,
        emailVerified: false,
        notifyEmail: false,
        notifyInApp: false,
        isActive: false,
        deletedAt: now,
        passwordChangedAt: now,
      },
    });
    await tx.googleAccount.deleteMany({ where: { userId } });
    await tx.notification.deleteMany({ where: { userId } });
    await tx.postLike.deleteMany({ where: { userId } });
    await tx.post.updateMany({ where: { userId }, data: { isActive: false } });
    await tx.studentProfile.updateMany({ where: { userId }, data: { grade: null, interests: [] } });
    if (user.teacherProfile) {
      await tx.verificationDocument.deleteMany({ where: { teacherId: user.teacherProfile.id } });
      await tx.teacherProfile.update({
        where: { id: user.teacherProfile.id },
        data: {
          bio: null, subjects: [], hourlyRate: null, experience: null,
          fullName: null, nameWithInitials: null, contactNumber: null, contactNumber2: null,
          address: null, country: null, postalCode: null, idType: null,
          employmentStatus: null, universityName: null, universityCountry: null, stream: null, examYear: null,
          workingStatus: null, profession: null, employer: null, otherBackground: null,
          bankAccountName: null, bankAccountNumber: null, bankName: null, bankBranch: null,
          defaultClassLink: null,
          verificationStatus: "SUSPENDED",
          suspensionReason: "Account deleted",
        },
      });
    }
  });
  forgetPasswordChange(userId);

  // Uploaded ID scans and certificates: remove the files too (best-effort).
  for (const url of docUrls) await deleteImage(url).catch(() => {});
  return { deleted: true };
}

/** Admin: suspends a student. They're signed out, and their upcoming classes are cancelled and refunded. */
export async function suspendStudent(studentId: string, reason: string) {
  const user = await prisma.user.findUnique({ where: { id: studentId }, select: { role: true, isActive: true, deletedAt: true } });
  if (!user || user.role !== "STUDENT" || user.deletedAt) throw new AccountError("NOT_FOUND");
  if (!user.isActive) throw new AccountError("ALREADY_SUSPENDED");

  await prisma.user.update({ where: { id: studentId }, data: { isActive: false, suspensionReason: reason } });
  forgetPasswordChange(studentId);

  let cancelled = 0;
  let notCancelled = 0;
  const upcoming = await prisma.booking.findMany({
    where: { studentId, status: { in: [...OPEN_BOOKING_STATUSES] }, timeSlot: { startTime: { gt: new Date() } } },
    select: { id: true, teacherId: true, inquiry: { select: { post: { select: { title: true, subject: true } } } } },
  });
  for (const b of upcoming) {
    try {
      // No canceller: no fee, the student is refunded in full.
      await cancelBooking(b.id, "The student's account was suspended");
      cancelled++;
      await createNotification({
        userId: b.teacherId,
        type: "BOOKING_CANCELLED",
        title: "Class cancelled",
        message: `"${b.inquiry?.post?.title || b.inquiry?.post?.subject || "A class"}" was cancelled because the student's account was suspended. The time is free again.`,
        metadata: { bookingId: b.id },
      }).catch(() => {});
    } catch (err) {
      notCancelled++;
      console.error(`Couldn't cancel booking ${b.id} while suspending a student:`, err);
    }
  }
  return { cancelled, notCancelled };
}

/** Admin: lets a suspended student sign in again. */
export async function reinstateStudent(studentId: string) {
  const user = await prisma.user.findUnique({ where: { id: studentId }, select: { role: true, isActive: true, deletedAt: true } });
  if (!user || user.role !== "STUDENT" || user.deletedAt) throw new AccountError("NOT_FOUND");
  if (user.isActive) throw new AccountError("NOT_SUSPENDED");
  await prisma.user.update({ where: { id: studentId }, data: { isActive: true, suspensionReason: null } });
  forgetPasswordChange(studentId);
  return { ok: true };
}
