"use client";

import React, { useState } from "react";
import { DocumentTable } from "@/components/document-table";
import type { SafeDocumentView } from "@/lib/types";

export function UploadsClient({ initialDocuments }: { initialDocuments: SafeDocumentView[] }) {
  const [docs, setDocs] = useState(initialDocuments);
  return (
    <DocumentTable
      mode="owned"
      documents={docs}
      onDeleted={(deletedId) => setDocs((prev) => prev.filter((d) => d.id !== deletedId))}
    />
  );
}
