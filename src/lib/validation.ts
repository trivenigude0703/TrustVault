import { z } from "zod";

export const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
    email: z.string().trim().email("Please enter a valid email address").max(254).toLowerCase(),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128, "Password must be 128 characters or fewer")
      .regex(/[A-Za-z]/, "Password must contain at least one letter")
      .regex(/[0-9]/, "Password must contain at least one number"),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required").toLowerCase(),
  password: z.string().min(1, "Password is required").max(128),
});

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email("Valid email is required").toLowerCase(),
});

export const resetPasswordSchema = z
  .object({
    token: z.string().min(1).optional(),
    password: z
      .string()
      .min(8, "Password must be at least 8 characters")
      .max(128)
      .regex(/[A-Za-z]/, "Password must contain at least one letter")
      .regex(/[0-9]/, "Password must contain at least one number"),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const updateProfileSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Full name must be at least 2 characters")
      .max(120, "Full name must be 120 characters or fewer"),
  })
  .strict(); // Rejects extra fields like "role"

export const shareRequestSchema = z
  .object({
    email: z.string().trim().email("Valid recipient email is required").toLowerCase(),
    permission: z.enum(["VIEW", "DOWNLOAD"]),
  })
  .strict();

export const ALLOWED_EXTENSIONS: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".txt": "text/plain",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
};

export function sanitizeFilename(rawName: string): string {
  const base = rawName.split(/[/\\]/).pop() || "document";
  const cleaned = base
    .replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, "_")
    .replace(/^\.+/, "")
    .trim();
  return (cleaned || "document").slice(0, 255);
}

export function getExtension(filename: string): string {
  const idx = filename.lastIndexOf(".");
  if (idx === -1) return "";
  return filename.slice(idx).toLowerCase();
}

export interface FileValidationResult {
  ok: boolean;
  error?: string;
  mimeType?: string;
  sanitizedFilename?: string;
}

/**
 * Validates BOTH the file extension AND actual binary magic bytes/content
 * so renamed executables, HTML/SVG XSS payloads, or unsupported formats are rejected.
 */
export function validateUploadedFile(
  originalFilename: string,
  buffer: Buffer,
  maxBytes: number
): FileValidationResult {
  const sanitized = sanitizeFilename(originalFilename);
  const ext = getExtension(sanitized);

  const expectedMime = ALLOWED_EXTENSIONS[ext];
  if (!expectedMime) {
    return {
      ok: false,
      error: `Unsupported file type "${ext || "unknown"}". Allowed formats: PDF, DOC, DOCX, TXT, PNG, JPG.`,
    };
  }

  if (buffer.length === 0) {
    return { ok: false, error: "Uploaded file is empty." };
  }

  if (buffer.length > maxBytes) {
    return {
      ok: false,
      error: `File exceeds maximum allowed size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }

  // Magic-byte content inspection
  if (ext === ".pdf") {
    if (buffer.length < 5 || buffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return { ok: false, error: "File content does not match PDF signature (%PDF-)." };
    }
  } else if (ext === ".png") {
    const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.length < 8 || !buffer.subarray(0, 8).equals(pngSig)) {
      return { ok: false, error: "File content does not match PNG signature." };
    }
  } else if (ext === ".jpg" || ext === ".jpeg") {
    if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
      return { ok: false, error: "File content does not match JPEG signature." };
    }
  } else if (ext === ".doc") {
    const oleSig = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    if (buffer.length < 8 || !buffer.subarray(0, 8).equals(oleSig)) {
      return { ok: false, error: "File content does not match DOC (OLE2) signature." };
    }
  } else if (ext === ".docx") {
    const zipSig = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    if (buffer.length < 4 || !buffer.subarray(0, 4).equals(zipSig)) {
      return { ok: false, error: "File content does not match DOCX (OOXML ZIP) signature." };
    }
  } else if (ext === ".txt") {
    // Reject binary files masquerading as .txt (any NUL byte)
    if (buffer.includes(0x00)) {
      return { ok: false, error: "Text file contains binary NUL bytes." };
    }
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    } catch {
      return { ok: false, error: "Text file must be valid UTF-8 text." };
    }
  }

  return {
    ok: true,
    mimeType: expectedMime,
    sanitizedFilename: sanitized,
  };
}
