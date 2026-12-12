import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Toaster } from "@/components/ui/toaster";
import { Eye, EyeOff } from "lucide-react";
import api from "@/lib/api";
import Cookies from "js-cookie";
import OtpStep from "@/components/Auth/OtpStep";

export default function NoticeManagerLogin() {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [credentials, setCredentials] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  // Set when the server asks for the emailed one-time code.
  const [otpChallenge, setOtpChallenge] = useState(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);

  const completeLogin = (data) => {
    // Store token in cookie
    Cookies.set("noticeManagerToken", data.token, { expires: 1 }); // expires in 1 day

    // Store admin noticer data in localStorage
    localStorage.setItem(
      "noticeManagerData",
      JSON.stringify({
        name: data.adminNoticer.name,
        email: data.adminNoticer.email,
        id: data.adminNoticer.id,
      })
    );

    toast({
      title: "Success",
      description: "Logged in successfully",
    });

    navigate("/notice-manager/dashboard");
  };

  const showError = (error, fallback) =>
    toast({
      variant: "destructive",
      title: "Login Failed",
      description: error.response?.data?.message || fallback,
    });

  // Step 1: email + password. Returns the OTP challenge when one is required.
  const requestLogin = async () => {
    const response = await api.post("/api/admin/noticer/login", credentials);
    if (response.data.success && response.data.otpRequired) {
      setOtpChallenge({
        challengeId: response.data.challengeId,
        maskedEmail: response.data.maskedEmail,
        resendAfterSeconds: response.data.resendAfterSeconds,
      });
      toast({ title: "Code sent", description: response.data.message });
    } else if (response.data.success) {
      completeLogin(response.data);
    }
  };

  // Step 2: the 6-digit code from the email.
  const handleVerifyOtp = async (otp) => {
    setIsVerifying(true);
    try {
      const response = await api.post("/api/admin/noticer/login/verify-otp", {
        challengeId: otpChallenge.challengeId,
        otp,
      });
      if (response.data.success) completeLogin(response.data);
    } catch (error) {
      showError(error, "Invalid code");
      // Too many attempts or expired: start again from the password step.
      if (/log in again/i.test(error.response?.data?.message || "")) {
        setOtpChallenge(null);
      }
    } finally {
      setIsVerifying(false);
    }
  };

  const handleResendOtp = async () => {
    setIsResending(true);
    try {
      await requestLogin();
    } catch (error) {
      showError(error, "Could not resend the code");
    } finally {
      setIsResending(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      await requestLogin();
    } catch (error) {
      showError(error, "Invalid credentials");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="w-full max-w-md p-8 space-y-6 border rounded-xl shadow-lg">
          <h1 className="text-2xl font-bold text-center">
            {otpChallenge ? "Check your email" : "Notice Manager Login"}
          </h1>
          {otpChallenge ? (
            <OtpStep
              key={otpChallenge.challengeId}
              maskedEmail={otpChallenge.maskedEmail}
              resendAfterSeconds={otpChallenge.resendAfterSeconds}
              isVerifying={isVerifying}
              isResending={isResending}
              onVerify={handleVerifyOtp}
              onResend={handleResendOtp}
              onBack={() => setOtpChallenge(null)}
            />
          ) : (
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium">Email</label>
              <Input
                type="email"
                value={credentials.email}
                onChange={(e) =>
                  setCredentials({ ...credentials, email: e.target.value })
                }
                required
              />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium">Password</label>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={credentials.password}
                  onChange={(e) =>
                    setCredentials({ ...credentials, password: e.target.value })
                  }
                  required
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <Eye className="h-4 w-4 text-muted-foreground" />
                  )}
                </Button>
              </div>
            </div>
            <div className="text-right text-sm">
              <Link
                to="/notice-manager/forgot-password"
                className="text-primary hover:underline"
              >
                Forgot password?
              </Link>
            </div>
            <Button type="submit" className="w-full" disabled={isLoading}>
              {isLoading ? "Logging in..." : "Login"}
            </Button>
          </form>
          )}
        </div>
      </div>
      <Toaster />
    </>
  );
}
