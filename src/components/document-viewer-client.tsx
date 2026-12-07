"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Download, FileText, Lock, ShieldAlert } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
    <div className="space-y-5">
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

      {/* Dark-Framed Inspection Viewport */}
      <div className="overflow-hidden rounded-xl border border-slate-800 bg-[#060B18] shadow-lg">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5 text-slate-200">
          <div className="flex items-center gap-2.5">
            <FileText className="h-4 w-4 text-blue-400" />
            <span className="text-sm font-semibold text-white">{doc.originalFilename}</span>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-slate-400">
            <span>{doc.mimeType}</span>
            <span>{formatBytes(doc.fileSize)}</span>
            <span>{formatDateTime(doc.createdAt)}</span>
            <span>SHA-256: {doc.sha256Checksum.slice(0, 14)}...</span>
          </div>
        </div>

        <div className="bg-white">
          {isPdf ? (
            <iframe
              title={doc.originalFilename}
              src={canDownload ? viewUrl : `${viewUrl}#toolbar=0&navpanes=0`}
              className="h-[72vh] w-full border-0 bg-slate-100"
            />
          ) : isImage ? (
            <div className="flex min-h-[420px] items-center justify-center bg-slate-100 p-6">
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
              className="h-[60vh] w-full border-0 bg-white p-4"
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
        </div>
      </div>
    </div>
  );
}
