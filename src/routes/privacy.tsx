import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { SiteShell } from "@/components/site-shell";
import { CONTACT_EMAIL } from "@/lib/contact";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
  head: () => ({
    meta: [
      { title: "سياسة الخصوصية — صنع في مصر" },
      {
        name: "description",
        content: "إيه البيانات اللي بتجمعها منصة صنع في مصر، وليه، ومين يشوفها، وإزاي تحذفها.",
      },
    ],
  }),
});

function PrivacyPage() {
  return (
    <SiteShell>
      <article className="mx-auto grid max-w-3xl gap-8">
        <header>
          <h1 className="text-3xl font-extrabold">سياسة الخصوصية</h1>
          <p className="mt-2 text-sm leading-7 text-muted">
            تسري على موقع san3fimasr.com وتطبيق «صنع في مصر». آخر تحديث: ٢٢ ديسمبر ٢٠٢٦.
          </p>
        </header>

        <Part title="البيانات اللي بنجمعها">
          <li><b>الحساب:</b> الاسم، والإيميل أو رقم الموبايل، وكلمة السر مشفّرة. لو دخلت بجوجل، بنستلم اسمك وإيميلك وصورتك.</li>
          <li><b>المصنع:</b> الاسم، والمنطقة، والعنوان، والتليفون، والقدرة اليومية، والمكن، ووصف الشغل.</li>
          <li><b>الطلب:</b> اسمك، وتليفونك، والمنتج، والكمية، والسعر، والملاحظات، وتفاصيل أي نزاع.</li>
          <li><b>الاستشارة:</b> اسمك، وتليفونك، وفكرتك، ورأس المال التقريبي لو كتبته.</li>
          <li><b>بيانات تقنية:</b> عنوان الإنترنت (IP) ونوع المتصفح وقت الدخول، لحماية الحساب.</li>
        </Part>

        <Part title="بنستخدمها في إيه">
          <li>تشغيل حسابك، وتوصيل طلبك، والرد على استشارتك.</li>
          <li>مراجعة المصانع قبل ظهورها، وحل النزاعات.</li>
          <li>حماية المنصة من الاحتيال وسوء الاستخدام.</li>
        </Part>
        <p className="-mt-4 text-sm leading-7">مش بنبيع بياناتك، ومش بنعرض إعلانات.</p>

        <Part title="مين يشوفها">
          <li><b>الزوار:</b> بيانات المصنع بعد اعتماده.</li>
          <li><b>المصنع اللي طلبت منه:</b> بيانات الطلب اللازمة لتنفيذه.</li>
          <li><b>فريق المنصة:</b> كل موظف حسب صلاحيته.</li>
          <li>
            <b>شركات بتشغّل الخدمة لينا:</b> Vercel للاستضافة، و Neon لقاعدة البيانات، و Resend للإيميلات،
            و Google لتسجيل الدخول والخطوط. خوادمهم ممكن تكون خارج مصر.
          </li>
          <li><b>الجهات الرسمية:</b> لما القانون يلزمنا.</li>
        </Part>

        <Part title="بنحتفظ بيها قد إيه">
          <li>بيانات الحساب والمصنع: طول ما الحساب موجود.</li>
          <li>الطلبات والاستشارات: لحد ما تطلب حذفها، إلا اللي لازم نحتفظ بيه قانونيًا أو محاسبيًا.</li>
        </Part>

        <Part title="حقوقك">
          <li>تطلب نسخة من بياناتك، أو تصحيحها، أو حذفها، أو تسحب موافقتك.</li>
          <li>
            تحذف حسابك بنفسك من{" "}
            <Link to="/delete-account" className="font-bold text-primary underline">صفحة حذف الحساب</Link>.
          </li>
        </Part>

        <Part title="ملفات الارتباط والأطفال">
          <li>بنستخدم ملفات ارتباط ضرورية لتسجيل الدخول فقط، وتخزين بسيط على جهازك لإعدادات العرض.</li>
          <li>المنصة لأصحاب الأعمال، ومش موجهة لمن هم أقل من ١٨ سنة.</li>
        </Part>

        <section>
          <h2 className="text-xl font-extrabold">تواصل معانا</h2>
          <p className="mt-2 text-sm leading-7">
            لأي سؤال عن بياناتك:{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} dir="ltr" className="font-bold text-primary underline">{CONTACT_EMAIL}</a>
          </p>
        </section>
      </article>
    </SiteShell>
  );
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="text-xl font-extrabold">{title}</h2>
      <ul className="mt-2 grid list-disc gap-2 pr-5 text-sm leading-7">{children}</ul>
    </section>
  );
}
