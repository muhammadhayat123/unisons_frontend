"use client";

import { useState, useCallback } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { authService } from "../lib/api";
import Toast from "../components/ui/Toast";

interface ToastState {
  message: string;
  type: "success" | "error";
}

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<"verify" | "reset">("verify");
  const [email, setEmail] = useState("");
  const [verifiedEmail, setVerifiedEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [emailError, setEmailError] = useState<string | undefined>(undefined);
  const [passwordErrors, setPasswordErrors] = useState<{
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [toast, setToast] = useState<ToastState | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const dismissToast = useCallback(() => setToast(null), []);

  function validateEmail(value: string): string | undefined {
    if (!value.trim()) {
      return "Email is required.";
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())) {
      return "Please enter a valid email address.";
    }
    return undefined;
  }

  async function handleVerifyEmail(e: React.FormEvent) {
    e.preventDefault();
    const err = validateEmail(email);
    if (err) {
      setEmailError(err);
      return;
    }

    setIsLoading(true);
    try {
      const res = await authService.verifyEmail({ email: email.trim() });
      setVerifiedEmail(res.email || email.trim());
      setStep("reset");
      setToast({
        message: "Email verified! Please enter your new password below.",
        type: "success",
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "No account found with this email address.";
      setToast({ message, type: "error" });
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSaveNewPassword(e: React.FormEvent) {
    e.preventDefault();
    const errs: { newPassword?: string; confirmPassword?: string } = {};

    if (!newPassword.trim()) {
      errs.newPassword = "New password is required.";
    }
    if (!confirmPassword.trim()) {
      errs.confirmPassword = "Please confirm your new password.";
    } else if (newPassword !== confirmPassword) {
      errs.confirmPassword = "Passwords do not match.";
    }

    if (Object.keys(errs).length > 0) {
      setPasswordErrors(errs);
      return;
    }

    setIsLoading(true);
    try {
      await authService.updatePasswordDirect({
        email: verifiedEmail,
        new_password: newPassword,
        confirm_password: confirmPassword,
      });

      setToast({
        message: "Password updated successfully!",
        type: "success",
      });

      setTimeout(() => {
        router.push("/login");
      }, 1200);
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : "Failed to update password.";
      setToast({ message, type: "error" });
    } finally {
      setIsLoading(false);
    }
  }

  const inputBaseClass =
    "w-full rounded-xl border border-gray-400/80 bg-white/40 px-4 py-3.5 text-base font-semibold text-black placeholder:text-gray-600 placeholder:font-normal outline-none backdrop-blur-md transition-all focus:border-orange-600 focus:bg-white/60 focus:ring-4 focus:ring-orange-500/20";

  return (
    <div className="page-bg flex min-h-screen items-center justify-center px-4 py-12">
      {toast && (
        <Toast message={toast.message} type={toast.type} onClose={dismissToast} />
      )}

      <div className="w-full max-w-lg">
        <div className="rounded-3xl border border-white/40 bg-white/20 backdrop-blur-xl shadow-2xl px-6 py-8 sm:px-10 sm:py-12">
          {/* Logo Section */}
          <div className="mb-8 flex flex-col items-center gap-4">
            <Image
              src="/logo.png"
              alt="Unisons Logo"
              width={220}
              height={62}
              className="h-14 sm:h-16 w-auto object-contain"
              priority
            />
            <div className="w-full border-t border-gray-300/40" />
            <div className="text-center">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-gray-950">
                Forgot Password
              </h1>
              <p className="mt-2 text-sm font-medium text-gray-700">
                {step === "verify"
                  ? "Enter your registered email address to reset your password"
                  : `Set a new password for ${verifiedEmail}`}
              </p>
            </div>
          </div>

          {step === "verify" ? (
            <form onSubmit={handleVerifyEmail} noValidate className="flex flex-col gap-6">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="email" className="text-sm font-bold text-gray-900">
                  Registered Email
                </label>
                <input
                  id="email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="john@example.com"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError(undefined);
                  }}
                  className={`${inputBaseClass} ${
                    emailError ? "border-red-500 ring-2 ring-red-300" : ""
                  }`}
                />
                {emailError && (
                  <p className="text-xs font-semibold text-red-600" role="alert">
                    {emailError}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3.5 text-base font-bold text-white shadow-lg transition-all hover:bg-orange-700 hover:shadow-orange-600/30 focus:outline-none focus:ring-4 focus:ring-orange-500/40 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoading ? (
                  <>
                    <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    Verifying Email…
                  </>
                ) : (
                  "Verify Email"
                )}
              </button>

              <div className="text-center mt-2">
                <Link
                  href="/login"
                  className="text-sm font-bold text-orange-600 hover:text-orange-700 hover:underline transition-colors"
                >
                  ← Back to Sign In
                </Link>
              </div>
            </form>
          ) : (
            <form onSubmit={handleSaveNewPassword} noValidate className="flex flex-col gap-6">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="newPassword" className="text-sm font-bold text-gray-900">
                  New Password
                </label>
                <input
                  id="newPassword"
                  name="newPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Enter new password"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    if (passwordErrors.newPassword) {
                      setPasswordErrors((prev) => ({ ...prev, newPassword: undefined }));
                    }
                  }}
                  className={`${inputBaseClass} ${
                    passwordErrors.newPassword ? "border-red-500 ring-2 ring-red-300" : ""
                  }`}
                />
                {passwordErrors.newPassword && (
                  <p className="text-xs font-semibold text-red-600" role="alert">
                    {passwordErrors.newPassword}
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-1.5">
                <label htmlFor="confirmPassword" className="text-sm font-bold text-gray-900">
                  Confirm New Password
                </label>
                <input
                  id="confirmPassword"
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  placeholder="Confirm new password"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (passwordErrors.confirmPassword) {
                      setPasswordErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                    }
                  }}
                  className={`${inputBaseClass} ${
                    passwordErrors.confirmPassword ? "border-red-500 ring-2 ring-red-300" : ""
                  }`}
                />
                {passwordErrors.confirmPassword && (
                  <p className="text-xs font-semibold text-red-600" role="alert">
                    {passwordErrors.confirmPassword}
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={isLoading}
                className="mt-2 flex w-full items-center justify-center gap-2 rounded-xl bg-orange-600 px-5 py-3.5 text-base font-bold text-white shadow-lg transition-all hover:bg-orange-700 hover:shadow-orange-600/30 focus:outline-none focus:ring-4 focus:ring-orange-500/40 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isLoading ? (
                  <>
                    <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
                    </svg>
                    Saving New Password…
                  </>
                ) : (
                  "Save New Password"
                )}
              </button>

              <div className="flex items-center justify-between text-center mt-2">
                <button
                  type="button"
                  onClick={() => {
                    setStep("verify");
                    setNewPassword("");
                    setConfirmPassword("");
                    setPasswordErrors({});
                  }}
                  className="text-xs font-bold text-gray-700 hover:text-orange-600 hover:underline transition-colors"
                >
                  Change Email
                </button>
                <Link
                  href="/login"
                  className="text-sm font-bold text-orange-600 hover:text-orange-700 hover:underline transition-colors"
                >
                  ← Back to Sign In
                </Link>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
