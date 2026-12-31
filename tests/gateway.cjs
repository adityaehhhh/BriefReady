if (
  process.env.TEST_SUPABASE !== "1" ||
  process.env.APP_ORIGIN !== "http://127.0.0.1:3421"
)
  throw Error("Local fixtures only");
process.env.RAZORPAY_KEY_ID = "rzp_test_fixture";
process.env.RAZORPAY_KEY_SECRET = "checkout-fixture";
process.env.RAZORPAY_WEBHOOK_SECRET = "hook-fixture";
const original = global.fetch;
global.fetch = async function (input, options) {
  const url = typeof input === "string" ? input : input.url || String(input);
  if (!url.startsWith("https://api.razorpay.com/"))
    return original(input, options);
  const req = new Request(input, options);
  const data = await req.json();
  if (url.endsWith("/orders"))
    return Response.json({
      ...data,
      id: "order_" + data.receipt,
      status: "created",
    });
  if (url.endsWith("/refund"))
    return Response.json({
      ...data,
      id: "rfnd_Test",
      payment_id: url.split("/").at(-2),
    });
  return new Response(null, { status: 400 });
};
