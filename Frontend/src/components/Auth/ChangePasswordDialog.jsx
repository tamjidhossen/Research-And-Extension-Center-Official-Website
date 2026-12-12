import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react";
import api from "@/lib/api";

const MIN_LENGTH = 10;

// Mirrors the server rules so most mistakes are caught before sending.
const passwordProblem = (password) => {
  if (password.length < MIN_LENGTH) return `At least ${MIN_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) return "Use both letters and numbers.";
  if (password.trim() !== password) return "No spaces at the start or end.";
  return null;
};

const EMPTY = { current: "", next: "", confirm: "" };

/**
 * "Change password" button + dialog for the logged-in dashboards.
 *
 * @param {string}   apiPath     "/api/admin/change-password" or "/api/admin/noticer/change-password"
 * @param {Function} onNewToken  Stores the new session token returned by the server
 *                               (the old one stops working after the change).
 */
export default function ChangePasswordDialog({ apiPath, onNewToken }) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const reset = () => {
    setValues(EMPTY);
    setShow(false);
    setError("");
    setDone(false);
  };

  const handleOpenChange = (next) => {
    setOpen(next);
    if (!next) reset();
  };

  const set = (field) => (e) => {
    setValues((v) => ({ ...v, [field]: e.target.value }));
    setError("");
  };

  const problem = values.next ? passwordProblem(values.next) : null;
  const mismatch = values.confirm.length > 0 && values.confirm !== values.next;
  const canSave =
    values.current && values.next && !problem && values.confirm === values.next && !saving;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSave) return;
    setSaving(true);
    setError("");
    try {
      const response = await api.post(apiPath, {
        currentPassword: values.current,
        newPassword: values.next,
      });
      if (response.data.token) onNewToken(response.data.token);
      setDone(true);
      setTimeout(() => handleOpenChange(false), 2000);
    } catch (err) {
      setError(err.response?.data?.message || "Could not change the password.");
    } finally {
      setSaving(false);
    }
  };

  const type = show ? "text" : "password";

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-2">
          <KeyRound className="h-4 w-4" />
          <span className="hidden sm:inline">Change password</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change password</DialogTitle>
          <DialogDescription>
            Other devices logged in to this account will be signed out.
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center">
            <CheckCircle2 className="h-10 w-10 text-green-600" />
            <p className="font-medium">Password changed</p>
            <p className="text-sm text-muted-foreground">
              Use the new password next time you log in.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label htmlFor="cp-current" className="text-sm font-medium">Current password</label>
              <div className="relative">
                <Input
                  id="cp-current"
                  type={type}
                  autoComplete="current-password"
                  value={values.current}
                  onChange={set("current")}
                  required
                  autoFocus
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent"
                  onClick={() => setShow(!show)}
                  aria-label={show ? "Hide passwords" : "Show passwords"}
                >
                  {show ? (
                    <EyeOff className="h-4 w-4 text-muted-foreground" />
                  ) : (
                    <Eye className="h-4 w-4 text-muted-foreground" />
                  )}
                </Button>
              </div>
            </div>

            <div className="space-y-2">
              <label htmlFor="cp-new" className="text-sm font-medium">New password</label>
              <Input
                id="cp-new"
                type={type}
                autoComplete="new-password"
                value={values.next}
                onChange={set("next")}
                required
              />
              <p className={`text-xs ${problem ? "text-destructive" : "text-muted-foreground"}`}>
                {problem || `At least ${MIN_LENGTH} characters, with letters and numbers.`}
              </p>
            </div>

            <div className="space-y-2">
              <label htmlFor="cp-confirm" className="text-sm font-medium">Confirm new password</label>
              <Input
                id="cp-confirm"
                type={type}
                autoComplete="new-password"
                value={values.confirm}
                onChange={set("confirm")}
                required
              />
              {mismatch && <p className="text-xs text-destructive">The passwords do not match.</p>}
            </div>

            {error && (
              <p className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>
            )}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!canSave}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Change password
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
