import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { SiteShell } from "@/components/site-shell";
import { money } from "@/lib/factories";
import { orderStatusLabel } from "@/lib/orders";
import { useOpenDispute, useTrackOrder } from "@/lib/disputes";

export const Route = createFileRoute("/track-order")({
  component: TrackOrderPage,
  head: () => ({
    meta: [
      { title: "تتبع طلبك — صنع في مصر" },
      {
        name: "description",
        content: "اعرف حالة طلبك دلوقتي برقم الطلب والتليفون اللي بعتت بيه، وافتح نزاع لو فيه مشكلة.",
      },
    ],
  }),
});

function TrackOrderPage() {
  const [orderId, setOrderId] = useState("");
  const [phone, setPhone] = useState("");
  const track = useTrackOrder();

  return (
    <SiteShell>
      <header className="mb-6 max-w-2xl">
        <h1 className="text-3xl font-extrabold">تتبع طلبك</h1>
        <p className="mt-3 text-sm leading-7 text-muted">
          اكتب رقم الطلب (باعتناهولك لما بعتت الطلب) ورقم التليفون اللي استخدمته، واعرف الطلب وصل لفين.
        </p>
      </header>
      <form
        className="grid max-w-md gap-3 rounded-card border border-line bg-surface p-4 md:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          if (!orderId.trim() || !phone.trim()) return;
          track.mutate({ orderId: orderId.trim(), phone: phone.trim() });
        }}
      >
        <label>
          <span className="mb-1 block text-sm font-bold">رقم الطلب</span>
          <input
            className="field"
            value={orderId}
            onChange={(event) => setOrderId(event.target.value)}
            required
          />
        </label>
        <label>
          <span className="mb-1 block text-sm font-bold">رقم التليفون</span>
          <input
            className="field"
            inputMode="tel"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            required
          />
        </label>
        <button
          type="submit"
          disabled={track.isPending}
          className="h-12 rounded-xl bg-primary px-5 font-bold text-primary-fg disabled:opacity-60"
        >
          {track.isPending ? "جارِ البحث..." : "اعرض حالة الطلب"}
        </button>
        {track.isError ? (
          <p className="text-sm font-semibold text-bad">
            مفيش طلب بهذا الرقم وبهذا التليفون. تأكد من البيانات وجرّب تاني.
          </p>
        ) : null}
      </form>

      {track.data ? <OrderResult data={track.data} orderId={orderId.trim()} phone={phone.trim()} /> : null}
    </SiteShell>
  );
}

function OrderResult({
  data,
  orderId,
  phone,
}: {
  data: NonNullable<ReturnType<typeof useTrackOrder>["data"]>;
  orderId: string;
  phone: string;
}) {
  const openDispute = useOpenDispute();
  const [reason, setReason] = useState("");
  const [showDisputeForm, setShowDisputeForm] = useState(false);
  const { order, history, dispute, canOpenDispute } = data;

  return (
    <div className="mt-6 max-w-md rounded-card border border-line bg-surface p-4 md:p-6">
      <h2 className="font-bold">{order.productName}</h2>
      <p className="mt-1 text-sm text-muted">{order.factoryName}</p>
      <p className="mt-3 text-sm">
        {order.quantity.toLocaleString("ar-EG")} قطعة × {money(order.unitPrice)} ={" "}
        {money(order.quantity * order.unitPrice)}
      </p>
      <p className="mt-3 text-sm font-bold">الحالة الحالية: {orderStatusLabel(order.status)}</p>

      {history.length > 0 ? (
        <div className="mt-3 grid gap-1 border-t border-line pt-3 text-xs text-muted">
          {history.map((entry, index) => (
            <p key={index}>
              {orderStatusLabel(entry.fromStatus)} ← {orderStatusLabel(entry.toStatus)} ·{" "}
              {new Date(entry.createdAt).toLocaleString("ar-EG")}
            </p>
          ))}
        </div>
      ) : null}

      {dispute ? (
        <div className="mt-4 rounded-xl border border-line bg-bg p-3 text-sm">
          <p className="font-bold">النزاع اللي فتحته: {dispute.reason}</p>
          <p className="mt-1 text-muted">
            {dispute.status === "open"
              ? "لسه بيتراجع من فريق التشغيل."
              : `القرار: ${dispute.resolutionNote}`}
          </p>
        </div>
      ) : null}

      {canOpenDispute ? (
        showDisputeForm ? (
          <form
            className="mt-4 grid gap-2 border-t border-line pt-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!reason.trim()) return;
              openDispute.mutate({ orderId, phone, reason: reason.trim() });
            }}
          >
            <label>
              <span className="mb-1 block text-sm font-bold">إيه المشكلة؟</span>
              <textarea
                className="field"
                rows={3}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                required
              />
            </label>
            <button
              type="submit"
              disabled={openDispute.isPending}
              className="h-11 rounded-xl bg-bad px-4 text-sm font-bold text-primary-fg disabled:opacity-60"
            >
              {openDispute.isPending ? "جارِ الإرسال..." : "فتح النزاع"}
            </button>
            {openDispute.isError ? (
              <p className="text-sm font-semibold text-bad">حصل خطأ، جرّب تاني.</p>
            ) : null}
            {openDispute.isSuccess ? (
              <p className="text-sm font-semibold text-ok">
                اتفتح النزاع، فريق التشغيل هيتواصل معاك.
              </p>
            ) : null}
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setShowDisputeForm(true)}
            className="mt-4 h-11 rounded-xl border border-line px-4 text-sm font-bold text-bad"
          >
            فيه مشكلة في الطلب ده؟ افتح نزاع
          </button>
        )
      ) : null}
    </div>
  );
}
