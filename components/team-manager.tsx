"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  PencilLine,
  Shield,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import {
  createTeamUser,
  deleteTeamUser,
  transferOwnership,
  updateUserRole,
} from "@/actions/users";
import { ROLE_META, USER_ROLES, type TeamUserDTO, type UserRole } from "@/lib/roles";
import { cn } from "@/lib/utils";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

function RoleIcon({ role, className }: { role: UserRole; className?: string }) {
  if (role === "OWNER") return <Crown className={className} />;
  if (role === "EDITOR") return <PencilLine className={className} />;
  return <Eye className={className} />;
}

export function TeamManager({
  initialUsers,
  currentUserId,
}: {
  initialUsers: TeamUserDTO[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [users, setUsers] = useState<TeamUserDTO[]>(initialUsers);
  const [addOpen, setAddOpen] = useState(false);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Transfer ownership state
  const [transferTarget, setTransferTarget] = useState<TeamUserDTO | null>(null);
  const [stepDownRole, setStepDownRole] = useState<"EDITOR" | "VIEWER">("EDITOR");

  // Add user form state
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("VIEWER");
  const [showPassword, setShowPassword] = useState(false);

  const counts: Record<UserRole, number> = {
    OWNER: users.filter((u) => u.role === "OWNER").length,
    EDITOR: users.filter((u) => u.role === "EDITOR").length,
    VIEWER: users.filter((u) => u.role === "VIEWER").length,
  };

  function resetForm() {
    setName("");
    setEmail("");
    setPassword("");
    setRole("VIEWER");
    setShowPassword(false);
  }

  function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const result = await createTeamUser({
        name: name.trim(),
        email: email.trim(),
        password,
        role,
      });

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setUsers((prev) => [...prev, result.data]);
      toast.success(`Added ${result.data.name} as ${ROLE_META[result.data.role].label}`);
      resetForm();
      setAddOpen(false);
    });
  }

  function handleRoleChange(userId: string, nextRole: UserRole) {
    const target = users.find((u) => u.id === userId);
    if (!target || target.role === nextRole) return;

    setBusyUserId(userId);
    startTransition(async () => {
      const result = await updateUserRole({ userId, role: nextRole });
      setBusyUserId(null);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setUsers((prev) =>
        prev.map((u) => (u.id === userId ? result.data : u))
      );
      toast.success(
        `${result.data.name} is now ${ROLE_META[result.data.role].label}`
      );
    });
  }

  function handleDeleteUser(userId: string) {
    const target = users.find((u) => u.id === userId);
    setBusyUserId(userId);
    startTransition(async () => {
      const result = await deleteTeamUser({ userId });
      setBusyUserId(null);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      setUsers((prev) => prev.filter((u) => u.id !== userId));
      toast.success(`Removed ${target?.name ?? "user"} from workspace`);
    });
  }

  function handleTransferOwnership() {
    if (!transferTarget) return;
    const target = transferTarget;
    setBusyUserId(target.id);
    startTransition(async () => {
      const result = await transferOwnership({
        targetUserId: target.id,
        previousOwnerRole: stepDownRole,
      });
      setBusyUserId(null);

      if (!result.ok) {
        toast.error(result.error);
        return;
      }

      toast.success(
        `Ownership transferred to ${result.data.newOwnerName}. Your role is now ${ROLE_META[result.data.previousOwnerRole].label}.`
      );
      setTransferTarget(null);
      router.push("/");
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 p-6 text-white shadow-lg sm:p-7">
        <div className="pointer-events-none absolute -right-12 -top-12 h-48 w-48 rounded-full bg-amber-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-16 left-1/4 h-40 w-40 rounded-full bg-emerald-500/15 blur-3xl" />

        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-amber-200 ring-1 ring-white/15">
              <Shield className="h-3.5 w-3.5" />
              Owner Access Control
            </div>
            <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
              Team & Roles
            </h1>
            <p className="max-w-xl text-sm text-slate-300">
              Add staff accounts, choose whether they can view or edit stock, and
              promote or demote roles at any time.
            </p>
          </div>

          <Dialog
            open={addOpen}
            onOpenChange={(open) => {
              setAddOpen(open);
              if (!open) resetForm();
            }}
          >
            <DialogTrigger
              render={
                <Button className="h-11 gap-2 rounded-xl bg-emerald-500 px-5 text-sm font-semibold text-white shadow-md shadow-emerald-950/30 hover:bg-emerald-400">
                  <UserPlus className="h-4 w-4" />
                  Add User
                </Button>
              }
            />
            <DialogContent className="rounded-3xl sm:max-w-md">
              <DialogHeader>
                <DialogTitle>Add Team Member</DialogTitle>
                <DialogDescription>
                  Create an account for a team member and assign their stock
                  permissions.
                </DialogDescription>
              </DialogHeader>

              <form onSubmit={handleCreateUser} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="member-name">Full Name</Label>
                  <Input
                    id="member-name"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Jordan Lee"
                    className="h-10 rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="member-email">Email</Label>
                  <Input
                    id="member-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="staff@company.com"
                    className="h-10 rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="member-password">Temporary Password</Label>
                  <div className="relative">
                    <Input
                      id="member-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="h-10 rounded-xl pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="member-role">Role</Label>
                  <Select
                    value={role}
                    onValueChange={(v) => setRole((v as UserRole) ?? "VIEWER")}
                  >
                    <SelectTrigger id="member-role" className="h-10 w-full rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {USER_ROLES.map((r) => (
                        <SelectItem key={r} value={r}>
                          <span className="font-medium">{ROLE_META[r].label}</span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">
                    {ROLE_META[role].description}
                  </p>
                </div>

                <DialogFooter className="pt-2">
                  <Button
                    type="submit"
                    disabled={isPending}
                    className="h-10 w-full rounded-xl bg-emerald-600 font-semibold text-white hover:bg-emerald-500 sm:w-auto"
                  >
                    {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Create Account
                  </Button>
                </DialogFooter>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </section>

      {/* Role Legend & Counts */}
      <div className="grid gap-3 sm:grid-cols-3">
        {USER_ROLES.map((r) => (
          <Card key={r} className="rounded-2xl border-border/70">
            <CardContent className="flex items-start justify-between gap-3 p-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge
                    variant="outline"
                    className={cn("gap-1 font-semibold", ROLE_META[r].badgeClass)}
                  >
                    <RoleIcon role={r} className="h-3 w-3" />
                    {ROLE_META[r].label}
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {ROLE_META[r].description}
                </p>
              </div>
              <span className="text-2xl font-bold tabular-nums tracking-tight">
                {counts[r]}
              </span>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Members List */}
      <Card className="overflow-hidden rounded-2xl border-border/70">
        <div className="flex items-center justify-between border-b border-border/70 px-5 py-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">
              Workspace Members ({users.length})
            </h2>
          </div>
        </div>

        <div className="divide-y divide-border/70">
          {users.map((member) => {
            const isSelf = member.id === currentUserId;
            const isBusy = busyUserId === member.id;
            const meta = ROLE_META[member.role];

            return (
              <div
                key={member.id}
                className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold">
                      {member.name}
                    </span>
                    {isSelf && (
                      <Badge variant="secondary" className="rounded-full text-[10px]">
                        You
                      </Badge>
                    )}
                    <Badge
                      variant="outline"
                      className={cn("gap-1 text-[10px] font-semibold", meta.badgeClass)}
                    >
                      <RoleIcon role={member.role} className="h-2.5 w-2.5" />
                      {meta.label}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{member.email}</span>
                  </div>
                </div>

                <div className="flex items-center gap-2 sm:shrink-0">
                  <Select
                    value={member.role}
                    disabled={isBusy}
                    onValueChange={(v) => {
                      if (v) handleRoleChange(member.id, v as UserRole);
                    }}
                  >
                    <SelectTrigger
                      aria-label={`Change role for ${member.name}`}
                      className="h-9 w-36 rounded-xl text-xs font-medium"
                    >
                      {isBusy ? (
                        <span className="flex items-center gap-1.5">
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          Updating...
                        </span>
                      ) : (
                        <SelectValue />
                      )}
                    </SelectTrigger>
                    <SelectContent>
                      {USER_ROLES.map((r) => (
                        <SelectItem key={r} value={r}>
                          {ROLE_META[r].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {!isSelf && (
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={isBusy}
                      aria-label={`Transfer ownership to ${member.name}`}
                      title={`Transfer ownership to ${member.name}`}
                      onClick={() => {
                        setStepDownRole("EDITOR");
                        setTransferTarget(member);
                      }}
                      className="h-9 w-9 rounded-xl text-amber-600 hover:bg-amber-50 hover:text-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/40"
                    >
                      <ArrowRightLeft className="h-4 w-4" />
                    </Button>
                  )}

                  <AlertDialog>
                    <AlertDialogTrigger
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          size="icon"
                          disabled={isSelf || isBusy}
                          aria-label={`Remove ${member.name}`}
                          className="h-9 w-9 rounded-xl text-destructive hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      }
                    />
                    <AlertDialogContent className="rounded-3xl">
                      <AlertDialogHeader>
                        <AlertDialogTitle>Remove {member.name}?</AlertDialogTitle>
                        <AlertDialogDescription>
                          This will revoke their access immediately and delete their
                          active sessions. Their past stock history will remain intact.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel className="rounded-xl">
                          Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => handleDeleteUser(member.id)}
                          className="rounded-xl bg-destructive text-white hover:bg-destructive/90"
                        >
                          Remove User
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                </div>
              </div>
            );
          })}
        </div>
      </Card>

      {/* Transfer Ownership Dialog */}
      <Dialog
        open={transferTarget !== null}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null);
        }}
      >
        <DialogContent className="rounded-3xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Crown className="h-5 w-5 text-amber-500" />
              Transfer Ownership
            </DialogTitle>
            <DialogDescription>
              Make{" "}
              <strong className="text-foreground">
                {transferTarget?.name}
              </strong>{" "}
              ({transferTarget?.email}) the workspace Owner. They will get full
              control over Team & Roles, and you will step down immediately.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 py-2">
            <Label htmlFor="step-down-role">Your role after transfer</Label>
            <Select
              value={stepDownRole}
              onValueChange={(v) =>
                setStepDownRole((v as "EDITOR" | "VIEWER") ?? "EDITOR")
              }
            >
              <SelectTrigger id="step-down-role" className="h-10 w-full rounded-xl">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="EDITOR">Editor — can scan & edit stock</SelectItem>
                <SelectItem value="VIEWER">Viewer — read-only access</SelectItem>
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              {ROLE_META[stepDownRole].description}
            </p>
          </div>

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isPending}
              onClick={() => setTransferTarget(null)}
              className="h-10 rounded-xl"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isPending}
              onClick={handleTransferOwnership}
              className="h-10 rounded-xl bg-amber-600 font-semibold text-white hover:bg-amber-500"
            >
              {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Transfer Ownership
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
