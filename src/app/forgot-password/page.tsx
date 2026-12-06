"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Lock, Mail } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMessage(null);
    setError(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Unable to process password reset request");
        return;
      }
      setMessage(data.message);
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center justify-center gap-2.5 text-white">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600">
            <Lock className="h-5 w-5" />
          </div>
          <span className="text-xl font-bold tracking-tight">TrustVault</span>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Reset your password</CardTitle>
            <CardDescription>
              Enter your registered email address to receive a password recovery link.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {message && (
              <AlertBanner variant="success" className="mb-4">
                {message}
              </AlertBanner>
            )}
            {error && (
              <AlertBanner variant="error" className="mb-4">
                {error}
              </AlertBanner>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  required
                  placeholder="alice@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <Button type="submit" variant="accent" className="w-full" disabled={loading}>
                <Mail className="h-4 w-4" />
                {loading ? "Sending instructions..." : "Send Reset Link"}
              </Button>
            </form>

            <p className="mt-5 text-center text-sm text-slate-600">
              Remembered your password?{" "}
              <Link href="/login" className="font-medium text-blue-600 hover:underline">
                Back to Sign in
              </Link>
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
