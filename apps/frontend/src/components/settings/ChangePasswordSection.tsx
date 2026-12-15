import { useState, type FormEvent } from "react";
import { NEW_PASSWORD_MIN } from "@finplan/shared";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { useAuthStore } from "@/stores/authStore";
import { api } from "@/lib/api";
import { SettingsSection } from "./SettingsSection";

/**
 * SEC-2-UI — Change-password control for the profile settings page. On success
 * the backend revokes every session, so we clear the form, confirm, and sign
 * the user out (routing back to /login on the next request).
 */
export function ChangePasswordSection() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const logout = useAuthStore((s) => s.logout);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "submitting" | "success">("idle");

  function resetFields() {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  }

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);

    if (newPassword.length < NEW_PASSWORD_MIN) {
      setError(`New password must be at least ${NEW_PASSWORD_MIN} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    if (!accessToken) {
      setError("You are no longer signed in. Please sign in again.");
      return;
    }

    setStatus("submitting");
    try {
      await api("POST /api/auth/change-password", {
        body: { currentPassword, newPassword },
        token: accessToken,
      });
      resetFields();
      setStatus("success");
      // All sessions are revoked server-side; sign out locally so the user
      // re-authenticates with the new password.
      void logout();
    } catch (err) {
      setStatus("idle");
      const message =
        err && typeof err === "object" && "message" in err
          ? String((err as { message: unknown }).message)
          : "Could not change your password. Please try again.";
      setError(message);
    }
  }

  return (
    <SettingsSection
      id="change-password"
      title="Change password"
      description="Update your password. For your security, changing it signs you out of all sessions."
    >
      <form onSubmit={handleSubmit} className="flex flex-col gap-4 max-w-sm">
        {(
          [
            ["current-password", "Current password", currentPassword, setCurrentPassword],
            ["new-password", "New password", newPassword, setNewPassword],
            ["confirm-new-password", "Confirm new password", confirmPassword, setConfirmPassword],
          ] as const
        ).map(([id, label, value, setValue]) => (
          <div key={id} className="flex flex-col gap-1.5">
            <label htmlFor={id} className="text-xs font-medium text-foreground/75">
              {label}
            </label>
            <Input
              id={id}
              type="password"
              autoComplete={id === "current-password" ? "current-password" : "new-password"}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          </div>
        ))}

        {error && (
          <p role="alert" className="text-2xs font-medium text-destructive">
            {error}
          </p>
        )}
        {status === "success" && (
          <p role="status" className="text-2xs font-medium text-success">
            Password changed. Signing you out…
          </p>
        )}

        <div>
          <Button type="submit" disabled={status === "submitting"}>
            {status === "submitting" ? "Changing…" : "Change password"}
          </Button>
        </div>
      </form>
    </SettingsSection>
  );
}
