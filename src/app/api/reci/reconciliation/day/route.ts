/**
 * POST { day, done?, note? }: mark a reconciliation day complete (or undo
 * it) and set the day's note. Tan and Hayder (and admins) only.
 */
import { NextResponse } from "next/server";
import { getSession, canEditSalesRecon } from "@/lib/auth";
import { saveDay } from "@/lib/reci/reconciliation";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await getSession();
  if (!canEditSalesRecon(session.username)) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Bad request." }, { status: 400 }); }
  try {
    await saveDay(body as Parameters<typeof saveDay>[0], session.username);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Couldn't save.";
    const known = /^(Use|Keep|That|You|Pick)/.test(msg);
    if (!known) console.error("[reconciliation] save day failed", e);
    return NextResponse.json({ error: known ? msg : "Couldn't save." }, { status: known ? 400 : 500 });
  }
}
