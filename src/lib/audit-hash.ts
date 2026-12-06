import crypto from "crypto";
import type { AuditAction, AuditIntegrityResult, AuditLogEntry } from "./types";

export const GENESIS_PREVIOUS_HASH = "0".repeat(64);

/**
 * Canonical deterministic JSON serialization matching PostgreSQL tv_canonical_jsonb(jsonb).
 * Object keys are sorted using UTF-16 code unit / ASCII order.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) {
    return "[" + value.map((item) => canonicalJson(item)).join(",") + "]";
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  return (
    "{" +
    keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(",") +
    "}"
  );
}

export interface HashInput {
  seq: number;
  id: string;
  actorId: string | null;
  action: AuditAction;
  documentId: string | null;
  targetUserId: string | null;
  timestampIso: string;
  metadata: Record<string, unknown>;
  previousHash: string;
  hmacSecret: string;
}

export function normalizeUtcTimestampIso(ts: string | Date): string {
  const d = typeof ts === "string" ? new Date(ts) : ts;
  return d.toISOString();
}

export function computeAuditEntryHash(input: HashInput): string {
  const tsIso = normalizeUtcTimestampIso(input.timestampIso);
  const payload = [
    "v1",
    String(input.seq),
    input.id,
    input.actorId ?? "",
    input.action,
    input.documentId ?? "",
    input.targetUserId ?? "",
    tsIso,
    canonicalJson(input.metadata ?? {}),
    input.previousHash,
  ].join("|");

  return crypto
    .createHmac("sha256", Buffer.from(input.hmacSecret, "utf8"))
    .update(Buffer.from(payload, "utf8"))
    .digest("hex");
}

/**
 * Verifies the complete tamper-evident audit hash chain in chronological seq order.
 * Detects modified fields, inserted/reordered rows, broken previous_hash links,
 * or deleted middle entries.
 */
export function verifyAuditChain(
  entries: AuditLogEntry[],
  hmacSecret: string
): AuditIntegrityResult {
  const checkedAt = new Date().toISOString();
  const sorted = [...entries].sort((a, b) => a.seq - b.seq);

  if (sorted.length === 0) {
    return {
      valid: true,
      totalEntries: 0,
      verifiedEntries: 0,
      brokenAtSeq: null,
      brokenEntryId: null,
      reason: null,
      checkedAt,
    };
  }

  let expectedPreviousHash = GENESIS_PREVIOUS_HASH;
  let verifiedEntries = 0;

  for (const entry of sorted) {
    if (entry.previousHash !== expectedPreviousHash) {
      return {
        valid: false,
        totalEntries: sorted.length,
        verifiedEntries,
        brokenAtSeq: entry.seq,
        brokenEntryId: entry.id,
        reason: `Previous hash mismatch at seq=${entry.seq} (expected ${expectedPreviousHash.slice(0, 12)}..., got ${entry.previousHash.slice(0, 12)}...)`,
        checkedAt,
      };
    }

    const expectedHash = computeAuditEntryHash({
      seq: entry.seq,
      id: entry.id,
      actorId: entry.actorId,
      action: entry.action,
      documentId: entry.documentId,
      targetUserId: entry.targetUserId,
      timestampIso: entry.timestamp,
      metadata: entry.metadata ?? {},
      previousHash: entry.previousHash,
      hmacSecret,
    });

    const a = Buffer.from(entry.entryHash, "utf8");
    const b = Buffer.from(expectedHash, "utf8");
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return {
        valid: false,
        totalEntries: sorted.length,
        verifiedEntries,
        brokenAtSeq: entry.seq,
        brokenEntryId: entry.id,
        reason: `HMAC-SHA256 verification failed at seq=${entry.seq}; record payload appears tampered`,
        checkedAt,
      };
    }

    expectedPreviousHash = entry.entryHash;
    verifiedEntries += 1;
  }

  return {
    valid: true,
    totalEntries: sorted.length,
    verifiedEntries,
    brokenAtSeq: null,
    brokenEntryId: null,
    reason: null,
    checkedAt,
  };
}
