// An optional shared password in front of a demo instance. Set SITE_PASSWORD to turn it on; unset, the instance is open.
// The cookie holds a hash of the password, so changing the password signs everyone out.
export const GATE_COOKIE = "site";

export async function gateToken(password: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("open-grantmaking-gate:" + password));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
