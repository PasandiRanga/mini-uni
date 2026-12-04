export const dynamic = "force-dynamic";
import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/auth";
import { DEFAULT_COUNTRY, initialsFromFullName } from "@/lib/profileOptions";
import { isProfileComplete, notifyAdminsOfSubmission } from "@/lib/adminAlerts";

// Every editable profile string field, grouped by the section that owns it.
const EDITABLE_FIELDS = [
  // personal
  "fullName", "nameWithInitials", "contactNumber", "contactNumber2", "address", "country", "postalCode",
  // identity
  "idType",
  // academic / professional
  "employmentStatus", "universityName", "universityCountry", "stream", "examYear", "workingStatus", "profession", "employer", "otherBackground",
  // bank details
  "bankAccountName", "bankAccountNumber", "bankName", "bankBranch",
] as const;

/** Fields an admin checked against the ID; a verified teacher can't change them alone. */
const VERIFIED_IDENTITY_FIELDS = ["fullName", "nameWithInitials", "idType"] as const;

// GET : current teacher's full profile (+ account email)
export async function GET(request: Request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.sub },
      include: { teacherProfile: { include: { verificationDocs: true } } },
    });

    if (!user || !user.teacherProfile) {
      return NextResponse.json({ error: "Teacher profile not found" }, { status: 404 });
    }

    const p = user.teacherProfile as Record<string, unknown>;
    const out: Record<string, unknown> = { email: user.email };
    for (const field of EDITABLE_FIELDS) {
      out[field] = (p[field] as string) ?? "";
    }
    // Public-facing profile fields (shown to students, not matched against the ID).
    out.bio = (p.bio as string) ?? "";
    out.subjects = user.teacherProfile.subjects ?? [];
    out.experience = user.teacherProfile.experience ?? null;

    // Fill blanks from what the teacher already gave us at sign-up, so they
    // only confirm instead of retyping. Nothing is saved until they submit.
    const prefilled: string[] = [];
    const prefill = (field: string, value: string | null | undefined) => {
      if (!out[field] && value) {
        out[field] = value;
        prefilled.push(field);
      }
    };
    prefill("fullName", `${user.firstName ?? ""} ${user.lastName ?? ""}`.trim());
    prefill("nameWithInitials", initialsFromFullName(String(out.fullName ?? "")));
    prefill("contactNumber", user.phone);
    prefill("country", DEFAULT_COUNTRY);
    out.prefilled = prefilled.join(",");
    out.verificationStatus = user.teacherProfile.verificationStatus;

    // Which identity scans are already on file (for the upload UI)
    out.idFrontUploaded = user.teacherProfile.verificationDocs.some((d) => d.documentType === "ID_FRONT") ? "yes" : "";
    out.idBackUploaded = user.teacherProfile.verificationDocs.some((d) => d.documentType === "ID_BACK") ? "yes" : "";

    return NextResponse.json(out);
  } catch (error) {
    console.error("Error fetching teacher profile:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

// PUT : save any subset of profile fields (used by every profile section).
// Field-level requiredness is enforced client-side; overall completeness is
// reported by /api/teachers/profile-completion.
export async function PUT(request: Request) {
  try {
    const session = await getSessionFromRequest(request);
    if (!session || !session.sub) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json();

    const data: Record<string, unknown> = {};
    for (const field of EDITABLE_FIELDS) {
      if (typeof body[field] === "string") data[field] = body[field].trim();
    }

    // Public profile fields : a short bio, the subjects taught, and years of
    // experience. These are shown to students; editable even once approved.
    if (typeof body.bio === "string") data.bio = body.bio.trim().slice(0, 1000) || null;
    if (Array.isArray(body.subjects)) {
      data.subjects = [
        ...new Set(
          body.subjects
            .filter((s: unknown): s is string => typeof s === "string")
            .map((s: string) => s.trim())
            .filter(Boolean)
        ),
      ].slice(0, 20);
    }
    if (body.experience === null || body.experience === "") {
      data.experience = null;
    } else if (body.experience !== undefined) {
      const n = Number(body.experience);
      if (Number.isInteger(n) && n >= 0 && n <= 60) data.experience = n;
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({ error: "No valid fields to update" }, { status: 400 });
    }

    const profile = await prisma.teacherProfile.findUnique({ where: { userId: session.sub } });
    if (!profile) {
      return NextResponse.json({ error: "Teacher profile not found" }, { status: 404 });
    }

    // Once approved, the name and ID were matched against the documents: a
    // change would bypass that review, so it goes through support instead.
    if (profile.verificationStatus === "APPROVED" || profile.verificationStatus === "SUSPENDED") {
      const changed = VERIFIED_IDENTITY_FIELDS.filter(
        (f) => f in data && data[f] !== ((profile as Record<string, unknown>)[f] ?? "")
      );
      if (changed.length > 0) {
        return NextResponse.json(
          { error: "Your name and ID are verified. Contact support to change them.", code: "IDENTITY_LOCKED" },
          { status: 403 }
        );
      }
    }

    // Remember whether it was complete, to spot the save that makes it ready for review.
    const wasComplete = profile.verificationStatus === "PENDING" ? await isProfileComplete(session.sub) : null;

    await prisma.teacherProfile.update({ where: { userId: session.sub }, data });

    // An ID type without a back side (e.g. passport) makes an old back scan stale.
    if (data.idType && data.idType !== "NIC" && data.idType !== "LICENSE") {
      await prisma.verificationDocument.deleteMany({ where: { teacherId: profile.id, documentType: "ID_BACK" } });
    }

    if (wasComplete === false && (await isProfileComplete(session.sub))) {
      await notifyAdminsOfSubmission({ teacherUserId: session.sub, resubmitted: false, origin: new URL(request.url).origin });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error saving teacher profile:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
