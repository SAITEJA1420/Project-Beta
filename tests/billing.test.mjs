import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { billing } from "../supabase/functions/_shared/billing.js";
const env = { RAZORPAY_WEBHOOK_SECRET: "local-test-signing-key" };
function webhook(event, signature) {
  const body = JSON.stringify(event);
  return new Request("http://localhost/billing?action=webhook", {
    method: "POST",
    body,
    headers: {
      "x-razorpay-signature":
        signature ??
        createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET)
          .update(body)
          .digest("hex"),
    },
  });
}
const event = {
  event: "payment_link.paid",
  payload: {
    payment_link: {
      entity: {
        id: "plink_unit",
        reference_id: "order",
        amount: 89900,
        amount_paid: 89900,
        currency: "INR",
        status: "paid",
      },
    },
  },
};
test("unsigned or altered notifications cannot fulfill an order", async () =>
  assert.equal(
    (await billing(webhook(event, "invalid"), env, {})).status,
    401,
  ));
test("partial settlement is rejected before database access", async () => {
  const partial = structuredClone(event);
  partial.payload.payment_link.entity.amount_paid = 100;
  assert.equal((await billing(webhook(partial), env, {})).status, 400);
});
test("signed paid event submits its exact total and provider ID to the database", async () => {
  let called;
  const client = {
    rpc: (name, args) => {
      called = { name, args };
      return { error: null };
    },
  };
  assert.equal((await billing(webhook(event), env, client)).status, 200);
  assert.deepEqual(called, {
    name: "fulfill_checkout",
    args: {
      order_ref: "order",
      link_id: "plink_unit",
      total_paise: 89900,
      currency_code: "INR",
    },
  });
});
test("checkout requires a user session", async () =>
  assert.equal(
    (
      await billing(
        new Request("http://localhost/?action=checkout", { method: "POST" }),
        {},
        {},
      )
    ).status,
    401,
  ));
