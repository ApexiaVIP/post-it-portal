/**
 * GET /api/advice-check/sales?adviser_id=  (4 Dec 2026)
 * For the New check page: the seller's board, whether this login can add
 * recordings to it, and their sales not yet submitted that recordings can
 * still go on. A seller always gets their own; a reviewer names the seller.
 */
import { NextResponse } from "next/server";
import { sql } from "@vercel/postgres";
import { requireAdviceCheck } from "@/lib/advice/db";
import { boardAccess } from "@/lib/reci/recordings";
import { ukStatus } from "@/lib/qa/uk";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";

export async function GET(req: Request) {
  const u = await requireAdviceCheck();
  if (u instanceof NextResponse) return u;
  const asked = Number(new URL(req.url).searchParams.get("adviser_id"));
  const adviserId = u.reviewer && asked > 0 ? asked : u.adviserId;
  if (!adviserId) return NextResponse.json({ slug: null, can_upload: false, sales: [] });

  const a = (await sql<{ slug: string }>`SELECT slug FROM advisers WHERE id = ${adviserId} AND active`).rows[0];
  if (!a) return NextResponse.json({ slug: null, can_upload: false, sales: [] });
  const access = await boardAccess(a.slug);
  const canUpload = !(access instanceof NextResponse) && ukStatus().ready;

  const r = await sql<{ id: number; client: string; booked_date: string | null; held: number; sent: number }>`
    SELECT d.id, d.client, d.booked_date::text AS booked_date,
           COUNT(r.id) FILTER (WHERE r.status = 'held' AND r.qa_call_id IS NULL)::int AS held,
           COUNT(r.id) FILTER (WHERE r.status = 'held' AND r.qa_call_id IS NOT NULL)::int AS sent
      FROM deals d LEFT JOIN deal_recordings r ON r.deal_id = d.id
     WHERE d.adviser_id = ${adviserId} AND d.status = 'not_yet_submitted' AND d.in_call_recordings
       AND d.created_at > now() - interval '60 days'
     GROUP BY d.id
     ORDER BY d.created_at DESC
     LIMIT 30`;
  return NextResponse.json({ slug: a.slug, can_upload: canUpload, sales: canUpload ? r.rows : [] });
}
