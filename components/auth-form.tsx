"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Crown,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  ScanBarcode,
  ShieldCheck,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { signIn, signUp } from "@/lib/auth-client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export function AuthForm({ allowOwnerSetup }: { allowOwnerSetup: boolean }) {
  const router = useRouter();
  const [tab, setTab] = useState<"signin" | "signup">(
    allowOwnerSetup ? "signup" : "signin"
  );
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Sign in state
  const [signInEmail, setSignInEmail] = useState("");
  const [signInPassword, setSignInPassword] = useState("");

  // Sign up state
  const [signUpName, setSignUpName] = useState("");
  const [signUpEmail, setSignUpEmail] = useState("");
  const [signUpPassword, setSignUpPassword] = useState("");

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const { error } = await signIn.email({
        email: signInEmail.trim(),
        password: signInPassword,
      });

      if (error) {
        toast.error(error.message ?? "Invalid email or password.");
        return;
      }

      toast.success("Welcome back!");
      router.push("/");
      router.refresh();
    } catch {
      toast.error("Unable to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (signUpPassword.length < 8) {
      toast.error("Password must be at least 8 characters.");
      return;
    }

    setLoading(true);
    try {
      const { error } = await signUp.email({
        name: signUpName.trim(),
        email: signUpEmail.trim(),
        password: signUpPassword,
      });

      if (error) {
        toast.error(error.message ?? "Could not create account.");
        return;
      }

      toast.success("Owner account created! Redirecting...");
      router.push("/");
      router.refresh();
    } catch {
      toast.error("Unable to create account. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  const signInForm = (
    <form onSubmit={handleSignIn} className="space-y-4">
      <div className="space-y-1.5">
        <Label htmlFor="signin-email">Email</Label>
        <div className="relative">
          <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="signin-email"
            type="email"
            autoComplete="email"
            required
            value={signInEmail}
            onChange={(e) => setSignInEmail(e.target.value)}
            placeholder="you@company.com"
            className="h-11 rounded-xl pl-10"
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="signin-password">Password</Label>
        <div className="relative">
          <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            id="signin-password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            value={signInPassword}
            onChange={(e) => setSignInPassword(e.target.value)}
            placeholder="Enter your password"
            className="h-11 rounded-xl pl-10 pr-10"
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

      <Button
        type="submit"
        disabled={loading}
        className="h-11 w-full rounded-xl text-sm font-semibold"
      >
        {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Sign In
      </Button>
    </form>
  );

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-5rem)] w-full max-w-md flex-col items-center justify-center py-6">
      <div className="mb-6 flex flex-col items-center text-center">
        <span className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-slate-900 to-slate-700 text-white shadow-lg shadow-slate-900/20 dark:from-emerald-500 dark:to-teal-600">
          <ScanBarcode className="h-7 w-7" />
        </span>
        <h1 className="text-2xl font-bold tracking-tight">ScanStock</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {allowOwnerSetup
            ? "Create the first Owner account to set up your workspace"
            : "Secure access to your barcode inventory system"}
        </p>
      </div>

      <Card className="w-full overflow-hidden rounded-3xl border-border/80 shadow-xl shadow-slate-900/5">
        <CardContent className="p-5 sm:p-6">
          {allowOwnerSetup ? (
            <Tabs
              value={tab}
              onValueChange={(v) => setTab(v as "signin" | "signup")}
              className="w-full"
            >
              <TabsList className="mb-5 grid h-11 w-full grid-cols-2 rounded-xl bg-muted/80 p-1">
                <TabsTrigger value="signup" className="rounded-lg text-sm font-semibold">
                  Setup Owner
                </TabsTrigger>
                <TabsTrigger value="signin" className="rounded-lg text-sm font-semibold">
                  Sign In
                </TabsTrigger>
              </TabsList>

              <TabsContent value="signup" className="mt-0 space-y-4">
                <div className="flex items-start gap-2.5 rounded-2xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <Crown className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                  <p className="leading-relaxed">
                    <strong>First-time setup:</strong> This account will become the{" "}
                    <strong>Owner</strong>. After setup, only Owners can add team
                    members and assign roles.
                  </p>
                </div>

                <form onSubmit={handleSignUp} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="signup-name">Full Name</Label>
                    <div className="relative">
                      <User className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="signup-name"
                        type="text"
                        autoComplete="name"
                        required
                        value={signUpName}
                        onChange={(e) => setSignUpName(e.target.value)}
                        placeholder="Alex Rivera"
                        className="h-11 rounded-xl pl-10"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="signup-email">Email</Label>
                    <div className="relative">
                      <Mail className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={signUpEmail}
                        onChange={(e) => setSignUpEmail(e.target.value)}
                        placeholder="owner@company.com"
                        className="h-11 rounded-xl pl-10"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="signup-password">Password</Label>
                    <div className="relative">
                      <Lock className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        id="signup-password"
                        type={showPassword ? "text" : "password"}
                        autoComplete="new-password"
                        required
                        minLength={8}
                        value={signUpPassword}
                        onChange={(e) => setSignUpPassword(e.target.value)}
                        placeholder="At least 8 characters"
                        className="h-11 rounded-xl pl-10 pr-10"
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

                  <Button
                    type="submit"
                    disabled={loading}
                    className="h-11 w-full rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-500"
                  >
                    {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Create Owner Account
                  </Button>
                </form>
              </TabsContent>

              <TabsContent value="signin" className="mt-0">
                {signInForm}
              </TabsContent>
            </Tabs>
          ) : (
            <div className="space-y-4">
              {signInForm}
              <p className="rounded-xl bg-muted/60 px-3 py-2.5 text-center text-xs text-muted-foreground">
                Public registration is closed. Ask your workspace Owner to add your
                account from the <strong>Team</strong> page.
              </p>
            </div>
          )}

          <div className="mt-5 flex items-center justify-center gap-1.5 border-t border-border/70 pt-4 text-[11px] text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            Protected by Better Auth encrypted sessions
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
