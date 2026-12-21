import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { DashboardShell } from "@/components/shell";
import { Gate } from "@/components/gate";
import { useFactoriesData, useSetFactoryPlan, money } from "@/lib/factories";
import { useDepartmentsData } from "@/lib/departments";
import { useAdminAccess } from "@/lib/use-role";
import {
  subscriptionInvoiceStatusLabel,
  useAddExpense,
  useDeleteExpense,
  useExpensesData,
  useFinanceSettings,
  useFinanceSummary,
  useGenerateSubscriptionInvoices,
  useMarkInvoicePaid,
  useSubscriptionInvoicesData,
  useUpdateFinanceSettings,
  useWaiveInvoice,
  type SubscriptionInvoice,
} from "@/lib/finance";

export const Route = createFileRoute("/admin/accounts")({ component: AccountsPage });

/** Mirrors what `requirePermission` enforces server-side for the "accounts"
 * module — only used here to decide what the UI offers, same pattern as
 * `Gate` itself (see src/components/gate.tsx). */
function useCanDo(action: "view" | "add" | "edit" | "delete" | "approve") {
  const access = useAdminAccess();
  if (access.status === "owner") return true;
  if (access.status === "employee") {
    return Boolean(access.access.permissions.accounts?.includes(action));
  }
  return false;
}

const INVOICE_STYLES: Record<SubscriptionInvoice["status"], string> = {
  pending: "bg-warn-bg text-warn",
  overdue: "bg-bad-bg text-bad",
  paid: "bg-ok-bg text-ok",
  waived: "bg-line text-muted",
};

function AccountsPage() {
  const { factories } = useFactoriesData(true);
  const setPlan = useSetFactoryPlan();
  const { summary } = useFinanceSummary();
  const canEditSettings = useCanDo("approve");
  const canRecord = useCanDo("edit");
  const canDelete = useCanDo("delete");
  const canWaive = useCanDo("approve");

  return (
    <DashboardShell>
      <Gate moduleId="accounts">
        <h1 className="mb-2 text-3xl font-extrabold">الحسابات والمالية</h1>
        <p className="mb-6 text-sm leading-6 text-muted">
          المنصة مجانية للمصانع والعملاء السنة الأولى. بعدها الحساب يتحول لاشتراك من هنا — وبمجرد
          ما يتحول، صفحة الفواتير تحت دي بتولّد فاتورته الشهرية تلقائيًا. تحت كمان إيراد عمولة
          المنصة من الطلبات المكتملة، والمصروفات العامة، وصافي الربح.
        </p>

        <SummaryCards summary={summary} />
        <FinanceSettingsCard canEdit={canEditSettings} />

        <h2 className="mb-3 mt-8 text-xl font-bold">اشتراكات المصانع</h2>
        <div className="grid gap-3">
          {factories.map((factory) => {
            const plan = factory.plan;
            return (
              <article
                key={factory.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-4"
              >
                <div>
                  <h3 className="font-bold">{factory.name}</h3>
                  <p className="mt-1 text-sm text-muted">{factory.area}</p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPlan(factory.id, "free")}
                    className={
                      "h-11 rounded-xl px-4 text-sm font-bold " +
                      (plan === "free" ? "bg-primary text-primary-fg" : "border border-line")
                    }
                  >
                    مجاني — السنة الأولى
                  </button>
                  <button
                    type="button"
                    onClick={() => setPlan(factory.id, "subscribed")}
                    className={
                      "h-11 rounded-xl px-4 text-sm font-bold " +
                      (plan === "subscribed" ? "bg-accent text-accent-fg" : "border border-line")
                    }
                  >
                    مشترك
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <SubscriptionInvoices canAct={canRecord} canWaive={canWaive} />
        <Expenses canAdd={canRecord} canDelete={canDelete} />
      </Gate>
    </DashboardShell>
  );
}

function SummaryCards({
  summary,
}: {
  summary: ReturnType<typeof useFinanceSummary>["summary"];
}) {
  const cards = [
    { label: "إيراد عمولة الطلبات", value: summary?.orderRevenue, tone: "text-ok" },
    { label: "إيراد اشتراكات محصّلة", value: summary?.subscriptionRevenue, tone: "text-ok" },
    { label: "اشتراكات مستحقة", value: summary?.pendingSubscriptionRevenue, tone: "text-warn" },
    { label: "إجمالي المصروفات", value: summary?.totalExpenses, tone: "text-bad" },
  ];
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
      {cards.map((card) => (
        <div key={card.label} className="rounded-card border border-line bg-surface p-4">
          <p className="text-xs text-muted">{card.label}</p>
          <p className={`mt-1 text-lg font-extrabold ${card.tone}`}>
            {card.value == null ? "..." : money(card.value)}
          </p>
        </div>
      ))}
      <div className="col-span-2 rounded-card border border-line bg-sidebar p-4 text-sidebar-fg md:col-span-4">
        <p className="text-xs text-sidebar-muted">صافي الربح (إيرادات − مصروفات)</p>
        <p className="mt-1 text-2xl font-extrabold">
          {summary == null ? "..." : money(summary.net)}
        </p>
      </div>
    </div>
  );
}

function FinanceSettingsCard({ canEdit }: { canEdit: boolean }) {
  const { settings } = useFinanceSettings();
  const update = useUpdateFinanceSettings();
  const [commissionPct, setCommissionPct] = useState("");
  const [subscriptionPrice, setSubscriptionPrice] = useState("");
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState("");

  if (!settings) return null;

  function startEditing() {
    setCommissionPct(String(Math.round(settings!.commissionRate * 1000) / 10));
    setSubscriptionPrice(String(settings!.subscriptionPrice));
    setEditing(true);
    setError("");
  }

  function save() {
    const rate = Number(commissionPct) / 100;
    const price = Number(subscriptionPrice);
    if (!Number.isFinite(rate) || rate < 0 || rate > 1 || !Number.isFinite(price) || price < 0) {
      setError("القيم لازم تكون أرقام صحيحة (النسبة بين 0 و100%).");
      return;
    }
    update.mutate(
      { commissionRate: rate, subscriptionPrice: price },
      { onSuccess: () => setEditing(false), onError: () => setError("حصل خطأ، جرّب تاني.") },
    );
  }

  return (
    <div className="mt-4 rounded-card border border-line bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-bold">إعدادات العمولة والاشتراك</h2>
        {canEdit && !editing ? (
          <button
            type="button"
            onClick={startEditing}
            className="h-9 rounded-xl border border-line px-3 text-sm font-bold"
          >
            تعديل
          </button>
        ) : null}
      </div>
      {!editing ? (
        <p className="mt-2 text-sm text-muted">
          نسبة عمولة المنصة على الطلبات المكتملة: <strong>{Math.round(settings.commissionRate * 1000) / 10}%</strong>
          {" · "}سعر اشتراك المصنع الشهري: <strong>{money(settings.subscriptionPrice)}</strong>
        </p>
      ) : (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label>
            <span className="mb-1 block text-sm font-bold">نسبة العمولة (%)</span>
            <input
              className="field"
              type="number"
              min={0}
              max={100}
              step="0.1"
              value={commissionPct}
              onChange={(event) => setCommissionPct(event.target.value)}
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-bold">سعر الاشتراك الشهري (ج)</span>
            <input
              className="field"
              type="number"
              min={0}
              step="1"
              value={subscriptionPrice}
              onChange={(event) => setSubscriptionPrice(event.target.value)}
            />
          </label>
          {error ? <p className="sm:col-span-2 text-sm font-semibold text-bad">{error}</p> : null}
          <div className="flex gap-2 sm:col-span-2">
            <button
              type="button"
              disabled={update.isPending}
              onClick={save}
              className="h-10 rounded-xl bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-60"
            >
              حفظ
            </button>
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="h-10 rounded-xl border border-line px-4 text-sm font-bold"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SubscriptionInvoices({ canAct, canWaive }: { canAct: boolean; canWaive: boolean }) {
  const { invoices, isLoading } = useSubscriptionInvoicesData();
  const generate = useGenerateSubscriptionInvoices();
  const markPaid = useMarkInvoicePaid();
  const waive = useWaiveInvoice();
  const [waivingId, setWaivingId] = useState<string | null>(null);
  const [waiveNote, setWaiveNote] = useState("");

  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-bold">فواتير الاشتراك</h2>
        {canAct ? (
          <button
            type="button"
            disabled={generate.isPending}
            onClick={() => generate.mutate()}
            className="h-10 rounded-xl bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-60"
          >
            {generate.isPending ? "بيتولّد..." : "ولّد فواتير الشهر ده"}
          </button>
        ) : null}
      </div>
      {generate.isSuccess ? (
        <p className="mt-2 text-sm text-ok">
          {generate.data.created > 0
            ? `اتولّد ${generate.data.created} فاتورة جديدة.`
            : "كل المصانع المشتركة ليها فاتورة الشهر ده بالفعل."}
        </p>
      ) : null}
      {isLoading ? <p className="mt-3 text-sm text-muted">بيتحمّل...</p> : null}
      {!isLoading && invoices.length === 0 ? (
        <p className="mt-3 text-sm text-muted">مفيش فواتير لسه. حوّل مصنع لـ«مشترك» فوق وولّد فاتورته.</p>
      ) : null}
      <div className="mt-3 grid gap-3">
        {invoices.map((invoice) => (
          <article key={invoice.id} className="rounded-card border border-line bg-surface p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-bold">{invoice.factoryName}</h3>
                <p className="mt-1 text-sm text-muted">
                  الفترة: {invoice.periodStart} – {invoice.periodEnd} · المبلغ: {money(invoice.amount)}
                </p>
              </div>
              <span className={`rounded-full px-3 py-1 text-sm font-bold ${INVOICE_STYLES[invoice.status]}`}>
                {subscriptionInvoiceStatusLabel(invoice.status)}
              </span>
            </div>
            {invoice.status === "pending" || invoice.status === "overdue" ? (
              <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
                {canAct ? (
                  <button
                    type="button"
                    disabled={markPaid.isPending}
                    onClick={() => markPaid.mutate({ id: invoice.id })}
                    className="h-9 rounded-xl bg-ok px-3 text-sm font-bold text-primary-fg disabled:opacity-60"
                  >
                    اتدفعت
                  </button>
                ) : null}
                {canWaive ? (
                  waivingId === invoice.id ? (
                    <>
                      <input
                        className="field h-9 w-56"
                        placeholder="سبب الإعفاء"
                        value={waiveNote}
                        onChange={(event) => setWaiveNote(event.target.value)}
                      />
                      <button
                        type="button"
                        disabled={waive.isPending}
                        onClick={() =>
                          waive.mutate(
                            { id: invoice.id, note: waiveNote.trim() },
                            { onSuccess: () => setWaivingId(null) },
                          )
                        }
                        className="h-9 rounded-xl border border-line px-3 text-sm font-bold disabled:opacity-60"
                      >
                        تأكيد الإعفاء
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setWaivingId(invoice.id);
                        setWaiveNote("");
                      }}
                      className="h-9 rounded-xl border border-line px-3 text-sm font-bold"
                    >
                      إعفاء
                    </button>
                  )
                ) : null}
              </div>
            ) : invoice.note ? (
              <p className="mt-3 border-t border-line pt-3 text-sm text-muted">{invoice.note}</p>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}

const EXPENSE_CATEGORIES = ["تسويق", "رواتب", "تشغيل", "أخرى"];

function Expenses({ canAdd, canDelete }: { canAdd: boolean; canDelete: boolean }) {
  const { expenses, isLoading } = useExpensesData();
  const { departments } = useDepartmentsData();
  const addExpense = useAddExpense();
  const deleteExpense = useDeleteExpense();
  const [category, setCategory] = useState(EXPENSE_CATEGORIES[0]);
  const [departmentId, setDepartmentId] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  function submit() {
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setError("اكتب مبلغ صحيح أكبر من صفر.");
      return;
    }
    setError("");
    addExpense.mutate(
      { category, departmentId: departmentId || undefined, amount: parsed, note: note.trim() || undefined },
      {
        onSuccess: () => {
          setAmount("");
          setNote("");
        },
        onError: () => setError("حصل خطأ، جرّب تاني."),
      },
    );
  }

  return (
    <div className="mt-8">
      <h2 className="mb-3 text-xl font-bold">المصروفات العامة</h2>
      {canAdd ? (
        <div className="mb-4 grid gap-3 rounded-card border border-line bg-surface p-4 sm:grid-cols-4">
          <label>
            <span className="mb-1 block text-sm font-bold">البند</span>
            <select className="field" value={category} onChange={(event) => setCategory(event.target.value)}>
              {EXPENSE_CATEGORIES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-bold">القسم (اختياري)</span>
            <select className="field" value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}>
              <option value="">بدون قسم محدد</option>
              {departments.map((department) => (
                <option key={department.id} value={department.id}>
                  {department.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1 block text-sm font-bold">المبلغ (ج)</span>
            <input
              className="field"
              type="number"
              min={0}
              step="1"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>
          <label>
            <span className="mb-1 block text-sm font-bold">ملاحظة (اختياري)</span>
            <input className="field" value={note} onChange={(event) => setNote(event.target.value)} />
          </label>
          {error ? <p className="text-sm font-semibold text-bad sm:col-span-4">{error}</p> : null}
          <div className="sm:col-span-4">
            <button
              type="button"
              disabled={addExpense.isPending}
              onClick={submit}
              className="h-10 rounded-xl bg-primary px-4 text-sm font-bold text-primary-fg disabled:opacity-60"
            >
              {addExpense.isPending ? "بيتسجّل..." : "تسجيل المصروف"}
            </button>
          </div>
        </div>
      ) : null}
      {isLoading ? <p className="text-sm text-muted">بيتحمّل...</p> : null}
      {!isLoading && expenses.length === 0 ? (
        <p className="text-sm text-muted">مفيش مصروفات متسجّلة لسه.</p>
      ) : null}
      <div className="grid gap-2">
        {expenses.map((expense) => (
          <article
            key={expense.id}
            className="flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-3"
          >
            <div>
              <p className="font-bold">
                {expense.category} · {money(expense.amount)}
              </p>
              <p className="text-xs text-muted">
                {expense.spentAt}
                {expense.note ? ` · ${expense.note}` : ""}
              </p>
            </div>
            {canDelete ? (
              <button
                type="button"
                onClick={() => deleteExpense.mutate({ id: expense.id })}
                className="h-8 rounded-lg px-3 text-xs font-bold text-bad"
              >
                حذف
              </button>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}
