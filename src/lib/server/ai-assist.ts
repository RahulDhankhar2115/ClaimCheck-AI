// ClaimCheck AI — optional AI-assisted invoice extraction via the VLM.
// Backend-only (z-ai-web-dev-sdk). Invoked only when the user explicitly
// requests AI assist AND the stored settings enable it with consent given.

import type { ExtractedField, ExtractFieldKey } from "@/lib/types";
import type {
  CreateChatCompletionVisionBody,
  VisionMultimodalContentItem,
} from "z-ai-web-dev-sdk";

const FIELD_KEYS: ExtractFieldKey[] = [
  "invoiceNumber",
  "purchaseDate",
  "sellerName",
  "customerName",
  "productName",
  "brand",
  "modelNumber",
  "serialNumber",
  "price",
  "taxAmount",
  "total",
  "orderId",
  "gstin",
  "quantity",
  "discountAmount",
  "deliveryCharge",
  "paymentMode",
  "sellerPhone",
  "hsnSac",
  "ean",
  "fssai",
  "batchNumber",
  "expiryDate",
  "warrantyOnInvoice",
];

const EXTRACTION_PROMPT = [
  "You are an invoice data extraction assistant. Read the attached invoice image and extract the following fields:",
  "invoiceNumber, purchaseDate, sellerName, customerName, productName, brand, modelNumber, serialNumber, price, taxAmount, total, orderId, gstin, quantity, discountAmount, deliveryCharge, paymentMode, sellerPhone, hsnSac, ean, fssai, batchNumber, expiryDate, warrantyOnInvoice.",
  "Rules:",
  "- Respond ONLY with a JSON object, no explanations, no markdown fences.",
  "- Every key must be present. Use a string value or null when the field is not visible or unreadable.",
  "- purchaseDate and expiryDate must use the format DD/MM/YYYY as printed on the invoice.",
  "- price, taxAmount, total, quantity, discountAmount and deliveryCharge must be numbers as strings without currency symbols.",
  "- paymentMode should be UPI / CARD / CASH / NET BANKING / WALLET / EMI or the exact printed wording.",
  "- warrantyOnInvoice is the warranty length stated on the invoice in MONTHS as a number string (e.g. 1 Year -> \"12\").",
  "- Copy values exactly as printed; do not guess or invent data.",
].join("\n");

export interface AiExtractionResult {
  fields: Partial<Record<ExtractFieldKey, string>>;
}

/** Run VLM extraction on an image buffer. Throws on SDK/parsing errors. */
export async function aiExtractInvoiceFields(
  imageBuffer: Buffer,
  mimeType: string
): Promise<AiExtractionResult> {
  const { default: ZAI } = await import("z-ai-web-dev-sdk");
  const zai = await ZAI.create();
  const visionContent: VisionMultimodalContentItem[] = [
    { type: "text", text: EXTRACTION_PROMPT },
    {
      type: "image_url",
      image_url: {
        url: `data:${mimeType};base64,${imageBuffer.toString("base64")}`,
      },
    },
  ];
  const visionBody = {
    messages: [
      {
        role: "user",
        content: visionContent,
      },
    ],
    thinking: { type: "disabled" },
  } as CreateChatCompletionVisionBody;
  const response = await zai.chat.completions.createVision(visionBody);
  const content = response.choices[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new Error("The AI assistant returned an empty response.");
  }
  const fields = parseAiJson(content);
  return { fields };
}

function parseAiJson(content: string): Partial<Record<ExtractFieldKey, string>> {
  let text = content.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  if (fenced) text = fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("The AI assistant response was not valid JSON.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new Error("The AI assistant response was not valid JSON.");
  }
  if (typeof parsed !== "object" || parsed === null) {
    throw new Error("The AI assistant response was not a JSON object.");
  }
  const record = parsed as Record<string, unknown>;
  const fields: Partial<Record<ExtractFieldKey, string>> = {};
  for (const key of FIELD_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      fields[key] = value.trim();
    } else if (typeof value === "number" && Number.isFinite(value)) {
      fields[key] = String(value);
    }
  }
  return fields;
}

/** Merge AI results over locally extracted fields (AI wins when present). */
export function mergeAiFields(
  local: ExtractedField[],
  ai: Partial<Record<ExtractFieldKey, string>>
): ExtractedField[] {
  return local.map((field) => {
    const aiValue = ai[field.key];
    if (aiValue === undefined) return field;
    return {
      ...field,
      value: aiValue,
      confidence: 0.9,
      source: "ai",
    };
  });
}
