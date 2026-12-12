"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  Info,
  Package,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from "lucide-react";

import { apiDelete, apiPost, apiPut, apiUpload } from "@/lib/api-client";
import { useApi } from "@/hooks/use-api";
import {
  CATEGORY_GROUPS,
  PRODUCT_CATEGORIES,
  categoryLabel,
  categoryProfile,
  identifierLabelFor,
  type ProductDTO,
  type WarrantyDTO,
} from "@/lib/types";
import { categoryIcon } from "@/components/shared/category-icon";
import { DemoBadge, WarrantyBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

const CATEGORY_LABELS: Record<string, string> = Object.fromEntries(
  PRODUCT_CATEGORIES.map((c) => [c.value, c.label])
);

function toWarrantyStatus(s: string): "active" | "expired" | "not_started" | "unknown" {
  if (s === "active" || s === "expired" || s === "not_started") return s;
  if (s === "upcoming") return "not_started";
  return "unknown";
}

function toDate(iso?: string | null): Date | null {
  if (!iso) return null;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

function fmt(iso?: string | null, pattern = "d MMM yyyy"): string {
  const d = toDate(iso);
  return d ? format(d, pattern) : "—";
}

function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : "Request failed";
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

interface FormState {
  name: string;
  brand: string;
  category: string;
  model: string;
  serial: string;
  purchase: string;
  months: string;
  type: string;
  description: string;
  // Category-specific identifiers (vehicles / jewellery)
  registrationNumber: string;
  engineNumber: string;
  purity: string;
  weightGrams: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  brand: "",
  category: "",
  model: "",
  serial: "",
  purchase: "",
  months: "12",
  type: "standard",
  description: "",
  registrationNumber: "",
  engineNumber: "",
  purity: "",
  weightGrams: "",
};

function RegistrySkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Skeleton className="h-9 w-full sm:max-w-xs" />
        <Skeleton className="h-9 w-full sm:w-48" />
        <Skeleton className="h-9 w-40 sm:ms-auto sm:self-end" />
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <Card key={i} className="rounded-xl">
            <CardContent className="flex flex-col gap-3">
              <div className="flex items-start gap-3">
                <Skeleton className="h-10 w-10 rounded-lg" />
                <div className="grid w-full gap-2">
                  <Skeleton className="h-5 w-3/4" />
                  <Skeleton className="h-4 w-1/3" />
                </div>
              </div>
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-10 w-full" />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}

function InfoRow({
  label,
  value,
  mono,
}: {
  label: string;
  value: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2 last:border-0">
      <span className="shrink-0 text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      <span
        className={`min-w-0 break-words text-right text-sm ${mono ? "font-mono text-xs" : ""}`}
      >
        {value}
      </span>
    </div>
  );
}

function ProductFormDialog({
  open,
  editing,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  editing: ProductDTO | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [errors, setErrors] = useState<{ name?: string; brand?: string; category?: string; months?: string }>({});
  const [saving, setSaving] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // (Re)initialise the form whenever the dialog opens for a product
  useEffect(() => {
    if (!open) return;
    if (editing) {
      setForm({
        name: editing.name,
        brand: editing.brand,
        category: CATEGORY_LABELS[editing.category] ? editing.category : "other",
        model: editing.modelNumber ?? "",
        serial: editing.serialNumber ?? "",
        purchase: editing.purchaseDate ? editing.purchaseDate.slice(0, 10) : "",
        months: String(editing.warrantyMonths ?? 12),
        type: editing.warrantyType === "extended" ? "extended" : "standard",
        description: editing.description ?? "",
        registrationNumber: editing.registrationNumber ?? "",
        engineNumber: editing.engineNumber ?? "",
        purity: editing.purity ?? "",
        weightGrams: editing.weightGrams != null ? String(editing.weightGrams) : "",
      });
    } else {
      setForm(EMPTY_FORM);
    }
    setErrors({});
    setFile(null);
    setPreviewUrl(null);
  }, [open, editing]);

  // Local preview URL lifecycle
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const set = <K extends keyof FormState>(key: K, value: string) =>
    setForm((f) => ({ ...f, [key]: value }));

  const validate = () => {
    const errs: typeof errors = {};
    if (!form.name.trim()) errs.name = "Product name is required.";
    if (!form.brand.trim()) errs.brand = "Brand is required.";
    if (!form.category) errs.category = "Select a category.";
    const m = Number(form.months);
    if (
      form.months.trim() === "" ||
      Number.isNaN(m) ||
      !Number.isInteger(m) ||
      m < 0 ||
      m > 120
    ) {
      errs.months = "Enter a whole number between 0 and 120.";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    const weight = form.weightGrams.trim() !== "" ? Number(form.weightGrams) : null;
    const payload = {
      name: form.name.trim(),
      brand: form.brand.trim(),
      category: form.category,
      modelNumber: form.model.trim() || null,
      serialNumber: form.serial.trim() || null,
      purchaseDate: form.purchase || null,
      warrantyMonths: Number(form.months),
      warrantyType: form.type,
      description: form.description.trim() || null,
      registrationNumber: form.registrationNumber.trim() || null,
      engineNumber: form.engineNumber.trim() || null,
      purity: form.purity.trim() || null,
      weightGrams: weight != null && Number.isFinite(weight) ? weight : null,
    };
    try {
      if (editing) {
        await apiPut(`/api/products/${editing.id}`, payload);
      } else {
        await apiPost("/api/products", payload);
      }
      toast.success("Product saved");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const chooseFile = (f: File | null) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setFile(f);
    setPreviewUrl(f ? URL.createObjectURL(f) : null);
  };

  const uploadImage = async () => {
    if (!editing || !file) return;
    setUploading(true);
    try {
      await apiUpload(`/api/products/${editing.id}/image`, file);
      toast.success("Image uploaded");
      onSaved();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setUploading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto scrollbar-thin sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit product" : "Add product"}</DialogTitle>
          <DialogDescription>
            {editing
              ? "Update the registered product details below."
              : "Register a product to track its warranty and pre-fill verifications."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor="product-name">
              Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="product-name"
              value={form.name}
              onChange={(e) => set("name", e.target.value)}
              aria-invalid={!!errors.name}
              placeholder="e.g. Galaxy S24 Ultra"
              className="h-9"
            />
            {errors.name && <p className="text-xs text-destructive">{errors.name}</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="product-brand">
                Brand <span className="text-destructive">*</span>
              </Label>
              <Input
                id="product-brand"
                value={form.brand}
                onChange={(e) => set("brand", e.target.value)}
                aria-invalid={!!errors.brand}
                placeholder="e.g. Samsung"
                className="h-9"
              />
              {errors.brand && (
                <p className="text-xs text-destructive">{errors.brand}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="product-category">
                Category <span className="text-destructive">*</span>
              </Label>
              <Select value={form.category} onValueChange={(v) => set("category", v)}>
                <SelectTrigger id="product-category" className="h-9 w-full" aria-invalid={!!errors.category}>
                  <SelectValue placeholder="Select category" />
                </SelectTrigger>
                <SelectContent>
                  {CATEGORY_GROUPS.map((group) => (
                    <SelectGroup key={group.group}>
                      <SelectLabel>{group.group}</SelectLabel>
                      {group.items.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          {c.label}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  ))}
                </SelectContent>
              </Select>
              {errors.category && (
                <p className="text-xs text-destructive">{errors.category}</p>
              )}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="product-model">{categoryProfile(form.category).modelLabel}</Label>
              <Input
                id="product-model"
                value={form.model}
                onChange={(e) => set("model", e.target.value)}
                placeholder="e.g. SM-S928B"
                className="h-9 font-mono text-sm"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="product-serial">{identifierLabelFor(form.category)}</Label>
              <Input
                id="product-serial"
                value={form.serial}
                onChange={(e) => set("serial", e.target.value)}
                placeholder="e.g. RF8N50STZWV"
                className="h-9 font-mono text-sm"
              />
            </div>
          </div>
          {form.category === "vehicles" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="product-registration">Registration No</Label>
                <Input
                  id="product-registration"
                  value={form.registrationNumber}
                  onChange={(e) => set("registrationNumber", e.target.value)}
                  placeholder="MH12AB1234"
                  className="h-9 font-mono text-sm"
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="product-engine">Engine No</Label>
                <Input
                  id="product-engine"
                  value={form.engineNumber}
                  onChange={(e) => set("engineNumber", e.target.value)}
                  placeholder="JBH6G1234567"
                  className="h-9 font-mono text-sm"
                  autoComplete="off"
                />
              </div>
            </div>
          )}
          {form.category === "jewellery" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="product-purity">Purity</Label>
                <Input
                  id="product-purity"
                  value={form.purity}
                  onChange={(e) => set("purity", e.target.value)}
                  placeholder="22K"
                  className="h-9"
                  autoComplete="off"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="product-weight">Gross weight (grams)</Label>
                <Input
                  id="product-weight"
                  type="number"
                  min={0}
                  step={0.001}
                  value={form.weightGrams}
                  onChange={(e) => set("weightGrams", e.target.value)}
                  placeholder="e.g. 12.5"
                  className="h-9"
                  autoComplete="off"
                />
              </div>
            </div>
          )}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label htmlFor="product-purchase">Purchase date</Label>
              <Input
                id="product-purchase"
                type="date"
                value={form.purchase}
                onChange={(e) => set("purchase", e.target.value)}
                className="h-9"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="product-months">Warranty months</Label>
              <Input
                id="product-months"
                type="number"
                min={0}
                max={120}
                value={form.months}
                onChange={(e) => set("months", e.target.value)}
                aria-invalid={!!errors.months}
                className="h-9"
              />
              {errors.months && (
                <p className="text-xs text-destructive">{errors.months}</p>
              )}
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="product-warranty-type">Warranty type</Label>
              <Select value={form.type} onValueChange={(v) => set("type", v)}>
                <SelectTrigger id="product-warranty-type" className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="standard">Standard</SelectItem>
                  <SelectItem value="extended">Extended</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="product-description">Description</Label>
            <Textarea
              id="product-description"
              value={form.description}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Optional notes about this product…"
              rows={3}
            />
          </div>

          {!editing && (
            <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Info className="h-3.5 w-3.5 shrink-0" />
              Image can be added after saving the product.
            </p>
          )}

          <DialogFooter className="gap-2 sm:justify-end">
            <DialogClose asChild>
              <Button type="button" variant="outline">
                Cancel
              </Button>
            </DialogClose>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add product"}
            </Button>
          </DialogFooter>
        </form>

        {editing && (
          <div className="grid gap-3 rounded-lg border border-border bg-muted/30 p-4">
            <p className="text-sm font-medium">Product image</p>
            {editing.productImage && (
              <img
                src={`/api/documents?type=product&id=${editing.id}`}
                alt={editing.name}
                className="h-40 w-full rounded-lg border border-border object-cover"
              />
            )}
            <Input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              aria-label="Choose product image"
              onChange={(e) => chooseFile(e.target.files?.[0] ?? null)}
              className="h-9"
            />
            {previewUrl && (
              <img
                src={previewUrl}
                alt="Selected product preview"
                className="h-40 w-full rounded-lg border border-border object-cover"
              />
            )}
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="w-fit"
              disabled={!file || uploading}
              onClick={uploadImage}
            >
              <Upload />
              {uploading ? "Uploading…" : "Upload image"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function RegistryView() {
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ProductDTO | null>(null);
  const [details, setDetails] = useState<ProductDTO | null>(null);
  const [deleting, setDeleting] = useState<ProductDTO | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // Debounced search
  useEffect(() => {
    const t = setTimeout(() => setQuery(searchInput), 350);
    return () => clearTimeout(t);
  }, [searchInput]);

  const path = (() => {
    const params = new URLSearchParams();
    if (query.trim()) params.set("query", query.trim());
    if (category) params.set("category", category);
    const qs = params.toString();
    return `/api/products${qs ? `?${qs}` : ""}`;
  })();

  const { data, loading, error, refresh } = useApi<ProductDTO[]>(path);
  const warrantyApi = useApi<WarrantyDTO[]>(
    details ? `/api/warranties?productId=${details.id}` : null
  );

  const openAdd = () => {
    setEditing(null);
    setFormOpen(true);
  };

  const openEdit = (product: ProductDTO) => {
    setDetails(null);
    setEditing(product);
    setFormOpen(true);
  };

  const seedDemo = async () => {
    setSeeding(true);
    try {
      await apiPost("/api/demo/seed");
      toast.success("Demo data loaded");
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setSeeding(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    try {
      await apiDelete(`/api/products/${deleting.id}`);
      toast.success("Product deleted");
      setDeleting(null);
      refresh();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setDeleteBusy(false);
    }
  };

  const products = data ?? [];
  const hasFilters = query.trim() !== "" || category !== "";

  if (loading && !data) return <RegistrySkeleton />;

  if (error && !data) {
    return (
      <EmptyState
        icon={Package}
        title="Could not load the product registry"
        description={error}
        action={
          <Button onClick={refresh}>
            <RefreshCw /> Retry
          </Button>
        }
      />
    );
  }

  return (
    <div className="grid gap-4 sm:gap-6">
      {/* Toolbar */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25 }}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="relative flex-1">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search products by name, brand, model or serial…"
            aria-label="Search products"
            className="h-9 pl-9"
          />
        </div>
        <div className="flex w-full flex-col gap-1.5 sm:w-52">
          <Label htmlFor="registry-category" className="text-xs text-muted-foreground">
            Category
          </Label>
          <Select
            value={category || "all"}
            onValueChange={(v) => setCategory(v === "all" ? "" : v)}
          >
            <SelectTrigger id="registry-category" className="h-9 w-full">
              <SelectValue placeholder="All categories" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {CATEGORY_GROUPS.map((group) => (
                <SelectGroup key={group.group}>
                  <SelectLabel>{group.group}</SelectLabel>
                  {group.items.map((c) => (
                    <SelectItem key={c.value} value={c.value}>
                      {c.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>
        <Button className="sm:ms-1 sm:self-end" onClick={openAdd}>
          <Plus /> Add Product
        </Button>
      </motion.div>

      {/* Product grid */}
      {products.length === 0 && !hasFilters ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.05 }}
        >
          <EmptyState
            icon={Package}
            title="No products registered"
            description="Register anything you own — a phone, vehicle, jewellery or machinery — to track its warranty window and speed up claim verification with known details."
            action={
              <>
                <Button onClick={openAdd}>
                  <Plus /> Add Product
                </Button>
                <Button variant="outline" onClick={seedDemo} disabled={seeding}>
                  {seeding ? "Loading…" : "Load Demo Data"}
                </Button>
              </>
            }
          />
        </motion.div>
      ) : products.length === 0 && hasFilters ? (
        <Card className="rounded-xl">
          <CardContent className="p-6 text-center text-sm text-muted-foreground">
            No products match the current filters.
          </CardContent>
        </Card>
      ) : (
        <motion.div
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.03 } } }}
          className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2 xl:grid-cols-3"
        >
          {products.map((product) => {
            const Icon = categoryIcon(product.category);
            return (
              <motion.div
                key={product.id}
                variants={{
                  hidden: { opacity: 0, y: 10 },
                  show: { opacity: 1, y: 0, transition: { duration: 0.25 } },
                }}
                className="h-full"
              >
                <Card className="h-full rounded-xl">
                  <CardContent className="flex h-full flex-col gap-3">
                    <div className="flex items-start gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10">
                        <Icon className="h-5 w-5 text-primary" aria-hidden="true" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <h3 className="truncate font-display text-base font-semibold leading-snug">
                            {product.name}
                          </h3>
                          {product.isDemo && <DemoBadge className="shrink-0" />}
                        </div>
                        <p className="truncate text-sm text-muted-foreground">
                          {product.brand}
                        </p>
                      </div>
                    </div>

                    {(product.modelNumber || product.serialNumber) && (
                      <div className="flex flex-wrap gap-1.5">
                        {product.modelNumber && (
                          <Badge variant="outline" className="font-mono text-xs">
                            {product.modelNumber}
                          </Badge>
                        )}
                        {product.serialNumber && (
                          <Badge variant="outline" className="font-mono text-xs">
                            {product.serialNumber}
                          </Badge>
                        )}
                      </div>
                    )}

                    <p className="text-xs text-muted-foreground">
                      {product.warrantyMonths} mo ·{" "}
                      {capitalize(product.warrantyType || "standard")}
                    </p>

                    {product.description && (
                      <p className="line-clamp-2 text-sm text-muted-foreground">
                        {product.description}
                      </p>
                    )}

                    <div className="mt-auto flex items-center gap-1 pt-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setDetails(product)}
                      >
                        Details
                      </Button>
                      <span className="flex-1" aria-hidden="true" />
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-10 text-muted-foreground"
                            aria-label={`Edit ${product.name}`}
                            onClick={() => openEdit(product)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Edit</TooltipContent>
                      </Tooltip>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-10 text-destructive hover:bg-destructive/10"
                            aria-label={`Delete ${product.name}`}
                            onClick={() => setDeleting(product)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Delete</TooltipContent>
                      </Tooltip>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </motion.div>
      )}

      {/* Details dialog */}
      <Dialog open={!!details} onOpenChange={(open) => !open && setDetails(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto scrollbar-thin sm:max-w-lg">
          {details && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  {(() => {
                    const Icon = categoryIcon(details.category);
                    return (
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/20 bg-primary/10">
                        <Icon className="h-4 w-4 text-primary" aria-hidden="true" />
                      </span>
                    );
                  })()}
                  <span className="truncate">{details.name}</span>
                  {details.isDemo && <DemoBadge className="shrink-0" />}
                </DialogTitle>
                <DialogDescription>
                  {details.brand} · {categoryLabel(details.category)}
                </DialogDescription>
              </DialogHeader>

              <div className="grid gap-4">
                <div className="flex items-center gap-2">
                  <span className="text-xs uppercase tracking-wide text-muted-foreground">
                    Warranty status
                  </span>
                  {warrantyApi.loading ? (
                    <Skeleton className="h-5 w-20" />
                  ) : warrantyApi.error ? (
                    <span className="text-xs text-muted-foreground">
                      Unavailable
                    </span>
                  ) : warrantyApi.data && warrantyApi.data.length > 0 ? (
                    <>
                      <WarrantyBadge status={toWarrantyStatus(warrantyApi.data[0].status)} />
                      <span className="text-xs text-muted-foreground">
                        {warrantyApi.data[0].daysRemaining > 0
                          ? `${warrantyApi.data[0].daysRemaining} days left · ends ${fmt(warrantyApi.data[0].endDate)}`
                          : `Ended ${fmt(warrantyApi.data[0].endDate)}`}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      No warranty record
                    </span>
                  )}
                </div>

                {details.productImage && (
                  <img
                    src={`/api/documents?type=product&id=${details.id}`}
                    alt={details.name}
                    className="max-h-64 w-full rounded-lg border border-border object-cover"
                  />
                )}

                <div>
                  <InfoRow
                    label={categoryProfile(details.category).modelLabel}
                    value={details.modelNumber || "—"}
                    mono
                  />
                  <InfoRow
                    label={identifierLabelFor(details.category)}
                    value={details.serialNumber || "—"}
                    mono
                  />
                  {details.registrationNumber && (
                    <InfoRow label="Registration No" value={details.registrationNumber} mono />
                  )}
                  {details.engineNumber && (
                    <InfoRow label="Engine No" value={details.engineNumber} mono />
                  )}
                  {details.purity && <InfoRow label="Purity" value={details.purity} />}
                  {details.weightGrams != null && (
                    <InfoRow label="Gross weight" value={`${details.weightGrams} g`} />
                  )}
                  <InfoRow
                    label="Purchase date"
                    value={fmt(details.purchaseDate)}
                  />
                  <InfoRow
                    label="Warranty"
                    value={`${details.warrantyMonths} months · ${capitalize(details.warrantyType || "standard")}`}
                  />
                  <InfoRow label="Registered" value={fmt(details.createdAt, "d MMM yyyy")} />
                  <InfoRow label="Updated" value={fmt(details.updatedAt, "d MMM yyyy")} />
                </div>

                {details.description && (
                  <p className="text-sm text-muted-foreground">{details.description}</p>
                )}
              </div>

              <DialogFooter className="gap-2 sm:justify-between">
                <Button variant="outline" onClick={() => openEdit(details)}>
                  <Pencil /> Edit
                </Button>
                <DialogClose asChild>
                  <Button>Close</Button>
                </DialogClose>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Add / Edit dialog */}
      <ProductFormDialog
        open={formOpen}
        editing={editing}
        onOpenChange={(open) => {
          setFormOpen(open);
          if (!open) setEditing(null);
        }}
        onSaved={() => {
          setFormOpen(false);
          setEditing(null);
          refresh();
        }}
      />

      {/* Delete confirmation */}
      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this product?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting
                ? `"${deleting.name}" will be permanently removed together with any linked warranty record. This action cannot be undone.`
                : ""}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/30"
              disabled={deleteBusy}
              onClick={(e) => {
                e.preventDefault();
                confirmDelete();
              }}
            >
              {deleteBusy ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
