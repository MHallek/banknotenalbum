import { createClient } from "npm:@supabase/supabase-js@2.102.0";

const URL_PROJECT = Deno.env.get("SUPABASE_URL") ?? "";
function siteUrl(value: string | undefined) {
  try {
    const url = new URL(value?.trim() ?? "");
    if (url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash) return url.href;
  } catch { /* Report a configuration error without writing the supplied value into the log. */ }
  console.error("BANKNOTE_SITE_URL fehlt oder ist keine gültige HTTPS-App-Adresse.");
  return "";
}
const APP = siteUrl(Deno.env.get("BANKNOTE_SITE_URL"));
function platformKey(dict: string, single: string, legacy: string) {
  const raw = Deno.env.get(dict);
  if (raw) {
    try {
      const key: unknown = JSON.parse(raw)?.default;
      if (typeof key === "string" && key) return key;
    } catch { console.error(`Ungültige Supabase-Schlüsselkonfiguration: ${dict}.`); }
  }
  return Deno.env.get(single) || Deno.env.get(legacy) || "";
}
const PUBLIC_KEY = platformKey("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_ANON_KEY");
const SECRET_KEY = platformKey("SUPABASE_SECRET_KEYS", "SUPABASE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY");
const origin = APP ? new URL(APP).origin : "";
const options = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const actions = new Set(["list", "audit", "view", "invite", "rename", "email-request", "email-send", "block", "unblock", "reset", "delete"]);
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const hex = (data: Uint8Array) => Array.from(data, n => n.toString(16).padStart(2, "0")).join("");
async function codeHash(code: string) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))));
}
async function sendEmailCode(key: string, from: string, to: string, code: string) {
  const link = new URL(APP);
  if (link.protocol !== "https:" || link.username || link.password) return false;
  link.search = ""; link.hash = "/profil";
  const safeLink = link.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { "api-key": key, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: from, name: "Banknotenalbum" }, to: [{ email: to }],
      subject: "Banknotenalbum · Neue E-Mail-Adresse bestätigen",
      textContent: `Für dein Banknotenalbum wurde eine neue Adresse angefragt. Melde dich mit deiner bisherigen Adresse an. Öffne Konto → E-Mail-Änderung per Code bestätigen und gib diesen Code und dein aktuelles Passwort ein.\n\nCode: ${code}\n\n${link.href}\n\nDer Code ist 30 Minuten gültig. Wenn du nichts davon weißt, ignoriere die Mail.`,
      htmlContent: `<h2>Neue E-Mail-Adresse bestätigen</h2><p>Für dein Banknotenalbum wurde eine neue Adresse angefragt. Melde dich mit deiner bisherigen Adresse an. Öffne <strong>Konto → E-Mail-Änderung per Code bestätigen</strong> und gib diesen Code und dein aktuelles Passwort ein.</p><p><code>${code}</code></p><p><a href="${safeLink}">Banknotenalbum öffnen</a></p><p>Der Code ist 30 Minuten gültig. Wenn du nichts davon weißt, ignoriere die Mail.</p>`,
    }),
  });
  return res.status === 201;
}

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
    if (action === "confirm-admin-email") {
      const code = typeof body?.code === "string" ? body.code.trim().toLowerCase() : "";
      if (!/^[a-f0-9]{32}$/.test(code)) return invalid();
      if (!SECRET_KEY) return failed();
      const claim = await caller.rpc("banknote_admin_email_claim", { p_hash: await codeHash(code) });
      if (claim.error || typeof claim.data !== "string" || !emailPattern.test(claim.data)) {
        if (claim.error?.code === "PT401") return reply(401, { message: "Bestätige dein aktuelles Passwort erneut." });
        if (claim.error?.code === "PT409") return reply(409, { message: "Der Code ist ungültig, abgelaufen oder wurde bereits verwendet." });
        return failed();
      }
      const server = createClient(URL_PROJECT, SECRET_KEY, options);
      // This path never accepts an email address or a target user ID from the browser.
      const result = await server.auth.admin.updateUserById(actor, { email: claim.data, email_confirm: true });
      if (result.error || result.data.user?.id !== actor || result.data.user.email !== claim.data) {
        return reply(409, { message: "Die Adresse wurde nicht geändert. Bitte lass einen neuen Code anfordern." });
      }
      return reply(200, { ok: true, email: claim.data });
    }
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
    if ((action === "invite" || action === "email-request" || action === "email-send") && (value.length > 254 || !emailPattern.test(value))) return invalid();
    if (!SECRET_KEY) return failed();
    const server = createClient(URL_PROJECT, SECRET_KEY, options);
    if (action === "email-send") {
      const key = Deno.env.get("BANKNOTE_BREVO_API_KEY")?.trim() ?? "";
      const from = Deno.env.get("BANKNOTE_BREVO_SENDER")?.trim() ?? "";
      if (!key || !emailPattern.test(from)) return reply(503, { message: "Der Versand für E-Mail-Änderungen ist noch nicht eingerichtet." });
      const code = hex(crypto.getRandomValues(new Uint8Array(16)));
      const address = value.toLowerCase();
      const prepared = await server.rpc("banknote_admin_email_start", {
        p_actor: actor, p_session: session, p_target: target, p_new: address, p_hash: await codeHash(code),
      });
      if (prepared.error?.code === "PT404") return missing();
      if (prepared.error?.code === "PT409") return reply(409, { message: "E-Mail nicht vorgemerkt. Prüfe Adresse und Kontostatus." });
      if (prepared.error?.code === "PT429") return reply(429, { message: "Warte kurz, bevor du einen weiteren Code anforderst." });
      if (prepared.error) return failed();
      const sent = await sendEmailCode(key, from, address, code).catch(() => false);
      if (!sent) return reply(503, { message: "Versand nicht bestätigt. Prüfe Brevo und versuche es in einer Minute erneut." });
      return reply(200, { ok: true });
    }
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
