/**
 * Sales Booked Reconciliation (Poz, 10 Dec 2026).
 *
 * GET  ?day=YYYY-MM-DD              one day's sheet
 * GET  ?year=2026&weeks=50          a week (day sheets + summary)
 * GET  ?year=2026&weeks=1-13,40-53  any set of weeks (summary by week)
 * PUT  { day, adviser_id, booked?, not_coming?, note? }  save a seller's line
 *
 * Tan and Hayder (and admins) can save; Guy can view.
 */
import { NextResponse } from "next/server";
import { getSession, canViewSalesRecon, canEditSalesRecon } from "@/lib/auth";
import { buildReconciliation, saveLine } from "@/lib/reci/reconciliation";
import { isoWeekOf, isValidIsoDate, parseWeeks } from "@/lib/reci/recon-shared";
import { londonDateIso } from "@/lib/schema";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const session = await getSession();
  if (!canViewSalesRecon(session.username)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  const url = new URL(req.url);
  const day = url.searchParams.get("day");
  if (day !== null && !isValidIsoDate(day)) {
    return NextResponse.json({ error: "That isn't a valid day." }, { status: 400 });
  }
  const now = isoWeekOf(londonDateIso());
  const year = Number(url.searchParams.get("year")) || now.year;
  if (year < 2025 || year > 2100) return NextResponse.json({ error: "Pick a year." }, { status: 400 });
  const weeks = day ? [] : parseWeeks(url.searchParams.get("weeks") ?? String(now.week), year);
  if (!day && weeks.length === 0) return NextResponse.json({ error: "Pick at least one week." }, { status: 400 });

  try {
    const result = await buildReconciliation({
      year, weeks, day, canEdit: canEditSalesRecon(session.username),
    });
    return NextResponse.json(result);
  } catch (e) {
    console.error("[reconciliation] build failed", e);
    return NextResponse.json({ error: "Couldn't load the reconciliation." }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  const session = await getSession();
  if (!canEditSalesRecon(session.username)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  try {
    await saveLine(body as Parameters<typeof saveLine>[0], session.username);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Couldn't save.";
    const known = /^(Use|Keep|That|You|Pick)/.test(msg);
    if (!known) console.error("[reconciliation] save line failed", e);
    return NextResponse.json({ error: known ? msg : "Couldn't save." }, { status: known ? 400 : 500 });
  }
}
