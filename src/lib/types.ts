export type UserRole = "USER" | "ADMIN";

export type SharePermission = "VIEW" | "DOWNLOAD";

export type ShareStatus = "ACTIVE" | "REVOKED";

export type AccessLevel = "OWNER" | "DOWNLOAD" | "VIEW";

export type AuditAction =
  | "LOGIN"
  | "UPLOAD"
  | "SHARE"
  | "REVOKE"
  | "VIEW"
  | "DOWNLOAD"
  | "DELETE"
  | "ACCESS_DENIED";

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  createdAt: string;
}

export interface DocumentRecord {
  id: string;
  ownerId: string;
  originalFilename: string;
  storagePath: string;
  mimeType: string;
  fileSize: number;
  sha256Checksum: string;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SafeDocumentView {
  id: string;
  ownerId: string;
  ownerName?: string;
  ownerEmail?: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  sha256Checksum: string;
  createdAt: string;
  updatedAt: string;
  accessLevel: AccessLevel;
  activeShareCount?: number;
  sharedAt?: string;
}

export interface DocumentShareRecord {
  id: string;
  documentId: string;
  ownerId: string;
  sharedWithUserId: string;
  sharedWithEmail?: string;
  sharedWithName?: string;
  permission: SharePermission;
  status: ShareStatus;
  createdAt: string;
  revokedAt: string | null;
}

export interface AuditLogEntry {
  id: string;
  seq: number;
  actorId: string | null;
  actorName?: string | null;
  actorEmail?: string | null;
  action: AuditAction;
  documentId: string | null;
  documentName?: string | null;
  targetUserId: string | null;
  targetUserName?: string | null;
  targetUserEmail?: string | null;
  timestamp: string;
  metadata: Record<string, unknown>;
  previousHash: string;
  entryHash: string;
}

export interface AuditIntegrityResult {
  valid: boolean;
  totalEntries: number;
  verifiedEntries: number;
  brokenAtSeq: number | null;
  brokenEntryId: string | null;
  reason: string | null;
  checkedAt: string;
}
