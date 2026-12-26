"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useApp } from "@/components/i18n";
import { call, Confirm, Empty, ErrorBox, Field, Loading, PageHeader, Tabs, useRun } from "@/components/ui";
import { Icon } from "@/components/icons";

interface Conv {
  id: number; name: string; email: string; roleKey: string; roleName: string; roleNameAr: string;
  employeeName: string | null; lastBody: string | null; lastAt: string | null; lastSender: number | null; unread: number;
}
interface Msg { id: number; senderId: number; receiverId: number; body: string; isRead: boolean; createdAt: string }
interface Bc { id: number; title: string; body: string; createdAt: string; senderId: number; senderName: string; isRead: boolean }

export function MessagesPage({ initialTab = "dm" }: { initialTab?: string }) {
  const { t, l, lang, user, can, dt } = useApp();
  const { run, busy } = useRun();
  const [tab, setTab] = useState(initialTab === "broadcasts" ? "broadcasts" : "dm");
  const [convs, setConvs] = useState<Conv[]>([]);
  const [convErr, setConvErr] = useState("");
  const [convLoading, setConvLoading] = useState(true);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<number | null>(null);
  const [other, setOther] = useState<any>(null);
  const [thread, setThread] = useState<Msg[]>([]);
  const [draft, setDraft] = useState("");
  const [bcs, setBcs] = useState<Bc[]>([]);
  const [bcErr, setBcErr] = useState("");
  const [bcLoading, setBcLoading] = useState(true);
  const [bcTitle, setBcTitle] = useState("");
  const [bcBody, setBcBody] = useState("");
  const [confirmBc, setConfirmBc] = useState(false);
  const chatBox = useRef<HTMLDivElement>(null);
  const readMarkedFor = useRef(0);
  const bcReadMarked = useRef(false);
  const isAdmin = can("admin.update");

  const loadConvs = useCallback(async () => {
    try { const d = await call("/api/messages?box=conversations"); setConvs(d.rows ?? []); setConvErr(""); }
    catch (e: any) { setConvErr(e?.message ?? ""); }
    finally { setConvLoading(false); }
  }, []);

  const loadThread = useCallback(async (id: number) => {
    try {
      const d = await call(`/api/messages?box=thread&userId=${id}`);
      setOther(d.other); setThread(d.rows ?? []);
      const lastId = (d.rows ?? []).reduce((m: number, r: Msg) => Math.max(m, r.id), 0);
      const hasUnread = (d.rows ?? []).some((r: Msg) => r.senderId !== user?.id && !r.isRead);
      if (hasUnread && readMarkedFor.current !== lastId) {
        readMarkedFor.current = lastId;
        await call("/api/messages", "POST", { action: "readThread", userId: id }).catch(() => {});
        loadConvs();
      }
    } catch {}
  }, [user?.id, loadConvs]);

  const loadBcs = useCallback(async () => {
    try { const d = await call("/api/messages?box=broadcasts&limit=50"); setBcs(d.rows ?? []); setBcErr(""); }
    catch (e: any) { setBcErr(e?.message ?? ""); }
    finally { setBcLoading(false); }
  }, []);

  useEffect(() => { loadConvs(); const i = setInterval(loadConvs, 20000); return () => clearInterval(i); }, [loadConvs]);
  useEffect(() => { loadBcs(); }, [loadBcs]);
  useEffect(() => { if (sel) loadThread(sel); }, [sel, loadThread]);
  useEffect(() => {
    if (!sel) return;
    const i = setInterval(() => { if (!document.hidden) loadThread(sel); }, 10000);
    return () => clearInterval(i);
  }, [sel, loadThread]);
  useEffect(() => { const el = chatBox.current; if (el) el.scrollTop = el.scrollHeight; }, [thread, sel]);
  // Opening the announcements inbox marks them read (after the list renders once).
  useEffect(() => {
    if (tab !== "broadcasts" || bcReadMarked.current) return;
    if (bcs.some((b) => !b.isRead && b.senderId !== user?.id)) {
      bcReadMarked.current = true;
      const tId = setTimeout(async () => {
        await call("/api/messages", "POST", { action: "readBroadcast", all: true }).catch(() => {});
        loadBcs();
      }, 900);
      return () => clearTimeout(tId);
    }
  }, [tab, bcs, loadBcs]);

  const dmUnread = useMemo(() => convs.reduce((a, c) => a + (c.unread || 0), 0), [convs]);
  const bcUnread = useMemo(() => bcs.filter((b) => !b.isRead && b.senderId !== user?.id).length, [bcs, user?.id]);
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? convs.filter((c) => (c.employeeName || c.name || "").toLowerCase().includes(s) || (c.email || "").toLowerCase().includes(s)) : convs;
  }, [convs, q]);

  const displayName = (c: Conv) => c.employeeName || c.name;
  const roleOf = (c: Conv) => (lang === "ar" ? c.roleNameAr : c.roleName) || c.roleKey;

  const sendDm = async () => {
    const body = draft.trim();
    if (!body || !sel) return;
    if (await run(() => call("/api/messages", "POST", { action: "send", receiverId: sel, body }), t("Message sent", "تم إرسال الرسالة"))) {
      setDraft(""); loadThread(sel); loadConvs();
    }
  };

  const sendBc = async () => {
    setConfirmBc(false);
    if (await run(() => call("/api/messages", "POST", { action: "broadcast", title: bcTitle.trim(), body: bcBody.trim() }), t("Announcement sent to all staff", "تم إرسال الإعلان لكل الموظفين"))) {
      setBcTitle(""); setBcBody(""); loadBcs();
    }
  };

  const badge = (n: number) => n > 0
    ? <span className="ms-1.5 min-w-[20px] h-5 px-1 rounded-full bg-bad text-white text-[11px] font-bold inline-flex items-center justify-center align-middle">{n > 99 ? "99+" : n}</span>
    : null;

  return (
    <>
      <PageHeader
        title={t("Internal messages", "الرسائل الداخلية")}
        subtitle={t("Chat with colleagues, and read company announcements from the system admin.", "تواصل مع زملائك، واطّلع على إعلانات إدارة النظام الموجهة لكل الموظفين.")}
      />
      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { key: "dm", label: <span>{t("Direct messages", "رسائل الموظفين")}{badge(dmUnread)}</span> },
          { key: "broadcasts", label: <span>{t("Management announcements", "إعلانات الإدارة")}{badge(bcUnread)}</span> },
        ]}
      />

      {tab === "dm" ? (
        <div className="card overflow-hidden anim-up">
          <div className="grid lg:grid-cols-[330px,1fr]">
            {/* conversations list */}
            <div className={`border-e border-line ${sel ? "hidden lg:block" : "block"}`}>
              <div className="p-3 border-b border-line">
                <div className="relative">
                  <Icon name="Search" size={16} className="absolute top-1/2 -translate-y-1/2 start-3 text-muted" />
                  <input className="inp ps-9" placeholder={t("Search colleagues…", "ابحث عن زميل…")} value={q} onChange={(e) => setQ(e.target.value)} />
                </div>
              </div>
              <div className="max-h-[560px] overflow-auto">
                {convLoading ? <div className="p-4"><Loading rows={3} /></div>
                  : convErr ? <div className="p-4"><ErrorBox msg={convErr} retry={loadConvs} /></div>
                  : filtered.length === 0 ? <div className="p-4"><Empty icon="Mail" text={t("No colleagues found", "لا يوجد زملاء")} /></div>
                  : filtered.map((c) => (
                    <button key={c.id} type="button" onClick={() => setSel(c.id)}
                      className={`w-full flex gap-3 px-4 py-3 text-start border-b border-line/60 hover:bg-soft transition-colors ${sel === c.id ? "bg-soft" : ""}`}>
                      <span className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center font-bold text-sm" style={{ background: "var(--green-tint)", color: "var(--green-ink)" }}>
                        {(displayName(c) || "?").trim().charAt(0).toUpperCase()}
                      </span>
                      <span className="flex-1 min-w-0">
                        <span className="flex items-center gap-2">
                          <b className="truncate text-[14px]">{displayName(c)}</b>
                          {c.unread > 0 && <span className="ms-auto min-w-[20px] h-5 px-1 rounded-full bg-bad text-white text-[11px] font-bold inline-flex items-center justify-center shrink-0">{c.unread > 99 ? "99+" : c.unread}</span>}
                        </span>
                        <span className="block text-xs text-muted truncate">{c.lastBody ? `${c.lastSender === user?.id ? t("You", "أنت") + ": " : ""}${c.lastBody}` : roleOf(c)}</span>
                        <span className="block text-[11px] text-muted/70">{roleOf(c)}{c.lastAt ? ` • ${dt(c.lastAt)}` : ""}</span>
                      </span>
                    </button>
                  ))}
              </div>
            </div>

            {/* thread */}
            <div className={`flex-col ${sel ? "flex" : "hidden lg:flex"}`}>
              {sel && other ? (
                <>
                  <div className="flex items-center gap-3 px-4 py-3 border-b border-line">
                    <button type="button" className="icon-btn lg:hidden" onClick={() => setSel(null)} aria-label={t("Back", "رجوع")}><Icon name="ArrowRight" size={18} /></button>
                    <span className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center font-bold text-sm" style={{ background: "var(--green-tint)", color: "var(--green-ink)" }}>
                      {(other.employeeName || other.name || "?").trim().charAt(0).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <b className="block truncate text-[15px]">{other.employeeName || other.name}</b>
                      <span className="block text-xs text-muted truncate">{lang === "ar" ? other.roleNameAr : other.roleName} • <span dir="ltr">{other.email}</span></span>
                    </div>
                  </div>
                  <div ref={chatBox} className="flex-1 overflow-auto p-4 space-y-2.5 min-h-[340px] max-h-[480px] bg-page/50">
                    {thread.length === 0 ? <Empty icon="Mail" text={t("No messages yet — say hello!", "لا توجد رسائل بعد — ابدأ المحادثة!")} />
                      : thread.map((m) => {
                        const mine = m.senderId === user?.id;
                        return (
                          <div key={m.id} className={`max-w-[78%] rounded-[12px] px-3.5 py-2.5 shadow-sm ${mine ? "ms-auto" : "me-auto"}`}
                            style={mine ? { background: "var(--green-tint)", border: "1px solid var(--green-border)" } : { background: "var(--card)", border: "1px solid var(--border)" }}>
                            <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words">{m.body}</p>
                            <p className="text-[11px] text-muted mt-1 text-end">{dt(m.createdAt)}{mine ? ` • ${m.isRead ? t("Read", "قُرئت") : t("Sent", "أُرسلت")}` : ""}</p>
                          </div>
                        );
                      })}
                  </div>
                  <div className="flex gap-2 p-3 border-t border-line items-end">
                    <textarea className="inp flex-1 resize-none" rows={2} maxLength={2000}
                      placeholder={t("Write a message…", "اكتب رسالة…")}
                      value={draft} onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendDm(); } }} />
                    <button type="button" className="btn btn-primary shrink-0" disabled={busy || !draft.trim()} onClick={sendDm}>
                      <Icon name="Send" size={16} />{t("Send", "إرسال")}
                    </button>
                  </div>
                </>
              ) : (
                <div className="flex-1 grid place-items-center p-8">
                  <Empty icon="MessagesSquare" text={t("Choose a colleague to start chatting", "اختر زميلًا لبدء المحادثة")} />
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4 anim-up">
          {isAdmin && (
            <div className="card p-5">
              <h3 className="font-bold text-[16px] flex items-center gap-2 mb-1"><Icon name="Megaphone" size={19} />{t("Send an announcement to all staff", "إرسال إعلان لكل الموظفين")}</h3>
              <p className="text-muted text-[13px] mb-4">{t("It will appear in every employee's interface, in the notifications bell, and under this tab.", "سيظهر في واجهة كل موظف، وفي جرس الإشعارات، وهنا في تبويب الإعلانات.")}</p>
              <div className="space-y-3">
                <Field label={t("Title", "العنوان")}><input className="inp" maxLength={200} value={bcTitle} onChange={(e) => setBcTitle(e.target.value)} placeholder={t("Announcement title", "عنوان الإعلان")} /></Field>
                <Field label={t("Message", "نص الرسالة")}><textarea className="inp resize-y" rows={4} maxLength={5000} value={bcBody} onChange={(e) => setBcBody(e.target.value)} placeholder={t("Write the announcement…", "اكتب نص الإعلان…")} /></Field>
                <div className="flex justify-end">
                  <button type="button" className="btn btn-primary" disabled={busy || !bcTitle.trim() || !bcBody.trim()} onClick={() => setConfirmBc(true)}>
                    <Icon name="Send" size={16} />{t("Send to all employees", "إرسال لكل الموظفين")}
                  </button>
                </div>
              </div>
            </div>
          )}
          {bcLoading ? <div className="card p-4"><Loading rows={3} /></div>
            : bcErr ? <ErrorBox msg={bcErr} retry={loadBcs} />
            : bcs.length === 0 ? <div className="card"><Empty icon="Megaphone" text={t("No announcements yet", "لا توجد إعلانات بعد")} /></div>
            : bcs.map((b) => (
              <div key={b.id} className="card p-5">
                <div className="flex items-start gap-3">
                  <span className="w-10 h-10 rounded-[10px] grid place-items-center shrink-0" style={{ background: "var(--amber-bg)", color: "var(--amber-ink)" }}><Icon name="Megaphone" size={19} /></span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <b className="text-[16px]">{b.title}</b>
                      {!b.isRead && b.senderId !== user?.id && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full" style={{ background: "var(--danger-bg)", color: "var(--bad)" }}>{t("New", "جديد")}</span>}
                    </div>
                    <p className="text-muted text-[13px] mt-0.5">{b.senderName} • {dt(b.createdAt)}</p>
                    <p className="text-[14px] leading-relaxed whitespace-pre-wrap break-words mt-2">{b.body}</p>
                  </div>
                  {!b.isRead && b.senderId !== user?.id && (
                    <button type="button" className="btn btn-sm shrink-0" onClick={async () => { await call("/api/messages", "POST", { action: "readBroadcast", id: b.id }).catch(() => {}); loadBcs(); }}>
                      <Icon name="Check" size={15} />{t("Got it", "تم الفهم")}
                    </button>
                  )}
                </div>
              </div>
            ))}
        </div>
      )}

      <Confirm open={confirmBc} text={t("Send this announcement to ALL employees? It will appear in every staff interface.", "إرسال هذا الإعلان لكل الموظفين؟ سيظهر في واجهة كل موظف.")}
        onNo={() => setConfirmBc(false)} onYes={sendBc} />
    </>
  );
}
