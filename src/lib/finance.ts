import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  addExpense as addExpenseFn,
  deleteExpense as deleteExpenseFn,
  generateSubscriptionInvoices as generateSubscriptionInvoicesFn,
  getFinanceSettings,
  getFinanceSummary,
  listExpenses,
  listSubscriptionInvoices,
  markInvoicePaid as markInvoicePaidFn,
  updateFinanceSettings as updateFinanceSettingsFn,
  waiveInvoice as waiveInvoiceFn,
} from "@/lib/finance.functions";
import type {
  Expense,
  FinanceSettings,
  FinanceSummary,
  SubscriptionInvoice,
  SubscriptionInvoiceStatus,
} from "@/lib/finance.functions";

export type { Expense, FinanceSettings, FinanceSummary, SubscriptionInvoice, SubscriptionInvoiceStatus };

export function subscriptionInvoiceStatusLabel(status: SubscriptionInvoiceStatus) {
  return { pending: "مستحقة", paid: "مدفوعة", waived: "معفاة", overdue: "متأخرة" }[status];
}

const SETTINGS_KEY = ["finance", "settings"] as const;
const SUMMARY_KEY = ["finance", "summary"] as const;
const EXPENSES_KEY = ["finance", "expenses"] as const;
const INVOICES_KEY = ["finance", "invoices"] as const;

export function useFinanceSettings() {
  const query = useQuery({ queryKey: SETTINGS_KEY, queryFn: () => getFinanceSettings() });
  return { settings: query.data, isLoading: query.isLoading };
}

export function useUpdateFinanceSettings() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: FinanceSettings) => updateFinanceSettingsFn({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: SETTINGS_KEY });
      void queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
    },
  });
  return mutation;
}

export function useFinanceSummary() {
  const query = useQuery({ queryKey: SUMMARY_KEY, queryFn: () => getFinanceSummary(), staleTime: 10_000 });
  return { summary: query.data, isLoading: query.isLoading };
}

export function useExpensesData() {
  const query = useQuery({ queryKey: EXPENSES_KEY, queryFn: () => listExpenses(), staleTime: 10_000 });
  return { expenses: query.data?.expenses ?? [], isLoading: query.isLoading };
}

export function useAddExpense() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: { category: string; departmentId?: string; amount: number; note?: string; spentAt?: string }) =>
      addExpenseFn({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: EXPENSES_KEY });
      void queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
    },
  });
  return mutation;
}

export function useDeleteExpense() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: { id: string }) => deleteExpenseFn({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: EXPENSES_KEY });
      void queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
    },
  });
  return mutation;
}

export function useSubscriptionInvoicesData() {
  const query = useQuery({ queryKey: INVOICES_KEY, queryFn: () => listSubscriptionInvoices(), staleTime: 10_000 });
  return { invoices: query.data?.invoices ?? [], isLoading: query.isLoading };
}

export function useGenerateSubscriptionInvoices() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: () => generateSubscriptionInvoicesFn(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: INVOICES_KEY });
      void queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
    },
  });
  return mutation;
}

export function useMarkInvoicePaid() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: { id: string }) => markInvoicePaidFn({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: INVOICES_KEY });
      void queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
    },
  });
  return mutation;
}

export function useWaiveInvoice() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: { id: string; note?: string }) => waiveInvoiceFn({ data: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: INVOICES_KEY });
      void queryClient.invalidateQueries({ queryKey: SUMMARY_KEY });
    },
  });
  return mutation;
}
