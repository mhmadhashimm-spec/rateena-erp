import { route, ApiError } from "@/lib/api";
import { q, q1, tx } from "@/lib/sql";
import { audit, can } from "@/lib/auth";
import { bad } from "@/lib/posting";

export const dynamic = "force-dynamic";

/**
 * Internal messaging: 1-to-1 messages between staff accounts (direct_messages)
 * and company-wide announcements from system admins (broadcasts +
 * broadcast_reads). Every handler is authenticated by the route() wrapper and
 * scoped to the current user: a thread is only readable by its two sides.
 * Broadcasts additionally create bell notifications for every active account.
 */

const intParam = (v: string | null) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const otherUser = async (id: number, selfId: number) => {
  const u = await q1(
    `SELECT u.id, u.name, u.email, u.role_key, r.name AS role_name, r.name_ar AS role_name_ar, e.name AS employee_name
       FROM users u LEFT JOIN roles r ON r.key = u.role_key LEFT JOIN employees e ON e.user_id = u.id
      WHERE u.id = $1 AND u.is_active`, [id]);
  if (!u || id === selfId) throw bad("Invalid recipient");
  return u;
};

export const GET = route(async ({ req, user }) => {
  const sp = req.nextUrl.searchParams;
  const box = sp.get("box") ?? "conversations";

  if (box === "counts") {
    const dm = await q1("SELECT COUNT(*)::int AS n FROM direct_messages WHERE receiver_id = $1 AND NOT is_read", [user.id]);
    const bc = await q1(
      `SELECT COUNT(*)::int AS n FROM broadcasts b
        WHERE b.sender_id <> $1 AND NOT EXISTS (SELECT 1 FROM broadcast_reads br WHERE br.broadcast_id = b.id AND br.user_id = $1)`, [user.id]);
    return { dmUnread: dm.n, broadcastUnread: bc.n };
  }

  if (box === "thread") {
    const otherId = intParam(sp.get("userId"));
    if (!otherId) throw bad("Missing userId");
    const other = await otherUser(otherId, user.id);
    const rows = await q(
      `SELECT id, sender_id, receiver_id, body, is_read, created_at FROM direct_messages
        WHERE (sender_id = $1 AND receiver_id = $2) OR (sender_id = $2 AND receiver_id = $1)
        ORDER BY created_at ASC LIMIT 300`, [user.id, otherId]);
    return { other, rows };
  }

  if (box === "broadcasts") {
    const limit = Math.min(100, Math.max(1, parseInt(sp.get("limit") ?? "50", 10) || 50));
    const onlyUnread = sp.get("unread") === "1";
    const rows = await q(
      `SELECT b.id, b.title, b.body, b.created_at, b.sender_id, u.name AS sender_name,
              EXISTS (SELECT 1 FROM broadcast_reads br WHERE br.broadcast_id = b.id AND br.user_id = $1) AS is_read
         FROM broadcasts b JOIN users u ON u.id = b.sender_id
        ${onlyUnread ? "WHERE b.sender_id <> $1 AND NOT EXISTS (SELECT 1 FROM broadcast_reads br2 WHERE br2.broadcast_id = b.id AND br2.user_id = $1)" : ""}
        ORDER BY b.created_at DESC LIMIT $2`, [user.id, limit]);
    return { rows };
  }

  // box === "conversations": every active colleague with last message + unread
  const rows = await q(
    `SELECT u.id, u.name, u.email, u.role_key, r.name AS role_name, r.name_ar AS role_name_ar, e.name AS employee_name,
            lm.body AS last_body, lm.created_at AS last_at, lm.sender_id AS last_sender,
            (SELECT COUNT(*)::int FROM direct_messages WHERE sender_id = u.id AND receiver_id = $1 AND NOT is_read) AS unread
       FROM users u
       LEFT JOIN roles r ON r.key = u.role_key
       LEFT JOIN employees e ON e.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT body, created_at, sender_id FROM direct_messages
          WHERE (sender_id = u.id AND receiver_id = $1) OR (sender_id = $1 AND receiver_id = u.id)
          ORDER BY created_at DESC LIMIT 1
       ) lm ON true
      WHERE u.is_active AND u.id <> $1
      ORDER BY (lm.created_at IS NULL), lm.created_at DESC, u.name`, [user.id]);
  return { rows };
});

export const POST = route(async ({ body, user, ip }) => {
  const action = String(body?.action ?? "");

  if (action === "send") {
    const receiverId = Number(body.receiverId);
    if (!Number.isInteger(receiverId) || receiverId <= 0) throw bad("Invalid recipient");
    await otherUser(receiverId, user.id);
    const text = String(body.body ?? "").trim();
    if (!text) throw bad("Message must not be empty");
    if (text.length > 2000) throw bad("Message is too long (max 2000 characters)");
    const row = await q1(
      `INSERT INTO direct_messages (sender_id, receiver_id, body) VALUES ($1,$2,$3) RETURNING id, created_at`,
      [user.id, receiverId, text]);
    await q(
      `INSERT INTO notifications (user_id, type, severity, title, title_ar, body, body_ar, link)
       VALUES ($1, 'message', 'info', 'New message', 'رسالة جديدة', $2, $2, '/messages')`,
      [receiverId, `${user.name}: ${text.slice(0, 120)}`]);
    return { ok: true, id: row.id, createdAt: row.createdAt };
  }

  if (action === "readThread") {
    const otherId = Number(body.userId);
    if (!Number.isInteger(otherId) || otherId <= 0) throw bad("Invalid user");
    await q("UPDATE direct_messages SET is_read = true WHERE sender_id = $1 AND receiver_id = $2 AND NOT is_read", [otherId, user.id]);
    return { ok: true };
  }

  if (action === "broadcast") {
    if (!can(user, "admin.update")) throw new ApiError(403, "Only system administrators can send company-wide announcements", "forbidden");
    const title = String(body.title ?? "").trim();
    const text = String(body.body ?? "").trim();
    if (!title || title.length > 200) throw bad("Announcement title is required (max 200 characters)");
    if (!text) throw bad("Announcement body is required");
    if (text.length > 5000) throw bad("Announcement is too long (max 5000 characters)");
    const id = await tx(async (c) => {
      const b = await q1("INSERT INTO broadcasts (sender_id, title, body) VALUES ($1,$2,$3) RETURNING id", [user.id, title, text], c);
      // Fan out to the notifications bell of every other active account.
      await c.query(
        `INSERT INTO notifications (user_id, type, severity, title, title_ar, body, body_ar, link, dedupe_key)
         SELECT id, 'broadcast', 'warning', $1, $1, $2, $2, '/messages?tab=broadcasts', $3
           FROM users WHERE is_active AND id <> $4`,
        [title, text, `broadcast:${b.id}`, user.id]);
      await audit(user, "create", "broadcast", b.id, `Company announcement: ${title}`, { title }, c, ip);
      return b.id as number;
    });
    return { ok: true, id };
  }

  if (action === "readBroadcast") {
    if (body.all) {
      await q(
        `INSERT INTO broadcast_reads (broadcast_id, user_id)
         SELECT b.id, $1 FROM broadcasts b WHERE b.sender_id <> $1
         ON CONFLICT (broadcast_id, user_id) DO NOTHING`, [user.id]);
    } else {
      const id = Number(body.id);
      if (!Number.isInteger(id) || id <= 0) throw bad("Invalid announcement");
      await q(
        `INSERT INTO broadcast_reads (broadcast_id, user_id)
         SELECT id, $1 FROM broadcasts WHERE id = $2 AND sender_id <> $1
         ON CONFLICT (broadcast_id, user_id) DO NOTHING`, [user.id, id]);
    }
    return { ok: true };
  }

  throw new ApiError(400, "Unknown action", "bad_action");
});
