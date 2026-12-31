// Opt-in check against the existing deployment. Never create an order or refund.
const { createHmac } = require("node:crypto");
async function check() {
  const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: key,
    RAZORPAY_WEBHOOK_SECRET: secret, VERCEL_ENV } = process.env;
  if (VERCEL_ENV !== "production" || !/^rzp_test_[a-z0-9]+$/i.test(id) ||
      !key || !secret || key === secret) throw Error("Invalid test configuration");
  const options = () => ({ redirect: "error", signal: AbortSignal.timeout(15000) });
  const orders = await fetch("https://api.razorpay.com/v1/orders?count=1", {
    ...options(), headers: { Authorization: "Basic " + Buffer.from(id + ":" + key).toString("base64") }
  });
  if (!orders.ok || !Array.isArray((await orders.json()).items))
    throw Error("Test authentication failed " + orders.status);
  const body = JSON.stringify({event: "briefready.check", payload: {}});
  const signature = createHmac("sha256", secret).update(body).digest("hex");
  const response = await fetch("https://briefready-phase1-adityaehhhh.vercel.app/api/razorpay", {
    ...options(), method: "POST", body,
    headers: {"Content-Type": "application/json", "x-razorpay-signature": signature}
  });
  if (response.status !== 204) throw Error("Webhook check failed " + response.status);
  console.log("Razorpay test authentication and signed webhook passed");
}
if (process.env.BRIEFREADY_CHECK_TEST_PAYMENTS === "1") {
  check().catch(error => { console.error(error.message); process.exitCode = 1; });
}
