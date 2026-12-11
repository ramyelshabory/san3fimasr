import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { DashboardShell } from "@/components/shell";
import { Gate } from "@/components/gate";
import { useFactoriesData, useSetFactoryStatus } from "@/lib/factories";
import { useAddInspection, useInspectionsData, type InspectionResult } from "@/lib/inspections";
import { exportFactoriesXlsx } from "@/lib/export-factories-xlsx";

export const Route = createFileRoute("/admin/quality")({ component: QualityPage });

const results: { id: InspectionResult; label: string }[] = [
  { id: "pending", label: "قيد الفحص" },
  { id: "pass", label: "مطابق" },
  { id: "fail", label: "غير مطابق" },
];

function QualityPage() {
  const { factories, sections } = useFactoriesData(true);
  const setFactoryStatus = useSetFactoryStatus();
  const { inspections } = useInspectionsData();
  const addInspection = useAddInspection();
  const [factoryId, setFactoryId] = useState(factories[0]?.id ?? "");
  const [result, setResult] = useState<InspectionResult>("pending");
  const [note, setNote] = useState("");
  const [exporting, setExporting] = useState(false);

  return (
    <DashboardShell>
      <Gate moduleId="quality">
        <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-extrabold">رقابة الجودة</h1>
          <button
            type="button"
            disabled={exporting || factories.length === 0}
            onClick={async () => {
              setExporting(true);
              try {
                await exportFactoriesXlsx(factories, sections);
              } finally {
                setExporting(false);
              }
            }}
            className="h-10 rounded-xl border border-line bg-surface px-4 text-sm font-bold disabled:opacity-50"
          >
            {exporting ? "جاري التجهيز…" : `تنزيل إكسل (${factories.length} مصنع)`}
          </button>
        </div>
        <p className="mb-6 text-sm text-muted">
          المطابقة تصدر كود تصنيع وتعتمد المصنع فيظهر للعملاء. غير المطابق لا يظهر.
        </p>
        <form
          className="mb-6 grid gap-3 rounded-card border border-line bg-surface p-4"
          onSubmit={(event) => {
            event.preventDefault();
            const factory = factories.find((item) => item.id === factoryId);
            if (!factory) return;
            addInspection({
              factoryId: factory.id,
              factoryName: factory.name,
              result,
              note,
            });
            if (result === "pass") void setFactoryStatus(factory.id, "approved");
            if (result === "fail") void setFactoryStatus(factory.id, "rejected");
            setNote("");
          }}
        >
          <select className="field" value={factoryId} onChange={(e) => setFactoryId(e.target.value)} aria-label="المصنع">
            {factories.map((factory) => (
              <option key={factory.id} value={factory.id}>
                {factory.name}
              </option>
            ))}
          </select>
          <select className="field" value={result} onChange={(e) => setResult(e.target.value as InspectionResult)} aria-label="النتيجة">
            {results.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
          <textarea className="field" rows={2} placeholder="ملاحظة الفحص" value={note} onChange={(e) => setNote(e.target.value)} aria-label="ملاحظة" />
          <button className="h-11 rounded-xl bg-primary font-bold text-primary-fg">حفظ الفحص</button>
        </form>
        <div className="grid gap-3">
          {inspections.map((item) => (
            <article key={item.id} className="rounded-card border border-line bg-surface p-4">
              <h2 className="font-bold">{item.factoryName}</h2>
              <p className="mt-1 text-sm font-semibold">
                {results.find((result) => result.id === item.result)?.label}
              </p>
              {item.note ? <p className="mt-2 text-sm text-muted">{item.note}</p> : null}
            </article>
          ))}
        </div>
      </Gate>
    </DashboardShell>
  );
}
