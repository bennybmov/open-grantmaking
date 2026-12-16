// Passes the request path to server components, so the shell can mark the current section in its navigation.
// When SITE_PASSWORD is set, every page except /gate needs the shared password first.
import { NextResponse, type NextRequest } from "next/server";
import { GATE_COOKIE, gateToken } from "./lib/site-gate";

export async function proxy(req: NextRequest) {
  const password = process.env.SITE_PASSWORD;
  const path = req.nextUrl.pathname;
  if (password && path !== "/gate" && req.cookies.get(GATE_COOKIE)?.value !== (await gateToken(password))) {
    const url = req.nextUrl.clone();
    url.pathname = "/gate";
    url.search = path === "/" ? "" : `?next=${encodeURIComponent(path + req.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }
  const headers = new Headers(req.headers);
  headers.set("x-path", path);
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!_next|design-system|favicon).*)"] };
