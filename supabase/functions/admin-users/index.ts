import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (b: unknown, s = 200) =>
  new Response(JSON.stringify(b), { status: s, headers: { ...cors, "Content-Type": "application/json" } });
const DOMAIN = "@tms.hcc";
const okName = (u: unknown) => typeof u === "string" && /^[a-z0-9._-]{1,40}$/.test(u);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const url = Deno.env.get("SUPABASE_URL")!;
  const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
  const svc = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get("Authorization") || "" } } });
  const { data: u } = await caller.auth.getUser();
  const email = (u?.user?.email || "").toLowerCase();
  if (!email.endsWith(DOMAIN)) return json({ error: "unauthorized" }, 401);
  const admin = createClient(url, svc, { auth: { persistSession: false } });
  const me = email.split("@")[0];
  const { data: rows } = await admin.from("docs").select("data").eq("col", "users").eq("data->>username", me).limit(1);
  const d = rows?.[0]?.data;
  if (!d || d.active === false || !Array.isArray(d.roles) || !d.roles.includes("admin")) return json({ error: "forbidden" }, 403);
  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad json" }, 400); }
  const username = String(body.username || "").toLowerCase();
  if (!okName(username)) return json({ error: "bad username" }, 400);
  const target = username + DOMAIN;
  async function findId(): Promise<string | null> {
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
      if (error) return null;
      const hit = data.users.find((x) => (x.email || "").toLowerCase() === target);
      if (hit) return hit.id;
      if (data.users.length < 200) break;
    }
    return null;
  }
  if (body.action === "set_password") {
    const pw = String(body.password || "");
    if (pw.length < 6) return json({ error: "password too short" }, 400);
    const id = await findId();
    if (id) {
      const { error } = await admin.auth.admin.updateUserById(id, { password: pw, email_confirm: true });
      if (error) return json({ error: error.message }, 400);
      return json({ ok: true, updated: true });
    }
    const { error } = await admin.auth.admin.createUser({ email: target, password: pw, email_confirm: true });
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true, created: true });
  }
  if (body.action === "delete") {
    if (username === me) return json({ error: "cannot delete self" }, 400);
    const id = await findId();
    if (!id) return json({ ok: true, missing: true });
    const { error } = await admin.auth.admin.deleteUser(id);
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }
  return json({ error: "unknown action" }, 400);
});
