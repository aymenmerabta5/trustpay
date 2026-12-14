import "server-only";
import { createOwnedStorageService, StorageServiceError } from "@repo/services/storage";
import type { OwnedStoredObject, StorageActor } from "@repo/services/storage";
import { postgresOwnedStorageAdapter } from "../adapters/storage/postgres";
import type { ApiContext } from "../context";

const MAX_CONCURRENT_UPLOADS = 2;
const MAX_CONCURRENT_UPLOADS_PER_ACTOR = 1;
const activeUploadCounts = new Map<string, number>();
let activeUploadCount = 0;

function decodeBase64(value: string): Uint8Array {
  if (value.length > 14 * 1024 * 1024 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
    throw new StorageServiceError("STORAGE_INVALID_FILE", "Stored object data is invalid");
  }
  const bytes = Buffer.from(value, "base64");
  const canonicalInput = value.replace(/=+$/, "");
  if (bytes.length === 0 || bytes.toString("base64").replace(/=+$/, "") !== canonicalInput) {
    throw new StorageServiceError("STORAGE_INVALID_FILE", "Stored object data is invalid");
  }
  return new Uint8Array(bytes);
}

function toStorageDto(value: OwnedStoredObject) {
  return {
    id: value.id,
    mimeType: value.mimeType,
    byteSize: value.byteSize,
    originalName: value.originalName,
    createdAt: value.createdAt.toISOString(),
  };
}

function acquireUploadAdmission(actorId: string): (() => void) | null {
  const actorUploadCount = activeUploadCounts.get(actorId) ?? 0;
  if (
    activeUploadCount >= MAX_CONCURRENT_UPLOADS ||
    actorUploadCount >= MAX_CONCURRENT_UPLOADS_PER_ACTOR
  ) {
    return null;
  }

  activeUploadCount += 1;
  activeUploadCounts.set(actorId, actorUploadCount + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    activeUploadCount -= 1;
    const currentActorCount = activeUploadCounts.get(actorId) ?? 0;
    if (currentActorCount <= 1) activeUploadCounts.delete(actorId);
    else activeUploadCounts.set(actorId, currentActorCount - 1);
  };
}

function requireStorageActor(context: ApiContext): StorageActor {
  if (!context.storageActor?.id) {
    throw new StorageServiceError("STORAGE_UNAUTHENTICATED", "Authentication is required");
  }
  if (context.storageActor.banned) {
    throw new StorageServiceError("STORAGE_ACTOR_BANNED", "Suspended accounts cannot use storage");
  }
  return context.storageActor;
}

/**
 * Server-only owned storage upload used by product server actions. Storage is
 * deliberately not exposed as an application API or standalone screen.
 */
export async function uploadOwnedStorageObjectForRequest(
  context: ApiContext,
  input: { base64: string; mimeType: string; originalName: string },
) {
  const actor = requireStorageActor(context);
  const release = acquireUploadAdmission(actor.id);
  if (!release) {
    throw new StorageServiceError(
      "STORAGE_WRITE_FAILED",
      "Upload capacity is temporarily exhausted",
    );
  }
  try {
    const created = await createOwnedStorageService(postgresOwnedStorageAdapter).upload(actor, {
      data: decodeBase64(input.base64),
      mimeType: input.mimeType,
      originalName: input.originalName,
    });
    return toStorageDto(created);
  } finally {
    release();
  }
}
