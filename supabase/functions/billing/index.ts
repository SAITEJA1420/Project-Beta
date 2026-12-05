import { createClient } from "npm:@supabase/supabase-js@2.120.0";
import { billing } from "../_shared/billing.js";
const env = Deno.env.toObject();
const client = createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});
Deno.serve(async (req) => {
  const headers = {
    "Access-Control-Allow-Origin": env.SITE_URL
      ? new URL(env.SITE_URL).origin
      : "",
    "Access-Control-Allow-Headers": "authorization, content-type, apikey",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
  if (req.method === "OPTIONS")
    return new Response(null, { status: 204, headers });
  const res = await billing(req, env, client);
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
});
