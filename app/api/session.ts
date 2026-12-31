import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
const {
  SUPABASE_URL: url,
  SUPABASE_PUBLISHABLE_KEY: key,
  APP_ORIGIN: origin,
} = process.env;
export async function client(pending?: Array<() => void>) {
  const jar = await cookies();
  return createServerClient(url!, key!, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        for (const { name, value, options } of values) {
          const write = () => jar.set(name, value, {
            ...options,
            path: "/",
            sameSite: "lax",
            httpOnly: true,
            secure: origin!.startsWith("https:"),
          });
          // Auth JS writes PKCE cookies before /otp has accepted the email.
          // A rejected resend must not invalidate a link already in the inbox.
          if (pending && name.endsWith("-code-verifier")) pending.push(write);
          else write();
        }
      },
    },
  });
}
