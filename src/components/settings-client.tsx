"use client";

import React, { useState } from "react";
import { KeyRound, Save } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { AuthenticatedUser } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

export function SettingsClient({ initialUser }: { initialUser: AuthenticatedUser }) {
  const [fullName, setFullName] = useState(initialUser.fullName);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPw, setSavingPw] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  async function handleProfileSave(e: React.FormEvent) {
    e.preventDefault();
    setSavingProfile(true);
    setProfileMsg(null);
    setProfileErr(null);
    try {
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fullName }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileErr(data.error || "Failed to update profile");
        return;
      }
      setProfileMsg("Profile name updated.");
    } catch {
      setProfileErr("Network error updating profile");
    } finally {
      setSavingProfile(false);
    }
  }

  async function handlePasswordUpdate(e: React.FormEvent) {
    e.preventDefault();
    setPwMsg(null);
    setPwErr(null);
    if (password !== confirmPassword) {
      setPwErr("Passwords do not match");
      return;
    }
    setSavingPw(true);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password, confirmPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setPwErr(data.error || "Failed to update password");
        return;
      }
      setPassword("");
      setConfirmPassword("");
      setPwMsg("Password updated successfully.");
    } catch {
      setPwErr("Network error updating password");
    } finally {
      setSavingPw(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Account Profile</CardTitle>
          <CardDescription>
            Role assignments are managed strictly server-side and cannot be modified by users.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {profileErr && <AlertBanner variant="error" className="mb-4">{profileErr}</AlertBanner>}
          {profileMsg && <AlertBanner variant="success" className="mb-4">{profileMsg}</AlertBanner>}

          <form onSubmit={handleProfileSave} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Email Address</Label>
                <Input value={initialUser.email} disabled />
              </div>
              <div className="space-y-1.5">
                <Label>Assigned Role</Label>
                <div className="flex h-9 items-center">
                  <Badge variant={initialUser.role === "ADMIN" ? "blue" : "slate"}>
                    {initialUser.role}
                  </Badge>
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="fullName">Full Name</Label>
              <Input
                id="fullName"
                required
                minLength={2}
                maxLength={120}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
              />
            </div>

            <p className="font-mono text-xs text-muted-foreground">
              Account created: {formatDateTime(initialUser.createdAt)}
            </p>

            <Button type="submit" variant="accent" disabled={savingProfile}>
              <Save className="h-4 w-4" />
              {savingProfile ? "Saving..." : "Save Changes"}
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Change Password</CardTitle>
          <CardDescription>
            Updating your password invalidates older sessions and requires strong credentials.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {pwErr && <AlertBanner variant="error" className="mb-4">{pwErr}</AlertBanner>}
          {pwMsg && <AlertBanner variant="success" className="mb-4">{pwMsg}</AlertBanner>}

          <form onSubmit={handlePasswordUpdate} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="newPassword">New Password</Label>
              <Input
                id="newPassword"
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="confirmNewPassword">Confirm New Password</Label>
              <Input
                id="confirmNewPassword"
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
              />
            </div>
            <Button type="submit" variant="outline" disabled={savingPw}>
              <KeyRound className="h-4 w-4" />
              {savingPw ? "Updating Password..." : "Update Password"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
