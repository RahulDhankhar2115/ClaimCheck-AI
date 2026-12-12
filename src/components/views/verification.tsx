"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  UploadCloud,
  FileText,
  ImageIcon,
  X,
  ArrowRight,
  ArrowLeft,
  Check,
  Loader2,
  ScanText,
  ClipboardList,
  Package,
  ShieldCheck,
  FileCheck2,
  Sparkles,
  Eye,
  EyeOff,
  RefreshCw,
  Download,
  Plus,
  CircleAlert,
  CircleCheck,
  CircleX,
  CircleHelp,
  RotateCcw,
  ListChecks,
  AlertTriangle,
  Smartphone,
  Car,
  ShoppingCart,
  ShoppingBasket,
  UtensilsCrossed,
  Shirt,
  Pill,
  Gem,
  Sofa,
  Trophy,
  Plane,
  Store,
  Search,
  ScanSearch,
  MapPin,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Separator } from "@/components/ui/separator";
import { VerificationBadge, WarrantyBadge, EligibilityBadge, DemoBadge, ResultPill } from "@/components/shared/status-badge";
import { toast } from "sonner";
import { apiUpload, apiPost, apiGet } from "@/lib/api-client";
import { navigateTo } from "@/lib/hash-router";
import type {
  UploadResult,
  ExtractFieldKey,
  ExtractedField,
  VerificationReport,
  CheckResult,
  ProductCategory,
  Eligibility,
  RetailerDTO,
} from "@/lib/types";
import { CATEGORY_GROUPS, categoryProfile } from "@/lib/types";
import { cn, formatBytes } from "@/lib/utils";
import { format, differenceInCalendarDays, addMonths } from "date-fns";

const STEPS = [
  { id: 1, label: "Item type", icon: Package },
  { id: 2, label: "Upload", icon: UploadCloud },
  { id: 3, label: "Extraction", icon: ScanText },
  { id: 4, label: "Product", icon: Package },
  { id: 5, label: "Warranty", icon: ShieldCheck },
  { id: 6, label: "Verification", icon: ListChecks },
  { id: 7, label: "Report", icon: FileCheck2 },
] as const;

interface FieldDef {
  key: ExtractFieldKey;
  label: string;
  placeholder: string;
  type?: "date" | "number";
}

/** Every extraction key — the client's field map must hold all of them. */
const ALL_FIELD_KEYS: ExtractFieldKey[] = [
  "invoiceNumber", "purchaseDate", "sellerName", "customerName", "productName",
  "brand", "modelNumber", "serialNumber", "price", "taxAmount", "total",
  "orderId", "gstin", "registrationNumber", "engineNumber", "purity", "weightGrams",
  "quantity", "discountAmount", "deliveryCharge", "paymentMode", "sellerPhone",
  "hsnSac", "ean", "fssai", "batchNumber", "expiryDate", "warrantyOnInvoice",
];

/** Invoice fields shown for EVERY category — relevant to any bill. */
const BASE_FIELD_DEFS: FieldDef[] = [
  { key: "invoiceNumber", label: "Invoice number", placeholder: "INV-2024-0001" },
  { key: "purchaseDate", label: "Purchase date", placeholder: "2024-03-15", type: "date" },
  { key: "orderId", label: "Platform order ID", placeholder: "402-1234567-7654321" },
  { key: "sellerName", label: "Seller / store", placeholder: "TechMart Electronics" },
  { key: "customerName", label: "Customer name", placeholder: "Your name" },
  { key: "productName", label: "Product name", placeholder: 'e.g. Purifying Face Wash 150 ml' },
  { key: "brand", label: "Brand", placeholder: "Samsung / Himalaya / Tata" },
  { key: "quantity", label: "Quantity", placeholder: "2", type: "number" },
  { key: "price", label: "Unit price / MRP", placeholder: "54999.00", type: "number" },
  { key: "discountAmount", label: "Discount / savings", placeholder: "0.00", type: "number" },
  { key: "deliveryCharge", label: "Delivery / handling charge", placeholder: "0.00", type: "number" },
  { key: "taxAmount", label: "Tax amount (GST)", placeholder: "8000.00", type: "number" },
  { key: "total", label: "Invoice total", placeholder: "62999.00", type: "number" },
  { key: "paymentMode", label: "Payment mode", placeholder: "UPI / Card / Cash" },
  { key: "gstin", label: "Seller GSTIN", placeholder: "07AABCU9603R1Z4" },
  { key: "sellerPhone", label: "Seller phone", placeholder: "01234567890" },
];

/** Category-specific extra fields — ONLY what the item type actually has. */
const CATEGORY_EXTRA_KEYS: Record<string, ExtractFieldKey[]> = {
  smartphones: ["modelNumber", "serialNumber", "warrantyOnInvoice"],
  laptops: ["modelNumber", "serialNumber", "warrantyOnInvoice"],
  televisions: ["modelNumber", "serialNumber", "warrantyOnInvoice"],
  appliances: ["modelNumber", "serialNumber", "warrantyOnInvoice"],
  electronics: ["modelNumber", "serialNumber", "warrantyOnInvoice"],
  watches: ["modelNumber", "serialNumber"],
  medical: ["modelNumber", "serialNumber", "warrantyOnInvoice"],
  power: ["modelNumber", "serialNumber", "warrantyOnInvoice"],
  sports: ["modelNumber", "serialNumber"],
  industrial: ["modelNumber", "serialNumber"],
  agricultural: ["modelNumber", "serialNumber"],
  musical: ["modelNumber", "serialNumber"],
  eyewear: ["modelNumber", "serialNumber"],
  vehicles: ["modelNumber", "serialNumber", "registrationNumber", "engineNumber"],
  jewellery: ["modelNumber", "serialNumber", "purity", "weightGrams"],
  apparel: ["modelNumber"],
  toys: ["modelNumber"],
  furniture: ["modelNumber"],
  groceries: ["modelNumber", "batchNumber", "expiryDate", "ean", "fssai"],
  food: ["fssai"],
  other: ["modelNumber", "serialNumber"],
};

/** Static labels for the category-specific extras (serial/model adapt separately). */
const EXTRA_LABELS: Partial<Record<ExtractFieldKey, { label: string; placeholder: string; type?: "number" | "date" }>> = {
  serialNumber: { label: "Serial / Identifier", placeholder: "Serial code" },
  modelNumber: { label: "Model number", placeholder: "QA55Q60BAUXL" },
  registrationNumber: { label: "Registration No", placeholder: "MH12AB1234" },
  engineNumber: { label: "Engine No", placeholder: "JBH6G1234567" },
  purity: { label: "Purity", placeholder: "22K" },
  weightGrams: { label: "Gross weight (g)", placeholder: "12.350", type: "number" },
  warrantyOnInvoice: { label: "Warranty stated on invoice (months)", placeholder: "12" },
  batchNumber: { label: "Batch / Lot No", placeholder: "B24031" },
  // Text (not date) input — expiry is often printed as MM/YYYY or "Aug 2027".
  expiryDate: { label: "Expiry / Best before", placeholder: "08/2027 or 2027-08-01" },
  ean: { label: "EAN / Barcode", placeholder: "8901234567890" },
  fssai: { label: "FSSAI license no", placeholder: "10012345678901" },
};

/** Identifier placeholder per category format. */
function serialPlaceholderFor(profileId: string): string {
  switch (profileId) {
    case "smartphones": return "356938035643809";
    case "vehicles": return "MBH8J62C74H912345";
    case "jewellery": return "9A3BC1";
    case "groceries": return "Barcode / batch code";
    default: return "BHQW55TEST0001";
  }
}

/**
 * The category-aware field list: base invoice fields + ONLY the extras the
 * chosen item type actually has, with labels adapted to the category
 * (a facewash never asks for an IMEI; a phone never asks for purity).
 */
function invoiceFieldDefsFor(category: string | null): FieldDef[] {
  const profile = categoryProfile(category ?? "other");
  const extras = CATEGORY_EXTRA_KEYS[profile.value] ?? CATEGORY_EXTRA_KEYS.other;
  const defs: FieldDef[] = [];
  for (const key of extras) {
    const meta = EXTRA_LABELS[key]!;
    let label = meta.label;
    let placeholder = meta.placeholder;
    if (key === "serialNumber") {
      label = profile.identifierLabel;
      placeholder = serialPlaceholderFor(profile.value);
    } else if (key === "modelNumber") {
      label = profile.modelLabel;
    }
    defs.push({ key, label, placeholder, type: meta.type });
  }
  return [...BASE_FIELD_DEFS, ...defs];
}

interface ProductForm {
  name: string;
  brand: string;
  category: string;
  modelNumber: string;
  serialNumber: string;
  registrationNumber: string;
  engineNumber: string;
  purity: string;
  weightGrams: string;
  purchaseDate: string;
  warrantyMonths: string;
  warrantyType: string;
  description: string;
}

const emptyProduct: ProductForm = {
  name: "",
  brand: "",
  category: "other",
  modelNumber: "",
  serialNumber: "",
  registrationNumber: "",
  engineNumber: "",
  purity: "",
  weightGrams: "",
  purchaseDate: "",
  warrantyMonths: "12",
  warrantyType: "standard",
  description: "",
};

/* ------------------------------------------------------------------ */
/* Step 1 — item-type groups (the category-first wizard)              */
/* ------------------------------------------------------------------ */

interface ItemGroupDef {
  id: string;
  label: string;
  blurb: string;
  icon: LucideIcon;
  /** Example platforms shown on the tile. */
  examples: string;
  /** Retailer kinds listed in this group's platform picker. */
  kinds: string[];
  /** Product-category prefill applied when the group is chosen. */
  category?: ProductCategory;
  /** Optional refinement chips (electronics). */
  subCategories?: { value: ProductCategory; label: string }[];
}

const ITEM_GROUPS: ItemGroupDef[] = [
  {
    id: "electronics",
    label: "Electronics & Appliances",
    blurb: "Phones, laptops, TVs, appliances, gadgets",
    icon: Smartphone,
    examples: "Amazon · Flipkart · Croma · Reliance Digital",
    kinds: ["electronics", "marketplace"],
    category: "electronics",
    subCategories: [
      { value: "smartphones", label: "Phone / Tablet" },
      { value: "laptops", label: "Laptop / Computer" },
      { value: "televisions", label: "TV / Display" },
      { value: "appliances", label: "Home appliance" },
      { value: "electronics", label: "Other gadget" },
    ],
  },
  {
    id: "vehicles",
    label: "Vehicles",
    blurb: "Cars, bikes, scooters, commercial vehicles",
    icon: Car,
    examples: "Maruti Suzuki · Hyundai · Tata · Hero · Bajaj",
    kinds: ["automotive"],
    category: "vehicles",
  },
  {
    id: "shopping",
    label: "Online Shopping",
    blurb: "Any e-commerce or brand-store order",
    icon: ShoppingCart,
    examples: "Amazon · Flipkart · Meesho · Myntra · Snapdeal",
    kinds: ["marketplace", "fashion", "beauty", "eyewear", "kids", "sports", "services"],
  },
  {
    id: "grocery",
    label: "Groceries & Quick Commerce",
    blurb: "Supermarket & 10-minute delivery bills",
    icon: ShoppingBasket,
    examples: "Zepto · Blinkit · Instamart · BigBasket · DMart",
    kinds: ["quick-commerce", "grocery"],
    category: "groceries",
  },
  {
    id: "food",
    label: "Food Delivery",
    blurb: "Restaurant orders & food apps",
    icon: UtensilsCrossed,
    examples: "Zomato · Swiggy · Domino's",
    kinds: ["food-delivery"],
    category: "food",
  },
  {
    id: "fashion",
    label: "Fashion, Beauty & Lifestyle",
    blurb: "Clothing, footwear, cosmetics, eyewear",
    icon: Shirt,
    examples: "Myntra · AJIO · Nykaa · Lenskart",
    kinds: ["fashion", "beauty", "eyewear", "kids"],
    category: "apparel",
  },
  {
    id: "pharmacy",
    label: "Pharmacy & Health",
    blurb: "Medicines, devices, wellness orders",
    icon: Pill,
    examples: "Tata 1mg · PharmEasy · Netmeds · Apollo",
    kinds: ["pharmacy"],
    category: "medical",
  },
  {
    id: "jewellery",
    label: "Jewellery & Watches",
    blurb: "Gold, silver, diamonds, timepieces",
    icon: Gem,
    examples: "Tanishq · Kalyan · Joyalukkas · Malabar",
    kinds: ["jewellery"],
    category: "jewellery",
  },
  {
    id: "home",
    label: "Home & Furniture",
    blurb: "Furniture, interiors, home services",
    icon: Sofa,
    examples: "Pepperfry · IKEA · Urban Ladder · Wakefit",
    kinds: ["furniture", "services"],
    category: "furniture",
  },
  {
    id: "sportskids",
    label: "Sports, Kids & Hobbies",
    blurb: "Fitness gear, toys, instruments",
    icon: Trophy,
    examples: "Decathlon · FirstCry",
    kinds: ["sports", "kids"],
    category: "sports",
  },
  {
    id: "travel",
    label: "Travel & Rides",
    blurb: "Train, flight, bus and cab receipts",
    icon: Plane,
    examples: "IRCTC · MakeMyTrip · Ola · Uber",
    kinds: ["travel"],
  },
  {
    id: "other",
    label: "Other / Local purchase",
    blurb: "Local store or anything with a paper trail",
    icon: Store,
    examples: "Any shop bill, warranty card, RC, policy",
    kinds: [],
  },
];

/** Special (non-retailer) platform choices offered in every group. */
const PLATFORM_SPECIALS: { id: string; label: string; blurb: string; icon: LucideIcon }[] = [
  {
    id: "auto",
    label: "Detect automatically",
    blurb: "Let the engine identify the platform from the invoice's own signals.",
    icon: ScanSearch,
  },
  {
    id: "local-store",
    label: "Local store / offline shop",
    blurb: "Bills from physical stores — GSTIN and amount checks still apply.",
    icon: MapPin,
  },
  {
    id: "unlisted",
    label: "Other / not listed",
    blurb: "The platform is not in the catalog — generic invoice validation applies.",
    icon: Plus,
  },
];

function itemGroupById(id: string | null): ItemGroupDef | null {
  return ITEM_GROUPS.find((g) => g.id === id) ?? null;
}

export function VerificationView() {
  const [step, setStep] = useState(1);
  // Category-first wizard selections.
  const [itemGroup, setItemGroup] = useState<string | null>(null);
  const [subCategory, setSubCategory] = useState<string | null>(null);
  const [platform, setPlatform] = useState<string | null>(null);
  const [retailers, setRetailers] = useState<RetailerDTO[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [upload, setUpload] = useState<UploadResult | null>(null);
  const [fields, setFields] = useState<Record<ExtractFieldKey, string>>(getEmptyFields());
  const [fieldMeta, setFieldMeta] = useState<Record<string, ExtractedField | undefined>>({});
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [product, setProduct] = useState<ProductForm>(emptyProduct);
  const [productImage, setProductImage] = useState<File | null>(null);
  const [aiAssist, setAiAssist] = useState(false);
  const [report, setReport] = useState<VerificationReport | null>(null);
  const previewUrl = useRef<string | null>(null);
  const [preview, setPreview] = useState<string | null>(null);

  const setFileAndPreview = useCallback((f: File | null) => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = f ? URL.createObjectURL(f) : null;
    setPreview(previewUrl.current);
    setFile(f);
    setUpload(null);
  }, []);

  useEffect(() => () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
  }, []);

  // Platform catalog for the category-first picker (loaded once).
  useEffect(() => {
    let alive = true;
    apiGet<{ total: number; retailers: RetailerDTO[] }>("/api/retailers")
      .then((res) => {
        if (alive) setRetailers(res.retailers);
      })
      .catch(() => {
        if (alive) setRetailers([]);
      });
    return () => {
      alive = false;
    };
  }, []);

  const applyUpload = useCallback((result: UploadResult) => {
    const vals = getEmptyFields();
    const meta: Record<string, ExtractedField | undefined> = {};
    for (const f of result.fields) {
      vals[f.key] = f.value ?? "";
      meta[f.key] = f;
    }
    setFields(vals);
    setFieldMeta(meta);
    setTouched({});
    setUpload(result);
    // Prefill product form from extraction
    setProduct((p) => ({
      ...p,
      name: vals.productName || p.name,
      brand: vals.brand || p.brand,
      modelNumber: vals.modelNumber || p.modelNumber,
      serialNumber: vals.serialNumber || p.serialNumber,
      registrationNumber: vals.registrationNumber || p.registrationNumber,
      engineNumber: vals.engineNumber || p.engineNumber,
      purity: vals.purity || p.purity,
      weightGrams: vals.weightGrams || p.weightGrams,
      purchaseDate: vals.purchaseDate || p.purchaseDate,
    }));
  }, []);

  const resetAll = () => {
    setStep(1);
    setItemGroup(null);
    setSubCategory(null);
    setPlatform(null);
    setFileAndPreview(null);
    setUpload(null);
    setFields(getEmptyFields());
    setFieldMeta({});
    setTouched({});
    setProduct(emptyProduct);
    setProductImage(null);
    setAiAssist(false);
    setReport(null);
  };

  const group = itemGroupById(itemGroup);
  const platformIsRetailer = platform !== null && (retailers?.some((r) => r.id === platform) ?? false);
  const selectedCategory = subCategory ?? group?.category ?? null;

  const handleGroup = (id: string | null) => {
    if (!id) {
      setItemGroup(null);
      setPlatform(null);
      setSubCategory(null);
      return;
    }
    setItemGroup(id);
    setPlatform(null);
    setSubCategory(null);
    const def = itemGroupById(id);
    // Groups without platforms ("Other") start on the generic choice.
    if (def && def.kinds.length === 0) setPlatform("unlisted");
  };

  const proceedFromItem = () => {
    if (selectedCategory) {
      setProduct((p) => ({
        ...p,
        category: selectedCategory,
        // Sync the default warranty to the category unless the user has a custom value.
        warrantyMonths:
          p.warrantyMonths === "12" || p.warrantyMonths === ""
            ? String(categoryProfile(selectedCategory).defaultWarrantyMonths)
            : p.warrantyMonths,
      }));
    }
    setStep(2);
  };

  const goStep = (n: number) => setStep(n);

  // Context chip summarizing the wizard selections for later steps.
  const platformLabel =
    platform === "auto"
      ? "Auto-detect platform"
      : platform === "local-store"
        ? "Local store"
        : platform === "unlisted"
          ? "Unlisted platform"
          : platformIsRetailer
            ? retailers?.find((r) => r.id === platform)?.name ?? null
            : null;
  const contextChip = [group?.label ?? null, platformLabel].filter(Boolean).join(" · ") || null;

  return (
    <div className="mx-auto max-w-5xl">
      {/* Step rail */}
      <StepRail step={step} maxAllowed={report ? 7 : upload ? 7 : 2} onStep={goStep} />

      <AnimatePresence mode="wait">
        <motion.div
          key={step}
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -10 }}
          transition={{ duration: 0.3, ease: "easeOut" }}
        >
          {step === 1 && (
            <ItemStep
              group={group}
              retailers={retailers}
              subCategory={subCategory}
              platform={platform}
              onGroup={handleGroup}
              onSubCategory={setSubCategory}
              onPlatform={setPlatform}
              onContinue={proceedFromItem}
            />
          )}
          {step === 2 && (
            <UploadStep
              file={file}
              preview={preview}
              onFile={setFileAndPreview}
              aiAssist={aiAssist}
              onAiAssist={setAiAssist}
              contextChip={contextChip}
              onContinue={() => setStep(3)}
            />
          )}
          {step === 3 && (
            <ExtractionStep
              file={file}
              upload={upload}
              fields={fields}
              fieldMeta={fieldMeta}
              touched={touched}
              aiAssist={aiAssist}
              category={selectedCategory}
              platformHint={platformIsRetailer ? platform : null}
              categoryHint={selectedCategory}
              onField={(k, v) => {
                setFields((f) => ({ ...f, [k]: v }));
                setTouched((t) => ({ ...t, [k]: true }));
              }}
              onUploaded={applyUpload}
              onBack={() => setStep(2)}
              onContinue={() => setStep(4)}
              onRetryAi={setAiAssist}
            />
          )}
          {step === 4 && (
            <ProductStep
              product={product}
              onChange={setProduct}
              productImage={productImage}
              onImage={setProductImage}
              invoiceFields={fields}
              onBack={() => setStep(3)}
              onContinue={() => setStep(5)}
            />
          )}
          {step === 5 && (
            <WarrantyStep
              product={product}
              onBack={() => setStep(4)}
              onContinue={() => setStep(6)}
            />
          )}
          {step === 6 && (
            <VerifyStep
              upload={upload}
              fields={fields}
              product={product}
              onReport={(r) => {
                setReport(r);
                setStep(7);
              }}
              onBack={() => setStep(5)}
            />
          )}
          {step === 7 && report && (
            <ReportStep
              report={report}
              productImage={productImage}
              onAnother={resetAll}
            />
          )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function getEmptyFields(): Record<ExtractFieldKey, string> {
  const acc = {} as Record<ExtractFieldKey, string>;
  for (const key of ALL_FIELD_KEYS) acc[key] = "";
  return acc;
}

/* ---------------- Step rail ---------------- */

function StepRail({
  step,
  maxAllowed,
  onStep,
}: {
  step: number;
  maxAllowed: number;
  onStep: (n: number) => void;
}) {
  return (
    <ol className="mb-8 flex items-center gap-1 overflow-x-auto scrollbar-thin pb-1" aria-label="Verification progress">
      {STEPS.map((s, i) => {
        const state = step === s.id ? "current" : step > s.id ? "done" : "todo";
        const reachable = s.id <= maxAllowed;
        return (
          <li key={s.id} className="flex items-center gap-1 flex-1 min-w-[92px]">
            <button
              onClick={() => reachable && onStep(s.id)}
              disabled={!reachable}
              className={cn(
                "group flex w-full flex-col items-center gap-1.5 rounded-lg px-1 py-2 transition-colors",
                reachable ? "cursor-pointer hover:bg-accent/60" : "cursor-not-allowed opacity-50",
                state === "current" && "cursor-default"
              )}
              aria-current={state === "current" ? "step" : undefined}
            >
              <span
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-full border-2 transition-all",
                  state === "done" && "border-success bg-success/15 text-success",
                  state === "current" && "border-primary bg-primary/15 text-primary scale-110",
                  state === "todo" && "border-border text-muted-foreground"
                )}
              >
                {state === "done" ? <Check className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
              </span>
              <span
                className={cn(
                  "text-[11px] font-medium",
                  state === "current" ? "text-foreground" : "text-muted-foreground"
                )}
              >
                {s.label}
              </span>
            </button>
            {i < STEPS.length - 1 && (
              <span className={cn("hidden h-0.5 w-4 rounded-full sm:block", step > s.id ? "bg-success" : "bg-border")} aria-hidden="true" />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/* ---------------- Step 1: Item type & platform ---------------- */

function ItemStep({
  group,
  retailers,
  subCategory,
  platform,
  onGroup,
  onSubCategory,
  onPlatform,
  onContinue,
}: {
  group: ItemGroupDef | null;
  retailers: RetailerDTO[] | null;
  subCategory: string | null;
  platform: string | null;
  onGroup: (id: string | null) => void;
  onSubCategory: (v: string | null) => void;
  onPlatform: (v: string | null) => void;
  onContinue: () => void;
}) {
  const [query, setQuery] = useState("");

  /* ---- Phase 1: item-type grid ---- */
  if (!group) {
    return (
      <div className="space-y-6">
        <div className="text-center">
          <h2 className="font-display text-2xl font-bold">What is the invoice for?</h2>
          <p className="mx-auto mt-2 max-w-xl text-sm text-muted-foreground">
            Pick the item category first — ClaimCheck then tailors the checks: identifier
            formats, warranty rules and the platform catalog (52 companies and counting).
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {ITEM_GROUPS.map((g, i) => (
            <motion.button
              key={g.id}
              type="button"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.035, duration: 0.3, ease: "easeOut" }}
              onClick={() => onGroup(g.id)}
              className="group/item flex h-full flex-col rounded-2xl border border-border bg-card p-4 text-left transition-all hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label={`Select ${g.label}`}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary transition-colors group-hover/item:bg-primary/15">
                <g.icon className="h-5.5 w-5.5" aria-hidden="true" />
              </span>
              <span className="mt-3 text-sm font-semibold leading-tight">{g.label}</span>
              <span className="mt-1.5 text-[11px] leading-snug text-muted-foreground">{g.blurb}</span>
              <span className="mt-auto pt-3 text-[10px] font-medium uppercase tracking-wide text-muted-foreground/70 line-clamp-2">
                {g.examples}
              </span>
            </motion.button>
          ))}
        </div>
      </div>
    );
  }

  /* ---- Phase 2: platform picker ---- */
  const q = query.trim().toLowerCase();
  const platforms = (retailers ?? []).filter((r) => group.kinds.includes(r.kind));
  const filtered = q
    ? platforms.filter(
        (r) => r.name.toLowerCase().includes(q) || r.kind.toLowerCase().includes(q)
      )
    : platforms;
  const sections = group.kinds
    .map((kind) => ({ kind, items: filtered.filter((r) => r.kind === kind) }))
    .filter((s) => s.items.length > 0);

  const specialSelected = (id: string) => platform === id;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
            <group.icon className="h-5.5 w-5.5" aria-hidden="true" />
          </span>
          <div>
            <h2 className="font-display text-xl font-bold leading-tight">{group.label}</h2>
            <p className="text-xs text-muted-foreground">{group.blurb}</p>
          </div>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="rounded-lg text-muted-foreground"
          onClick={() => {
            onGroup(null);
            setQuery("");
          }}
        >
          <ArrowLeft className="mr-1.5 h-4 w-4" /> All categories
        </Button>
      </div>

      {/* Electronics sub-category refinement */}
      {group.subCategories && (
        <div className="rounded-xl border border-border bg-card/60 p-4">
          <div className="text-xs font-medium text-muted-foreground">
            What exactly did you buy? <span className="text-[11px] font-normal">(optional — sets the right identifier checks)</span>
          </div>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {group.subCategories.map((sc) => (
              <button
                key={sc.value}
                type="button"
                onClick={() => onSubCategory(subCategory === sc.value ? null : sc.value)}
                className={cn(
                  "rounded-full border px-3.5 py-1.5 text-xs font-medium transition-colors",
                  subCategory === sc.value
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border text-muted-foreground hover:border-primary/40 hover:text-foreground"
                )}
                aria-pressed={subCategory === sc.value}
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Special choices */}
      <div className="grid gap-3 sm:grid-cols-3">
        {PLATFORM_SPECIALS.map((sp) => (
          <button
            key={sp.id}
            type="button"
            onClick={() => onPlatform(sp.id)}
            aria-pressed={specialSelected(sp.id)}
            className={cn(
              "flex items-start gap-3 rounded-xl border p-3.5 text-left transition-all",
              specialSelected(sp.id)
                ? "border-primary bg-primary/10 shadow-sm"
                : "border-border bg-card hover:border-primary/40"
            )}
          >
            <span
              className={cn(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                specialSelected(sp.id) ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
              )}
            >
              <sp.icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-semibold leading-tight">
                {sp.label}
                {specialSelected(sp.id) && <Check className="h-3.5 w-3.5 text-primary" aria-hidden="true" />}
              </span>
              <span className="mt-1 block text-[11px] leading-snug text-muted-foreground">{sp.blurb}</span>
            </span>
          </button>
        ))}
      </div>

      {/* Platform catalog */}
      {group.kinds.length > 0 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Store className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="text-sm font-semibold">Where did you buy it?</span>
              <span className="text-xs text-muted-foreground">
                {platforms.length} platform{platforms.length === 1 ? "" : "s"}
              </span>
            </div>
            <div className="relative w-full max-w-56">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search platform…"
                aria-label="Search platforms"
                className="h-9 w-full rounded-lg border border-border bg-background pl-8 pr-3 text-sm outline-none transition-colors placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring"
              />
            </div>
          </div>

          {!retailers ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-dashed border-border py-10 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading platform catalog…
            </div>
          ) : sections.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
              No platform matches “{query}”.{" "}
              <button className="font-medium text-primary hover:underline" onClick={() => setQuery("")}>
                Clear search
              </button>
            </div>
          ) : (
            <div className="max-h-[22rem] space-y-4 overflow-y-auto scrollbar-thin pr-1">
              {sections.map((section) => (
                <div key={section.kind} className="space-y-2">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    {kindLabel(section.kind)} <span className="font-normal">({section.items.length})</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
                    {section.items.map((r) => {
                      const active = platform === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => onPlatform(r.id)}
                          aria-pressed={active}
                          className={cn(
                            "flex items-center gap-2.5 rounded-xl border p-2.5 text-left transition-all",
                            active
                              ? "border-primary bg-primary/10 shadow-sm"
                              : "border-border bg-card hover:border-primary/40 hover:bg-accent/30"
                          )}
                        >
                          <span
                            className={cn(
                              "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold",
                              active ? "bg-primary/15 text-primary" : "bg-primary/8 text-primary/80"
                            )}
                          >
                            {(r.name.match(/\b[A-Za-z]/g) ?? ["?"]).slice(0, 2).join("").toUpperCase()}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold leading-tight">{r.name}</span>
                            <span className="block truncate text-[10px] text-muted-foreground">
                              {r.orderIdFormat ?? kindLabel(r.kind)}
                            </span>
                          </span>
                          {active && <Check className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Footer */}
      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={() => navigateTo("overview")} className="rounded-lg">Cancel</Button>
        <Button size="lg" onClick={onContinue} disabled={!platform} className="rounded-lg font-semibold">
          Continue to upload <ArrowRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/** Human labels for retailer kinds in the picker. */
function kindLabel(kind: string): string {
  const map: Record<string, string> = {
    marketplace: "Marketplaces",
    "quick-commerce": "Quick Commerce",
    electronics: "Electronics Stores",
    fashion: "Fashion",
    grocery: "Grocery & Supermarkets",
    "food-delivery": "Food Delivery",
    pharmacy: "Pharmacy",
    beauty: "Beauty & Wellness",
    furniture: "Furniture & Home",
    kids: "Kids",
    sports: "Sports",
    eyewear: "Eyewear",
    travel: "Travel & Rides",
    services: "Home Services",
    automotive: "Vehicle Dealers",
    jewellery: "Jewellery",
  };
  return map[kind] ?? kind;
}

/* ---------------- Step 2: Upload ---------------- */

function UploadStep({
  file,
  preview,
  onFile,
  aiAssist,
  onAiAssist,
  contextChip,
  onContinue,
}: {
  file: File | null;
  preview: string | null;
  onFile: (f: File | null) => void;
  aiAssist: boolean;
  onAiAssist: (v: boolean) => void;
  contextChip: string | null;
  onContinue: () => void;
}) {
  const [drag, setDrag] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const validate = (f: File): string | null => {
    const ok = ["application/pdf", "image/png", "image/jpeg", "image/jpg"].includes(f.type);
    if (!ok) return "Unsupported file type. Please upload a PDF, PNG or JPG document.";
    if (f.size > 10 * 1024 * 1024) return "File is too large. Maximum size is 10 MB.";
    return null;
  };

  const handleFile = (f: File | undefined) => {
    if (!f) return;
    const err = validate(f);
    if (err) {
      toast.error(err);
      return;
    }
    onFile(f);
  };

  const isImage = file?.type.startsWith("image/");

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="font-display text-2xl font-bold">Upload the purchase document</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Invoice, RC or insurance policy, warranty card, jewellery bill — PDF, JPG or PNG, up to 10 MB.
          The document is stored locally and processed on this machine.
        </p>
        {contextChip && (
          <div className="mt-3 inline-flex items-center gap-2 rounded-full border border-primary/30 bg-primary/[0.06] px-3.5 py-1.5 text-xs font-medium text-primary">
            <Check className="h-3.5 w-3.5" aria-hidden="true" />
            {contextChip}
          </div>
        )}
      </div>

      {!file ? (
        <div
          role="button"
          tabIndex={0}
          aria-label="Upload purchase document"
          className={cn(
            "group relative flex min-h-[300px] cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring",
            drag ? "border-primary bg-primary/8 scale-[1.01]" : "border-border hover:border-primary/50 hover:bg-accent/30"
          )}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && inputRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            handleFile(e.dataTransfer.files?.[0]);
          }}
        >
          <motion.div
            animate={drag ? { y: -6, scale: 1.08 } : { y: 0, scale: 1 }}
            className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 border border-primary/25"
          >
            <UploadCloud className="h-8 w-8 text-primary" />
          </motion.div>
          <div className="font-display text-lg font-semibold">Drag & drop your purchase document here</div>
          <p className="mt-1.5 text-sm text-muted-foreground">or click to browse files</p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2 text-[11px] text-muted-foreground">
            {["PDF", "JPG", "PNG", "≤ 10 MB"].map((t) => (
              <span key={t} className="rounded-full border border-border bg-muted/60 px-2.5 py-1">{t}</span>
            ))}
          </div>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            className="sr-only"
            onChange={(e) => handleFile(e.target.files?.[0])}
            title="Purchase document file picker"
          />
        </div>
      ) : (
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="mx-auto max-w-md">
          <div className="flex items-start gap-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border bg-muted/60">
              {isImage && preview ? (
                <img src={preview} alt="Document preview" className="h-full w-full object-cover" />
              ) : (
                <FileText className="h-8 w-8 text-primary" />
              )}
            </div>
            <div className="min-w-0 flex-1 pt-1">
              <div className="truncate font-medium text-sm" title={file.name}>{file.name}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {formatBytes(file.size)} · {file.type === "application/pdf" ? "PDF document" : "Image"}
              </div>
              <div className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-success">
                <CircleCheck className="h-3.5 w-3.5" /> Valid file
              </div>
            </div>
            <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0 -m-1" onClick={() => onFile(null)} aria-label="Remove file">
              <X className="h-4 w-4" />
            </Button>
          </div>
          <button
            className="mt-3 w-full text-xs font-medium text-muted-foreground hover:text-foreground transition-colors inline-flex items-center justify-center gap-1.5"
            onClick={() => inputRef.current?.click()}
          >
            <RotateCcw className="h-3.5 w-3.5" /> Replace with a different file
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            className="sr-only"
            onChange={(e) => handleFile(e.target.files?.[0])}
            title="Purchase document file picker"
          />
        </motion.div>
      )}

      <div className="mx-auto max-w-md">
        <Card className="rounded-xl border-ai/25 bg-ai/5">
          <CardContent className="flex items-start gap-3 p-4">
            <Sparkles className="mt-0.5 h-4.5 w-4.5 text-ai shrink-0" />
            <div className="flex-1">
              <div className="flex items-center justify-between gap-4">
                <Label htmlFor="ai-assist" className="text-sm font-medium">AI-assisted extraction</Label>
                <Switch id="ai-assist" checked={aiAssist} onCheckedChange={onAiAssist} />
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Optional. Local OCR always runs first. If enabled (and consented in Settings), the document image may
                also be sent to an external AI service to improve field extraction.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex items-center justify-between">
        <Button variant="ghost" onClick={() => navigateTo("overview")} className="rounded-lg">Cancel</Button>
        <Button size="lg" disabled={!file} onClick={onContinue} className="rounded-lg font-semibold">
          Continue to extraction <ArrowRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/* ---------------- Step 2: Extraction ---------------- */

const STAGE_PLACEHOLDERS = [
  "Uploading document",
  "Image preprocessing",
  "OCR / text extraction",
  "Field identification",
  "Field validation",
];

function ExtractionStep({
  file,
  upload,
  fields,
  fieldMeta,
  touched,
  aiAssist,
  category,
  platformHint,
  categoryHint,
  onField,
  onUploaded,
  onBack,
  onContinue,
  onRetryAi,
}: {
  file: File | null;
  upload: UploadResult | null;
  fields: Record<ExtractFieldKey, string>;
  fieldMeta: Record<string, ExtractedField | undefined>;
  touched: Record<string, boolean>;
  aiAssist: boolean;
  /** Item category chosen in step 1 — drives which fields are shown. */
  category: string | null;
  platformHint: string | null;
  categoryHint: string | null;
  onField: (k: ExtractFieldKey, v: string) => void;
  onUploaded: (r: UploadResult) => void;
  onBack: () => void;
  onContinue: () => void;
  onRetryAi: (v: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [showRaw, setShowRaw] = useState(false);
  const started = useRef(false);

  const run = useCallback(
    async (ai: boolean) => {
      if (!file) return;
      setBusy(true);
      setStageIdx(0);
      try {
        const extra: Record<string, string> = { aiAssist: String(ai) };
        if (platformHint) extra.platform = platformHint;
        if (categoryHint) extra.category = categoryHint;
        const result = await apiUpload<UploadResult>("/api/verification/upload", file, extra);
        onUploaded(result);
        if (result.warnings.length > 0) {
          toast.warning(result.warnings[0]);
        }
        if (result.extractionMode === "ai-assisted") {
          toast.success("Extraction complete — local OCR merged with AI assistance");
        } else if (ai) {
          toast.info("AI assistance unavailable or not consented — showing local OCR results");
        }
      } catch (e) {
        toast.error((e as Error).message || "Extraction failed. You can retry or enter fields manually.");
        onUploaded({
          documentId: "",
          fileName: file.name,
          fileType: file.type.includes("pdf") ? "pdf" : file.type.includes("png") ? "png" : "jpg",
          sizeBytes: file.size,
          extractionMode: "local",
          ocrConfidence: null,
          fields: [],
          rawTextPreview: "",
          pipeline: [],
          warnings: ["Automatic extraction failed — please enter the document details manually below."],
          retailer: null,
        });
      } finally {
        setBusy(false);
      }
    },
    [file, onUploaded, platformHint, categoryHint]
  );

  useEffect(() => {
    if (!upload && file && !started.current) {
      started.current = true;
      run(aiAssist);
    }
  }, [upload, file, aiAssist, run]);

  // Animate estimated stage progression while busy (labels mirror the real
  // server pipeline; actual per-stage timings are shown after completion).
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setStageIdx((s) => Math.min(s + 1, STAGE_PLACEHOLDERS.length - 1)), 900);
    return () => clearInterval(t);
  }, [busy]);

  const visibleDefs = invoiceFieldDefsFor(category);
  const visibleFilled = visibleDefs.filter((d) => (fields[d.key] ?? "").trim() !== "").length;

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="font-display text-2xl font-bold">Document processing</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Review and correct the extracted invoice fields. Nothing is invented — missing fields stay empty.
        </p>
      </div>

      {(busy || !upload) && (
        <Card className="rounded-xl">
          <CardContent className="p-6 space-y-5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              {file ? `Processing ${file.name}…` : "Processing…"}
            </div>
            {STAGE_PLACEHOLDERS.map((s, i) => (
              <div key={s} className="flex items-center gap-3">
                <span
                  className={cn(
                    "flex h-7 w-7 items-center justify-center rounded-full border",
                    i < stageIdx ? "border-success/40 bg-success/10 text-success" : "border-border text-muted-foreground"
                  )}
                >
                  {i < stageIdx ? <Check className="h-3.5 w-3.5" /> : <Loader2 className={cn("h-3.5 w-3.5", i === stageIdx && "animate-spin text-primary")} />}
                </span>
                <span className={cn("text-sm", i <= stageIdx ? "text-foreground" : "text-muted-foreground")}>{s}</span>
              </div>
            ))}
            <Progress value={(stageIdx / (STAGE_PLACEHOLDERS.length - 1)) * 100} className="h-1" />
            <p className="text-[11px] leading-relaxed text-muted-foreground">
              Estimated progress — actual per-stage timings appear in the extraction summary once processing completes.
            </p>
          </CardContent>
        </Card>
      )}

      {upload && !busy && (
        <>
          {/* Actual pipeline results */}
          <Card className="rounded-xl bg-card/60">
            <CardContent className="p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <ScanText className="h-4.5 w-4.5 text-primary" />
                  Extraction summary
                </div>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className={cn(upload.extractionMode === "ai-assisted" ? "border-ai/40 text-ai" : "")}>
                    {upload.extractionMode === "ai-assisted" ? "AI-assisted (local OCR + AI)" : "Local OCR"}
                  </Badge>
                  {upload.ocrConfidence !== null && (
                    <Badge variant="outline" className={cn(ocrConfTone(upload.ocrConfidence).text, ocrConfTone(upload.ocrConfidence).border)}>
                      OCR {Math.round(upload.ocrConfidence * 100)}%
                    </Badge>
                  )}
                </div>
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {upload.pipeline.map((p) => (
                  <div key={p.stage} className="flex items-center gap-2 text-xs">
                    {p.status === "ok" ? (
                      <CircleCheck className="h-3.5 w-3.5 shrink-0 text-success" />
                    ) : p.status === "skipped" ? (
                      <CircleHelp className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    ) : (
                      <CircleX className="h-3.5 w-3.5 shrink-0 text-destructive" />
                    )}
                    <span className="font-medium truncate">{p.stage}</span>
                    <span className="text-muted-foreground ml-auto shrink-0">{p.ms} ms</span>
                  </div>
                ))}
              </div>
              {upload.warnings.length > 0 && (
                <div className="rounded-lg border border-warning/30 bg-warning/8 px-3 py-2.5">
                  {upload.warnings.map((w) => (
                    <div key={w} className="flex items-start gap-2 text-xs leading-relaxed text-warning">
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {w}
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {aiAssist && upload.extractionMode !== "ai-assisted" && (
            <div className="flex justify-center">
              <Button variant="outline" size="sm" className="rounded-lg" onClick={() => { onRetryAi(true); run(true); }}>
                <Sparkles className="mr-1.5 h-4 w-4 text-ai" /> Retry with AI assistance
              </Button>
            </div>
          )}

          {upload.retailer && (
            <Card className="rounded-xl border-primary/30 bg-primary/[0.04]">
              <CardContent className="p-4 sm:p-5">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-sm font-bold text-primary">
                    {(upload.retailer.name.match(/\b[A-Z]/g) ?? ["?"]).slice(0, 2).join("")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold">{upload.retailer.name}</span>
                      <Badge variant="outline" className="border-primary/40 text-primary">
                        {Math.round(upload.retailer.confidence * 100)}% match
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {upload.retailer.signals.slice(0, 3).join(" • ")}
                    </p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Editable fields */}
          <div>
            <div className="mb-3 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ClipboardList className="h-4.5 w-4.5 text-primary" />
                <span className="text-sm font-semibold">Extracted invoice fields</span>
              </div>
              <span className="text-xs text-muted-foreground">{visibleFilled} / {visibleDefs.length} filled</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {visibleDefs.map((def) => {
                const meta = fieldMeta[def.key];
                const isTouched = touched[def.key];
                const source: string = isTouched ? "user" : meta?.source ?? (fields[def.key] ? "user" : "none");
                const conf = meta && !isTouched ? meta.confidence : null;
                return (
                  <div key={def.key} className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor={`f-${def.key}`} className="text-xs font-medium text-muted-foreground">{def.label}</Label>
                      <div className="flex items-center gap-1.5">
                        <SourceBadge source={source as string} />
                        {conf !== null && !isTouched && <ConfidencePill confidence={conf} />}
                      </div>
                    </div>
                    {def.type === "date" ? (
                      <Input
                        id={`f-${def.key}`}
                        type="date"
                        value={normalizeDateForInput(fields[def.key])}
                        onChange={(e) => onField(def.key, e.target.value)}
                        className="h-10 rounded-lg"
                      />
                    ) : (
                      <Input
                        id={`f-${def.key}`}
                        type={def.type === "number" ? "number" : "text"}
                        inputMode={def.type === "number" ? "decimal" : undefined}
                        placeholder={def.placeholder}
                        value={fields[def.key]}
                        onChange={(e) => onField(def.key, e.target.value)}
                        className={cn("h-10 rounded-lg", isTouched && "border-primary/40")}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Raw text */}
          {upload.rawTextPreview && (
            <Collapsible open={showRaw} onOpenChange={setShowRaw}>
              <CollapsibleTrigger asChild>
                <Button variant="ghost" size="sm" className="rounded-lg text-muted-foreground">
                  {showRaw ? <EyeOff className="mr-1.5 h-4 w-4" /> : <Eye className="mr-1.5 h-4 w-4" />}
                  {showRaw ? "Hide" : "Show"} raw extracted text
                </Button>
              </CollapsibleTrigger>
              <CollapsibleContent>
                <pre className="mt-2 max-h-56 overflow-auto scrollbar-thin rounded-xl border border-border bg-muted/40 p-4 text-[11px] leading-relaxed whitespace-pre-wrap font-mono">
                  {upload.rawTextPreview || "(no text extracted)"}
                </pre>
              </CollapsibleContent>
            </Collapsible>
          )}
        </>
      )}

      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={onBack} className="rounded-lg" disabled={busy}>
          <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
        </Button>
        <Button size="lg" onClick={onContinue} disabled={busy || !upload} className="rounded-lg font-semibold">
          Continue to product details <ArrowRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function normalizeDateForInput(v: string): string {
  if (!v) return "";
  const iso = v.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : "";
}

function ConfidencePill({ confidence }: { confidence: number }) {
  const pct = Math.round(confidence * 100);
  const tone = confidence >= 0.9 ? "text-success border-success/30 bg-success/10" : confidence >= 0.7 ? "text-muted-foreground border-border bg-muted/40" : "text-warning border-warning/30 bg-warning/10";
  const label = confidence >= 0.9 ? "high" : confidence >= 0.7 ? "fair" : "low";
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className={cn("inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold", tone)}>
          {pct}% {label}
        </span>
      </TooltipTrigger>
      <TooltipContent side="top">Extraction confidence for this field</TooltipContent>
    </Tooltip>
  );
}

function SourceBadge({ source }: { source: string }) {
  const map: Record<string, { label: string; cls: string }> = {
    "ocr": { label: "OCR", cls: "text-muted-foreground border-border" },
    "pdf-text": { label: "PDF text", cls: "text-primary border-primary/30" },
    "ai": { label: "AI", cls: "text-ai border-ai/30" },
    "user": { label: "edited", cls: "text-warning border-warning/30" },
    none: { label: "not found", cls: "text-muted-foreground/70 border-transparent" },
  };
  const m = map[source] ?? map.none;
  return (
    <span className={cn("inline-flex items-center rounded-full border px-1.5 py-0.5 text-[10px] font-semibold", m.cls)}>
      {m.label}
    </span>
  );
}

function ocrConfTone(c: number) {
  if (c >= 0.9) return { text: "text-success", border: "border-success/30" };
  if (c >= 0.7) return { text: "text-muted-foreground", border: "border-border" };
  return { text: "text-warning", border: "border-warning/30" };
}

/* ---------------- Step 3: Product ---------------- */

/** Dynamic serial/identifier placeholder, tailored per category. */
function identifierPlaceholder(category: string): string {
  switch (category) {
    case "vehicles":
      return "MBH8J62C74H912345";
    case "jewellery":
      return "9A3BC1";
    case "smartphones":
      return "356938035643809"; // 15-digit IMEI
    case "groceries":
      return "8901234567890"; // barcode / batch
    case "food":
      return "Order / bill reference";
    case "apparel":
      return "Style / SKU code";
    default:
      return "BHQW55TEST0001";
  }
}

function ProductStep({
  product,
  onChange,
  productImage,
  onImage,
  invoiceFields,
  onBack,
  onContinue,
}: {
  product: ProductForm;
  onChange: (p: ProductForm) => void;
  productImage: File | null;
  onImage: (f: File | null) => void;
  invoiceFields: Record<ExtractFieldKey, string>;
  onBack: () => void;
  onContinue: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const imgInputRef = useRef<HTMLInputElement>(null);
  const [imgPreview, setImgPreview] = useState<string | null>(null);

  const set = (k: keyof ProductForm, v: string) => onChange({ ...product, [k]: v });

  const validate = (): string | null => {
    if (!product.name.trim()) return "Product name is required.";
    if (!product.brand.trim()) return "Brand is required.";
    const months = Number(product.warrantyMonths);
    if (!product.warrantyMonths || Number.isNaN(months) || months < 0 || months > 120)
      return "Warranty duration must be between 0 and 120 months.";
    return null;
  };

  const next = () => {
    const err = validate();
    setError(err);
    if (err) {
      toast.error(err);
      return;
    }
    onContinue();
  };

  const handleImage = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error("Please choose an image file (PNG or JPG).");
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      toast.error("Image is too large. Maximum size is 5 MB.");
      return;
    }
    if (imgPreview) URL.revokeObjectURL(imgPreview);
    setImgPreview(URL.createObjectURL(f));
    onImage(f);
  };

  const profile = categoryProfile(product.category);

  // When switching category, keep the warranty default in sync — only when the
  // field is empty or still holds the previous category's default (non-destructive).
  const changeCategory = (v: string) => {
    const prevDefault = categoryProfile(product.category).defaultWarrantyMonths;
    const months = product.warrantyMonths.trim();
    const next: ProductForm = { ...product, category: v };
    if (months === "" || months === String(prevDefault)) {
      next.warrantyMonths = String(categoryProfile(v).defaultWarrantyMonths);
    }
    onChange(next);
  };

  const serialHint = invoiceFields.serialNumber?.trim()
    ? `${profile.identifierLabel} was found on the document — verify it against your item.`
    : `${profile.identifierLabel} was not found on the document — read it from the item and enter it manually if possible.`;

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="font-display text-2xl font-bold">Product details</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Confirm the item being claimed and its warranty rules. Fields are prefilled from the document where available —
          identifier fields adapt to the category (IMEI, Chassis VIN, Hallmark HUID…).
        </p>
      </div>

      <Card className="rounded-xl">
        <CardContent className="grid gap-5 p-6 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="p-name" className="text-xs text-muted-foreground">Product name *</Label>
            <Input id="p-name" className="h-10 rounded-lg" placeholder="Samsung 55&quot; QLED 4K TV" value={product.name} onChange={(e) => set("name", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-brand" className="text-xs text-muted-foreground">Brand *</Label>
            <Input id="p-brand" className="h-10 rounded-lg" placeholder="Samsung" value={product.brand} onChange={(e) => set("brand", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-category" className="text-xs text-muted-foreground">Category</Label>
            <Select value={product.category} onValueChange={changeCategory}>
              <SelectTrigger id="p-category" className="h-10 rounded-lg">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CATEGORY_GROUPS.map((g) => (
                  <SelectGroup key={g.group}>
                    <SelectLabel>{g.group}</SelectLabel>
                    {g.items.map((c) => (
                      <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>
                    ))}
                  </SelectGroup>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-model" className="text-xs text-muted-foreground">{profile.modelLabel}</Label>
            <Input id="p-model" className="h-10 rounded-lg font-mono" placeholder="QA55Q60BAUXL" value={product.modelNumber} onChange={(e) => set("modelNumber", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-serial" className="text-xs text-muted-foreground">{profile.identifierLabel}</Label>
            <Input id="p-serial" className="h-10 rounded-lg font-mono" placeholder={identifierPlaceholder(product.category)} value={product.serialNumber} onChange={(e) => set("serialNumber", e.target.value)} />
            <p className="text-[11px] leading-relaxed text-muted-foreground">{serialHint}</p>
          </div>
          {product.category === "vehicles" && (
            <>
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }} className="space-y-1.5">
                <Label htmlFor="p-regno" className="text-xs text-muted-foreground">Registration No</Label>
                <Input id="p-regno" className="h-10 rounded-lg font-mono" placeholder="MH12AB1234" value={product.registrationNumber} onChange={(e) => set("registrationNumber", e.target.value)} />
                <p className="text-[11px] leading-relaxed text-muted-foreground">As printed on the RC / insurance policy — the plate format is validated.</p>
              </motion.div>
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }} className="space-y-1.5">
                <Label htmlFor="p-engno" className="text-xs text-muted-foreground">Engine No</Label>
                <Input id="p-engno" className="h-10 rounded-lg font-mono" placeholder="JBH6G1234567" value={product.engineNumber} onChange={(e) => set("engineNumber", e.target.value)} />
              </motion.div>
            </>
          )}
          {product.category === "jewellery" && (
            <>
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }} className="space-y-1.5">
                <Label htmlFor="p-purity" className="text-xs text-muted-foreground">Purity (karat)</Label>
                <Input id="p-purity" className="h-10 rounded-lg" placeholder="22K" value={product.purity} onChange={(e) => set("purity", e.target.value)} />
              </motion.div>
              <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, ease: "easeOut" }} className="space-y-1.5">
                <Label htmlFor="p-weight" className="text-xs text-muted-foreground">Gross weight (g)</Label>
                <Input id="p-weight" type="number" step="0.001" className="h-10 rounded-lg" placeholder="12.350" value={product.weightGrams} onChange={(e) => set("weightGrams", e.target.value)} />
              </motion.div>
            </>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="p-date" className="text-xs text-muted-foreground">Purchase date</Label>
            <Input id="p-date" type="date" className="h-10 rounded-lg" value={normalizeDateForInput(product.purchaseDate)} onChange={(e) => set("purchaseDate", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-months" className="text-xs text-muted-foreground">Warranty duration (months) *</Label>
            <Input id="p-months" type="number" min={0} max={120} className="h-10 rounded-lg" value={product.warrantyMonths} onChange={(e) => set("warrantyMonths", e.target.value)} />
            <p className="text-[11px] text-muted-foreground">Typical for {profile.label}: {profile.defaultWarrantyMonths} months — adjust to your actual warranty terms.</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="p-wtype" className="text-xs text-muted-foreground">Warranty type</Label>
            <Select value={product.warrantyType} onValueChange={(v) => set("warrantyType", v)}>
              <SelectTrigger id="p-wtype" className="h-10 rounded-lg"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="standard">Standard</SelectItem>
                <SelectItem value="extended">Extended</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="p-desc" className="text-xs text-muted-foreground">Description (optional)</Label>
            <Textarea id="p-desc" className="min-h-20 rounded-lg resize-none" placeholder="Purchased for home office, used daily…" value={product.description} onChange={(e) => set("description", e.target.value)} />
          </div>
        </CardContent>
      </Card>

      {/* Optional product image */}
      <Card className="rounded-xl">
        <CardContent className="p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold flex items-center gap-2">
                <ImageIcon className="h-4 w-4 text-primary" /> Product photo (optional)
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                A photo of the product or its serial label helps future claims.
              </p>
            </div>
            <Button variant="outline" size="sm" className="rounded-lg" onClick={() => imgInputRef.current?.click()}>
              <Plus className="mr-1.5 h-4 w-4" /> {productImage ? "Replace" : "Add photo"}
            </Button>
            <input ref={imgInputRef} type="file" accept="image/png,image/jpeg,image/jpg" className="hidden" onChange={(e) => handleImage(e.target.files?.[0])} aria-label="Upload product image" />
          </div>
          {productImage && (
            <div className="mt-4 flex items-center gap-4">
              <div className="h-24 w-24 overflow-hidden rounded-xl border border-border">
                {imgPreview && (
                  <img src={imgPreview} alt="Product preview" className="h-full w-full object-cover" />
                )}
              </div>
              <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                <div className="truncate font-medium text-foreground">{productImage.name}</div>
                <div className="mt-0.5">{formatBytes(productImage.size)}</div>
                <button className="mt-2 text-destructive hover:underline" onClick={() => { onImage(null); if (imgPreview) URL.revokeObjectURL(imgPreview); setImgPreview(null); }}>
                  Remove
                </button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={onBack} className="rounded-lg">
          <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
        </Button>
        <Button size="lg" onClick={next} className="rounded-lg font-semibold">
          Continue to warranty analysis <ArrowRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

/* ---------------- Step 4: Warranty ---------------- */

function WarrantyStep({
  product,
  onBack,
  onContinue,
}: {
  product: ProductForm;
  onBack: () => void;
  onContinue: () => void;
}) {
  const analysis = useMemo(() => computeWarrantyPreview(product), [product]);
  const pct = analysis.totalDays
    ? Math.max(0, Math.min(100, Math.round((analysis.daysRemaining / analysis.totalDays) * 100)))
    : 0;

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="font-display text-2xl font-bold">Warranty analysis</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Computed from the purchase date and this product&apos;s configured warranty rule.
        </p>
      </div>

      <Card className="rounded-2xl overflow-hidden">
        <div className={cn("h-1.5 w-full", analysis.status === "active" ? "bg-success" : analysis.status === "expired" ? "bg-warning" : analysis.status === "not_started" ? "bg-muted-foreground" : "bg-muted-foreground")} />
        <CardContent className="p-6">
          <div className="flex flex-col items-center gap-6 md:flex-row md:items-center">
            {/* Ring */}
            <div className="relative h-40 w-40 shrink-0">
              <svg viewBox="0 0 120 120" className="h-full w-full -rotate-90">
                <circle cx="60" cy="60" r="52" fill="none" stroke="var(--border)" strokeWidth="10" />
                <motion.circle
                  cx="60" cy="60" r="52" fill="none"
                  stroke={analysis.status === "expired" ? "var(--warning)" : analysis.status === "active" ? "var(--success)" : "var(--muted-foreground)"}
                  strokeWidth="10" strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 52}
                  initial={{ strokeDashoffset: 2 * Math.PI * 52 }}
                  animate={{ strokeDashoffset: 2 * Math.PI * 52 * (1 - pct / 100) }}
                  transition={{ duration: 1.1, ease: "easeOut" }}
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                {analysis.status === "unknown" ? (
                  <span className="text-sm text-muted-foreground">No dates</span>
                ) : (
                  <>
                    <span className="font-display text-3xl font-extrabold">{analysis.daysRemaining}</span>
                    <span className="text-[10px] uppercase tracking-wide text-muted-foreground">days left</span>
                  </>
                )}
              </div>
            </div>
            <div className="flex-1 space-y-4 self-stretch">
              <div className="flex flex-wrap items-center gap-2">
                <WarrantyBadge status={analysis.status} />
                <EligibilityBadge value={analysis.eligibility as Eligibility} />
                <Badge variant="outline">
                  {product.warrantyMonths} mo · {product.warrantyType}
                </Badge>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { label: "Warranty start", value: analysis.start },
                  { label: "Warranty expiry", value: analysis.end },
                  { label: "Remaining", value: analysis.remainingLabel },
                ].map((s) => (
                  <div key={s.label} className="rounded-xl bg-muted/50 px-4 py-3">
                    <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{s.label}</div>
                    <div className="mt-1 font-display text-sm font-semibold">{s.value}</div>
                  </div>
                ))}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                {analysis.note} The engine re-computes this authoritatively during verification.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={onBack} className="rounded-lg">
          <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
        </Button>
        <Button size="lg" onClick={onContinue} className="rounded-lg font-semibold">
          Continue to verification <ArrowRight className="ml-1 h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function computeWarrantyPreview(product: ProductForm) {
  const months = Number(product.warrantyMonths) || 0;
  const start = product.purchaseDate ? new Date(product.purchaseDate) : null;
  if (!start || Number.isNaN(start.getTime()) || months <= 0) {
    return {
      status: "unknown" as const,
      eligibility: "pending" as const,
      start: "—",
      end: "—",
      remainingLabel: "—",
      daysRemaining: 0,
      totalDays: 0,
      note: "Purchase date or warranty duration is missing — add them for a warranty calculation.",
    };
  }
  const end = addMonths(start, months);
  const now = new Date();
  const daysRemaining = differenceInCalendarDays(end, now);
  const totalDays = Math.max(1, differenceInCalendarDays(end, start));
  const status = daysRemaining < 0 ? "expired" : start > now ? "not_started" : "active";
  const eligibility = status === "active" ? "eligible" : status === "expired" ? "not_eligible" : "pending";
  const note =
    status === "active"
      ? `Standard calendar math: ${months} months from ${format(start, "d MMM yyyy")}.`
      : status === "expired"
      ? `This warranty ended on ${format(end, "d MMM yyyy")} — claims would not be eligible.`
      : `Warranty begins ${format(start, "d MMM yyyy")} — not yet active today.`;
  return {
    status: status as "active" | "expired" | "not_started",
    eligibility,
    start: format(start, "d MMM yyyy"),
    end: format(end, "d MMM yyyy"),
    remainingLabel: daysRemaining >= 0 ? `${daysRemaining} days` : `expired ${Math.abs(daysRemaining)} days ago`,
    daysRemaining: Math.max(0, daysRemaining),
    totalDays,
    note,
  };
}

/* ---------------- Step 5: Verification engine ---------------- */

function VerifyStep({
  upload,
  fields,
  product,
  onReport,
  onBack,
}: {
  upload: UploadResult | null;
  fields: Record<ExtractFieldKey, string>;
  product: ProductForm;
  onReport: (r: VerificationReport) => void;
  onBack: () => void;
}) {
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<CheckResult[] | null>(null);
  const [revealed, setRevealed] = useState(0);

  const run = async () => {
    setRunning(true);
    try {
      const payload = {
        uploadId: upload?.documentId || null,
        aiAssist: upload?.extractionMode === "ai-assisted",
        invoice: {
          invoiceNumber: fields.invoiceNumber || null,
          purchaseDate: fields.purchaseDate || null,
          sellerName: fields.sellerName || null,
          customerName: fields.customerName || null,
          productName: fields.productName || null,
          brand: fields.brand || null,
          modelNumber: fields.modelNumber || null,
          serialNumber: fields.serialNumber || null,
          price: fields.price ? Number(fields.price) : null,
          taxAmount: fields.taxAmount ? Number(fields.taxAmount) : null,
          total: fields.total ? Number(fields.total) : null,
          orderId: fields.orderId || null,
          gstin: fields.gstin || null,
          registrationNumber: fields.registrationNumber || null,
          engineNumber: fields.engineNumber || null,
          purity: fields.purity || null,
          weightGrams: fields.weightGrams ? Number(fields.weightGrams) : null,
          // Extended invoice intelligence
          quantity: fields.quantity ? Number(fields.quantity) : null,
          discountAmount: fields.discountAmount ? Number(fields.discountAmount) : null,
          deliveryCharge: fields.deliveryCharge ? Number(fields.deliveryCharge) : null,
          paymentMode: fields.paymentMode || null,
          sellerPhone: fields.sellerPhone || null,
          hsnSac: fields.hsnSac || null,
          ean: fields.ean || null,
          fssai: fields.fssai || null,
          batchNumber: fields.batchNumber || null,
          expiryDate: fields.expiryDate || null,
          warrantyOnInvoice: fields.warrantyOnInvoice || null,
        },
        product: {
          name: product.name,
          brand: product.brand,
          category: product.category,
          modelNumber: product.modelNumber || null,
          serialNumber: product.serialNumber || null,
          purchaseDate: product.purchaseDate || null,
          warrantyMonths: Number(product.warrantyMonths) || null,
          warrantyType: product.warrantyType,
          description: product.description || null,
          registrationNumber: product.registrationNumber || null,
          engineNumber: product.engineNumber || null,
          purity: product.purity || null,
          weightGrams: product.weightGrams ? Number(product.weightGrams) : null,
        },
      };
      const report = await apiPost<VerificationReport>("/api/verification/analyze", payload);
      setChecks(report.checks);
      setRunning(false);
      // Reveal checks progressively
      for (let i = 1; i <= report.checks.length; i++) {
        setTimeout(() => setRevealed(i), i * 130);
      }
      setTimeout(() => onReport(report), report.checks.length * 130 + 900);
    } catch (e) {
      setRunning(false);
      toast.error((e as Error).message || "Verification failed. Please try again.");
    }
  };

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="font-display text-2xl font-bold">Verification engine</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Deterministic checks compare the invoice against the product details — every result shows its evidence.
        </p>
      </div>

      {!checks && (
        <Card className="rounded-xl">
          <CardContent className="p-6">
            <div className="mb-5 grid gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-lg bg-muted/40 p-4 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Invoice (source)</div>
                {[
                  ["Product", fields.productName],
                  ["Brand", fields.brand],
                  ["Model", fields.modelNumber],
                  ["Serial", fields.serialNumber],
                  ["Date", fields.purchaseDate],
                  ["Total", fields.total ? `${fields.total}` : ""],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{k}</span>
                    <span className="font-mono truncate max-w-[55%]">{v || "—"}</span>
                  </div>
                ))}
              </div>
              <div className="rounded-lg bg-muted/40 p-4 space-y-1.5">
                <div className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Product (claimed)</div>
                {[
                  ["Name", product.name],
                  ["Brand", product.brand],
                  ["Model", product.modelNumber],
                  ["Serial", product.serialNumber],
                  ["Purchase", product.purchaseDate],
                  ["Warranty", `${product.warrantyMonths} mo ${product.warrantyType}`],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3">
                    <span className="text-muted-foreground">{k}</span>
                    <span className="font-mono truncate max-w-[55%]">{v || "—"}</span>
                  </div>
                ))}
              </div>
            </div>
            <Button size="lg" className="w-full rounded-lg font-semibold glow-primary" onClick={run} disabled={running}>
              {running ? (
                <>
                  <Loader2 className="mr-2 h-4.5 w-4.5 animate-spin" /> Running verification checks…
                </>
              ) : (
                <>
                  <ShieldCheck className="mr-2 h-4.5 w-4.5" /> Run verification
                </>
              )}
            </Button>
          </CardContent>
        </Card>
      )}

      {checks && (
        <div className="space-y-2.5">
          {checks.slice(0, revealed).map((c, i) => (
            <motion.div key={c.id} initial={{ opacity: 0, x: -12 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.04 * i }}>
              <CheckRow check={c} />
            </motion.div>
          ))}
          {revealed >= checks.length && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="pt-2 text-center text-sm text-muted-foreground">
              Building final report…
            </motion.div>
          )}
        </div>
      )}

      <div className="flex items-center justify-between">
        <Button variant="outline" onClick={onBack} className="rounded-lg" disabled={running}>
          <ArrowLeft className="mr-1.5 h-4 w-4" /> Back
        </Button>
      </div>
    </div>
  );
}

function CheckRow({ check }: { check: CheckResult }) {
  const [open, setOpen] = useState(false);
  const icon =
    check.result === "pass" ? <CircleCheck className="h-4.5 w-4.5 text-success" />
    : check.result === "mismatch" ? <CircleX className="h-4.5 w-4.5 text-warning" />
    : check.result === "missing" ? <CircleHelp className="h-4.5 w-4.5 text-warning" />
    : <CircleAlert className="h-4.5 w-4.5 text-warning" />;

  return (
    <div className="rounded-xl border border-border bg-card">
      <button
        className="flex w-full items-center gap-3 px-4 py-3 text-left"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span className="shrink-0">{icon}</span>
        <span className="flex-1 text-sm font-medium truncate">{check.name}</span>
        <ResultPill result={check.result} />
        <motion.span animate={{ rotate: open ? 180 : 0 }} className="text-muted-foreground text-xs">▾</motion.span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="border-t border-border px-4 py-3 space-y-2">
              {(check.expected !== undefined || check.extracted !== undefined) && (
                <div className="grid gap-2 text-xs sm:grid-cols-2">
                  <div className="rounded-lg bg-muted/40 px-3 py-2">
                    <span className="text-muted-foreground">Expected: </span>
                    <span className="font-mono">{check.expected ?? "—"}</span>
                  </div>
                  <div className="rounded-lg bg-muted/40 px-3 py-2">
                    <span className="text-muted-foreground">Extracted: </span>
                    <span className="font-mono">{check.extracted ?? "—"}</span>
                  </div>
                </div>
              )}
              <p className="text-xs leading-relaxed text-muted-foreground">{check.explanation}</p>
              {check.confidence !== undefined && (
                <p className="text-[11px] text-muted-foreground">Confidence: {Math.round(check.confidence * 100)}%</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/* ---------------- Step 6: Report ---------------- */

function ReportStep({
  report,
  productImage,
  onAnother,
}: {
  report: VerificationReport;
  productImage: File | null;
  onAnother: () => void;
}) {
  const [savingImage, setSavingImage] = useState(!!productImage);
  const [imageSaved, setImageSaved] = useState(false);
  const started = useRef(false);

  // Attach optional product image once the product row exists (post-analysis side effect).
  useEffect(() => {
    if (started.current || !productImage || !report.productId) return;
    started.current = true;
    apiUpload(`/api/products/${report.productId}/image`, productImage)
      .then(() => {
        setImageSaved(true);
        toast.success("Product photo attached to the registered product");
      })
      .catch(() => toast.error("Could not attach the product photo"))
      .finally(() => setSavingImage(false));
  }, [productImage, report.productId]);

  const tone =
    report.overallStatus === "verified"
      ? { bg: "bg-success/10", border: "border-success/30", icon: "text-success", iconEl: CircleCheck }
      : report.overallStatus === "flagged"
      ? { bg: "bg-warning/10", border: "border-warning/30", icon: "text-warning", iconEl: CircleX }
      : { bg: "bg-muted/40", border: "border-border", icon: "text-muted-foreground", iconEl: CircleHelp };

  return (
    <div className="space-y-6">
      {/* Hero status */}
      <motion.div
        initial={{ opacity: 0, scale: 0.97 }}
        animate={{ opacity: 1, scale: 1 }}
        className={cn("rounded-2xl border p-6 sm:p-8 text-center relative overflow-hidden", tone.border, tone.bg)}
      >
        <div className="absolute inset-0 bg-grid opacity-40" aria-hidden="true" />
        <div className="relative">
          <motion.div
            initial={{ scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: "spring", stiffness: 260, damping: 18, delay: 0.1 }}
            className={cn("mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border-2 bg-card/60", tone.border)}
          >
            <tone.iconEl className={cn("h-8 w-8", tone.icon)} />
          </motion.div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <VerificationBadge status={report.overallStatus} className="text-sm px-3 py-1" />
            {report.isDemo && <DemoBadge />}
          </div>
          <h2 className="mt-3 font-display text-2xl font-bold sm:text-3xl text-balance">
            {report.overallStatus === "verified"
              ? "Verification passed"
              : report.overallStatus === "flagged"
              ? "Inconsistencies detected"
              : "Manual review recommended"}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground text-pretty">{report.summary}</p>
        </div>
      </motion.div>

      {/* Warranty + counts grid */}
      <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
        <Card className="rounded-xl">
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <ShieldCheck className="h-4.5 w-4.5 text-primary" /> Warranty outcome
            </div>
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Eligibility</span>
                <EligibilityBadge value={report.warranty.eligibility} />
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Status</span>
                <WarrantyBadge status={report.warranty.status} />
              </div>
              {[
                ["Warranty start", report.warranty.startDate ? format(new Date(report.warranty.startDate), "d MMM yyyy") : "—"],
                ["Warranty expiry", report.warranty.endDate ? format(new Date(report.warranty.endDate), "d MMM yyyy") : "—"],
                ["Days remaining", report.warranty.daysRemaining !== null ? `${report.warranty.daysRemaining}` : "—"],
                ["Duration", report.warranty.durationMonths ? `${report.warranty.durationMonths} months (${report.warranty.warrantyType})` : "—"],
                ["OCR confidence", report.ocrConfidence !== null ? `${Math.round(report.ocrConfidence * 100)}%` : "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex items-center justify-between text-sm">
                  <span className="text-muted-foreground">{k}</span>
                  <span className="font-medium">{v}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <Card className="rounded-xl">
          <CardContent className="p-5">
            <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
              <ListChecks className="h-4.5 w-4.5 text-primary" /> Check summary
            </div>
            <div className="grid grid-cols-2 gap-3">
              {[
                ["Matched", report.counts.matched, "text-success bg-success/10 border-success/25"],
                ["Mismatched", report.counts.mismatched, "text-destructive bg-destructive/10 border-destructive/25"],
                ["Missing", report.counts.missing, "text-warning bg-warning/10 border-warning/25"],
                ["Warnings", report.counts.warnings, "text-warning bg-warning/10 border-warning/25"],
              ].map(([label, count, cls]) => (
                <div key={label as string} className={cn("rounded-xl border px-4 py-3", cls as string)}>
                  <div className="font-display text-2xl font-extrabold">{count as number}</div>
                  <div className="text-[11px] font-medium opacity-90">{label as string}</div>
                </div>
              ))}
            </div>
            <Separator className="my-4" />
            <p className="text-xs leading-relaxed text-muted-foreground">
              {report.recommendedAction}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Full checklist */}
      <div>
        <div className="mb-3 flex items-center gap-2">
          <ListChecks className="h-4.5 w-4.5 text-primary" />
          <span className="text-sm font-semibold">Verification checklist</span>
          <span className="text-xs text-muted-foreground">({report.checks.length} checks)</span>
        </div>
        <div className="space-y-2.5">
          {report.checks.map((c, i) => (
            <motion.div key={c.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i }}>
              <CheckRow check={c} />
            </motion.div>
          ))}
        </div>
      </div>

      {/* Actions */}
      <Card className="rounded-xl bg-card/60">
        <CardContent className="flex flex-wrap items-center justify-center gap-3 p-5">
          <Button asChild variant="outline" className="rounded-lg">
            <a href={`/api/reports/${report.id}/pdf`} target="_blank" rel="noopener noreferrer" aria-label="Download PDF report">
              <Download className="mr-1.5 h-4 w-4" /> Download PDF report
            </a>
          </Button>
          <Button variant="outline" className="rounded-lg" onClick={() => navigateTo("history")}>
            <ClipboardList className="mr-1.5 h-4 w-4" /> View in history
          </Button>
          <Button className="rounded-lg font-semibold" onClick={onAnother}>
            <Plus className="mr-1.5 h-4 w-4" /> Start another verification
          </Button>
          {savingImage && (
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Attaching product photo…
            </span>
          )}
          {imageSaved && (
            <span className="flex items-center gap-1.5 text-xs text-success">
              <CircleCheck className="h-3.5 w-3.5" /> Product photo saved
            </span>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
