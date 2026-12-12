import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2, MailCheck } from "lucide-react";

/**
 * Second login step: enter the 6-digit code that was emailed after a correct
 * password. Used by both the admin and the notice manager login pages.
 * Render it with key={challengeId} so a resent code resets the countdown.
 */
export default function OtpStep({
  maskedEmail,
  resendAfterSeconds = 60,
  isVerifying,
  isResending,
  onVerify,
  onResend,
  onBack,
}) {
  const [code, setCode] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(resendAfterSeconds);
  const inputRef = useRef(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (secondsLeft <= 0) return undefined;
    const timer = setTimeout(() => setSecondsLeft((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [secondsLeft]);

  const handleChange = (e) => {
    setCode(e.target.value.replace(/\D/g, "").slice(0, 6));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (code.length === 6) onVerify(code);
  };

  const handleResend = async () => {
    setCode("");
    await onResend();
    inputRef.current?.focus();
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-col items-center text-center space-y-2">
        <MailCheck className="h-10 w-10 text-primary" />
        <p className="text-sm text-muted-foreground">
          We sent a 6-digit code to <span className="font-medium text-foreground">{maskedEmail}</span>.
          <br />
          It expires in 5 minutes.
        </p>
      </div>

      <div className="space-y-2">
        <label htmlFor="login-otp" className="text-sm font-medium">
          Verification code
        </label>
        <Input
          id="login-otp"
          ref={inputRef}
          value={code}
          onChange={handleChange}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          placeholder="••••••"
          className="text-center text-2xl tracking-[0.5em] font-mono"
          required
        />
      </div>

      <Button type="submit" className="w-full" disabled={code.length !== 6 || isVerifying}>
        {isVerifying && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
        Verify and log in
      </Button>

      <div className="flex items-center justify-between text-sm">
        <button
          type="button"
          onClick={onBack}
          className="text-muted-foreground hover:underline"
        >
          ← Back
        </button>
        <button
          type="button"
          onClick={handleResend}
          disabled={secondsLeft > 0 || isResending}
          className="text-primary hover:underline disabled:text-muted-foreground disabled:no-underline"
        >
          {isResending
            ? "Sending..."
            : secondsLeft > 0
              ? `Resend code in ${secondsLeft}s`
              : "Resend code"}
        </button>
      </div>
    </form>
  );
}
