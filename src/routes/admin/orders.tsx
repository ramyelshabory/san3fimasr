import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { DashboardShell } from "@/components/shell";
import { Gate } from "@/components/gate";
import { money } from "@/lib/factories";
import {
  allowedNextStatuses,
  orderStatusLabel,
  useOrderStatusHistory,
  useOrdersData,
  useSetOrderStatus,
  type Order,
} from "@/lib/orders";

export const Route = createFileRoute("/admin/orders")({ component: OrdersPage });

function OrdersPage() {
  const { orders, isLoading } = useOrdersData();
  const setOrderStatus = useSetOrderStatus();
  const [openHistoryId, setOpenHistoryId] = useState<string | null>(null);

  return (
    <DashboardShell>
      <Gate moduleId="orders">
        <h1 className="mb-2 text-3xl font-extrabold">الطلبات والعروض</h1>
        <p className="mb-6 text-sm text-muted">
          سعر المصنع المنشور أو عرض العميل. فريق التشغيل يراجع ويربط الطلب بالمصنع، ويتابع دورة حياة
          الطلب لحد الاكتمال. لو العميل فتح نزاع على طلب، يتحل من{" "}
          <Link to="/admin/disputes" className="font-bold underline">
            صفحة النزاعات
          </Link>
          .
        </p>
        {isLoading ? <p className="text-sm text-muted">بيتحمّل...</p> : null}
        <div className="grid gap-3">
          {orders.map((order) => (
            <OrderCard
              key={order.id}
              order={order}
              historyOpen={openHistoryId === order.id}
              onToggleHistory={() =>
                setOpenHistoryId((current) => (current === order.id ? null : order.id))
              }
              onSetStatus={(status) => void setOrderStatus(order.id, status)}
            />
          ))}
        </div>
      </Gate>
    </DashboardShell>
  );
}

function OrderCard({
  order,
  historyOpen,
  onToggleHistory,
  onSetStatus,
}: {
  order: Order;
  historyOpen: boolean;
  onToggleHistory: () => void;
  onSetStatus: (status: Order["status"]) => void;
}) {
  const next = allowedNextStatuses(order.status);
  const { history, isLoading: historyLoading } = useOrderStatusHistory(historyOpen ? order.id : null);

  return (
    <article className="rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-bold">{order.productName}</h2>
          <p className="mt-1 text-sm text-muted">
            {order.factoryName} · {order.buyerName} · {order.phone}
          </p>
        </div>
        <span className="rounded-full bg-bg px-3 py-1 text-sm font-bold">
          {order.mode === "listed" ? "سعر المصنع" : "عرض عميل"}
        </span>
      </div>
      <p className="mt-3 text-sm">
        {order.quantity.toLocaleString("ar-EG")} قطعة × {money(order.unitPrice)} ={" "}
        {money(order.quantity * order.unitPrice)}
      </p>
      {order.note ? <p className="mt-2 text-sm text-muted">{order.note}</p> : null}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span
          className={
            "rounded-full px-3 py-1 text-sm font-bold " +
            (order.status === "disputed"
              ? "bg-bad-bg text-bad"
              : order.status === "completed"
                ? "bg-ok-bg text-ok"
                : "bg-primary text-primary-fg")
          }
        >
          الحالة الحالية: {orderStatusLabel(order.status)}
        </span>
        {order.status === "disputed" ? (
          <Link to="/admin/disputes" className="text-sm font-bold underline">
            عرض النزاع
          </Link>
        ) : null}
      </div>

      {next.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {next.map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => onSetStatus(status)}
              className="h-10 rounded-xl border border-line px-3 text-sm font-bold"
            >
              نقل إلى: {orderStatusLabel(status)}
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-3 text-sm text-muted">الطلب في حالة نهائية، مفيش نقلة تانية.</p>
      )}

      <button type="button" onClick={onToggleHistory} className="mt-3 text-sm font-bold underline">
        {historyOpen ? "اخفِ سجل الحالات" : "اعرض سجل الحالات"}
      </button>
      {historyOpen ? (
        <div className="mt-2 grid gap-1 border-t border-line pt-2 text-sm text-muted">
          {historyLoading ? <p>بيتحمّل...</p> : null}
          {!historyLoading && history.length === 0 ? <p>مفيش نقلات حالة متسجلة لسه.</p> : null}
          {history.map((entry) => (
            <p key={entry.id}>
              {orderStatusLabel(entry.fromStatus)} ← {orderStatusLabel(entry.toStatus)}
              {entry.note ? ` — ${entry.note}` : ""} ·{" "}
              {new Date(entry.createdAt).toLocaleString("ar-EG")}
            </p>
          ))}
        </div>
      ) : null}
    </article>
  );
}
