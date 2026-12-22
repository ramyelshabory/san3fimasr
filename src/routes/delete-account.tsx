import { useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteShell } from "@/components/site-shell";
import { deleteMyAccount } from "@/lib/account.functions";
import { accountLabel } from "@/lib/account-id";
import { signOut } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { CONTACT_EMAIL } from "@/lib/contact";

const CONFIRM_WORD = "حذف";

/** Public on purpose: Google Play links here from the store listing. */
export const Route = createFileRoute("/delete-account")({
  component: DeleteAccountPage,
  head: () => ({
    meta: [
      { title: "حذف الحساب — صنع في مصر" },
      { name: "description", content: "إزاي تحذف حسابك وبياناتك من منصة وتطبيق صنع في مصر." },
    ],
  }),
});

function DeleteAccountPage() {
  const { user, isPending } = useCurrentUserState();
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const signedIn = Boolean(user && !user.isDevFallback);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (word.trim() !== CONFIRM_WORD) {
      setError(`اكتب كلمة «${CONFIRM_WORD}» للتأكيد.`);
      return;
    }
    setBusy(true);
    setError("");
    try {
      const { status } = await deleteMyAccount();
      if (status === "admin_blocked") {
        setError("ده حساب مدير المنصة. انقل الإدارة لحساب تاني قبل الحذف.");
        setBusy(false);
        return;
      }
    } catch {
      setError("ما قدرناش نكمل الحذف. جرّب تاني.");
      setBusy(false);
      return;
    }
    // The account is already gone; this only clears what the browser holds.
    await signOut("/").catch(() => window.location.assign("/"));
  }

  return (
    <SiteShell>
      <div className="mx-auto grid max-w-2xl gap-6">
        <header>
          <h1 className="text-3xl font-extrabold">حذف الحساب</h1>
          <p className="mt-2 text-sm leading-7 text-muted">
            تقدر تحذف حسابك على موقع وتطبيق «صنع في مصر» في أي وقت. الحذف فوري ومالوش رجوع.
          </p>
        </header>

        <section className="grid gap-3 rounded-card border border-line bg-surface p-5 text-sm leading-7">
          <h2 className="text-lg font-extrabold">اللي بيتحذف</h2>
          <ul className="grid list-disc gap-1 pr-5">
            <li>اسمك، وإيميلك أو رقمك، وكلمة السر، وكل جلسات الدخول.</li>
            <li>بيانات مصنعك ومنتجاته، ويختفي من الموقع.</li>
          </ul>
          <h2 className="mt-2 text-lg font-extrabold">اللي بيفضل</h2>
          <ul className="grid list-disc gap-1 pr-5">
            <li>الطلبات والفواتير المسجلة على مصنعك، من غير اسمه ولا بيانات التواصل، لأنها سجل للطرف التاني كمان.</li>
            <li>
              الطلبات والاستشارات اللي بعتّها من غير حساب. لحذفها، ابعت رقم الطلب والتليفون على{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} dir="ltr" className="font-bold text-primary underline">{CONTACT_EMAIL}</a>.
            </li>
          </ul>
        </section>

        {isPending ? (
          <p className="text-sm text-muted">بنراجع الجلسة...</p>
        ) : signedIn ? (
          <form onSubmit={submit} className="grid gap-3 rounded-card border border-bad bg-surface p-5">
            <p className="text-sm">
              هتحذف حساب <b dir="auto">{accountLabel(user!.primaryEmail, user!.displayName)}</b>
            </p>
            <label>
              <span className="mb-1 block text-sm font-bold">اكتب «{CONFIRM_WORD}» للتأكيد</span>
              <input className="field" value={word} onChange={(event) => setWord(event.target.value)} autoComplete="off" />
            </label>
            {error ? <p role="alert" className="text-sm font-semibold text-bad">{error}</p> : null}
            <button type="submit" disabled={busy} className="h-12 rounded-xl bg-bad font-bold text-white disabled:opacity-60">
              {busy ? "لحظة..." : "احذف حسابي نهائيًا"}
            </button>
          </form>
        ) : (
          <section className="grid gap-3 rounded-card border border-line bg-surface p-5 text-sm leading-7">
            <p>ادخل بحسابك الأول، وارجع للصفحة دي عشان تكمّل الحذف.</p>
            <Link to="/login" className="inline-flex h-12 items-center justify-center rounded-xl bg-primary font-bold text-primary-fg">
              دخول
            </Link>
            <p>
              مش قادر تدخل؟ ابعت طلب الحذف على{" "}
              <a href={`mailto:${CONTACT_EMAIL}`} dir="ltr" className="font-bold text-primary underline">{CONTACT_EMAIL}</a>
            </p>
          </section>
        )}
      </div>
    </SiteShell>
  );
}
