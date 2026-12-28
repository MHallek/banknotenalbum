import { createClient } from "npm:@supabase/supabase-js@2.102.0";

const URL_PROJECT = Deno.env.get("SUPABASE_URL") ?? "";
const APP = (Deno.env.get("BANKNOTE_SITE_URL") ?? "").trim();
function platformKey(dict: string, single: string, legacy: string) {
  const raw = Deno.env.get(dict);
  return (raw ? (JSON.parse(raw) as Record<string, string>).default : undefined) ||
    Deno.env.get(single) || Deno.env.get(legacy) || "";
}
const PUBLIC_KEY = platformKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY");
const SECRET_KEY = platformKey("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
const origin = APP ? new URL(APP).origin : "";
const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const actions = new Set(["list", "audit", "view", "invite", "rename", "email-request", "block", "unblock", "reset", "delete"]);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function response(status: number, payload: unknown = { message: "Nicht gefunden." }, cors = false) {
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", Vary: "Origin" });
  if (cors) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Headers", "authorization, apikey, content-type, x-client-info");
    headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  }
  if (status === 204) return new Response(null, { status, headers });
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(payload), { status, headers });
}
function sessionFromVerifiedToken(token: string) {
  // Only called AFTER GoTrue accepts the JWT. Do not authenticate by decoding a token.
  const part = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  const { session_id } = JSON.parse(atob(part)) as { session_id?: string };
  return session_id && uuid.test(session_id) ? session_id : null;
}
async function smallJson(req: Request): Promise<Record<string, unknown> | null> {
  if (!req.body) return null;
  const reader = req.body.getReader();
  let length = 0;
  const decoder = new TextDecoder();
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) { await reader.cancel(); return null; }
      text += decoder.decode(value, { stream: true });
    }
    const parsed: unknown = JSON.parse(text + decoder.decode());
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : null;
  } catch { return null; } finally { reader.releaseLock(); }
}

Deno.serve(async req => {
  const requestOrigin = req.headers.get("origin");
  const cors = Boolean(origin && requestOrigin === origin);
  const reply = (status: number, payload?: unknown) => response(status, payload, cors);
  const missing = () => reply(404);
  const invalid = () => reply(400, { message: "Prüfe die Eingabe." });
  const failed = () => reply(503, { message: "Aktion nicht abgeschlossen. Bitte erneut versuchen." });
  if (requestOrigin && !cors) return missing();
  if (req.method === "OPTIONS") return cors ? reply(204) : missing();
  if (req.method !== "POST" || !/^application\/json(?:\s*;|$)/i.test(req.headers.get("content-type") ?? "")) return missing();
  const token = (req.headers.get("authorization") ?? "").match(/^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/i)?.[1];
  if (!token || !PUBLIC_KEY || !URL_PROJECT || !APP) return missing();
  try {
    const caller = createClient(URL_PROJECT, PUBLIC_KEY, { ...options, global: { headers: { Authorization: `Bearer ${token}` } } });
    const auth = await caller.auth.getUser(token);
    if (auth.error || !auth.data.user || auth.data.user.is_anonymous) return missing();
    const actor = auth.data.user.id;
    const session = sessionFromVerifiedToken(token);
    if (!session) return missing();
    const body = await smallJson(req);
    const action = typeof body?.action === "string" ? body.action : "";
    if (action === "self-delete") {
      const check = await caller.rpc("banknote_can_delete_self");
      if (check.error || check.data !== true || body?.confirm !== "LÖSCHEN") return missing();
    } else {
      const check = await caller.rpc("banknote_admin_check");
      if (check.error || check.data !== true || !actions.has(action)) return missing();
    }
    if (action === "list") {
      const page = Number(body?.page ?? 0);
      const search = typeof body?.search === "string" ? body.search.trim() : "";
      if (!Number.isInteger(page) || page < 0 || page > 2000 || search.length > 150) return invalid();
      const { data, error } = await caller.rpc("banknote_admin_list", {
        p_search: search, p_page: page,
        p_role: typeof body?.role === "string" ? body.role.slice(0, 12) : "",
        p_status: typeof body?.status === "string" ? body.status.slice(0, 12) : "",
        p_sort: typeof body?.sort === "string" ? body.sort.slice(0, 12) : "",
      });
      return error ? (error.code === "PT404" ? missing() : failed()) : reply(200, data);
    }
    if (action === "audit") {
      const { data, error } = await caller.rpc("banknote_admin_audit_read");
      return error ? (error.code === "PT404" ? missing() : failed()) : reply(200, data);
    }
    const target = action === "self-delete" ? actor : action === "invite" ? null : body?.target;
    if (target !== null && (typeof target !== "string" || !uuid.test(target))) return missing();
    if (action === "delete" && body?.confirm !== "LÖSCHEN") return invalid();
    const value = typeof body?.value === "string" ? body.value.trim() : "";
    if (action === "rename" && (!value || value.length > 80)) return invalid();
    if ((action === "invite" || action === "email-request") && (value.length > 254 || !emailPattern.test(value))) return invalid();
    if (!SECRET_KEY) return failed();
    const server = createClient(URL_PROJECT, SECRET_KEY, options);
    const prep = await server.rpc("banknote_account_operation", {
      p_actor: actor, p_session: session, p_target: target, p_action: action, p_value: action === "rename" || action === "email-request" ? value : null,
    });
    if (prep.error) {
      if (prep.error.code === "PT404") return missing();
      if (prep.error.code === "PT409") return reply(409, { message: "Diese Aktion ist im aktuellen Kontostatus nicht möglich." });
      return failed();
    }
    async function audit(event: string, targetId: unknown) {
      const result = await server.from("banknote_admin_audit").insert({ actor_id: actor, target_id: targetId, action: event });
      return !result.error;
    }
    if (action === "view") return reply(200, { name: prep.data.name });
    if (action === "invite") {
      const { data, error } = await server.auth.admin.inviteUserByEmail(value, { redirectTo: APP });
      if (error || !data.user) return reply(409, { message: "Einladung nicht verschickt. Adresse und Versandlimit prüfen." });
      return await audit("invite", data.user.id) ? reply(200, { ok: true }) : reply(202, { ok: true, auditPending: true });
    }
    if (action === "reset") {
      const mailClient = createClient(URL_PROJECT, PUBLIC_KEY, options);
      const result = await mailClient.auth.resetPasswordForEmail(prep.data.email as string, { redirectTo: APP });
      if (result.error) return reply(result.error.status === 429 ? 429 : 503, { message: "Reset-Mail wurde nicht ausgelöst. Warte kurz und versuche es erneut." });
      return await audit("reset", target) ? reply(200, { ok: true }) : reply(202, { ok: true, auditPending: true });
    }
    if (action === "delete" || action === "self-delete") {
      const { error } = await server.auth.admin.deleteUser(String(target), false);
      const deleted = !error || error.code === "user_not_found";
      const logged = action === "self-delete" || await audit(deleted ? "delete-ok" : "delete-failed", target);
      if (!deleted) return reply(503, { message: "Konto ist gesperrt; endgültige Löschung steht noch aus." });
      return logged ? reply(200, { ok: true }) : reply(202, { ok: true, auditPending: true });
    }
    return reply(200, { ok: true });
  } catch { return failed(); }
});
