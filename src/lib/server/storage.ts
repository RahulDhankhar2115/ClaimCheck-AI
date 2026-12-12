// ClaimCheck AI — safe file storage for uploaded documents.
// Files live in <project>/uploads under generated UUID names with a
// sanitized allowlisted extension. Paths never derive from user input.

import { mkdirSync, unlink, writeFileSync } from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

const UPLOAD_DIR = path.join(process.cwd(), "uploads");

export const ALLOWED_MIME_TYPES: Record<string, StoredExtension> = {
  "application/pdf": "pdf",
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
};

export type StoredExtension = "pdf" | "png" | "jpg";

const EXTENSION_RE = /\.(pdf|png|jpe?g)$/i;

export function storedExtensionFromName(name: string): StoredExtension | null {
  const match = EXTENSION_RE.exec(name.trim());
  if (!match) return null;
  const ext = match[1].toLowerCase();
  return ext === "jpeg" ? "jpg" : (ext as StoredExtension);
}

/** Sanity-check magic bytes so content matches the declared type. */
export function magicBytesMatch(buffer: Buffer, ext: StoredExtension): boolean {
  if (buffer.length < 4) return false;
  if (ext === "pdf") {
    return buffer.subarray(0, 5).toString("latin1") === "%PDF-";
  }
  if (ext === "png") {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

export function contentMimeType(ext: StoredExtension): string {
  switch (ext) {
    case "pdf":
      return "application/pdf";
    case "png":
      return "image/png";
    default:
      return "image/jpeg";
  }
}

export interface StoredFile {
  storedName: string;
  absolutePath: string;
  extension: StoredExtension;
}

export function storeFile(buffer: Buffer, ext: StoredExtension): StoredFile {
  mkdirSync(UPLOAD_DIR, { recursive: true });
  const storedName = `${randomUUID()}.${ext}`;
  const absolutePath = path.join(UPLOAD_DIR, storedName);
  writeFileSync(absolutePath, buffer);
  return { storedName, absolutePath, extension: ext };
}

/** Resolve a stored file name (never a user path) inside uploads/. */
export function resolveStoredFile(storedName: string): string | null {
  if (!/^[a-f0-9-]+\.(pdf|png|jpg)$/i.test(storedName)) return null;
  const absolutePath = path.join(UPLOAD_DIR, path.basename(storedName));
  return path.resolve(absolutePath).startsWith(path.resolve(UPLOAD_DIR))
    ? absolutePath
    : null;
}

export async function deleteStoredFile(storedName: string): Promise<void> {
  if (!storedName) return;
  const absolutePath = resolveStoredFile(storedName);
  if (!absolutePath) return;
  await new Promise<void>((resolve) => {
    unlink(absolutePath, () => resolve());
  });
}
