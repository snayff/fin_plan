import { NEW_PASSWORD_MIN } from "@finplan/shared";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useAuthStore } from "../../stores/authStore";
import type { ApiError } from "../../lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { showError } from "../../lib/toast";

function getPasswordStrength(pwd: string): { level: number; label: string; color: string } {
  if (pwd.length === 0) return { level: 0, label: "", color: "" };
  if (pwd.length < 8) return { level: 1, label: "Too short", color: "bg-destructive" };
  if (pwd.length < NEW_PASSWORD_MIN)
    return {
      level: 2,
      label: `Weak — needs ${NEW_PASSWORD_MIN}+ characters`,
      color: "bg-attention",
    };
  if (!/[^a-zA-Z0-9]/.test(pwd))
    return { level: 3, label: "Fair — add a symbol to strengthen", color: "bg-attention" };
  return { level: 4, label: "Strong", color: "bg-success" };
}

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const register = useAuthStore((state) => state.register);

  const strength = getPasswordStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (password !== confirmPassword) {
      setError("Passwords do not match");
      showError("Please fix the errors below.");
      return;
    }

    if (password.length < NEW_PASSWORD_MIN) {
      setError(`Password must be at least ${NEW_PASSWORD_MIN} characters`);
      showError("Please fix the errors below.");
      return;
    }

    setIsLoading(true);

    try {
      await register({ name, email, password });
    } catch (err) {
      const apiError = err as ApiError;
      setError(apiError?.message || "Registration failed");
      showError(apiError?.message || "Registration failed");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4 py-6 sm:px-6">
      <div className="w-full max-w-md space-y-6 rounded-lg border border-foreground/10 bg-card p-6 sm:p-8">
        <div className="text-center">
          <h1 className="text-3xl font-bold text-foreground">Create Account</h1>
          <p className="mt-2 text-muted-foreground">Start your financial journey</p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          {error && (
            <div className="p-3 text-sm text-destructive-foreground bg-destructive/10 rounded-md border border-destructive">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="name" className="block text-sm font-medium text-foreground">
              Full Name
            </label>
            <Input
              id="name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1"
              placeholder="John Doe"
            />
          </div>

          <div>
            <label htmlFor="email" className="block text-sm font-medium text-foreground">
              Email
            </label>
            <Input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1"
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-sm font-medium text-foreground">
              Password
            </label>
            <Input
              id="password"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1"
              placeholder={`Min. ${NEW_PASSWORD_MIN} characters`}
            />
            {strength.level > 0 && (
              <div className="mt-2 space-y-1">
                <div className="flex gap-1">
                  {[1, 2, 3, 4].map((i) => (
                    <div
                      key={i}
                      className={`h-1 flex-1 rounded-full transition-all duration-200 ${
                        i <= strength.level ? strength.color : "bg-muted"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">{strength.label}</p>
              </div>
            )}
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-foreground">
              Confirm Password
            </label>
            <Input
              id="confirmPassword"
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="mt-1"
              placeholder="Confirm password"
            />
          </div>

          <Button type="submit" size="lg" disabled={isLoading} className="w-full">
            {isLoading ? "Creating account..." : "Create Account"}
          </Button>
        </form>

        <div className="text-center text-sm">
          <span className="text-muted-foreground">Already have an account? </span>
          <Link to="/login" className="text-page-accent hover:underline">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}
