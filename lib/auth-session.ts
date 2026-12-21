import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type AuthSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  canEditStock,
  canManageTeam,
  normalizeRole,
  type UserRole,
} from "@/lib/roles";

export async function getServerSession(): Promise<AuthSession | null> {
  return auth.api.getSession({
    headers: await headers(),
  });
}

export async function getSessionWithRole(): Promise<{
  session: AuthSession;
  role: UserRole;
} | null> {
  const session = await getServerSession();
  if (!session) return null;

  const dbUser = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { role: true },
  });
  if (!dbUser) return null;

  return {
    session,
    role: normalizeRole(dbUser.role),
  };
}

export async function requireSession(): Promise<{
  session: AuthSession;
  role: UserRole;
}> {
  const result = await getSessionWithRole();
  if (!result) {
    throw new Error("UNAUTHORIZED");
  }
  return result;
}

export async function requireEditorSession(): Promise<{
  session: AuthSession;
  role: UserRole;
}> {
  const result = await requireSession();
  if (!canEditStock(result.role)) {
    throw new Error("FORBIDDEN_EDITOR");
  }
  return result;
}

export async function requireOwnerSession(): Promise<{
  session: AuthSession;
  role: UserRole;
}> {
  const result = await requireSession();
  if (!canManageTeam(result.role)) {
    throw new Error("FORBIDDEN_OWNER");
  }
  return result;
}

export async function requirePageSession(): Promise<{
  session: AuthSession;
  role: UserRole;
}> {
  const result = await getSessionWithRole();
  if (!result) {
    redirect("/login");
  }
  return result;
}

export async function requireOwnerPageSession(): Promise<{
  session: AuthSession;
  role: UserRole;
}> {
  const result = await requirePageSession();
  if (!canManageTeam(result.role)) {
    redirect("/");
  }
  return result;
}
