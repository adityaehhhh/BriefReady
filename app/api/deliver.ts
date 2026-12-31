import nodemailer from "nodemailer";
const { APP_ORIGIN: origin, SUPABASE_URL: url } = process.env;
export async function deliver(to: string, subject: string, text: string) {
  if (
    origin?.startsWith("http://127.0.0.1:") &&
    url === "http://127.0.0.1:54321"
  ) {
    const r = await fetch("http://127.0.0.1:54324/api/v1/send", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        From: { Email: "test@briefready.example" },
        To: [{ Email: to }],
        Subject: subject,
        Text: text,
      }),
    });
    if (!r.ok) throw Error("mail");
  } else {
    if (!process.env.SMTP_URL || !process.env.MAIL_FROM) throw Error("mail");
    await nodemailer
      .createTransport(process.env.SMTP_URL)
      .sendMail({ from: process.env.MAIL_FROM, to, subject, text });
  }
}
