import { createClient } from "@supabase/supabase-js";
import { projectUrl } from "../../lib/public-project";
import { billing } from "../../supabase/functions/_shared/billing";
export const config = { api: { bodyParser: false } };
export default async function handler(req, res) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY)
    return res.status(503).json({ error: "Checkout has not opened yet." });
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 262144) return res.status(413).end();
    chunks.push(chunk);
  }
  const request = new Request(new URL(req.url, "http://localhost"), {
    method: req.method,
    headers: req.headers,
    body: req.method === "POST" ? Buffer.concat(chunks) : undefined,
  });
  const client = createClient(
    projectUrl,
    process.env.SUPABASE_SERVICE_ROLE_KEY,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const response = await billing(request, process.env, client);
  response.headers.forEach((value, key) => res.setHeader(key, value));
  res.status(response.status).send(await response.text());
}
