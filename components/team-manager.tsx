"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRightLeft,
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Mail,
  PencilLine,
  Search,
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
import { Card } from "@/components/ui/card";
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
  const [memberSearch, setMemberSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<UserRole | "ALL">("ALL");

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

  const filteredUsers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
      if (!q) return true;
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    });
  }, [users, memberSearch, roleFilter]);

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
      {/* Header */}
      <section className="rounded-2xl border border-border/80 bg-card p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 font-mono text-[11px] font-medium text-muted-foreground">
              <Shield className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              Owner Access Control
            </div>
            <h1 className="font-heading text-2xl font-semibold tracking-tight sm:text-3xl">
              Team &amp; Roles
            </h1>
            <p className="max-w-xl text-sm text-muted-foreground">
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
                <Button className="h-10 gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white shadow-xs hover:bg-emerald-500">
                  <UserPlus className="h-4 w-4" />
                  Add User
                </Button>
              }
            />
            <DialogContent className="rounded-2xl p-6 sm:max-w-[460px]">
              <DialogHeader>
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 ring-1 ring-emerald-500/20 dark:text-emerald-400">
                    <UserPlus className="h-5 w-5" />
                  </div>
                  <div className="space-y-1">
                    <DialogTitle className="text-base font-semibold tracking-tight">
                      Add Team Member
                    </DialogTitle>
                    <DialogDescription className="text-xs leading-relaxed">
                      Create an account and choose their stock access level.
                    </DialogDescription>
                  </div>
                </div>
              </DialogHeader>

              <form onSubmit={handleCreateUser} className="space-y-4">
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="member-name" className="text-xs font-medium">
                      Full Name
                    </Label>
                    <Input
                      id="member-name"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Jordan Lee"
                      className="h-10 rounded-lg"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="member-email" className="text-xs font-medium">
                      Email
                    </Label>
                    <Input
                      id="member-email"
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="staff@company.com"
                      className="h-10 rounded-lg"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="member-password" className="text-xs font-medium">
                    Temporary Password
                  </Label>
                  <div className="relative">
                    <Input
                      id="member-password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={8}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      className="h-10 rounded-lg pr-10"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((s) => !s)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                    >
                      {showPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <Label className="text-xs font-medium">Role &amp; Permissions</Label>
                  <div className="grid gap-2">
                    {USER_ROLES.map((r) => {
                      const meta = ROLE_META[r];
                      const selected = role === r;
                      return (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setRole(r)}
                          className={cn(
                            "flex items-start gap-3 rounded-xl border p-3 text-left transition-all",
                            selected
                              ? "border-primary bg-primary/[0.04] ring-1 ring-primary/40"
                              : "border-border/80 bg-background hover:border-border hover:bg-muted/40"
                          )}
                        >
                          <div
                            className={cn(
                              "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
                              selected
                                ? "border-primary/30 bg-primary text-primary-foreground"
                                : "border-border bg-muted/60 text-muted-foreground"
                            )}
                          >
                            <RoleIcon role={r} className="h-3.5 w-3.5" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-foreground">
                                {meta.label}
                              </span>
                              <span
                                className={cn(
                                  "h-2 w-2 rounded-full",
                                  selected ? "bg-primary" : "bg-transparent"
                                )}
                              />
                            </div>
                            <p className="mt-0.5 text-[11px] leading-snug text-muted-foreground">
                              {meta.description}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <DialogFooter className="border-t pt-4">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isPending}
                    onClick={() => setAddOpen(false)}
                    className="h-10 rounded-lg"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={isPending}
                    className="h-10 gap-1.5 rounded-lg bg-emerald-600 px-4 font-semibold text-white hover:bg-emerald-500"
                  >
                    {isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <UserPlus className="h-4 w-4" />
                    )}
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
        {USER_ROLES.map((r) => {
          const active = roleFilter === r;
          return (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter((prev) => (prev === r ? "ALL" : r))}
              className={cn(
                "group rounded-2xl border bg-card p-4 text-left transition-all",
                active
                  ? "border-primary ring-1 ring-primary/40 shadow-xs"
                  : "border-border/80 hover:border-border hover:bg-muted/30"
              )}
            >
              <div className="flex items-center justify-between gap-3">
                <Badge
                  variant="outline"
                  className={cn("gap-1 font-semibold", ROLE_META[r].badgeClass)}
                >
                  <RoleIcon role={r} className="h-3 w-3" />
                  {ROLE_META[r].label}
                </Badge>
                <span className="font-mono text-2xl font-bold tabular-nums tracking-tight text-foreground">
                  {counts[r]}
                </span>
              </div>
              <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
                {ROLE_META[r].description}
              </p>
            </button>
          );
        })}
      </div>

      {/* Members List */}
      <Card className="overflow-hidden rounded-2xl border-border/80">
        <div className="flex flex-col gap-3 border-b border-border/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-muted-foreground" />
            <h2 className="font-heading text-sm font-semibold">
              Workspace Members ({filteredUsers.length}
              {roleFilter !== "ALL" ? ` of ${users.length}` : ""})
            </h2>
            {roleFilter !== "ALL" && (
              <button
                type="button"
                onClick={() => setRoleFilter("ALL")}
                className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
              >
                Clear filter
              </button>
            )}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.target.value)}
              placeholder="Search name or email..."
              className="h-9 rounded-lg pl-8 text-xs"
            />
          </div>
        </div>

        <div className="divide-y divide-border/70">
          {filteredUsers.length === 0 ? (
            <div className="px-5 py-10 text-center text-xs text-muted-foreground">
              No matching team members found.
            </div>
          ) : (
            filteredUsers.map((member) => {
              const isSelf = member.id === currentUserId;
              const isBusy = busyUserId === member.id;
              const meta = ROLE_META[member.role];
              const initials = member.name
                .split(/\s+/)
                .filter(Boolean)
                .slice(0, 2)
                .map((part) => part[0]?.toUpperCase() ?? "")
                .join("") || "?";

              return (
                <div
                  key={member.id}
                  className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-muted/25 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border bg-muted/60 font-mono text-xs font-semibold text-foreground">
                      {initials}
                    </div>
                    <div className="min-w-0 space-y-0.5">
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
                        className="h-9 w-32 rounded-lg text-xs font-medium"
                      >
                        {isBusy ? (
                          <span className="flex items-center gap-1.5">
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            Updating...
                          </span>
                        ) : (
                          <span>{meta.label}</span>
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
                        className="h-9 w-9 rounded-lg text-amber-600 hover:bg-amber-50 hover:text-amber-700 dark:text-amber-400 dark:hover:bg-amber-950/40"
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
                            className="h-9 w-9 rounded-lg text-destructive hover:bg-destructive/10 hover:text-destructive disabled:opacity-40"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        }
                      />
                      <AlertDialogContent className="rounded-2xl">
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remove {member.name}?</AlertDialogTitle>
                          <AlertDialogDescription>
                            This will revoke their access immediately and delete their
                            active sessions. Their past stock history will remain intact.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel className="rounded-lg">
                            Cancel
                          </AlertDialogCancel>
                          <AlertDialogAction
                            onClick={() => handleDeleteUser(member.id)}
                            className="rounded-lg bg-destructive text-white hover:bg-destructive/90"
                          >
                            Remove User
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Card>

      {/* Transfer Ownership Dialog */}
      <Dialog
        open={transferTarget !== null}
        onOpenChange={(open) => {
          if (!open) setTransferTarget(null);
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-md">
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
              control over Team &amp; Roles, and you will step down immediately.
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
              <SelectTrigger id="step-down-role" className="h-10 w-full rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="EDITOR">Editor — can scan &amp; edit stock</SelectItem>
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
              className="h-10 rounded-lg"
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={isPending}
              onClick={handleTransferOwnership}
              className="h-10 rounded-lg bg-amber-600 font-semibold text-white hover:bg-amber-500"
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
