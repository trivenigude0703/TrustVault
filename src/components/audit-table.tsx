"use client";

import React, { useCallback, useEffect, useState } from "react";
import { RefreshCw, Search, ShieldAlert, ShieldCheck } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { AuditIntegrityResult, AuditLogEntry } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

interface AuditTableProps {
  scope: "owner" | "admin";
  initialDocumentId?: string;
}

const ACTION_OPTIONS = [
  "ALL",
  "LOGIN",
  "UPLOAD",
  "SHARE",
  "REVOKE",
  "VIEW",
  "DOWNLOAD",
  "DELETE",
  "ACCESS_DENIED",
];

export function AuditTable({ scope, initialDocumentId = "" }: AuditTableProps) {
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const [actionFilter, setActionFilter] = useState("ALL");
  const [documentFilter, setDocumentFilter] = useState(initialDocumentId);
  const [userFilter, setUserFilter] = useState("");
  const [fromFilter, setFromFilter] = useState("");
  const [toFilter, setToFilter] = useState("");
  const [searchFilter, setSearchFilter] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [integrity, setIntegrity] = useState<AuditIntegrityResult | null>(null);
  const [verifying, setVerifying] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        scope,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (actionFilter !== "ALL") qs.set("action", actionFilter);
      if (documentFilter.trim()) qs.set("documentId", documentFilter.trim());
      if (userFilter.trim()) qs.set("userId", userFilter.trim());
      if (fromFilter) qs.set("from", fromFilter);
      if (toFilter) qs.set("to", toFilter);
      if (searchFilter.trim()) qs.set("search", searchFilter.trim());

      const res = await fetch(`/api/audit?${qs.toString()}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to load audit trail");
        return;
      }
      setEntries(data.entries || []);
      setTotal(data.total || 0);
    } catch {
      setError("Network error loading audit logs");
    } finally {
      setLoading(false);
    }
  }, [scope, page, actionFilter, documentFilter, userFilter, fromFilter, toFilter, searchFilter]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  async function handleVerifyIntegrity() {
    setVerifying(true);
    setError(null);
    try {
      const res = await fetch("/api/audit/verify");
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to verify audit integrity");
        return;
      }
      setIntegrity(data.integrity);
    } catch {
      setError("Network error verifying hash chain");
    } finally {
      setVerifying(false);
    }
  }

  function actionBadgeVariant(action: string): "blue" | "green" | "amber" | "red" | "slate" {
    switch (action) {
      case "UPLOAD":
      case "LOGIN":
        return "blue";
      case "SHARE":
      case "DOWNLOAD":
        return "green";
      case "VIEW":
        return "slate";
      case "REVOKE":
        return "amber";
      case "DELETE":
      case "ACCESS_DENIED":
        return "red";
      default:
        return "slate";
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-blue-400" />
              Cryptographic Hash-Chain Verification
            </CardTitle>
            <CardDescription>
              Audit logs are strictly append-only at the database layer and chained with HMAC-SHA256.
            </CardDescription>
          </div>
          <Button variant="accent" onClick={handleVerifyIntegrity} disabled={verifying}>
            <RefreshCw className={verifying ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            {verifying ? "Verifying Chain..." : "Verify Integrity"}
          </Button>
        </CardHeader>
        {integrity && (
          <CardContent>
            {integrity.valid ? (
              <AlertBanner variant="success" title="Audit Chain Verified Intact">
                Verified {integrity.verifiedEntries} of {integrity.totalEntries} sequential audit
                records with zero hash mismatches (checked {formatDateTime(integrity.checkedAt)}).
              </AlertBanner>
            ) : (
              <AlertBanner variant="error" title="Tampering Detected in Audit Chain">
                Verification failed at sequence #{integrity.brokenAtSeq} (entry{" "}
                <code>{integrity.brokenEntryId}</code>): {integrity.reason}
              </AlertBanner>
            )}
          </CardContent>
        )}
      </Card>

      {error && <AlertBanner variant="error">{error}</AlertBanner>}

      <Card>
        <CardContent className="pt-6">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
            <div className="lg:col-span-2">
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search actor, email, document..."
                  value={searchFilter}
                  onChange={(e) => {
                    setPage(1);
                    setSearchFilter(e.target.value);
                  }}
                  className="pl-8"
                />
              </div>
            </div>
            <select
              aria-label="Filter by action"
              value={actionFilter}
              onChange={(e) => {
                setPage(1);
                setActionFilter(e.target.value);
              }}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground"
            >
              {ACTION_OPTIONS.map((a) => (
                <option key={a} value={a}>
                  {a === "ALL" ? "All Actions" : a}
                </option>
              ))}
            </select>
            <Input
              placeholder="Document UUID"
              value={documentFilter}
              onChange={(e) => {
                setPage(1);
                setDocumentFilter(e.target.value);
              }}
            />
            <Input
              type="date"
              aria-label="From date"
              value={fromFilter}
              onChange={(e) => {
                setPage(1);
                setFromFilter(e.target.value);
              }}
            />
            <Input
              type="date"
              aria-label="To date"
              value={toFilter}
              onChange={(e) => {
                setPage(1);
                setToFilter(e.target.value);
              }}
            />
          </div>
          {userFilter && (
            <div className="mt-2 flex items-center gap-2 text-xs text-muted-foreground">
              <span>Filtering user ID: {userFilter}</span>
              <button
                type="button"
                className="text-blue-400 underline"
                onClick={() => setUserFilter("")}
              >
                Clear
              </button>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Seq</TableHead>
              <TableHead>Actor</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Document</TableHead>
              <TableHead>Target User</TableHead>
              <TableHead>Timestamp</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Integrity Hash</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  Loading chronological audit events...
                </TableCell>
              </TableRow>
            ) : entries.length === 0 ? (
              <TableRow>
                <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                  No matching audit records found.
                </TableCell>
              </TableRow>
            ) : (
              entries.map((entry) => (
                <TableRow key={entry.id}>
                  <TableCell className="font-mono text-xs text-muted-foreground">
                    #{entry.seq}
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">
                      <p className="font-medium text-foreground">
                        {entry.actorName || entry.actorId || "System"}
                      </p>
                      {entry.actorEmail && (
                        <p className="text-xs text-muted-foreground">{entry.actorEmail}</p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={actionBadgeVariant(entry.action)}>{entry.action}</Badge>
                  </TableCell>
                  <TableCell className="max-w-[200px] truncate">
                    {entry.documentName || (entry.documentId ? entry.documentId.slice(0, 8) : "—")}
                  </TableCell>
                  <TableCell className="text-muted-foreground">
                    {entry.targetUserEmail || entry.targetUserName || "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                    {formatDateTime(entry.timestamp)}
                  </TableCell>
                  <TableCell>
                    {entry.action === "ACCESS_DENIED" ? (
                      <Badge variant="red">BLOCKED</Badge>
                    ) : (
                      <Badge variant="green">RECORDED</Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {integrity ? (
                      integrity.valid || (integrity.brokenAtSeq && entry.seq < integrity.brokenAtSeq) ? (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          {entry.entryHash.slice(0, 10)}...
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 font-mono text-xs text-red-400">
                          <ShieldAlert className="h-3.5 w-3.5" />
                          TAMPERED
                        </span>
                      )
                    ) : (
                      <span className="font-mono text-xs text-muted-foreground" title={entry.entryHash}>
                        {entry.entryHash.slice(0, 12)}...
                      </span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Showing page {page} of {totalPages} ({total} total events)
        </span>
        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
