import { getCurrentUser, can } from "@/lib/auth";
import { getLang } from "@/lib/server-i18n";
import { redirect } from "next/navigation";

export async function guard(perm?: string) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  const lang = await getLang();
  return { user, lang, ok: !perm || can(user, perm) };
}
