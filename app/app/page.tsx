// Sends each person to their first surface; nobody signed in goes to sign in.
import { redirect } from "next/navigation";
import { getSession, SURFACE_HOME, surfacesFor } from "@/lib/session";

export default async function Home() {
  const s = await getSession();
  if (!s.user) redirect("/signin");
  const surfaces = surfacesFor(s.user.roles);
  redirect(surfaces.length ? SURFACE_HOME[surfaces[0]] : "/signin");
}
