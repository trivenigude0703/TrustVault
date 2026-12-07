"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Download,
  Eye,
  FileText,
  History,
  KeyRound,
  Share2,
  Trash2,
} from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { SafeDocumentView } from "@/lib/types";
import { formatBytes, formatDateTime } from "@/lib/utils";

interface DocumentTableProps {
  mode: "owned" | "shared";
  documents: SafeDocumentView[];
  onDeleted?: (deletedId: string) => void;
}

export function DocumentTable({ mode, documents, onDeleted }: DocumentTableProps) {
  const [confirmDoc, setConfirmDoc] = useState<SafeDocumentView | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleConfirmDelete() {
    if (!confirmDoc) return;
    setDeleting(true);
    setError(null);
    try {
      const res = await fetch(`/api/documents/${confirmDoc.id}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Failed to delete document");
        return;
      }
      setSuccess(`Deleted "${confirmDoc.originalFilename}" and revoked all active shares.`);
      onDeleted?.(confirmDoc.id);
      setConfirmDoc(null);
    } catch {
      setError("Network error while deleting document");
    } finally {
      setDeleting(false);
    }
  }

  if (documents.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center">
        <FileText className="mx-auto h-10 w-10 text-muted-foreground" />
        <h3 className="mt-3 text-base font-semibold text-foreground">
          {mode === "owned" ? "No uploaded documents yet" : "No documents shared with you"}
        </h3>
        <p className="mt-1 text-sm text-muted-foreground">
          {mode === "owned"
            ? "Upload a confidential file to store it privately and control access per user."
            : "Documents explicitly shared with your account by their owners will appear here."}
        </p>
        {mode === "owned" && (
          <Button asChild variant="accent" className="mt-4">
            <Link href="/upload">Upload Document</Link>
          </Button>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {success && <AlertBanner variant="success">{success}</AlertBanner>}

      <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Document Name</TableHead>
              {mode === "owned" ? (
                <>
                  <TableHead>File Type</TableHead>
                  <TableHead>File Size</TableHead>
                  <TableHead>Upload Date</TableHead>
                  <TableHead>Sharing Status</TableHead>
                </>
              ) : (
                <>
                  <TableHead>Owner</TableHead>
                  <TableHead>Permission</TableHead>
                  <TableHead>Shared Date</TableHead>
                </>
              )}
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {documents.map((doc) => (
              <TableRow key={doc.id}>
                <TableCell className="font-medium text-foreground">
                  <div className="flex items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-blue-400" />
                    <span className="max-w-[240px] truncate" title={doc.originalFilename}>
                      {doc.originalFilename}
                    </span>
                  </div>
                </TableCell>

                {mode === "owned" ? (
                  <>
                    <TableCell>
                      <Badge variant="slate">{doc.mimeType.split("/").pop()?.toUpperCase()}</Badge>
                    </TableCell>
                    <TableCell className="font-mono text-xs">{formatBytes(doc.fileSize)}</TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {formatDateTime(doc.createdAt)}
                    </TableCell>
                    <TableCell>
                      {doc.activeShareCount && doc.activeShareCount > 0 ? (
                        <Badge variant="blue">Shared ({doc.activeShareCount})</Badge>
                      ) : (
                        <Badge variant="slate">Private</Badge>
                      )}
                    </TableCell>
                  </>
                ) : (
                  <>
                    <TableCell>
                      <div className="text-sm">
                        <p className="font-medium text-foreground">{doc.ownerName || "Owner"}</p>
                        {doc.ownerEmail && (
                          <p className="text-xs text-muted-foreground">{doc.ownerEmail}</p>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={doc.accessLevel === "DOWNLOAD" ? "green" : "amber"}>
                        {doc.accessLevel}
                      </Badge>
                    </TableCell>
                    <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                      {formatDateTime(doc.sharedAt || doc.createdAt)}
                    </TableCell>
                  </>
                )}

                <TableCell className="text-right">
                  <div className="flex flex-wrap items-center justify-end gap-1.5">
                    <Button asChild variant="outline" size="sm">
                      <Link href={`/documents/${doc.id}`} prefetch={false}>
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </Link>
                    </Button>

                    {(mode === "owned" || doc.accessLevel === "DOWNLOAD") && (
                      <Button asChild variant="outline" size="sm">
                        <a href={`/api/documents/${doc.id}/download`}>
                          <Download className="h-3.5 w-3.5" />
                          Download
                        </a>
                      </Button>
                    )}

                    {mode === "owned" && (
                      <>
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/share?documentId=${doc.id}`} prefetch={false}>
                            <Share2 className="h-3.5 w-3.5" />
                            Share
                          </Link>
                        </Button>
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/manage-access?documentId=${doc.id}`} prefetch={false}>
                            <KeyRound className="h-3.5 w-3.5" />
                            Access
                          </Link>
                        </Button>
                        <Button asChild variant="outline" size="sm">
                          <Link href={`/audit?documentId=${doc.id}`} prefetch={false}>
                            <History className="h-3.5 w-3.5" />
                            Audit
                          </Link>
                        </Button>
                        <Button
                          variant="destructive"
                          size="sm"
                          onClick={() => setConfirmDoc(doc)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Dialog open={Boolean(confirmDoc)} onOpenChange={(open) => !open && setConfirmDoc(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete confidential document?</DialogTitle>
            <DialogDescription>
              This will permanently remove <strong>{confirmDoc?.originalFilename}</strong> from
              private storage, immediately revoke all active user shares, and record a DELETE
              event in the tamper-evident audit trail.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDoc(null)} disabled={deleting}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleConfirmDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Confirm Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
