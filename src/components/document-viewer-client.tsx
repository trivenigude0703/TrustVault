"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Download, FileText, Lock, ShieldAlert } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { AccessLevel } from "@/lib/types";
import { formatBytes, formatDateTime } from "@/lib/utils";

interface ViewerDoc {
  id: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  sha256Checksum: string;
  createdAt: string;
  accessLevel: AccessLevel;
}

export function DocumentViewerClient({ doc }: { doc: ViewerDoc }) {
  const canDownload = doc.accessLevel === "OWNER" || doc.accessLevel === "DOWNLOAD";
  const viewUrl = `/api/documents/${doc.id}/view`;
  const isPdf = doc.mimeType === "application/pdf";
  const isImage = doc.mimeType === "image/png" || doc.mimeType === "image/jpeg";
  const isText = doc.mimeType === "text/plain";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="outline" size="sm">
          <Link href={doc.accessLevel === "OWNER" ? "/uploads" : "/shared"}>
            <ArrowLeft className="h-4 w-4" />
            Back to Documents
          </Link>
        </Button>

        <div className="flex items-center gap-2">
          <Badge variant={doc.accessLevel === "VIEW" ? "amber" : "green"}>
            Permission: {doc.accessLevel}
          </Badge>
          {canDownload && (
            <Button asChild variant="accent" size="sm">
              <a href={`/api/documents/${doc.id}/download`}>
                <Download className="h-4 w-4" />
                Download File
              </a>
            </Button>
          )}
        </div>
      </div>

      {doc.accessLevel === "VIEW" && (
        <AlertBanner variant="warning" title="View-Only Access Enforced">
          Download controls are disabled and the backend download endpoint is restricted for this
          share. Note: any browser-rendered content remains subject to client-side screen capture.
        </AlertBanner>
      )}

      <Card>
        <CardHeader className="border-b border-slate-100">
          <CardTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 text-blue-600" />
            {doc.originalFilename}
          </CardTitle>
          <div className="flex flex-wrap gap-4 pt-1 text-xs text-slate-500">
            <span>Type: {doc.mimeType}</span>
            <span>Size: {formatBytes(doc.fileSize)}</span>
            <span>Uploaded: {formatDateTime(doc.createdAt)}</span>
            <span className="font-mono">SHA-256: {doc.sha256Checksum.slice(0, 16)}...</span>
          </div>
        </CardHeader>
        <CardContent className="p-0">
          {isPdf ? (
            <iframe
              title={doc.originalFilename}
              src={canDownload ? viewUrl : `${viewUrl}#toolbar=0&navpanes=0`}
              className="h-[72vh] w-full rounded-b-xl border-0 bg-slate-100"
            />
          ) : isImage ? (
            <div className="flex min-h-[420px] items-center justify-center bg-slate-900/5 p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={viewUrl}
                alt={doc.originalFilename}
                className="max-h-[70vh] rounded-lg border border-slate-200 shadow-sm"
                onContextMenu={(e) => {
                  if (!canDownload) e.preventDefault();
                }}
              />
            </div>
          ) : isText ? (
            <iframe
              title={doc.originalFilename}
              src={viewUrl}
              sandbox=""
              className="h-[60vh] w-full rounded-b-xl border-0 bg-white p-4"
            />
          ) : (
            <div className="flex flex-col items-center justify-center gap-3 p-12 text-center">
              <ShieldAlert className="h-10 w-10 text-slate-400" />
              <p className="text-sm font-medium text-slate-900">
                Inline browser preview is not natively supported for {doc.mimeType}.
              </p>
              <p className="max-w-md text-xs text-slate-500">
                The document remains protected in private storage.{" "}
                {canDownload
                  ? "Use the Download File button above to open it locally."
                  : "Your current VIEW-only grant does not permit downloading."}
              </p>
              <div className="mt-2 flex items-center gap-1.5 text-xs text-slate-400">
                <Lock className="h-3.5 w-3.5" />
                Streamed exclusively after server authorization
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
