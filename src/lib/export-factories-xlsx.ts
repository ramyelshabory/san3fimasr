import type { Factory, FactoryStatus, Section } from "@/lib/factories.functions";

const STATUS_LABEL: Record<FactoryStatus, string> = {
  pending: "قيد المراجعة",
  approved: "معتمد",
  rejected: "مرفوض",
  suspended: "موقوف",
};

/**
 * Exports the full admin factory list to an .xlsx file in the browser —
 * same column order as the registration form, per site-updates.pdf
 * section 1.11 / section 4's factories-table row ("زرار تنزيل ملف فيه
 * بيانات كل المصانع بنفس ترتيب فورم التسجيل"). Runs entirely client-side
 * against data `useFactoriesData(true)` already has, so there's no
 * server round trip and no stale one-off file to keep in sync (the old
 * `san3fimasr-factories.xlsx` this replaces was a static snapshot from
 * outside the app — this always reflects the live database).
 */
export async function exportFactoriesXlsx(factories: Factory[], sections: Section[]) {
  const writeXlsxFile = (await import("write-excel-file/browser")).default;
  const sectionName = (id: string) => sections.find((s) => s.id === id)?.name ?? id;

  const columns = [
    { header: "اسم المصنع", type: String, value: (f: Factory) => f.name, width: 28 },
    { header: "القسم", type: String, value: (f: Factory) => sectionName(f.sectionId), width: 16 },
    { header: "المنطقة", type: String, value: (f: Factory) => f.area, width: 18 },
    { header: "العنوان", type: String, value: (f: Factory) => f.address, width: 28 },
    { header: "التليفون", type: String, value: (f: Factory) => f.phone, width: 16 },
    { header: "القدرة اليومية", type: Number, value: (f: Factory) => f.dailyCapacity, width: 14 },
    {
      header: "عدد الماكينات",
      type: Number,
      value: (f: Factory) => f.machines.reduce((sum, m) => sum + m.count, 0),
      width: 14,
    },
    { header: "الحالة", type: String, value: (f: Factory) => STATUS_LABEL[f.status], width: 14 },
    { header: "كود الجودة", type: String, value: (f: Factory) => f.qualityCode, width: 14 },
    { header: "التخصصات", type: String, value: (f: Factory) => f.specialties.join("، "), width: 24 },
    {
      header: "تفاصيل الماكينات",
      type: String,
      value: (f: Factory) => f.machines.map((m) => `${m.type} (${m.count})`).join("، "),
      width: 30,
    },
    { header: "المصدر / ملاحظات", type: String, value: (f: Factory) => f.notes, width: 36 },
  ];

  const date = new Date().toISOString().slice(0, 10);
  await writeXlsxFile(factories, {
    columns,
    sheet: "المصانع",
    rightToLeft: true,
  }).toFile(`مصانع-صنع-في-مصر-${date}.xlsx`);
}
