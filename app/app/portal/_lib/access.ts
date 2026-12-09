// What each outside person may see. Access comes only from the User's access roles and their scopes.
import { notFound } from "next/navigation";
import { type FunderKey, row } from "@/lib/db";
import type { User } from "@/lib/session";

// Grants a portal user holds a grantee scope on.
export function granteeIds(user: User): string[] {
  return user.scopes.filter((s) => s.access_role === "grantee" && s.engagement_id).map((s) => s.engagement_id!);
}

// Grants an advisor holds an advisor scope on.
export function advisorIds(user: User): string[] {
  return user.scopes.filter((s) => s.access_role === "advisor" && s.engagement_id).map((s) => s.engagement_id!);
}

// Load one grant by its code, or show not found when it is outside the person's scope.
export async function scopedGrant(funder: FunderKey, ids: string[], code: string) {
  const g = await row(funder, `select * from engagement_summary where grant_code = $1 and id = any($2::uuid[])`, [code, ids]);
  if (!g) notFound();
  return g;
}

// A review the reviewer may open: assigned to their contact, inside any application program or grant they are scoped to.
// A reviewer role with no scope at all covers every review assigned to them.
export async function scopedReview(funder: FunderKey, user: User, id: string) {
  const scopes = user.scopes.filter((s) => s.access_role === "reviewer");
  const programs = scopes.map((s) => s.application_program_id).filter(Boolean);
  const grants = scopes.map((s) => s.engagement_id).filter(Boolean);
  const open = scopes.some((s) => !s.application_program_id && !s.engagement_id && !s.strategic_area_id);
  const r = await row(funder,
    `select v.*, e.grant_code, e.application_program_id from reviews v join engagements e on e.id = v.engagement_id
     where v.id = $1 and v.reviewer_id = $2 and v.type = 'expert_review'
       and ($3 or e.application_program_id = any($4::uuid[]) or e.id = any($5::uuid[]))`,
    [id, user.contactId, open, programs, grants]);
  if (!r) notFound();
  return r;
}

export function reviewerScopeSql() {
  return `($3 or e.application_program_id = any($4::uuid[]) or e.id = any($5::uuid[]))`;
}

export function reviewerScopeParams(user: User) {
  const scopes = user.scopes.filter((s) => s.access_role === "reviewer");
  return [scopes.some((s) => !s.application_program_id && !s.engagement_id && !s.strategic_area_id),
          scopes.map((s) => s.application_program_id).filter(Boolean), scopes.map((s) => s.engagement_id).filter(Boolean)];
}

// Turn a database refusal into a short sentence for the page.
export function plainError(e: unknown) {
  const m = e instanceof Error ? e.message : String(e);
  return m.replace(/^error:\s*/i, "").split("\n")[0].slice(0, 300);
}
