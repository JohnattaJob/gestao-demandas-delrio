import { createClient } from "npm:@supabase/supabase-js@2";
import { handle } from "./handler.ts";

const site = new URL(Deno.env.get("PORTAL_URL") ?? "https://portaltrademkt.com.br").origin;
Deno.serve((req) => {
  const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  return handle(req, client, site);
});
