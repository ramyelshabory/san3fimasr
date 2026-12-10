import { create } from "zustand";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addMachine as addMachineFn,
  addProduct as addProductFn,
  addSection as addSectionFn,
  addTier as addTierFn,
  createFactory as createFactoryFn,
  listFactoriesAdmin,
  listFactoriesMine,
  listFactoriesPublic,
  removeMachine as removeMachineFn,
  removeProduct as removeProductFn,
  removeTier as removeTierFn,
  setFactoryPlan as setFactoryPlanFn,
  setFactoryStatus as setFactoryStatusFn,
  updateFactory as updateFactoryFn,
  updateMachine as updateMachineFn,
  updateProduct as updateProductFn,
  updateTier as updateTierFn,
} from "@/lib/factories.functions";
import type {
  Factory,
  FactoryPlan,
  FactoryStatus,
  Machine,
  PriceTier,
  Product,
  Section,
} from "@/lib/factories.functions";

export type { Factory, FactoryPlan, FactoryStatus, Machine, PriceTier, Product, Section };

export const SPECIALTIES = [
  "تيشيرت",
  "هودي",
  "جينز",
  "أطفال",
  "يونيفورم",
  "ملابس رياضية",
] as const;

export const MACHINE_TYPES = ["أوفر", "أوفرلوك", "تطريز", "طباعة", "مكواة بخار"] as const;

const QUERY_KEY = ["factories"] as const;

/**
 * Real-database read. `admin: true` fetches every factory (pending/rejected
 * included — the server re-checks the caller is actually an admin
 * regardless of what the UI asks for); the default, public list, only ever
 * returns `status = 'approved'` rows. Replaces the old `useFactories`
 * Zustand/localStorage store, so every visitor/device now sees the same
 * data instead of their own browser's copy.
 */
export function useFactoriesData(admin = false) {
  const query = useQuery({
    queryKey: [...QUERY_KEY, admin ? "admin" : "public"],
    queryFn: () => (admin ? listFactoriesAdmin() : listFactoriesPublic()),
    staleTime: 10_000,
  });
  return {
    sections: query.data?.sections ?? [],
    factories: query.data?.factories ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
  };
}

/**
 * A signed-in factory owner's own factories (any status) — used on the
 * profile page so a still-pending/rejected factory stays visible to its
 * owner even though the public list only shows approved ones.
 */
export function useMyFactoriesData(enabled = true) {
  const query = useQuery({
    queryKey: [...QUERY_KEY, "mine"],
    queryFn: () => listFactoriesMine(),
    staleTime: 10_000,
    enabled,
  });
  return {
    sections: query.data?.sections ?? [],
    factories: query.data?.factories ?? [],
    isLoading: query.isLoading,
  };
}

/**
 * Every server function here is a TanStack Start `createServerFn`, which
 * must be invoked as `fn({ data: payload })` (not `fn(payload)`) when
 * called directly from client code. This wraps that envelope once so the
 * hooks below can just pass their plain input object.
 */
type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useFactoriesMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

export function useAddSection() {
  const run = useFactoriesMutation(addSectionFn);
  return (name: string) => run({ name });
}

export function useCreateFactory() {
  return useFactoriesMutation(createFactoryFn);
}

export function useSetFactoryStatus() {
  const run = useFactoriesMutation(setFactoryStatusFn);
  return (id: string, status: FactoryStatus) => run({ id, status });
}

/**
 * The real-database replacement for the old `usePlatform.plans` Zustand
 * slice (`Record<factoryId, "free"|"subscribed">`), which only ever lived
 * in one browser's localStorage.
 */
export function useSetFactoryPlan() {
  const run = useFactoriesMutation(setFactoryPlanFn);
  return (id: string, plan: FactoryPlan) => run({ id, plan });
}

export function planLabel(plan: FactoryPlan) {
  return plan === "subscribed" ? "مشترك" : "مجاني (سنة أولى)";
}

export type FactoryPatch = Partial<{
  name: string;
  sectionId: string;
  area: string;
  address: string;
  phone: string;
  dailyCapacity: number;
  notes: string;
  qualityCode: string;
  specialties: string[];
}>;

export function useUpdateFactory() {
  const run = useFactoriesMutation(updateFactoryFn);
  return (id: string, patch: FactoryPatch) => run({ id, patch });
}

export function useAddMachine() {
  const run = useFactoriesMutation(addMachineFn);
  return (factoryId: string) => run({ factoryId });
}

export function useUpdateMachine() {
  const run = useFactoriesMutation(updateMachineFn);
  return (id: string, patch: Partial<{ type: string; count: number }>) => run({ id, patch });
}

export function useRemoveMachine() {
  const run = useFactoriesMutation(removeMachineFn);
  return (id: string) => run({ id });
}

export function useAddProduct() {
  const run = useFactoriesMutation(addProductFn);
  return (factoryId: string) => run({ factoryId });
}

export function useUpdateProduct() {
  const run = useFactoriesMutation(updateProductFn);
  return (id: string, patch: Partial<{ name: string; category: string; fabric: string; image: string }>) =>
    run({ id, patch });
}

export function useRemoveProduct() {
  const run = useFactoriesMutation(removeProductFn);
  return (id: string) => run({ id });
}

export function useAddTier() {
  const run = useFactoriesMutation(addTierFn);
  return (productId: string) => run({ productId });
}

export function useUpdateTier() {
  const run = useFactoriesMutation(updateTierFn);
  return (id: string, patch: Partial<{ min: number; max: number | null; price: number }>) =>
    run({ id, patch });
}

export function useRemoveTier() {
  const run = useFactoriesMutation(removeTierFn);
  return (id: string) => run({ id });
}

export function sectionName(sections: Section[], id: string) {
  return sections.find((section) => section.id === id)?.name ?? "قسم آخر";
}

export function machineTotal(factory: Factory) {
  return factory.machines.reduce((sum, machine) => sum + machine.count, 0);
}

export function lowestPrice(factory: Factory) {
  const prices = factory.products.flatMap((product) => product.tiers.map((tier) => tier.price));
  if (!prices.length) return null;
  return Math.min(...prices);
}

export function quoteForQuantity(tiers: PriceTier[], quantity: number) {
  if (quantity <= 0 || !tiers.length) return null;
  const sorted = [...tiers].sort((a, b) => a.min - b.min);
  const match = sorted.find(
    (tier) => quantity >= tier.min && (tier.max == null || quantity <= tier.max),
  );
  return match?.price ?? null;
}

export function minimumQuantity(tiers: PriceTier[]) {
  if (!tiers.length) return 0;
  return Math.min(...tiers.map((tier) => tier.min));
}

export function money(value: number) {
  return `${value.toLocaleString("ar-EG")} ج`;
}

export function statusLabel(status: FactoryStatus) {
  if (status === "approved") return "معتمد";
  if (status === "pending") return "قيد المراجعة";
  if (status === "rejected") return "مرفوض";
  return "موقوف";
}

/** `sections` is optional so callers that only have a flat factory list (no sections loaded) can still search by everything else. */
export function factoryMatches(factory: Factory, query: string, sections: Section[] = []) {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  const haystack = [
    factory.name,
    factory.area,
    factory.address,
    factory.phone,
    factory.qualityCode,
    sectionName(sections, factory.sectionId),
    statusLabel(factory.status),
    ...factory.specialties,
    ...factory.machines.map((machine) => machine.type),
    ...factory.products.map((product) => `${product.name} ${product.category} ${product.fabric}`),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(needle);
}

/** Pure UI state (what's typed into the search box) — not app data, stays a tiny local store. */
export const useFactorySearch = create<{ q: string; setQ: (q: string) => void }>((set) => ({
  q: "",
  setQ: (q) => set({ q }),
}));
