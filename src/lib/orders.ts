import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createOrder as createOrderFn,
  listOrders,
  setOrderStatus as setOrderStatusFn,
} from "@/lib/orders.functions";
import type { Order, OrderMode, OrderStatus } from "@/lib/orders.functions";

export type { Order, OrderMode, OrderStatus };

const QUERY_KEY = ["orders"] as const;

export function orderStatusLabel(status: OrderStatus) {
  return {
    new: "جديد",
    reviewing: "قيد المراجعة",
    accepted: "مقبول",
    declined: "مرفوض",
  }[status];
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
  const run = useOrdersMutation(setOrderStatusFn);
  return (id: string, status: OrderStatus) => run({ id, status });
}
