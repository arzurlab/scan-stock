import { Suspense } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "@/lib/auth-session";
import { AuthForm } from "@/components/auth-form";

async function LoginGuard() {
  await connection();
  const session = await getServerSession();
  if (session) {
    redirect("/");
  }
  const userCount = await prisma.user.count();
  return <AuthForm allowOwnerSetup={userCount === 0} />;
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-[60vh]" />}>
      <LoginGuard />
    </Suspense>
  );
}
