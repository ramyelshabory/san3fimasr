import { createFileRoute, Link } from "@tanstack/react-router";
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { DashboardShell } from "@/components/shell";
import { Gate } from "@/components/gate";
import { StatusBadge } from "@/components/status-badge";
import { machineTotal, money, useFactoriesData } from "@/lib/factories";
import { ORDER_STATUSES, orderStatusLabel, useOrdersData, type OrderStatus } from "@/lib/orders";
import { useConsultationsData } from "@/lib/consultations";
import { useVisitsData } from "@/lib/visits";
import { useInspectionsData } from "@/lib/inspections";
import { useDisputesData } from "@/lib/disputes";
import { useCampaignsData } from "@/lib/campaigns";
import { useEmployeesData } from "@/lib/employees";
import { useFinanceSummary } from "@/lib/finance";

export const Route = createFileRoute("/admin/")({
  component: AdminHome,
  head: () => ({ meta: [{ title: "لوحة التحكم — صنع في مصر" }] }),
});

// Same 3-tone scheme already used for order status badges elsewhere
// (admin/orders.tsx) — reused here rather than inventing a new palette, and
// still correct since each bar in the chart below *is* a status.
function orderStatusColor(status: OrderStatus) {
  if (status === "disputed" || status === "declined" || status === "cancelled") return "var(--color-bad)";
  if (status === "completed") return "var(--color-ok)";
  return "var(--color-primary)";
}

function AdminHome() {
  const { factories } = useFactoriesData(true);
  const { orders } = useOrdersData();
  const { consultations } = useConsultationsData();
  const { visits } = useVisitsData();
  const { inspections } = useInspectionsData();
  const { disputes } = useDisputesData();
  const { campaigns } = useCampaignsData();
  const { employees } = useEmployeesData();
  const { summary } = useFinanceSummary();

  const approved = factories.filter((factory) => factory.status === "approved").length;
  const pendingFactories = factories.filter((factory) => factory.status === "pending");
  const pending = pendingFactories.length;
  const suspended = factories.filter((factory) => factory.status === "suspended").length;
  const pendingQuality = inspections.filter((inspection) => inspection.result === "pending").length;
  const capacity = factories.reduce((sum, factory) => sum + factory.dailyCapacity, 0);
  const openDisputes = disputes.filter((dispute) => dispute.status === "open").length;
  const newConsultations = consultations.filter((item) => item.status === "new").length;
  const activeCampaigns = campaigns.filter((campaign) => campaign.status === "running").length;
  const activeEmployees = employees.filter((employee) => employee.active).length;

  const ordersByStatus = ORDER_STATUSES.map((status) => ({
    status,
    label: orderStatusLabel(status),
    count: orders.filter((order) => order.status === status).length,
  })).filter((row) => row.count > 0 || ["new", "reviewing", "completed"].includes(row.status));

  return (
    <DashboardShell>
      <Gate moduleId="overview">
        <header className="mb-6">
          <p className="text-sm font-semibold text-accent">لوحة التحكم</p>
          <h1 className="mt-1 text-3xl font-extrabold">نظرة عامة</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted">
            المصانع، الطلبات، الوضع المالي، وكل مؤشرات تشغيل المنصة في مكان واحد.
          </p>
        </header>

        {summary ? (
          <section className="mb-6">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">الوضع المالي</h2>
              <Link to="/admin/accounts" className="text-sm font-bold text-primary">
                التفاصيل
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Stat label="إيراد عمولة الطلبات" value={money(summary.orderRevenue)} />
              <Stat label="إيراد اشتراكات" value={money(summary.subscriptionRevenue)} />
              <Stat label="اشتراكات مستحقة" value={money(summary.pendingSubscriptionRevenue)} />
              <Stat label="إجمالي المصروفات" value={money(summary.totalExpenses)} />
              <div
                className={
                  "rounded-card border border-line p-4 " +
                  (summary.net >= 0 ? "bg-ok-bg" : "bg-bad-bg")
                }
              >
                <p className={"text-2xl font-extrabold " + (summary.net >= 0 ? "text-ok" : "text-bad")}>
                  {money(summary.net)}
                </p>
                <p className="mt-1 text-sm text-muted">صافي الربح</p>
              </div>
            </div>
          </section>
        ) : null}

        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="المصانع" value={String(factories.length)} />
          <Stat label="معتمدة" value={String(approved)} />
          <Stat label="قيد المراجعة" value={String(pending)} to={pending > 0 ? "/factories" : undefined} />
          <Stat label="موقوفة" value={String(suspended)} />
          <Stat label="طاقة يومية" value={capacity.toLocaleString("ar-EG")} />
          <Stat label="الطلبات" value={String(orders.length)} to="/admin/orders" />
          <Stat
            label="نزاعات مفتوحة"
            value={String(openDisputes)}
            to={openDisputes > 0 ? "/admin/disputes" : undefined}
          />
          <Stat
            label="فحوصات جودة قيد الانتظار"
            value={String(pendingQuality)}
            to={pendingQuality > 0 ? "/admin/quality" : undefined}
          />
          <Stat label="زيارات ميدانية" value={String(visits.length)} />
          <Stat
            label="استشارات جديدة"
            value={String(newConsultations)}
            to={newConsultations > 0 ? "/admin/consultations" : undefined}
          />
          <Stat label="حملات نشطة" value={String(activeCampaigns)} to="/admin/campaigns" />
          <Stat label="موظفون نشطون" value={String(activeEmployees)} to="/admin/employees" />
        </section>

        {orders.length > 0 ? (
          <section className="mt-8">
            <h2 className="mb-3 font-bold">الطلبات حسب الحالة</h2>
            <div className="rounded-card border border-line bg-surface p-4" style={{ height: 240 }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={ordersByStatus} margin={{ top: 8, right: 8, left: 8, bottom: 8 }}>
                  <XAxis
                    dataKey="label"
                    tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                    axisLine={{ stroke: "var(--color-line)" }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: "var(--color-muted)", fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={28}
                  />
                  <Tooltip
                    cursor={{ fill: "var(--color-bg)" }}
                    contentStyle={{
                      background: "var(--color-surface)",
                      border: "1px solid var(--color-line)",
                      borderRadius: 12,
                      color: "var(--color-ink)",
                    }}
                    formatter={(value: number) => [value.toLocaleString("ar-EG"), "عدد الطلبات"]}
                  />
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={48}>
                    {ordersByStatus.map((row) => (
                      <Cell key={row.status} fill={orderStatusColor(row.status)} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>
        ) : null}

        {pendingFactories.length > 0 ? (
          <section className="mt-8 rounded-card border border-accent/40 bg-accent/10 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-bold">
                {pendingFactories.length.toLocaleString("ar-EG")} مصنع محتاج مراجعة قبل الظهور للعملاء
              </p>
              <Link to="/factories" className="text-sm font-bold text-primary">
                راجع دلوقتي
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {pendingFactories.slice(0, 6).map((factory) => (
                <span
                  key={factory.id}
                  className="inline-flex items-center rounded-full border border-line bg-surface px-3 py-1 text-xs font-bold"
                >
                  {factory.name}
                </span>
              ))}
            </div>
          </section>
        ) : null}

        <section className="mt-8 grid gap-6 lg:grid-cols-2">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">آخر المصانع</h2>
              <Link to="/factories" className="text-sm font-bold text-primary">
                الكل
              </Link>
            </div>
            {factories.length === 0 ? (
              <EmptyState text="لسه مفيش مصانع مضافة." />
            ) : (
              <div className="grid gap-3">
                {factories.slice(0, 4).map((factory) => (
                  <Link
                    key={factory.id}
                    to="/factories/$factoryId"
                    params={{ factoryId: factory.id }}
                    className="flex items-center gap-3 rounded-card border border-line bg-surface p-3"
                  >
                    <img src={factory.cover} alt="" className="size-14 rounded-xl object-cover" />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-bold">{factory.name}</p>
                        <StatusBadge status={factory.status} />
                      </div>
                      <p className="mt-1 text-sm text-muted">
                        {machineTotal(factory)} ماكينة · {factory.dailyCapacity.toLocaleString("ar-EG")}{" "}
                        قطعة/يوم
                      </p>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-bold">آخر الطلبات</h2>
              <Link to="/admin/orders" className="text-sm font-bold text-primary">
                الكل
              </Link>
            </div>
            {orders.length === 0 ? (
              <EmptyState text="لسه مفيش طلبات واردة." />
            ) : (
              <div className="grid gap-3">
                {orders.slice(0, 4).map((order) => (
                  <div key={order.id} className="rounded-card border border-line bg-surface p-3">
                    <p className="font-bold">
                      {order.productName} · {order.quantity.toLocaleString("ar-EG")} قطعة
                    </p>
                    <p className="mt-1 text-sm text-muted">
                      {order.factoryName} · {order.buyerName} · {orderStatusLabel(order.status)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </Gate>
    </DashboardShell>
  );
}

function Stat({ label, value, to }: { label: string; value: string; to?: string }) {
  const content = (
    <>
      <p className="text-2xl font-extrabold text-primary">{value}</p>
      <p className="mt-1 text-sm text-muted">{label}</p>
    </>
  );
  if (to) {
    return (
      <Link
        to={to}
        className="rounded-card border border-line bg-surface p-4 ring-accent/40 transition hover:ring-2"
      >
        {content}
      </Link>
    );
  }
  return <div className="rounded-card border border-line bg-surface p-4">{content}</div>;
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-card border border-dashed border-line bg-surface p-6 text-center text-sm text-muted">
      {text}
    </div>
  );
}
