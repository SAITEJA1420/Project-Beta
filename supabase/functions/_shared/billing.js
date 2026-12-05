const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
const encoder = new TextEncoder();
export async function validSignature(body, signature, secret) {
  if (!/^[a-f0-9]{64}$/i.test(signature || "") || !secret) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["verify"],
  );
  return crypto.subtle.verify(
    "HMAC",
    key,
    Uint8Array.from(signature.match(/../g), (x) => parseInt(x, 16)),
    encoder.encode(body),
  );
}
export async function billing(req, env, client, request = fetch) {
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  const action = new URL(req.url).searchParams.get("action");
  try {
    if (action === "webhook") {
      if (!env.RAZORPAY_WEBHOOK_SECRET)
        return json({ error: "Billing is not configured." }, 503);
      const raw = await req.text();
      if (
        !(await validSignature(
          raw,
          req.headers.get("x-razorpay-signature"),
          env.RAZORPAY_WEBHOOK_SECRET,
        ))
      )
        return json({ error: "Invalid signature." }, 401);
      const event = JSON.parse(raw);
      if (event.event !== "payment_link.paid") return json({ received: true });
      const link = event.payload?.payment_link?.entity;
      if (
        !link ||
        link.status !== "paid" ||
        link.amount !== link.amount_paid ||
        link.currency !== "INR"
      )
        return json({ error: "Invalid settlement." }, 400);
      const { error } = await client.rpc("fulfill_checkout", {
        order_ref: link.reference_id,
        link_id: link.id,
        total_paise: link.amount_paid,
        currency_code: link.currency,
      });
      if (error) throw error;
      return json({ received: true });
    }
    if (action !== "checkout") return json({ error: "Unknown action." }, 404);
    const jwt = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
    if (!jwt) return json({ error: "Sign in to continue." }, 401);
    const { data: auth, error: authError } = await client.auth.getUser(jwt);
    if (authError || !auth.user)
      return json({ error: "Your session has expired." }, 401);
    if (
      !env.RAZORPAY_KEY_ID ||
      !env.RAZORPAY_KEY_SECRET ||
      !env.RAZORPAY_WEBHOOK_SECRET ||
      !env.SITE_URL
    )
      return json({ error: "Checkout has not opened yet." }, 503);
    const { product } = await req.json();
    if (
      !["placement", "communication", "video", "pair", "all"].includes(product)
    )
      return json({ error: "Choose a listed course or bundle." }, 400);
    const { data: order, error } = await client.rpc("reserve_checkout", {
      buyer: auth.user.id,
      sku_name: product,
    });
    if (error) {
      if (error.code === "22023") return json({ error: error.message }, 409);
      throw error;
    }
    if (order.payment_url)
      return json({ url: order.payment_url, amount: order.amount_paise });
    const authHeader =
      "Basic " + btoa(env.RAZORPAY_KEY_ID + ":" + env.RAZORPAY_KEY_SECRET);
    const endpoint = "https://api.razorpay.com/v1/payment_links";
    const body = {
      amount: order.amount_paise,
      currency: "INR",
      accept_partial: false,
      reference_id: order.id,
      description: "Project Beta — " + product,
      expire_by: Math.floor(Date.parse(order.expires_at) / 1000),
      callback_url: new URL("/profile?payment=returned", env.SITE_URL).href,
      callback_method: "get",
      notify: { sms: false, email: false },
    };
    const response = await request(endpoint, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    let link = response.ok ? await response.json() : null;
    if (!link) {
      /* Recover a link already created on a concurrent request or an interrupted response. */
      const found = await request(
        endpoint + "?reference_id=" + encodeURIComponent(order.id),
        { headers: { Authorization: authHeader } },
      );
      if (found.ok)
        link = (await found.json()).payment_links?.find(
          (l) => l.reference_id === order.id,
        );
    }
    if (
      !link?.short_url ||
      link.reference_id !== order.id ||
      link.amount !== order.amount_paise ||
      link.currency !== "INR"
    )
      return json(
        {
          error: "The payment provider could not open checkout. Please retry.",
        },
        502,
      );
    const saved = await client
      .from("checkout_orders")
      .update({ provider_link: link.id, payment_url: link.short_url })
      .eq("id", order.id);
    if (saved.error) throw saved.error;
    return json({ url: link.short_url, amount: order.amount_paise });
  } catch (error) {
    console.error("billing request failed", {
      action,
      code: error?.code || error?.name || "unknown",
    });
    return json(
      { error: "Billing is temporarily unavailable. Please retry." },
      503,
    );
  }
}
