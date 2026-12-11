import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { bookableClassTypes, feeFor, groupCapacity, seatErrorMessage } from "@/lib/seats";

describe("bookableClassTypes", () => {
  it("offers only INDIVIDUAL and GROUP, never MASS", () => {
    expect(bookableClassTypes({ classTypes: ["INDIVIDUAL", "GROUP", "MASS"] })).toEqual(["INDIVIDUAL", "GROUP"]);
  });

  it("falls back to INDIVIDUAL when the post lists nothing bookable", () => {
    expect(bookableClassTypes({ classTypes: [] })).toEqual(["INDIVIDUAL"]);
    expect(bookableClassTypes({ classTypes: ["MASS"] })).toEqual(["INDIVIDUAL"]);
  });
});

describe("feeFor", () => {
  const post = { fee: new Prisma.Decimal(2000), groupFee: new Prisma.Decimal(800) };

  it("charges the one-to-one fee for INDIVIDUAL", () => {
    expect(feeFor(post, "INDIVIDUAL").toNumber()).toBe(2000);
  });

  it("charges the per-student group fee for GROUP", () => {
    expect(feeFor(post, "GROUP").toNumber()).toBe(800);
  });

  it("uses the normal fee for GROUP when no group fee is set", () => {
    expect(feeFor({ fee: new Prisma.Decimal(1500), groupFee: null }, "GROUP").toNumber()).toBe(1500);
  });

  it("is 0 when the post has no fee", () => {
    expect(feeFor({ fee: null, groupFee: null }, "INDIVIDUAL").toNumber()).toBe(0);
  });
});

describe("groupCapacity", () => {
  it("uses the post's maxStudents", () => {
    expect(groupCapacity({ maxStudents: 6 })).toBe(6);
  });

  it("is at least 2, so a group always has room for more than one", () => {
    expect(groupCapacity({ maxStudents: null })).toBe(2);
    expect(groupCapacity({ maxStudents: 1 })).toBe(2);
  });
});

describe("seatErrorMessage", () => {
  it("explains each seat error", () => {
    expect(seatErrorMessage("SLOT_FULL")).toBe("That group class is full");
    expect(seatErrorMessage("ALREADY_BOOKED")).toBe("You've already booked this time slot");
  });

  it("has a generic message for unknown codes", () => {
    expect(seatErrorMessage("SOMETHING_ELSE")).toBe("That time slot is no longer available");
  });
});