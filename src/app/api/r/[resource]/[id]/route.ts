import { route } from "@/lib/api";
import { getRes, getRow, updateRow, deleteRow } from "@/lib/crud";
import { resPerm } from "@/lib/resources";

export const dynamic = "force-dynamic";

export const GET = route(async ({ params, user }) => {
  const r = getRes(params.resource);
  return getRow(r, parseInt(params.id, 10), undefined, user);
}, { perm: (c) => resPerm(getRes(c.params.resource), "read") });

export const PATCH = route(async ({ params, body, user, ip }) => {
  const r = getRes(params.resource);
  return { row: await updateRow(r, parseInt(params.id, 10), body, user, ip) };
}, { perm: (c) => resPerm(getRes(c.params.resource), "update") });

export const DELETE = route(async ({ params, user, ip }) => {
  const r = getRes(params.resource);
  return deleteRow(r, parseInt(params.id, 10), user, ip);
}, { perm: (c) => resPerm(getRes(c.params.resource), "delete") });
