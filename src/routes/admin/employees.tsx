import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { DashboardShell } from "@/components/shell";
import { Gate } from "@/components/gate";
import {
  useAddEmployee,
  useEmployeeActivity,
  useEmployeesData,
  useRemoveEmployee,
  useRolesData,
  useToggleEmployeePermission,
  useUpdateEmployee,
} from "@/lib/employees";
import { MODULES, usePlatform } from "@/lib/platform";

export const Route = createFileRoute("/admin/employees")({ component: EmployeesPage });

function EmployeesPage() {
  const { employees, isLoading } = useEmployeesData();
  const { roles } = useRolesData();
  const addEmployee = useAddEmployee();
  const updateEmployee = useUpdateEmployee();
  const togglePermission = useToggleEmployeePermission();
  const removeEmployee = useRemoveEmployee();
  const activeEmployeeId = usePlatform((state) => state.activeEmployeeId);
  const setActiveEmployee = usePlatform((state) => state.setActiveEmployee);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [roleId, setRoleId] = useState("");
  const [openActivityFor, setOpenActivityFor] = useState<string | null>(null);

  return (
    <DashboardShell>
      <Gate moduleId="employees">
        <h1 className="mb-2 text-3xl font-extrabold">الفريق والصلاحيات</h1>
        <p className="mb-6 text-sm text-muted">
          كل موظف يدخل بإيميله الحقيقي ويشوف بس الأقسام اللي الدور بتاعه بيسمح بيها — الفحص ده بيتأكد منه السيرفر
          نفسه على كل عملية، مش بس هنا. موظف من غير دور أو موقّف الحساب، مش هيقدر يدخل لوحة التحكم خالص.
        </p>
        <form
          className="mb-6 grid gap-3 rounded-card border border-line bg-surface p-4 md:grid-cols-5"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) return;
            void addEmployee({
              name: name.trim(),
              role: role.trim() || "موظف",
              phone: phone.trim(),
              email: email.trim(),
              roleId: roleId || undefined,
              permissions: ["overview"],
            });
            setName("");
            setRole("");
            setPhone("");
            setEmail("");
            setRoleId("");
          }}
        >
          <input className="field" placeholder="الاسم" value={name} onChange={(e) => setName(e.target.value)} aria-label="الاسم" />
          <input className="field" placeholder="الوظيفة" value={role} onChange={(e) => setRole(e.target.value)} aria-label="الوظيفة" />
          <input className="field" placeholder="الإيميل (لتسجيل الدخول)" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="الإيميل" />
          <input className="field" placeholder="التليفون" value={phone} onChange={(e) => setPhone(e.target.value)} aria-label="التليفون" />
          <select className="field" value={roleId} onChange={(e) => setRoleId(e.target.value)} aria-label="الدور">
            <option value="">بدون دور (مفيش دخول للوحة)</option>
            {roles.map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button className="h-11 rounded-xl bg-primary px-4 font-bold text-primary-fg md:col-span-5">إضافة موظف</button>
        </form>
        {isLoading ? <p className="mb-4 text-sm text-muted">بيتحمّل...</p> : null}
        <div className="grid gap-4">
          {employees.map((employee) => (
            <article key={employee.id} className="rounded-card border border-line bg-surface p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-bold">
                    {employee.name}
                    {!employee.active ? <span className="mr-2 text-xs font-bold text-bad">(موقوف)</span> : null}
                  </h2>
                  <p className="text-sm text-muted">
                    {employee.role} · {employee.phone || "بدون تليفون"} · {employee.email || "بدون إيميل"}
                  </p>
                  <p className="mt-1 text-xs text-muted">
                    {employee.roleName ? `الدور: ${employee.roleName}` : "بدون دور — مش هيقدر يدخل لوحة التحكم"} ·{" "}
                    {employee.linked ? "الحساب متربط بتسجيل دخول" : "لسه محدش سجّل دخول بالإيميل ده"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <select
                    className="field h-10 w-auto"
                    value={employee.roleId ?? ""}
                    onChange={(e) => void updateEmployee(employee.id, { roleId: e.target.value || null })}
                    aria-label={`دور ${employee.name}`}
                  >
                    <option value="">بدون دور</option>
                    {roles.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.name}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => void updateEmployee(employee.id, { active: !employee.active })}
                    className="h-10 rounded-xl border border-line px-3 text-sm font-bold"
                  >
                    {employee.active ? "إيقاف الحساب" : "تفعيل الحساب"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setOpenActivityFor(openActivityFor === employee.id ? null : employee.id)}
                    className="h-10 rounded-xl border border-line px-3 text-sm font-bold"
                  >
                    سجل النشاط
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void removeEmployee(employee.id);
                      if (activeEmployeeId === employee.id) setActiveEmployee("owner");
                    }}
                    className="h-10 rounded-xl border border-line px-3 text-sm font-bold text-bad"
                  >
                    حذف
                  </button>
                </div>
              </div>
              <p className="mt-3 text-xs text-muted">
                صلاحيات المعاينة القديمة (تُستخدم فقط لما مدير المنصة يجرّب «تعمل بصلاحية»):
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {MODULES.filter((item) => item.id !== "employees").map((item) => {
                  const on = employee.permissions.includes(item.id);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => void togglePermission(employee.id, item.id)}
                      className={
                        "h-9 rounded-full px-3 text-xs font-semibold " +
                        (on ? "bg-primary text-primary-fg" : "border border-line bg-bg")
                      }
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
              {openActivityFor === employee.id ? <ActivityLog employeeId={employee.id} /> : null}
            </article>
          ))}
        </div>
      </Gate>
    </DashboardShell>
  );
}

function ActivityLog({ employeeId }: { employeeId: string }) {
  const { entries, isLoading } = useEmployeeActivity(employeeId);
  return (
    <div className="mt-3 rounded-xl border border-line bg-bg p-3">
      {isLoading ? <p className="text-xs text-muted">بيتحمّل...</p> : null}
      {!isLoading && entries.length === 0 ? (
        <p className="text-xs text-muted">مفيش نشاط مسجّل لسه (أو الحساب لسه مش متربط بتسجيل دخول).</p>
      ) : null}
      <ul className="space-y-1">
        {entries.map((entry, i) => (
          <li key={i} className="text-xs text-muted">
            {new Date(entry.createdAt).toLocaleString("ar-EG")} · {entry.action} · {entry.entityType}#{entry.entityId}
          </li>
        ))}
      </ul>
    </div>
  );
}
