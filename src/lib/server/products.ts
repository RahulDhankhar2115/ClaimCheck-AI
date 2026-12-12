// ClaimCheck AI — product CRUD service + validation.

import { db } from "@/lib/db";
import { HttpError } from "@/lib/server/errors";
import { parseDateInput } from "@/lib/server/extraction";
import { serializeProduct } from "@/lib/server/serialize";
import { logAudit } from "@/lib/server/audit";
import { PRODUCT_CATEGORIES, type ProductDTO, type WarrantyType } from "@/lib/types";

const VALID_CATEGORIES = new Set<string>(PRODUCT_CATEGORIES.map((entry) => entry.value));

type UnknownRecord = Record<string, unknown>;

function asRecord(raw: unknown): UnknownRecord {
  return typeof raw === "object" && raw !== null ? (raw as UnknownRecord) : {};
}

function readText(source: UnknownRecord, key: string): string | null {
  const value = source[key];
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

function readWarrantyMonths(source: UnknownRecord): number {
  const value = source.warrantyMonths;
  if (value === undefined || value === null || value === "") return 12;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || !Number.isInteger(parsed) || parsed < 0 || parsed > 120) {
    throw new HttpError(400, "Warranty months must be a whole number between 0 and 120.");
  }
  return parsed;
}

function readCategory(source: UnknownRecord): string {
  const value = source.category;
  if (value === undefined || value === null || value === "") return "other";
  if (typeof value !== "string" || !VALID_CATEGORIES.has(value)) {
    throw new HttpError(400, "Invalid category. Choose one of the listed product categories.");
  }
  return value;
}

function readWarrantyType(source: UnknownRecord): WarrantyType {
  const value = source.warrantyType;
  if (value === undefined || value === null || value === "") return "standard";
  if (value === "standard" || value === "extended") return value;
  throw new HttpError(400, "Invalid warranty type. Use standard or extended.");
}

function readPurchaseDate(source: UnknownRecord): Date | null {
  const value = source.purchaseDate;
  if (value === undefined || value === null || value === "") return null;
  const date = parseDateInput(value);
  if (!date) {
    throw new HttpError(400, "Purchase date is invalid. Please use a valid date.");
  }
  return date;
}

function readNumberOrNull(source: UnknownRecord, key: string): number | null {
  const value = source[key];
  if (value === undefined || value === null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new HttpError(400, `${key === "weightGrams" ? "Weight" : "Value"} must be a positive number.`);
  }
  return parsed;
}

function readRequiredText(source: UnknownRecord, key: string, label: string): string {
  const value = readText(source, key);
  if (!value) {
    throw new HttpError(400, `${label} is required.`);
  }
  return value;
}

export async function createProductFromInput(
  raw: unknown,
  userId: string
): Promise<ProductDTO> {
  const source = asRecord(raw);
  const name = readRequiredText(source, "name", "Product name");
  const brand = readRequiredText(source, "brand", "Product brand");
  const product = await db.product.create({
    data: {
      userId,
      name,
      brand,
      category: readCategory(source),
      modelNumber: readText(source, "modelNumber"),
      serialNumber: readText(source, "serialNumber"),
      description: readText(source, "description"),
      warrantyMonths: readWarrantyMonths(source),
      warrantyType: readWarrantyType(source),
      purchaseDate: readPurchaseDate(source),
      registrationNumber: readText(source, "registrationNumber")?.toUpperCase() ?? null,
      engineNumber: readText(source, "engineNumber")?.toUpperCase() ?? null,
      purity: readText(source, "purity")?.toUpperCase() ?? null,
      weightGrams: readNumberOrNull(source, "weightGrams"),
    },
  });
  await logAudit("product.create", "Product", product.id, {
    name,
    brand,
    category: product.category,
  }, userId);
  return serializeProduct(product);
}

export async function updateProductFromInput(
  id: string,
  raw: unknown,
  userId: string
): Promise<ProductDTO> {
  const existing = await db.product.findFirst({ where: { id, userId } });
  if (!existing) {
    throw new HttpError(404, "Product not found.");
  }
  const source = asRecord(raw);
  const name = readRequiredText(source, "name", "Product name");
  const brand = readRequiredText(source, "brand", "Product brand");
  const updated = await db.product.update({
    where: { id },
    data: {
      name,
      brand,
      ...(source.category !== undefined ? { category: readCategory(source) } : {}),
      ...(source.modelNumber !== undefined ? { modelNumber: readText(source, "modelNumber") } : {}),
      ...(source.serialNumber !== undefined ? { serialNumber: readText(source, "serialNumber") } : {}),
      ...(source.description !== undefined ? { description: readText(source, "description") } : {}),
      ...(source.warrantyMonths !== undefined ? { warrantyMonths: readWarrantyMonths(source) } : {}),
      ...(source.warrantyType !== undefined ? { warrantyType: readWarrantyType(source) } : {}),
      ...(source.purchaseDate !== undefined ? { purchaseDate: readPurchaseDate(source) } : {}),
      ...(source.registrationNumber !== undefined ? { registrationNumber: readText(source, "registrationNumber")?.toUpperCase() ?? null } : {}),
      ...(source.engineNumber !== undefined ? { engineNumber: readText(source, "engineNumber")?.toUpperCase() ?? null } : {}),
      ...(source.purity !== undefined ? { purity: readText(source, "purity")?.toUpperCase() ?? null } : {}),
      ...(source.weightGrams !== undefined ? { weightGrams: readNumberOrNull(source, "weightGrams") } : {}),
    },
  });
  await logAudit("product.update", "Product", id, { name }, userId);
  return serializeProduct(updated);
}

export async function getProduct(id: string, userId: string): Promise<ProductDTO> {
  const product = await db.product.findFirst({ where: { id, userId } });
  if (!product) {
    throw new HttpError(404, "Product not found.");
  }
  return serializeProduct(product);
}
