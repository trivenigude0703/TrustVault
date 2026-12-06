import { NextResponse } from "next/server";
import { buildRequestMetadata, enforceCsrfOrThrow, handleApiError } from "@/lib/api-helpers";
import { getAppConfig } from "@/lib/env";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  listDocumentsForUser,
  requireAuthenticatedUser,
  SecurityError,
  uploadPrivateDocument,
} from "@/lib/security";
import { validateUploadedFile } from "@/lib/validation";

export async function GET(request: Request) {
  try {
    const user = await requireAuthenticatedUser(request);
    const result = await listDocumentsForUser(user);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(request: Request) {
  try {
    enforceCsrfOrThrow(request);
    const user = await requireAuthenticatedUser(request);

    if (process.env.NODE_ENV !== "test") {
      const rl = checkRateLimit(`upload:${user.id}:${getClientIp(request)}`, 30, 60_000);
      if (!rl.allowed) {
        throw new SecurityError(429, "RATE_LIMITED", "Upload rate limit exceeded. Please wait a moment.");
      }
    }

    const config = getAppConfig();
    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredBytes = Number(contentLengthHeader);
      if (Number.isFinite(declaredBytes) && declaredBytes > config.maxUploadBytes + 64 * 1024) {
        throw new SecurityError(
          413,
          "FILE_TOO_LARGE",
          `File exceeds maximum allowed size of ${Math.round(config.maxUploadBytes / (1024 * 1024))} MB.`
        );
      }
    }

    const formData = await request.formData().catch(() => null);
    if (!formData) {
      throw new SecurityError(400, "INVALID_FORM_DATA", "Expected multipart/form-data with a 'file' field");
    }

    const fileEntry = formData.get("file");
    if (!fileEntry || !(fileEntry instanceof File)) {
      throw new SecurityError(400, "MISSING_FILE", "A valid file must be provided");
    }

    if (fileEntry.size > config.maxUploadBytes) {
      throw new SecurityError(
        413,
        "FILE_TOO_LARGE",
        `File exceeds maximum allowed size of ${Math.round(config.maxUploadBytes / (1024 * 1024))} MB.`
      );
    }

    const arrayBuffer = await fileEntry.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const validation = validateUploadedFile(fileEntry.name, buffer, config.maxUploadBytes);
    if (!validation.ok || !validation.mimeType || !validation.sanitizedFilename) {
      throw new SecurityError(400, "INVALID_FILE", validation.error || "Invalid uploaded file");
    }

    const document = await uploadPrivateDocument({
      owner: user,
      filename: validation.sanitizedFilename,
      mimeType: validation.mimeType,
      buffer,
      metadata: buildRequestMetadata(request),
    });

    return NextResponse.json({ document }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
