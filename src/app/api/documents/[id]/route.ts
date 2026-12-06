import { NextResponse } from "next/server";
import { buildRequestMetadata, enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import {
  authorizeDocumentDelete,
  getDocumentForUser,
  requireAuthenticatedUser,
} from "@/lib/security";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;
    const { document, accessLevel } = await getDocumentForUser(user, id);

    // Explicitly strip storagePath so internal storage keys are never leaked
    return NextResponse.json(
      {
        document: {
          id: document.id,
          ownerId: document.ownerId,
          originalFilename: document.originalFilename,
          mimeType: document.mimeType,
          fileSize: document.fileSize,
          sha256Checksum: document.sha256Checksum,
          createdAt: document.createdAt,
          updatedAt: document.updatedAt,
          accessLevel,
        },
      },
      { status: 200 }
    );
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    enforceCsrfOrThrow(request);
    const user = await requireAuthenticatedUser(request);
    const { id } = await context.params;
    const deleted = await authorizeDocumentDelete(user, id, buildRequestMetadata(request));
    return NextResponse.json({ ok: true, id: deleted.id }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
