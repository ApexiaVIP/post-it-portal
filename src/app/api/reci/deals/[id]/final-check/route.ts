/**
 * Final Sales Check (Poz, 18 Dec 2026), admins only.
 *
 *   POST   { points: [...] }  tick it: every point in FINAL_CHECK_POINTS
 *                             must be confirmed, and the application must
 *                             be in (In Processing, On Risk NYP or Paid)
 *   DELETE                   undo it
 *
 * Who and when go on the deal; both actions go to deal_history.
 */
import { NextResponse } from "next/server";
import { getSession, isDashboardUser } from "@/lib/auth";
import { getDealById, setFinalCheck } from "@/lib/reci/db";
import { FINAL_CHECK_POINTS, FINAL_CHECK_STATUSES, STATUS_LABELS } from "@/lib/reci/schema";

export const dynamic = "force-dynamic";
export const preferredRegion = "lhr1";

async function load(idRaw: string) {
  const session = await getSession();
  if (!isDashboardUser(session.username)) return { error: NextResponse.json({ error: "forbidden" }, { status: 403 }) };
  const id = Number(idRaw);
  if (!Number.isInteger(id) || id <= 0) return { error: NextResponse.json({ error: "bad id" }, { status: 400 }) };
  const deal = await getDealById(id);
  if (!deal) return { error: NextResponse.json({ error: "not found" }, { status: 404 }) };
  return { id, deal, username: session.username as string };
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  const got = await load(params.id);
  if ("error" in got) return got.error;
  const { id, deal, username } = got;
  if (!FINAL_CHECK_STATUSES.includes(deal.status)) {
    return NextResponse.json(
      { error: `The final sales check is for submitted applications. This sale is ${STATUS_LABELS[deal.status]}.` },
      { status: 409 },
    );
  }
  if (deal.final_check_at) return NextResponse.json({ ok: true, deal });
  const body = (await req.json().catch(() => null)) as { points?: unknown } | null;
  const given = new Set(Array.isArray(body?.points) ? body!.points.map(String) : []);
  const missing = FINAL_CHECK_POINTS.filter((p) => !given.has(p.key));
  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Every point needs ticking first. Still to tick: ${missing.map((p) => p.label).join("; ")}.` },
      { status: 400 },
    );
  }
  const updated = await setFinalCheck(id, true, username);
  return NextResponse.json({ ok: true, deal: updated });
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  const got = await load(params.id);
  if ("error" in got) return got.error;
  const { id, deal, username } = got;
  if (!deal.final_check_at) return NextResponse.json({ ok: true, deal });
  const updated = await setFinalCheck(id, false, username);
  return NextResponse.json({ ok: true, deal: updated });
}
