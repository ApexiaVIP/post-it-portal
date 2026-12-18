"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams, useRouter, usePathname } from "next/navigation";
import {
  DndContext, DragEndEvent, DragOverlay, DragStartEvent,
  PointerSensor, useSensor, useSensors,
} from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  DEAL_STATUSES, STATUS_LABELS, type DealStatus,
  type Adviser, type Deal,
  CANCELLATION_REASONS, CANCELLATION_REASON_LABELS, CANCELLATION_REASON_SHORT,
  type CancellationReason,
  IN_PROCESSING_STAGES, IN_PROCESSING_STAGE_LABELS,
  NYS_CHECK_STATUSES, NYS_CHECK_STATUS_LABELS,
  FINAL_CHECK_STATUSES,
} from "@/lib/reci/schema";
import { FinalCheckPanel, whoName, whenText } from "@/components/final-check-panel";
import { PrintButton, PrintHeader } from "@/components/print";
import { NewDealModal, EditDealModal } from "@/components/deal-modal";
import { WelcomeEmailPanel } from "@/components/welcome-email-panel";
import { SellerBoard, type SellerBoardData } from "@/components/seller-board";
import { RecordingDrop } from "@/components/recording-drop";

type Tracker = { week: number; paid: number; on_risk_nyp: number; in_processing: number; nys: number; cxl: number; total: number }[];

type CancellationWeek = {
  week: number; npw: number; postponed: number; declined: number; other: number; total: number; commission: number;
};
type CancellationDeal = {
  id: number; client: string; week: number; commission: number;
  reason: CancellationReason | null; notes: string | null;
  cancelled_at: string | null; cancelled_by: string | null; provider: string | null;
};
type Cancellations = { weeks: CancellationWeek[]; deals: CancellationDeal[] };

type RecordingCounts = { deal_id: number; to_listen: number; transcribed: number; saved: number };

// Board columns (Poz, 28 Oct 2026): Call recordings sits in front of Not
// Yet Submitted for sales the agents create from a recording. Clawback is
// hidden unless asked for; nobody moves deals into it any more.
type Column = DealStatus | "call_recordings";
const COLUMN_LABELS: Record<Column, string> = { ...STATUS_LABELS, call_recordings: "Call recordings" };
const columnOf = (d: Deal): Column =>
  d.status === "not_yet_submitted" && d.in_call_recordings ? "call_recordings" : d.status;
type BundleResp = {
  view: "admin"; adviser: Adviser; deals: Deal[]; tracker: Tracker; cancellations: Cancellations; year: number;
  recordings: RecordingCounts[];
};

function gbp(n: number | string | null | undefined) {
  const v = Number(n || 0);
  return v.toLocaleString("en-GB", { style: "currency", currency: "GBP", minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function AdviserKanbanPage() {
  const { slug } = useParams<{ slug: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const [data, setData] = useState<BundleResp | null>(null);
  // Sales agents get their own simplified view (Poz, 15 Oct 2026).
  const [sellerData, setSellerData] = useState<SellerBoardData | null>(null);
  const [fromRecording, setFromRecording] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [activeDealId, setActiveDealId] = useState<number | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [cancelling, setCancelling] = useState<{ deal: Deal } | null>(null);
  // Welcome email prompt (Poz 28 Sep 2026): opens when a deal lands in
  // On Risk NYP without having had its welcome email.
  const [welcomeFor, setWelcomeFor] = useState<number | null>(null);
  // Edit modal opened via ?openDeal=<id> in the URL (drill-through from the
  // Analytics Deals table).
  const [editFromUrl, setEditFromUrl] = useState<Deal | null>(null);
  // Live search across all kanban columns. Matches multiple text fields.
  const [search, setSearch] = useState("");
  const [showClawback, setShowClawback] = useState(false);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/reci/${slug}?year=${year}`, { cache: "no-store" });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const j = (await r.json()) as BundleResp | SellerBoardData;
      if (j.view === "seller") setSellerData(j); else setData(j);
    } catch (e) { setErr(e instanceof Error ? e.message : "load failed"); }
  }, [slug, year]);

  useEffect(() => { load(); }, [load]);

  // If the URL carries ?year=<n>, sync the picker to it. This is set by the
  // Analytics drill-through so the page lands on the same year as the
  // analytics filter.
  useEffect(() => {
    const y = searchParams?.get("year");
    if (!y) return;
    const yNum = Number(y);
    if (Number.isFinite(yNum) && yNum !== year) setYear(yNum);
  }, [searchParams, year]);

  // When data finishes loading (or the URL changes), open the deal requested
  // by ?openDeal=<id>. If the deal isn't in scope for the current year, clear
  // the param.
  useEffect(() => {
    if (!data) return;
    const idStr = searchParams?.get("openDeal");
    if (!idStr) { setEditFromUrl(null); return; }
    const id = Number(idStr);
    if (!Number.isFinite(id)) return;
    const found = data.deals.find((x) => x.id === id);
    if (found) {
      setEditFromUrl(found);
    } else {
      // Not in this year's loaded set — clear the param to avoid a stale URL.
      router.replace(pathname);
    }
  }, [data, searchParams, router, pathname]);

  const recordingsByDeal = useMemo(
    () => new Map((data?.recordings ?? []).map((r) => [r.deal_id, r])),
    [data?.recordings],
  );

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const dealsByStatus = useMemo(() => {
    const out: Record<Column, Deal[]> = {
      call_recordings: [], not_yet_submitted: [], in_processing: [], on_risk_nyp: [], paid: [], cancelled: [], clawback: [],
    };
    if (!data) return out;
    const q = search.trim().toLowerCase();
    const matches = (d: Deal): boolean => {
      if (!q) return true;
      const fields: (string | null | undefined)[] = [
        d.client, d.postcode, d.provider, d.notes, d.cancellation_notes,
        d.miscellaneous, d.confirmed_date, d.acc_ref, d.gl_sp, d.gl_txt,
        d.policy_number, d.client_email, d.client_email_2,
      ];
      return fields.some((f) => f && String(f).toLowerCase().includes(q));
    };
    for (const d of data.deals) if (matches(d)) out[columnOf(d)].push(d);
    for (const s of Object.keys(out) as Column[]) {
      out[s].sort((a, b) => a.week - b.week || a.position - b.position || a.id - b.id);
    }
    return out;
  }, [data, search]);

  const searchTotals = useMemo(() => {
    const total = data?.deals.length ?? 0;
    const shown = Object.values(dealsByStatus).reduce((acc, arr) => acc + arr.length, 0);
    return { total, shown };
  }, [data, dealsByStatus]);

  async function moveStatus(dealId: number, newStatus: DealStatus, extra?: { reason?: CancellationReason; notes?: string }) {
    // optimistic update
    setData((d) => d && ({ ...d, deals: d.deals.map(x => x.id === dealId ? { ...x, status: newStatus, in_call_recordings: false } : x) }));
    const r = await fetch(`/api/reci/deals/${dealId}/status`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: newStatus, ...(extra ?? {}) }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      alert(`Move failed: ${j.error || `HTTP ${r.status}`}`);
      load();
      return;
    }
    load(); // refresh tracker + cancellations
    const moved = data?.deals.find((x) => x.id === dealId);
    if (newStatus === "on_risk_nyp" && moved && !moved.welcome_sent_at) setWelcomeFor(dealId);
  }

  async function moveLane(dealId: number, on: boolean) {
    setData((d) => d && ({ ...d, deals: d.deals.map(x => x.id === dealId ? { ...x, in_call_recordings: on } : x) }));
    const r = await fetch(`/api/reci/deals/${dealId}/lane`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ call_recordings: on }),
    });
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      alert(`Move failed: ${j.error || `HTTP ${r.status}`}`);
    }
    load();
  }

  function onDragStart(e: DragStartEvent) {
    setActiveDealId(Number(e.active.id));
  }
  function onDragEnd(e: DragEndEvent) {
    setActiveDealId(null);
    const dealId = Number(e.active.id);
    const overId = e.over?.id;
    if (!overId) return;
    let target: Column | null = null;
    if (typeof overId === "string" && overId.startsWith("col:")) {
      target = overId.slice(4) as Column;
    } else {
      const targetDeal = data?.deals.find(d => d.id === Number(overId));
      if (targetDeal) target = columnOf(targetDeal);
    }
    if (!target) return;
    const currentDeal = data?.deals.find(d => d.id === dealId);
    if (!currentDeal || columnOf(currentDeal) === target) return;
    // Call recordings and Not Yet Submitted are the same status: only the column changes.
    if (target === "call_recordings") {
      if (currentDeal.status !== "not_yet_submitted") {
        alert("Only Not Yet Submitted sales can go back to Call recordings.");
        return;
      }
      moveLane(dealId, true);
      return;
    }
    if (target === "not_yet_submitted" && currentDeal.status === "not_yet_submitted") {
      moveLane(dealId, false);
      return;
    }
    const newStatus: DealStatus = target;
    // Intercept move-to-cancelled — open the reason modal first.
    if (newStatus === "cancelled") {
      setCancelling({ deal: currentDeal });
      return;
    }
    moveStatus(dealId, newStatus);
  }

  const activeDeal = activeDealId ? data?.deals.find(d => d.id === activeDealId) : null;

  if (err) return <main className="p-8 text-red-600">{err}</main>;
  if (sellerData) return <SellerBoard slug={slug} data={sellerData} onReload={load} />;
  if (!data) return <main className="p-8 text-slate-500">Loading…</main>;

  return (
    <main className="max-w-[1800px] mx-auto p-4 md:p-6 space-y-6">
      <PrintHeader
        title={`${data.adviser.name} — RECI`}
        subtitle={`Year ${year}`}
        meta={[
          { label: "Adviser", value: data.adviser.name },
          { label: "Year",    value: String(year) },
        ]}
      />
      <header className="no-print flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <Link href="/reci" className="hover:underline">RECI</Link>
            <span>/</span>
            <span>{data.adviser.name}</span>
          </div>
          <h1 className="text-2xl font-semibold">{data.adviser.name} — RECI {year}</h1>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search client, postcode, provider, notes…"
              className="w-72 border border-slate-300 rounded px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
            {search.trim() && (
              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {searchTotals.shown} of {searchTotals.total}
              </span>
            )}
          </div>
          <label className="text-sm flex items-center gap-2">
            <span className="text-slate-600">Year:</span>
            <select value={year} onChange={(e) => setYear(Number(e.target.value))}
                    className="border border-slate-300 rounded px-2 py-1">
              {[2024, 2025, 2026, 2027].map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </label>
          <button onClick={() => setShowNew(true)}
                  className="bg-slate-900 text-white rounded px-3 py-2 text-sm font-medium hover:bg-slate-800">
            + New deal
          </button>
          <button onClick={() => setFromRecording(true)}
                  title="Create a sale from the seller's 3CX call recording"
                  className="rounded border border-teal-400 bg-teal-50 px-3 py-2 text-sm font-medium text-teal-900 hover:bg-teal-100">
            + Deal from recording
          </button>
          <Link href="/reci/recordings" className="text-sm font-medium text-teal-800 hover:text-teal-950">Listening pool →</Link>
          <PrintButton />
          <Link href="/reci/analytics" className="text-sm text-blue-600 hover:text-blue-800">Analytics →</Link>
          <Link href="/" className="text-sm text-slate-500 hover:text-slate-700 underline">POST IT Admin</Link>
        </div>
      </header>

      <div className="no-print">
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
          <div className={`grid ${showClawback ? "grid-cols-7 min-w-[1680px]" : "grid-cols-6 min-w-[1440px]"} gap-3`}>
            {(["call_recordings", ...DEAL_STATUSES] as Column[])
              .filter((s) => s !== "clawback" || showClawback)
              .map((s) => (
                <StatusColumn key={s} status={s} deals={dealsByStatus[s]} recordings={recordingsByDeal} onEdit={load} />
              ))}
          </div>
          <DragOverlay>
            {activeDeal ? <DealCard deal={activeDeal} dragging onEdit={() => {}} /> : null}
          </DragOverlay>
        </DndContext>
      </div>

      <div className="no-print -mt-3 text-right">
        <button type="button" onClick={() => setShowClawback((v) => !v)} className="text-xs text-slate-500 hover:text-slate-800 underline">
          {showClawback ? "Hide Clawback column" : `Show Clawback column (${dealsByStatus.clawback.length})`}
        </button>
      </div>

      <BusinessTracker tracker={data.tracker} />

      <CancellationsBlock cancellations={data.cancellations} year={year} />

      {showNew && <NewDealModal slug={slug} year={year} onClose={() => { setShowNew(false); load(); }} />}

      {fromRecording && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 md:items-center">
          <div className="w-full max-w-lg rounded-lg bg-white shadow-xl">
            <header className="flex items-center justify-between border-b px-4 py-3">
              <h2 className="font-semibold">New deal from a call recording</h2>
              <button type="button" onClick={() => setFromRecording(false)} className="text-slate-400 hover:text-slate-700">✕</button>
            </header>
            <div className="p-4">
              <RecordingDrop slug={slug} label="Drag the sale's call recording here"
                onDone={() => { setFromRecording(false); load(); }} />
            </div>
          </div>
        </div>
      )}

      {cancelling && (
        <CancellationModal
          deal={cancelling.deal}
          onClose={() => setCancelling(null)}
          onConfirm={async (reason, notes) => {
            await moveStatus(cancelling.deal.id, "cancelled", { reason, notes });
            setCancelling(null);
          }}
        />
      )}

      {welcomeFor !== null && (
        <WelcomeEmailPanel dealId={welcomeFor} onClose={() => { setWelcomeFor(null); load(); }} />
      )}

      {editFromUrl && (
        <EditDealModal
          deal={editFromUrl}
          onClose={() => {
            setEditFromUrl(null);
            // Clean the URL so a refresh doesn't reopen the modal.
            router.replace(pathname);
            load();
          }}
        />
      )}
    </main>
  );
}

function StatusColumn({ status, deals, recordings, onEdit }: {
  status: Column; deals: Deal[]; recordings: Map<number, RecordingCounts>; onEdit: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${status}` });
  const total = deals.reduce((s, d) => s + Number(d.commission || 0), 0);
  const colorMap: Record<Column, string> = {
    call_recordings: "bg-teal-50 border-teal-300",
    not_yet_submitted: "bg-slate-100 border-slate-300",
    in_processing: "bg-amber-50 border-amber-300",
    on_risk_nyp: "bg-sky-50 border-sky-300",
    paid: "bg-emerald-50 border-emerald-400",
    cancelled: "bg-rose-50 border-rose-300",
    clawback: "bg-orange-100 border-orange-500",
  };
  return (
    <div ref={setNodeRef} className={`rounded-lg border ${colorMap[status]} ${isOver ? "ring-2 ring-slate-400" : ""} min-h-[400px]`}>
      <div className="px-3 py-2 border-b border-slate-200 flex items-center justify-between">
        <div className="font-medium text-sm">{COLUMN_LABELS[status]}</div>
        <div className="text-xs text-slate-600 tabular-nums">{deals.length} · {gbp(total)}</div>
      </div>
      <div className="p-2 space-y-2">
        <SortableContext items={deals.map(d => d.id)} strategy={verticalListSortingStrategy}>
          {deals.map(d => <DealCard key={d.id} deal={d} rec={recordings.get(d.id)} onEdit={onEdit} />)}
        </SortableContext>
        {deals.length === 0 && <p className="text-xs text-slate-400 text-center py-4">Drop here</p>}
      </div>
    </div>
  );
}

function DealCard({ deal, rec, onEdit, dragging }: { deal: Deal; rec?: RecordingCounts; onEdit: () => void; dragging?: boolean }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: deal.id });
  const [editing, setEditing] = useState(false);
  const [welcoming, setWelcoming] = useState(false);
  const [finalChecking, setFinalChecking] = useState(false);
  const style = { transform: CSS.Transform.toString(transform), transition, opacity: isDragging || dragging ? 0.5 : 1 };
  return (
    <>
      <div ref={setNodeRef} style={style} {...attributes} {...listeners}
           className="bg-white rounded border border-slate-200 p-2 shadow-sm hover:shadow cursor-grab">
        <div className="flex items-center justify-between">
          <div className="font-medium text-sm">{deal.client}</div>
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setEditing(true); }}
            onPointerDown={(e) => e.stopPropagation()}
            aria-label={`Edit ${deal.client}`}
            title="Edit deal"
            className="ml-2 rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-900 hover:text-white focus:outline-none focus:ring-2 focus:ring-slate-400 active:bg-slate-700"
          >
            Edit
          </button>
        </div>
        <div className="text-xs text-slate-500 mt-1">{deal.postcode || "—"} · {deal.provider || "—"}</div>
        <div className="text-xs mt-1 flex justify-between tabular-nums">
          <span className="text-slate-600">Week {deal.week}</span>
          <span className="font-medium">{gbp(deal.commission)}</span>
        </div>
        {rec && rec.to_listen > 0 && (
          <div className="mt-1 text-xs font-medium text-teal-800" title="Open the deal, or the listening pool, to listen">
            {rec.to_listen === 1 ? "Recording to listen to" : `${rec.to_listen} recordings to listen to`}
          </div>
        )}
        {rec && rec.to_listen === 0 && (
          <div className="mt-1 text-xs text-slate-500">
            {rec.saved} recording{rec.saved === 1 ? "" : "s"}{rec.transcribed ? `, ${rec.transcribed} transcribed` : ""}
          </div>
        )}
        {deal.status === "cancelled" && deal.cancellation_reason && (
          <div className="text-xs italic text-rose-600 mt-1 truncate" title={deal.cancellation_notes || ""}>
            {CANCELLATION_REASON_SHORT[deal.cancellation_reason]}
            {deal.cancellation_notes ? ` — ${deal.cancellation_notes}` : ""}
          </div>
        )}
        {deal.status === "on_risk_nyp" && (
          deal.welcome_sent_at ? (
            <div className="mt-1 text-xs text-emerald-700" title={deal.welcome_sent_to ?? ""}>✓ Welcome email sent</div>
          ) : (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setWelcoming(true); }}
              onPointerDown={(e) => e.stopPropagation()}
              className="mt-1 rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-xs text-indigo-800 hover:bg-indigo-100"
            >
              ✉ Welcome email
            </button>
          )
        )}
        {/* Final Sales Check (Poz, 18 Dec 2026): her last sign-off once the application is in. */}
        {FINAL_CHECK_STATUSES.includes(deal.status) && (
          deal.final_check_at ? (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setFinalChecking(true); }}
              onPointerDown={(e) => e.stopPropagation()}
              title={`Final sales check completed by ${whoName(deal.final_check_by)} on ${whenText(deal.final_check_at)}`}
              className="mt-1 block text-left text-xs text-emerald-700 hover:underline"
            >
              ✓ Final check: {whoName(deal.final_check_by)}, {whenText(deal.final_check_at)}
            </button>
          ) : (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setFinalChecking(true); }}
              onPointerDown={(e) => e.stopPropagation()}
              className="mt-1 block rounded border border-slate-300 bg-slate-50 px-1.5 py-0.5 text-xs text-slate-700 hover:bg-slate-100"
            >
              ☐ Final sales check
            </button>
          )
        )}
        {deal.status === "in_processing" && (
          <InProcessingStageSelect
            deal={deal}
            onChanged={onEdit}
          />
        )}
        {deal.status === "not_yet_submitted" && (
          <NysCheckSelect
            deal={deal}
            onChanged={onEdit}
          />
        )}
        {deal.status === "not_yet_submitted" && deal.nys_check_status === "checked" && deal.nys_check_notes && (
          <div className="mt-1 truncate text-xs italic text-amber-700" title={deal.nys_check_notes}>
            Check: {deal.nys_check_notes}
          </div>
        )}
      </div>
      {editing && <EditDealModal deal={deal} onClose={() => { setEditing(false); onEdit(); }} />}
      {welcoming && <WelcomeEmailPanel dealId={deal.id} onClose={() => { setWelcoming(false); onEdit(); }} />}
      {finalChecking && (
        <FinalCheckPanel deal={deal} onClose={(changed) => { setFinalChecking(false); if (changed) onEdit(); }} />
      )}
    </>
  );
}

function NysCheckSelect({ deal, onChanged }: { deal: Deal; onChanged: () => void }) {
  const [saving, setSaving] = useState(false);
  const value = deal.nys_check_status ?? "";

  async function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    // If marking as checked for the first time, ask Pauline for a note so the
    // email to the seller is meaningful.
    let notes: string | null | undefined = undefined;
    if (next === "checked" && deal.nys_check_status !== "checked") {
      const promptInput = window.prompt(
        "What needs addressing on this deal? (Sent to the seller by email.)",
        deal.nys_check_notes ?? "",
      );
      if (promptInput === null) return; // cancelled
      notes = promptInput.trim() || null;
    }
    setSaving(true);
    try {
      const body: Record<string, unknown> = { nys_check_status: next || null };
      if (notes !== undefined) body.nys_check_notes = notes;
      const r = await fetch(`/api/reci/deals/${deal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (r.ok) onChanged();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="mt-1 flex items-center gap-1 text-xs"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="text-slate-500">Check:</span>
      <select
        value={value}
        onChange={onChange}
        disabled={saving}
        className={`flex-1 min-w-0 border rounded px-1 py-0.5 ${value ? "border-amber-500 bg-amber-50 text-amber-900" : ""}`}
      >
        <option value="">— OK —</option>
        {NYS_CHECK_STATUSES.map((s) => (
          <option key={s} value={s}>{NYS_CHECK_STATUS_LABELS[s]}</option>
        ))}
      </select>
      {saving && <span className="text-slate-400">…</span>}
    </div>
  );
}

function InProcessingStageSelect({ deal, onChanged }: { deal: Deal; onChanged: () => void }) {
  const [saving, setSaving] = useState(false);
  const value = deal.in_processing_stage ?? "";

  async function onChange(e: React.ChangeEvent<HTMLSelectElement>) {
    const next = e.target.value;
    setSaving(true);
    try {
      const r = await fetch(`/api/reci/deals/${deal.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ in_processing_stage: next || null }),
      });
      if (r.ok) onChanged();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="mt-1 flex items-center gap-1 text-xs"
      // Stop drag-and-drop from intercepting clicks on the select.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <span className="text-slate-500">Stage:</span>
      <select
        value={value}
        onChange={onChange}
        disabled={saving}
        className="flex-1 min-w-0 border rounded px-1 py-0.5"
      >
        <option value="">—</option>
        {IN_PROCESSING_STAGES.map((s) => (
          <option key={s} value={s}>{IN_PROCESSING_STAGE_LABELS[s]}</option>
        ))}
      </select>
      {saving && <span className="text-slate-400">…</span>}
    </div>
  );
}

function BusinessTracker({ tracker }: { tracker: Tracker }) {
  const totals = tracker.reduce((acc, r) => ({
    paid: acc.paid + r.paid, on_risk_nyp: acc.on_risk_nyp + r.on_risk_nyp,
    in_processing: acc.in_processing + r.in_processing, nys: acc.nys + r.nys,
    cxl: acc.cxl + r.cxl, total: acc.total + r.total,
  }), { paid: 0, on_risk_nyp: 0, in_processing: 0, nys: 0, cxl: 0, total: 0 });
  const pct = (n: number, d: number) => d > 0 ? `${Math.round(n/d*100)}%` : "–";
  return (
    <section className="bg-white shadow rounded-lg overflow-x-auto">
      <h2 className="text-lg font-medium p-4 border-b">Business Tracker</h2>
      <table className="w-full text-sm">
        <thead className="bg-slate-100">
          <tr>
            <th className="text-left px-3 py-2">Week</th>
            <th className="text-right px-3 py-2">Paid</th>
            <th className="text-right px-3 py-2 text-slate-500">%</th>
            <th className="text-right px-3 py-2">On Risk NYP</th>
            <th className="text-right px-3 py-2 text-slate-500">%</th>
            <th className="text-right px-3 py-2">In Processing</th>
            <th className="text-right px-3 py-2 text-slate-500">%</th>
            <th className="text-right px-3 py-2">Not Yet Submitted</th>
            <th className="text-right px-3 py-2 text-slate-500">%</th>
            <th className="text-right px-3 py-2">Cancelled</th>
            <th className="text-right px-3 py-2 text-slate-500">%</th>
            <th className="text-right px-3 py-2">Total</th>
          </tr>
        </thead>
        <tbody>
          {tracker.map((r) => (
            <tr key={r.week} className="border-t border-slate-100">
              <td className="px-3 py-2">Week {r.week}</td>
              <td className="text-right px-3 py-2 tabular-nums">{gbp(r.paid)}</td>
              <td className="text-right px-3 py-2 text-slate-500">{pct(r.paid, r.total)}</td>
              <td className="text-right px-3 py-2 tabular-nums">{gbp(r.on_risk_nyp)}</td>
              <td className="text-right px-3 py-2 text-slate-500">{pct(r.on_risk_nyp, r.total)}</td>
              <td className="text-right px-3 py-2 tabular-nums">{gbp(r.in_processing)}</td>
              <td className="text-right px-3 py-2 text-slate-500">{pct(r.in_processing, r.total)}</td>
              <td className="text-right px-3 py-2 tabular-nums">{gbp(r.nys)}</td>
              <td className="text-right px-3 py-2 text-slate-500">{pct(r.nys, r.total)}</td>
              <td className="text-right px-3 py-2 tabular-nums">{gbp(r.cxl)}</td>
              <td className="text-right px-3 py-2 text-slate-500">{pct(r.cxl, r.total)}</td>
              <td className="text-right px-3 py-2 tabular-nums font-medium">{gbp(r.total)}</td>
            </tr>
          ))}
          <tr className="bg-slate-100 font-semibold border-t border-slate-200">
            <td className="px-3 py-2">TOTAL</td>
            <td className="text-right px-3 py-2 tabular-nums">{gbp(totals.paid)}</td>
            <td className="text-right px-3 py-2 text-slate-500">{pct(totals.paid, totals.total)}</td>
            <td className="text-right px-3 py-2 tabular-nums">{gbp(totals.on_risk_nyp)}</td>
            <td className="text-right px-3 py-2 text-slate-500">{pct(totals.on_risk_nyp, totals.total)}</td>
            <td className="text-right px-3 py-2 tabular-nums">{gbp(totals.in_processing)}</td>
            <td className="text-right px-3 py-2 text-slate-500">{pct(totals.in_processing, totals.total)}</td>
            <td className="text-right px-3 py-2 tabular-nums">{gbp(totals.nys)}</td>
            <td className="text-right px-3 py-2 text-slate-500">{pct(totals.nys, totals.total)}</td>
            <td className="text-right px-3 py-2 tabular-nums">{gbp(totals.cxl)}</td>
            <td className="text-right px-3 py-2 text-slate-500">{pct(totals.cxl, totals.total)}</td>
            <td className="text-right px-3 py-2 tabular-nums">{gbp(totals.total)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

function CancellationsBlock({ cancellations, year }: { cancellations: Cancellations; year: number }) {
  const totals = cancellations.weeks.reduce(
    (acc, r) => ({
      npw: acc.npw + r.npw, postponed: acc.postponed + r.postponed,
      declined: acc.declined + r.declined, other: acc.other + r.other,
      total: acc.total + r.total, commission: acc.commission + r.commission,
    }),
    { npw: 0, postponed: 0, declined: 0, other: 0, total: 0, commission: 0 },
  );
  return (
    <section className="bg-white shadow rounded-lg overflow-x-auto">
      <h2 className="text-lg font-medium p-4 border-b">Cancellations</h2>
      {cancellations.weeks.length === 0 ? (
        <p className="px-4 py-6 text-sm text-slate-500">No cancellations on file for {year}.</p>
      ) : (
        <>
          <table className="w-full text-sm">
            <thead className="bg-slate-100">
              <tr>
                <th className="text-left px-3 py-2">Week</th>
                <th className="text-right px-3 py-2">NPW</th>
                <th className="text-right px-3 py-2">Postponed</th>
                <th className="text-right px-3 py-2">Declined</th>
                <th className="text-right px-3 py-2">Other</th>
                <th className="text-right px-3 py-2">Total</th>
                <th className="text-right px-3 py-2">Commission £</th>
              </tr>
            </thead>
            <tbody>
              {cancellations.weeks.map((r) => (
                <tr key={r.week} className="border-t border-slate-100">
                  <td className="px-3 py-2">Week {r.week}</td>
                  <td className="text-right px-3 py-2 tabular-nums">{r.npw}</td>
                  <td className="text-right px-3 py-2 tabular-nums">{r.postponed}</td>
                  <td className="text-right px-3 py-2 tabular-nums">{r.declined}</td>
                  <td className="text-right px-3 py-2 tabular-nums">{r.other}</td>
                  <td className="text-right px-3 py-2 tabular-nums font-medium">{r.total}</td>
                  <td className="text-right px-3 py-2 tabular-nums">{gbp(r.commission)}</td>
                </tr>
              ))}
              <tr className="bg-slate-100 font-semibold border-t border-slate-200">
                <td className="px-3 py-2">TOTAL</td>
                <td className="text-right px-3 py-2 tabular-nums">{totals.npw}</td>
                <td className="text-right px-3 py-2 tabular-nums">{totals.postponed}</td>
                <td className="text-right px-3 py-2 tabular-nums">{totals.declined}</td>
                <td className="text-right px-3 py-2 tabular-nums">{totals.other}</td>
                <td className="text-right px-3 py-2 tabular-nums">{totals.total}</td>
                <td className="text-right px-3 py-2 tabular-nums">{gbp(totals.commission)}</td>
              </tr>
            </tbody>
          </table>
          <details className="px-4 py-3 border-t">
            <summary className="cursor-pointer text-sm font-medium text-slate-700">Show all cancelled deals ({cancellations.deals.length})</summary>
            <table className="w-full text-sm mt-3">
              <thead className="bg-slate-50">
                <tr>
                  <th className="text-left px-3 py-2">Client</th>
                  <th className="text-left px-3 py-2">Week</th>
                  <th className="text-left px-3 py-2">Provider</th>
                  <th className="text-left px-3 py-2">Reason</th>
                  <th className="text-left px-3 py-2">Notes</th>
                  <th className="text-left px-3 py-2">When</th>
                  <th className="text-right px-3 py-2">£</th>
                </tr>
              </thead>
              <tbody>
                {cancellations.deals.map((d) => (
                  <tr key={d.id} className="border-t border-slate-100">
                    <td className="px-3 py-2">{d.client}</td>
                    <td className="px-3 py-2">Week {d.week}</td>
                    <td className="px-3 py-2">{d.provider || "—"}</td>
                    <td className="px-3 py-2">{d.reason ? CANCELLATION_REASON_SHORT[d.reason] : "—"}</td>
                    <td className="px-3 py-2 max-w-[28ch] truncate" title={d.notes || ""}>{d.notes || "—"}</td>
                    <td className="px-3 py-2 text-slate-500">{d.cancelled_at ? new Date(d.cancelled_at).toLocaleDateString("en-GB") : "—"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{gbp(d.commission)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </section>
  );
}

function CancellationModal({ deal, onConfirm, onClose }: {
  deal: Deal;
  onConfirm: (reason: CancellationReason, notes: string) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<CancellationReason | "">("");
  const [notes, setNotes]   = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!reason) { setErr("Choose a reason"); return; }
    setSaving(true); setErr(null);
    try { await onConfirm(reason as CancellationReason, notes); }
    catch (e2) { setErr(e2 instanceof Error ? e2.message : "save failed"); }
    finally { setSaving(false); }
  }

  return (
    <div className="fixed inset-0 bg-black/30 flex items-start md:items-center justify-center z-50 p-4 overflow-y-auto">
      <form onSubmit={submit} className="bg-white rounded-lg shadow-xl w-full max-w-md">
        <header className="px-4 py-3 border-b flex items-center justify-between">
          <h2 className="font-semibold">Cancel deal — {deal.client}</h2>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700">✕</button>
        </header>
        <div className="p-4 space-y-3 text-sm">
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Reason *</span>
            <select required value={reason}
                    onChange={(e) => setReason(e.target.value as CancellationReason)}
                    className="w-full border rounded px-2 py-1">
              <option value="">— Choose —</option>
              {CANCELLATION_REASONS.map(r => (
                <option key={r} value={r}>{CANCELLATION_REASON_LABELS[r]}</option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-slate-600 mb-1">Notes</span>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3}
                      placeholder="Anything the adviser needs to know to win this back"
                      className="w-full border rounded px-2 py-1" />
          </label>
          <p className="text-xs text-slate-500">
            An email will be sent to the adviser (and CC&apos;d to Pauline / management)
            asking them to call the client back.
          </p>
          {err && <p className="text-sm text-red-600">{err}</p>}
        </div>
        <footer className="px-4 py-3 border-t flex items-center justify-end gap-2">
          <button type="button" onClick={onClose} className="text-sm px-3 py-2 text-slate-600 hover:text-slate-900">
            Cancel
          </button>
          <button type="submit" disabled={saving}
                  className="bg-rose-600 text-white rounded px-4 py-2 text-sm font-medium hover:bg-rose-700 disabled:opacity-50">
            {saving ? "Cancelling…" : "Confirm cancellation"}
          </button>
        </footer>
      </form>
    </div>
  );
}


