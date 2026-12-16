// Signs out: clears the session (and the local act-as cookies) and returns to sign in.
import { NextResponse, type NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  const res = NextResponse.redirect(new URL("/signin", req.url));
  for (const name of ["session", "user"]) res.cookies.delete(name);
  return res;
}
