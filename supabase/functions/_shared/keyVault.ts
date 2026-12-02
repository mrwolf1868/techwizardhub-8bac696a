// deno-lint-ignore-file no-explicit-any
// Payment keys are saved locked (AES-GCM). Only server functions holding the vault secret can unlock them.
const PREFIX = "enc:v1:";
export const SECRET_SETTING_KEYS = ["mpesa_consumer_key", "mpesa_consumer_secret", "mpesa_passkey", "mullahc_public_key", "mullahc_secret_key"];

let cached: Promise<CryptoKey | null> | null = null;
function vaultKey(): Promise<CryptoKey | null> {
  if (!cached) cached = (async () => {
    const raw = Deno.env.get("PAYMENT_KEYS_ENCRYPTION_KEY") ?? "";
    if (raw.length < 32) return null;
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
    return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
  })();
  return cached;
}
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export const isLocked = (v: string) => v.startsWith(PREFIX);

export async function lockValue(plain: string): Promise<string> {
  const key = await vaultKey();
  if (!key) throw new Error("Key vault is not set up");
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)));
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv); out.set(ct, iv.length);
  return PREFIX + b64(out);
}

export async function unlockValue(stored: string): Promise<string> {
  if (!isLocked(stored)) return stored;
  const key = await vaultKey();
  if (!key) return "";
  try {
    const data = unb64(stored.slice(PREFIX.length));
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: data.slice(0, 12) }, key, data.slice(12));
    return new TextDecoder().decode(pt);
  } catch { return ""; }
}

let swept = false;
/** Locks every payment key still saved in plain text (runs once per server start). */
export async function lockPlaintextSecrets(admin: any) {
  if (swept || !(await vaultKey())) return;
  swept = true;
  const { data } = await admin.from("admin_settings").select("key,value").in("key", SECRET_SETTING_KEYS);
  for (const row of data ?? []) {
    const v = (typeof row.value === "string" ? row.value : String(row.value ?? "")).trim();
    if (v && !isLocked(v)) {
      try { await admin.from("admin_settings").update({ value: await lockValue(v) }).eq("key", row.key); } catch (_) { swept = false; }
    }
  }
}

/** Reads settings, unlocking secret values. Any secret still saved in plain text is locked in place. */
export async function readSettings(admin: any, keys: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  try { await lockPlaintextSecrets(admin); } catch (_) { /* reads still work */ }
  const { data } = await admin.from("admin_settings").select("key,value").in("key", keys);
  for (const row of data ?? []) {
    const v = (typeof row.value === "string" ? row.value : String(row.value ?? "")).trim();
    if (!v) continue;
    if (SECRET_SETTING_KEYS.includes(row.key)) {
      out[row.key] = await unlockValue(v);
      if (!isLocked(v) && (await vaultKey())) {
        try { await admin.from("admin_settings").update({ value: await lockValue(v) }).eq("key", row.key); } catch (_) { /* retry next read */ }
      }
    } else out[row.key] = v;
  }
  return out;
}

/** Locks and saves one secret setting. */
export async function saveSecretSetting(admin: any, key: string, plain: string) {
  if (!SECRET_SETTING_KEYS.includes(key)) throw new Error("Not a secret setting");
  const { error } = await admin.from("admin_settings").upsert({ key, value: await lockValue(plain.trim()) });
  if (error) throw new Error("Could not save");
}
