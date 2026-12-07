"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Search, ShieldOff, UserPlus } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { DocumentShareRecord, SafeDocumentView, SharePermission } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

interface SharePanelProps {
  ownedDocuments: SafeDocumentView[];
  initialDocumentId?: string;
  mode?: "share" | "manage";
}

export function SharePanel({
  ownedDocuments,
  initialDocumentId,
  mode = "share",
}: SharePanelProps) {
  const [selectedDocId, setSelectedDocId] = useState<string>(
    initialDocumentId && ownedDocuments.some((d) => d.id === initialDocumentId)
      ? initialDocumentId
      : ownedDocuments[0]?.id || ""
  );
  const [emailQuery, setEmailQuery] = useState("");
  const [lookupResult, setLookupResult] = useState<{
    id: string;
    fullName: string;
    email: string;
  } | null>(null);
  const [lookupMessage, setLookupMessage] = useState<string | null>(null);
  const [permission, setPermission] = useState<SharePermission>("VIEW");
  const [shares, setShares] = useState<DocumentShareRecord[]>([]);
  const [loadingShares, setLoadingShares] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<DocumentShareRecord | null>(null);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadShares = useCallback(async (docId: string) => {
    if (!docId) {
      setShares([]);
      return;
    }
    setLoadingShares(true);
    setError(null);
    try {
      const res = await fetch(`/api/documents/${docId}/shares`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load shares");
        setShares([]);
        return;
      }
      setShares(data.shares || []);
    } catch {
      setError("Network error loading access list");
    } finally {
      setLoadingShares(false);
    }
  }, []);

  useEffect(() => {
    loadShares(selectedDocId);
  }, [selectedDocId, loadShares]);

  async function handleLookupUser() {
    setLookupMessage(null);
    setLookupResult(null);
    setError(null);
    const trimmed = emailQuery.trim();
    if (!trimmed) return;
    try {
      const res = await fetch(`/api/users/search?email=${encodeURIComponent(trimmed)}`);
      const data = await res.json();
      if (!res.ok) {
        setLookupMessage(data.error || "Lookup failed");
        return;
      }
      if (!data.user) {
        setLookupMessage("No eligible registered user found with that exact email.");
        return;
      }
      setLookupResult(data.user);
    } catch {
      setLookupMessage("Network error looking up user");
    }
  }

  async function handleGrantAccess(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedDocId) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(`/api/documents/${selectedDocId}/shares`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: emailQuery.trim(),
          permission,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to grant access");
        return;
      }
      setSuccess(`Granted ${permission} access to ${emailQuery.trim()}.`);
      setEmailQuery("");
      setLookupResult(null);
      setLookupMessage(null);
      await loadShares(selectedDocId);
    } catch {
      setError("Network error while granting access");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRevoke() {
    if (!selectedDocId || !revokeTarget) return;
    setRevoking(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch(
        `/api/documents/${selectedDocId}/shares/${revokeTarget.sharedWithUserId}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to revoke access");
        return;
      }
      setSuccess(
        `Immediately revoked access for ${revokeTarget.sharedWithEmail || revokeTarget.sharedWithUserId}.`
      );
      setRevokeTarget(null);
      await loadShares(selectedDocId);
    } catch {
      setError("Network error while revoking access");
    } finally {
      setRevoking(false);
    }
  }

  if (ownedDocuments.length === 0) {
    return (
      <Card>
        <CardContent className="py-10 text-center text-sm text-muted-foreground">
          You do not own any documents yet. Upload a document first before sharing access.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {success && <AlertBanner variant="success">{success}</AlertBanner>}

      <Card>
        <CardHeader>
          <CardTitle>Select Document</CardTitle>
          <CardDescription>
            Choose one of your private documents to grant or revoke recipient permissions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <select
            aria-label="Select document"
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          >
            {ownedDocuments.map((doc) => (
              <option key={doc.id} value={doc.id}>
                {doc.originalFilename} ({doc.activeShareCount ?? 0} active shares)
              </option>
            ))}
          </select>
        </CardContent>
      </Card>

      {mode === "share" && (
        <Card>
          <CardHeader>
            <CardTitle>Grant Access to Registered User</CardTitle>
            <CardDescription>
              Look up a registered TrustVault user by email and assign VIEW or DOWNLOAD permission.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleGrantAccess} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="recipient-email">Recipient Email</Label>
                  <div className="flex gap-2">
                    <Input
                      id="recipient-email"
                      type="email"
                      required
                      placeholder="colleague@company.com"
                      value={emailQuery}
                      onChange={(e) => setEmailQuery(e.target.value)}
                    />
                    <Button type="button" variant="outline" onClick={handleLookupUser}>
                      <Search className="h-4 w-4" />
                      Verify
                    </Button>
                  </div>
                  {lookupResult && (
                    <p className="flex items-center gap-1.5 text-xs text-emerald-400">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Verified user: <strong>{lookupResult.fullName}</strong> ({lookupResult.email})
                    </p>
                  )}
                  {lookupMessage && <p className="text-xs text-amber-300">{lookupMessage}</p>}
                </div>

                <div className="space-y-2">
                  <Label htmlFor="share-permission">Permission Level</Label>
                  <select
                    id="share-permission"
                    value={permission}
                    onChange={(e) => setPermission(e.target.value as SharePermission)}
                    className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                  >
                    <option value="VIEW">VIEW (Inline only — no download)</option>
                    <option value="DOWNLOAD">DOWNLOAD (View + Download)</option>
                  </select>
                </div>
              </div>

              <Button type="submit" variant="accent" disabled={submitting || !emailQuery.trim()}>
                <UserPlus className="h-4 w-4" />
                {submitting ? "Granting access..." : "Grant Access"}
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Access Control List</CardTitle>
          <CardDescription>
            Revoking a user takes effect immediately across all API endpoints and viewer sessions.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loadingShares ? (
            <p className="py-6 text-sm text-muted-foreground">Loading access list...</p>
          ) : shares.length === 0 ? (
            <p className="py-6 text-sm text-muted-foreground">
              This document is completely private. No users have been granted access.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Recipient</TableHead>
                  <TableHead>Permission</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Granted</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shares.map((share) => (
                  <TableRow key={share.id}>
                    <TableCell>
                      <div>
                        <p className="font-medium text-foreground">
                          {share.sharedWithName || "User"}
                        </p>
                        <p className="text-xs text-muted-foreground">{share.sharedWithEmail}</p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={share.permission === "DOWNLOAD" ? "green" : "amber"}>
                        {share.permission}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant={share.status === "ACTIVE" ? "blue" : "red"}>
                        {share.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {formatDateTime(share.createdAt)}
                    </TableCell>
                    <TableCell className="text-right">
                      {share.status === "ACTIVE" ? (
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => setRevokeTarget(share)}
                        >
                          <ShieldOff className="h-3.5 w-3.5" />
                          Revoke Access
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">
                          Revoked {share.revokedAt ? formatDateTime(share.revokedAt) : ""}
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Dialog open={Boolean(revokeTarget)} onOpenChange={(o) => !o && setRevokeTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Revoke document access immediately?</DialogTitle>
            <DialogDescription>
              <strong>{revokeTarget?.sharedWithEmail}</strong> will immediately lose all VIEW and
              DOWNLOAD access on every subsequent request.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRevokeTarget(null)} disabled={revoking}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleRevoke} disabled={revoking}>
              {revoking ? "Revoking..." : "Confirm Revoke"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
