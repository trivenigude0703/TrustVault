"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Lock } from "lucide-react";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatBytes } from "@/lib/utils";

export function UploadClient() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) {
      setError("Please select a document to upload.");
      return;
    }

    setUploading(true);
    setError(null);
    setSuccess(null);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/documents", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Upload failed");
        return;
      }
      setSuccess(`Uploaded "${data.document.originalFilename}" privately.`);
      setFile(null);
      router.push("/uploads");
      router.refresh();
    } catch {
      setError("Network error while uploading document");
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Lock className="h-5 w-5 text-blue-400" />
            Private Document Upload
          </CardTitle>
          <CardDescription>
            Supported formats: PDF, DOC, DOCX, TXT, PNG, JPG (up to 10 MB). Every upload is
            private by default and logged in the audit trail.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <AlertBanner variant="error" className="mb-4">
              {error}
            </AlertBanner>
          )}
          {success && (
            <AlertBanner variant="success" className="mb-4">
              {success}
            </AlertBanner>
          )}

          <form onSubmit={handleUpload} className="space-y-5">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-border bg-muted/40 px-6 py-10 text-center transition hover:border-blue-500 hover:bg-blue-500/5">
              <FileUp className="h-9 w-9 text-blue-400" />
              <span className="mt-3 text-sm font-medium text-foreground">
                {file ? file.name : "Click to select a confidential document"}
              </span>
              <span className="mt-1 text-xs text-muted-foreground">
                {file
                  ? `${formatBytes(file.size)} · ${file.type || "verified on server"}`
                  : "PDF, DOC, DOCX, TXT, PNG, JPG · Max 10 MB"}
              </span>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.txt,.png,.jpg,.jpeg"
                className="sr-only"
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </label>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                variant="outline"
                onClick={() => router.push("/uploads")}
                disabled={uploading}
              >
                Cancel
              </Button>
              <Button type="submit" variant="accent" disabled={uploading || !file}>
                <FileUp className="h-4 w-4" />
                {uploading ? "Validating & Encrypting..." : "Upload Privately"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
