import { Shell } from "@/components/shell";
import { requireSurface } from "@/lib/session";

export default async function Layout({ children }: { children: React.ReactNode }) {
  const session = await requireSurface("advise");
  return <Shell session={session} surface="advise">{children}</Shell>;
}
