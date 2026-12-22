import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { DashboardShell } from "@/components/shell";
import { Gate } from "@/components/gate";
import { disputeStatusLabel, useDisputesData, useResolveDispute, type Dispute } from "@/lib/disputes";

export const Route = createFileRoute("/admin/disputes")({ component: DisputesPage });

const STYLES: Record<Dispute["status"], string> = {
  open: "bg-warn-bg text-warn",
  resolved: "bg-ok-bg text-ok",
  rejected: "bg-bad-bg text-bad",
};

const NEXT_STATUS_OPTIONS = [
  { value: "in_production", label: "رجوع لقيد التصنيع" },
  { value: "shipped", label: "تم الشحن" },
  { value: "completed", label: "مكتمل" },
  { value: "reviewing", label: "رجوع لقيد المراجعة" },
  { value: "cancelled", label: "إلغاء الطلب" },
  { value: "declined", label: "رفض الطلب" },
] as const;

function DisputesPage() {
  const { disputes, isLoading } = useDisputesData();

  return (
    <DashboardShell>
      <Gate moduleId="disputes">
        <h1 className="mb-2 text-3xl font-extrabold">النزاعات</h1>
        <p className="mb-6 text-sm text-muted">
          نزاعات فتحها العملاء على طلبات اتقبلت بالفعل (مشكلة في المواصفات، تأخير شحن، جودة، إلخ). حل
          النزاع هنا بيرجّع الطلب لحالة مناسبة في صفحة{" "}
          <Link to="/admin/orders" className="font-bold underline">
            الطلبات
          </Link>
          .
        </p>
        {isLoading ? <p className="text-sm text-muted">بيتحمّل...</p> : null}
        {!isLoading && disputes.length === 0 ? (
          <p className="text-sm text-muted">مفيش نزاعات لحد دلوقتي.</p>
        ) : null}
        <div className="grid gap-3">
          {disputes.map((dispute) => (
            <DisputeCard key={dispute.id} dispute={dispute} />
          ))}
        </div>
      </Gate>
    </DashboardShell>
  );
}

function DisputeCard({ dispute }: { dispute: Dispute }) {
  const resolveDispute = useResolveDispute();
  const [resolutionNote, setResolutionNote] = useState("");
  const [nextStatus, setNextStatus] = useState<(typeof NEXT_STATUS_OPTIONS)[number]["value"]>(
    "in_production",
  );
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function submit(outcome: "resolved" | "rejected") {
    if (!resolutionNote.trim()) {
      setError("لازم تكتب ملاحظة القرار الأول.");
      return;
    }
    setError("");
    setSubmitting(true);
    resolveDispute({
      id: dispute.id,
      outcome,
      resolutionNote: resolutionNote.trim(),
      nextOrderStatus: nextStatus,
    })
      .catch(() => setError("حصل خطأ، جرّب تاني."))
      .finally(() => setSubmitting(false));
  }

  return (
    <article className="rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="font-bold">طلب رقم {dispute.orderId}</h2>
          <p className="mt-1 text-sm text-muted">تليفون العميل: {dispute.buyerPhone}</p>
        </div>
        <span className={`rounded-full px-3 py-1 text-sm font-bold ${STYLES[dispute.status]}`}>
          {disputeStatusLabel(dispute.status)}
        </span>
      </div>
      <p className="mt-3 text-sm">{dispute.reason}</p>
      <p className="mt-1 text-xs text-muted">
        اتفتح في {new Date(dispute.createdAt).toLocaleString("ar-EG")}
      </p>

      {dispute.status === "open" ? (
        <div className="mt-4 grid gap-2 border-t border-line pt-3">
          <label>
            <span className="mb-1 block text-sm font-bold">ملاحظة القرار</span>
            <textarea
              className="field"
              rows={2}
              value={resolutionNote}
              onChange={(event) => setResolutionNote(event.target.value)}
              placeholder="اكتب إيه اللي اتفق عليه مع العميل والمصنع..."
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-bold">حالة الطلب بعد القرار</span>
            <select
              className="field"
              value={nextStatus}
              onChange={(event) =>
                setNextStatus(event.target.value as (typeof NEXT_STATUS_OPTIONS)[number]["value"])
              }
            >
              {NEXT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {error ? <p className="text-sm font-semibold text-bad">{error}</p> : null}
          <div className="mt-1 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => submit("resolved")}
              className="h-10 rounded-xl bg-ok px-4 text-sm font-bold text-primary-fg disabled:opacity-60"
            >
              اعتبره محلول
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => submit("rejected")}
              className="h-10 rounded-xl border border-line px-4 text-sm font-bold disabled:opacity-60"
            >
              ارفض النزاع
            </button>
          </div>
        </div>
      ) : (
        <p className="mt-3 border-t border-line pt-3 text-sm text-muted">
          القرار: {dispute.resolutionNote}
        </p>
      )}
    </article>
  );
}
