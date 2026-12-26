"use client";
import { useApp } from "@/components/i18n";
import { Icon } from "@/components/icons";
export function Forbidden() {
  const { t } = useApp();
  return (
    <div className="card card-pad text-center py-16 anim-up">
      <div className="mx-auto mb-4 w-16 h-16 rounded-full grid place-items-center" style={{ background: "var(--green-tint)", color: "var(--green-ink)" }}>
        <Icon name="Lock" size={28} />
      </div>
      <h2 className="text-xl font-bold">{t("Access denied", "غير مصرح بالدخول")}</h2>
      <p className="text-muted mt-1 text-[13px]">{t("You do not have permission to view this page. Contact your administrator.", "ليس لديك صلاحية لعرض هذه الصفحة. تواصل مع مدير النظام.")}</p>
    </div>
  );
}
