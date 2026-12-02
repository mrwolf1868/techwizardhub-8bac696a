import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { isLocked, readSettings, saveSecretSetting, SECRET_SETTING_KEYS } from "../_shared/keyVault.ts";
import { loadMullahcConfig, testMullahcKeys } from "../_shared/mullahcPayout.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" } });
const key = z.string().trim().max(400).optional();
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("status") }),
  z.object({ action: z.literal("save_mullahc"), publicKey: key, secretKey: key, env: z.enum(["sandbox", "live"]) }),
  z.object({ action: z.literal("save_mpesa"), consumerKey: key, consumerSecret: key, passkey: key }),
]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const auth = req.headers.get("Authorization");
    if (!auth?.startsWith("Bearer ")) return json({ error: "Please sign in" }, 401);
    const url = Deno.env.get("SUPABASE_URL") ?? "";
    const caller = createClient(url, Deno.env.get("SUPABASE_ANON_KEY") ?? "", { global: { headers: { Authorization: auth } } });
    const { data: { user } } = await caller.auth.getUser();
    if (!user) return json({ error: "Please sign in" }, 401);
    const { data: verified } = await caller.rpc("admin_access_verified");
    if (!verified) return json({ error: "Verify your admin password first" }, 403);
    const parsed = Body.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) return json({ error: "Check the keys you entered", fields: parsed.error.flatten().fieldErrors }, 400);
    const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "");
    const body = parsed.data;

    if (body.action === "save_mullahc") {
      if (body.publicKey) await saveSecretSetting(admin, "mullahc_public_key", body.publicKey);
      if (body.secretKey) await saveSecretSetting(admin, "mullahc_secret_key", body.secretKey);
      await admin.from("admin_settings").upsert({ key: "mullahc_env", value: body.env });
    }
    if (body.action === "save_mpesa") {
      if (body.consumerKey) await saveSecretSetting(admin, "mpesa_consumer_key", body.consumerKey);
      if (body.consumerSecret) await saveSecretSetting(admin, "mpesa_consumer_secret", body.consumerSecret);
      if (body.passkey) await saveSecretSetting(admin, "mpesa_passkey", body.passkey);
    }

    // Reading also locks any key still saved in plain text.
    const values = await readSettings(admin, [...SECRET_SETTING_KEYS, "mullahc_env"]);
    const { data: rows } = await admin.from("admin_settings").select("key,value").in("key", SECRET_SETTING_KEYS);
    const allLocked = (rows ?? []).every((r: { value: unknown }) => isLocked(String(r.value ?? "")));
    const has = (k: string) => !!values[k];
    let mullahcCheck: string | null = null;
    if (body.action === "save_mullahc") {
      const cfg = await loadMullahcConfig(admin);
      if (cfg) {
        const t = await testMullahcKeys(cfg);
        mullahcCheck = t.keysValid ? "accepted" : t.otherEnvValid ? "other_mode" : t.swapped ? "swapped" : "rejected";
      }
    }
    return json({
      success: true,
      locked: allLocked,
      mullahc: { publicKey: has("mullahc_public_key"), secretKey: has("mullahc_secret_key"), env: values.mullahc_env === "sandbox" ? "sandbox" : "live", check: mullahcCheck },
      mpesa: { consumerKey: has("mpesa_consumer_key"), consumerSecret: has("mpesa_consumer_secret"), passkey: has("mpesa_passkey") },
    });
  } catch (e) {
    console.error("admin-payment-keys error", e instanceof Error ? e.message : "unknown");
    return json({ error: "Could not update payment keys" }, 500);
  }
});
