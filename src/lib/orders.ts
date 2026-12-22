import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  allowedNextStatuses,
  createOrder as createOrderFn,
  getOrderStatusHistory,
  listOrders,
  ORDER_STATUSES,
  setOrderStatus as setOrderStatusFn,
} from "@/lib/orders.functions";
import type { Order, OrderMode, OrderStatus } from "@/lib/orders.functions";

export type { Order, OrderMode, OrderStatus };
export { allowedNextStatuses, ORDER_STATUSES };

const QUERY_KEY = ["orders"] as const;

export function orderStatusLabel(status: OrderStatus) {
  return {
    new: "جديد",
    reviewing: "قيد المراجعة",
    accepted: "مقبول",
    in_production: "قيد التصنيع",
    shipped: "تم الشحن",
    completed: "مكتمل",
    declined: "مرفوض",
    cancelled: "ملغي",
    disputed: "متنازع عليه",
  }[status];
}

/** Admin: full status-change history for one order, oldest first. */
export function useOrderStatusHistory(orderId: string | null) {
  const query = useQuery({
    queryKey: ["order-status-history", orderId],
    queryFn: () => getOrderStatusHistory({ data: { orderId: orderId as string } }),
    enabled: orderId != null,
  });
  return { history: query.data?.history ?? [], isLoading: query.isLoading };
}

/**
 * Real-database read of every order, admin-only (server re-checks the
 * caller's role regardless). Replaces the `orders` slice of the old
 * `usePlatform` Zustand/localStorage store — which never let the admin
 * team see an order placed from a different browser at all.
 */
export function useOrdersData() {
  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => listOrders(),
    staleTime: 10_000,
  });
  return { orders: query.data?.orders ?? [], isLoading: query.isLoading };
}

type ServerFnData<F> = F extends (opts: { data?: infer D }) => unknown ? D : never;

function useOrdersMutation<F extends (opts: { data?: unknown }) => Promise<unknown>>(fn: F) {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: ServerFnData<F>) => fn({ data: input }) as Promise<Awaited<ReturnType<F>>>,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
    },
  });
  return mutation.mutateAsync;
}

/**
 * Public submission — no session required, matching the existing anonymous
 * order form on `/directory/$factoryId`.
 */
export function useCreateOrder() {
  const run = useOrdersMutation(createOrderFn);
  return (order: Omit<Order, "id" | "status">) => run(order);
}

export function useSetOrderStatus() {
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (input: { id: string; status: OrderStatus }) => setOrderStatusFn({ data: input }),
    onSuccess: (_result, variables) => {
      void queryClient.invalidateQueries({ queryKey: QUERY_KEY });
      void queryClient.invalidateQueries({ queryKey: ["order-status-history", variables.id] });
    },
  });
  return (id: string, status: OrderStatus) => mutation.mutateAsync({ id, status });
}
