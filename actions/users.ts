"use server";

import crypto from "node:crypto";
import { revalidatePath } from "next/cache";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireOwnerSession } from "@/lib/auth-session";
import { normalizeRole, type TeamUserDTO, type UserRole } from "@/lib/roles";
import type { ActionResult } from "@/lib/types";

const createUserSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120, "Name is too long"),
  email: z.string().trim().toLowerCase().email("Valid email is required"),
  password: z.string().min(8, "Password must be at least 8 characters").max(128),
  role: z.enum(["OWNER", "EDITOR", "VIEWER"]),
});

const updateRoleSchema = z.object({
  userId: z.string().trim().min(1, "User ID is required"),
  role: z.enum(["OWNER", "EDITOR", "VIEWER"]),
});

const deleteUserSchema = z.object({
  userId: z.string().trim().min(1, "User ID is required"),
});

const transferOwnershipSchema = z.object({
  targetUserId: z.string().trim().min(1, "Target user ID is required"),
  previousOwnerRole: z.enum(["EDITOR", "VIEWER"]).default("EDITOR"),
});

function serializeUser(u: {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}): TeamUserDTO {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    role: normalizeRole(u.role),
    createdAt: u.createdAt.toISOString(),
  };
}

function handleOwnerActionError(error: unknown, fallback: string): ActionResult<never> {
  if (error instanceof Error) {
    if (error.message === "UNAUTHORIZED") {
      return { ok: false, error: "Please sign in to continue." };
    }
    if (error.message === "FORBIDDEN_OWNER") {
      return { ok: false, error: "Only Owners can manage team members." };
    }
  }
  return { ok: false, error: fallback };
}

export async function getTeamUsers(): Promise<TeamUserDTO[]> {
  await requireOwnerSession();

  const users = await prisma.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      createdAt: true,
    },
    orderBy: [{ role: "asc" }, { createdAt: "asc" }],
  });

  return users.map(serializeUser);
}

export async function createTeamUser(input: {
  name: string;
  email: string;
  password: string;
  role: UserRole;
}): Promise<ActionResult<TeamUserDTO>> {
  try {
    await requireOwnerSession();

    const parsed = createUserSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid user details.",
        code: "VALIDATION",
      };
    }

    const { name, email, password, role } = parsed.data;

    const existing = await prisma.user.findUnique({
      where: { email },
      select: { id: true },
    });
    if (existing) {
      return {
        ok: false,
        error: "A user with this email already exists.",
        code: "DUPLICATE",
      };
    }

    const hashedPassword = await hashPassword(password);
    const userId = crypto.randomUUID();
    const accountId = crypto.randomUUID();

    const created = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          id: userId,
          name,
          email,
          role,
          emailVerified: true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          createdAt: true,
        },
      });

      await tx.account.create({
        data: {
          id: accountId,
          accountId: userId,
          providerId: "credential",
          userId,
          password: hashedPassword,
        },
      });

      return user;
    });

    revalidatePath("/team");
    return { ok: true, data: serializeUser(created) };
  } catch (error) {
    console.error("createTeamUser error:", error);
    return handleOwnerActionError(error, "Could not create user.");
  }
}

export async function updateUserRole(input: {
  userId: string;
  role: UserRole;
}): Promise<ActionResult<TeamUserDTO>> {
  try {
    const { session } = await requireOwnerSession();

    const parsed = updateRoleSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid role update.",
        code: "VALIDATION",
      };
    }

    const { userId, role } = parsed.data;

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    if (!target) {
      return { ok: false, error: "User not found.", code: "NOT_FOUND" };
    }

    if (target.role === "OWNER" && role !== "OWNER") {
      const ownerCount = await prisma.user.count({
        where: { role: "OWNER" },
      });
      if (ownerCount <= 1) {
        return {
          ok: false,
          error:
            userId === session.user.id
              ? "You are the last Owner and cannot demote yourself."
              : "At least one Owner account is required.",
        };
      }
    }

    const updated = await prisma.user.update({
      where: { id: userId },
      data: { role },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    revalidatePath("/team");
    revalidatePath("/");
    revalidatePath("/products");
    revalidatePath("/scan");
    return { ok: true, data: serializeUser(updated) };
  } catch (error) {
    console.error("updateUserRole error:", error);
    return handleOwnerActionError(error, "Could not update user role.");
  }
}

export async function deleteTeamUser(input: {
  userId: string;
}): Promise<ActionResult<{ id: string }>> {
  try {
    const { session } = await requireOwnerSession();

    const parsed = deleteUserSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Invalid user ID.", code: "VALIDATION" };
    }

    const { userId } = parsed.data;

    if (userId === session.user.id) {
      return {
        ok: false,
        error: "You cannot delete your own account while signed in.",
      };
    }

    const target = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true },
    });
    if (!target) {
      return { ok: false, error: "User not found.", code: "NOT_FOUND" };
    }

    if (target.role === "OWNER") {
      const ownerCount = await prisma.user.count({
        where: { role: "OWNER" },
      });
      if (ownerCount <= 1) {
        return {
          ok: false,
          error: "At least one Owner account is required.",
        };
      }
    }

    await prisma.user.delete({ where: { id: userId } });

    revalidatePath("/team");
    return { ok: true, data: { id: userId } };
  } catch (error) {
    console.error("deleteTeamUser error:", error);
    return handleOwnerActionError(error, "Could not remove user.");
  }
}

export async function transferOwnership(input: {
  targetUserId: string;
  previousOwnerRole?: "EDITOR" | "VIEWER";
}): Promise<
  ActionResult<{
    newOwnerId: string;
    newOwnerName: string;
    previousOwnerRole: "EDITOR" | "VIEWER";
  }>
> {
  try {
    const { session } = await requireOwnerSession();

    const parsed = transferOwnershipSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Invalid transfer request.",
        code: "VALIDATION",
      };
    }

    const { targetUserId, previousOwnerRole } = parsed.data;

    if (targetUserId === session.user.id) {
      return {
        ok: false,
        error: "You already own this workspace.",
      };
    }

    const target = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, name: true, role: true },
    });
    if (!target) {
      return { ok: false, error: "Target user not found.", code: "NOT_FOUND" };
    }

    await prisma.$transaction([
      prisma.user.update({
        where: { id: targetUserId },
        data: { role: "OWNER" },
      }),
      prisma.user.update({
        where: { id: session.user.id },
        data: { role: previousOwnerRole },
      }),
    ]);

    revalidatePath("/team");
    revalidatePath("/");
    revalidatePath("/products");
    revalidatePath("/scan");
    revalidatePath("/history");

    return {
      ok: true,
      data: {
        newOwnerId: target.id,
        newOwnerName: target.name,
        previousOwnerRole,
      },
    };
  } catch (error) {
    console.error("transferOwnership error:", error);
    return handleOwnerActionError(error, "Could not transfer ownership.");
  }
}
