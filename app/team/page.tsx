import { Suspense } from "react";
import { connection } from "next/server";
import { requireOwnerPageSession } from "@/lib/auth-session";
import { getTeamUsers } from "@/actions/users";
import { TeamManager } from "@/components/team-manager";
import { Skeleton } from "@/components/ui/skeleton";

async function TeamContent() {
  await connection();
  const { session } = await requireOwnerPageSession();
  const users = await getTeamUsers();

  return <TeamManager initialUsers={users} currentUserId={session.user.id} />;
}

export default function TeamPage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <Skeleton className="h-28 w-full rounded-3xl" />
          <div className="grid gap-3 sm:grid-cols-3">
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
            <Skeleton className="h-24 rounded-2xl" />
          </div>
          <Skeleton className="h-64 w-full rounded-2xl" />
        </div>
      }
    >
      <TeamContent />
    </Suspense>
  );
}
