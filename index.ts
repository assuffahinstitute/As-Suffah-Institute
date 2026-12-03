import { createClient } from "npm:@supabase/supabase-js@2";
import { makeApi } from "./core.ts";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false, autoRefreshToken: false } });
const api = makeApi(db, { RESEND_API_KEY: Deno.env.get("RESEND_API_KEY"), MAIL_FROM: Deno.env.get("MAIL_FROM") });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, GET, OPTIONS", "Access-Control-Allow-Headers": "content-type, authorization, apikey, x-client-info" };

Deno.serve(async (req: Request) => {
  const json = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (req.method === "GET") return json({ ok: true, api: "supabase-v1" });
  let out;
  try {
    const body = await req.json();
    out = { result: await api.call(String(body.fn), body.args, req.headers.get("origin") || "") };
  } catch (e) { out = { error: String((e && (e as Error).message) || e) }; }
  return json(out);
});
