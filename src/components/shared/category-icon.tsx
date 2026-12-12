"use client";

import {
  Car,
  Gem,
  Watch,
  Sofa,
  Dumbbell,
  Stethoscope,
  Zap,
  Tractor,
  Factory,
  Shirt,
  Gamepad2,
  Guitar,
  Glasses,
  Smartphone,
  Laptop,
  Tv,
  Refrigerator,
  Cpu,
  Package,
  type LucideIcon,
} from "lucide-react";

export const CATEGORY_ICON_MAP: Record<string, LucideIcon> = {
  smartphones: Smartphone,
  laptops: Laptop,
  televisions: Tv,
  appliances: Refrigerator,
  electronics: Cpu,
  vehicles: Car,
  jewellery: Gem,
  watches: Watch,
  furniture: Sofa,
  sports: Dumbbell,
  medical: Stethoscope,
  power: Zap,
  agricultural: Tractor,
  industrial: Factory,
  apparel: Shirt,
  toys: Gamepad2,
  musical: Guitar,
  eyewear: Glasses,
  other: Package,
};

/** Resolve the icon for a category — unknown values fall back to Package. */
export function categoryIcon(value: string | null | undefined): LucideIcon {
  return (value && CATEGORY_ICON_MAP[value]) || Package;
}
