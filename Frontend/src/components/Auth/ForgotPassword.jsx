import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Toaster } from "@/components/ui/toaster";
import { Eye, EyeOff, Loader2, MailCheck } from "lucide-react";
import api from "@/lib/api";

const MIN_LENGTH = 10;

// Mirrors the server rules so most mistakes are caught before sending.
const passwordProblem = (password) => {
  if (password.length < MIN_LENGTH) return `At least ${MIN_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Use both letters and numbers.";
  if (password.trim() !== password) return "No spaces at the start or end.";
  return null;
};

/**
 * Password reset for admins and notice managers:
 * 1) enter the account email, 2) enter the emailed code and a new password.
 *
 * @param {string} title     Page heading, e.g. "Admin".
 * @param {string} apiBase   "/api/admin" or "/api/admin/noticer".
 * @param {string} loginPath Where to go after a successful reset.
 */
export default function ForgotPassword({ title, apiBase, loginPath }) {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [step, setStep] = useState("email");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const showError = (error, fallback) =>
    toast({
      variant: "destructive",
      title: "Password reset",
      description: error.response?.data?.message || fallback,
    });

  const requestCode = async () => {
    setIsSending(true);
    try {
      const response = await api.post(`${apiBase}/forgot-password`, { email: email.trim() });
      toast({ title: "Check your email", description: response.data.message });
      setSecondsLeft(response.data.resendAfterSeconds || 60);
      setOtp("");
      setStep("reset");
    } catch (error) {
      showError(error, "Could not send the reset code. Please try again.");
    } finally {
      setIsSending(false);
    }
  };

  const handleEmailSubmit = (e) => {
    e.preventDefault();
    requestCode();
  };

  const problem = password ? passwordProblem(password) : null;
  const mismatch = confirm.length > 0 && confirm !== password;
  const canSave = otp.length === 6 && password && !problem && confirm === password && !isSaving;

  const handleResetSubmit = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setIsSaving(true);
    try {
      const response = await api.post(`${apiBase}/reset-password`, {
        email: email.trim(),
        otp,
        newPassword: password,
      });
      toast({ title: "Password changed", description: response.data.message });
      setTimeout(() => navigate(loginPath), 1200);
    } catch (error) {
      showError(error, "Could not reset the password.");
      if (/request a new/i.test(error.response?.data?.message || "")) {
        setOtp("");
      }
    } finally {
      setIsSaving(false);
    }
  };

  const passwordToggle = (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
      onClick={() => setShowPassword(!showPassword)}
      aria-label={showPassword ? "Hide password" : "Show password"}
    >
      {showPassword ? (
        <EyeOff className="h-4 w-4 text-muted-foreground" />
      ) : (
        <Eye className="h-4 w-4 text-muted-foreground" />
      )}
    </Button>
  );

  return (
    <>
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-full max-w-md p-8 space-y-6 border rounded-xl shadow-lg">
          <h1 className="text-2xl font-bold text-center">
            {step === "email" ? `${title} Password Reset` : "Set a new password"}
          </h1>

          {step === "email" ? (
            <form onSubmit={handleEmailSubmit} className="space-y-4">
              <p className="text-sm text-muted-foreground text-center">
                Enter the email of your account. We will send you a 6-digit code to reset your password.
              </p>
              <div className="space-y-2">
                <label htmlFor="reset-email" className="text-sm font-medium">Email</label>
                <Input
                  id="reset-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <Button type="submit" className="w-full" disabled={isSending}>
                {isSending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Send reset code
              </Button>
            </form>
          ) : (
            <form onSubmit={handleResetSubmit} className="space-y-4">
              <div className="flex flex-col items-center text-center space-y-2">
                <MailCheck className="h-10 w-10 text-primary" />
                <p className="text-sm text-muted-foreground">
                  If <span className="font-medium text-foreground">{email.trim()}</span> has an account,
                  a code was sent to it. It expires in 10 minutes.
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="reset-otp" className="text-sm font-medium">Reset code</label>
                <Input
                  id="reset-otp"
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="••••••"
                  className="text-center text-2xl tracking-[0.5em] font-mono"
                  required
                  autoFocus
                />
              </div>

              <div className="space-y-2">
                <label htmlFor="reset-password" className="text-sm font-medium">New password</label>
                <div className="relative">
                  <Input
                    id="reset-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  {passwordToggle}
                </div>
                <p className={`text-xs ${problem ? "text-destructive" : "text-muted-foreground"}`}>
                  {problem || `At least ${MIN_LENGTH} characters, with letters and numbers.`}
                </p>
              </div>

              <div className="space-y-2">
                <label htmlFor="reset-confirm" className="text-sm font-medium">Confirm new password</label>
                <Input
                  id="reset-confirm"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                />
                {mismatch && <p className="text-xs text-destructive">The passwords do not match.</p>}
              </div>

              <Button type="submit" className="w-full" disabled={!canSave}>
                {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Change password
              </Button>

              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={() => setStep("email")}
                  className="text-muted-foreground hover:underline"
                >
                  ← Change email
                </button>
                <button
                  type="button"
                  onClick={requestCode}
                  disabled={secondsLeft > 0 || isSending}
                  className="text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
                >
                  {isSending
                    ? "Sending..."
                    : secondsLeft > 0
                      ? `Resend code in ${secondsLeft}s`
                      : "Resend code"}
                </button>
              </div>
            </form>
          )}

          <div className="text-center text-sm">
            <Link to={loginPath} className="text-primary hover:underline">
              Back to login
            </Link>
          </div>
        </div>
      </div>
      <Toaster />
    </>
  );
}
