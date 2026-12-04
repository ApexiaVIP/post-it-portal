/**
 * Uploads call recordings to a seller's board in the browser: each file in
 * chunks, then all of them onto one sale (an existing one, or a new one
 * under the client's surname). Used by the board's drop box and by the
 * advice check's New page (4 Dec 2026). Throws with a message to show.
 */
const CHUNK = 4 * 1024 * 1024 - 1024;

export const AUDIO_EXT = /\.(wav|mp3|m4a|mp4|ogg|opus|flac|webm|amr|wma|aac)$/i;
export const AUDIO_ACCEPT = "audio/*,.wav,.mp3,.m4a,.mp4,.ogg,.opus,.flac,.webm,.amr,.wma,.aac";
export const CALL_TYPE_OPTIONS: [string, string][] = [["fact_find", "FF - Fact Find"], ["advice", "AC - Advice Call"], ["one_call", "Both"]];

export interface PickedRecording { file: File; callType: string }

export function isAudio(f: File): boolean {
  return f.type.startsWith("audio/") || AUDIO_EXT.test(f.name);
}

export async function uploadRecordings(o: {
  slug: string;
  files: PickedRecording[];
  dealId: number | null;
  surname: string;
  onProgress: (text: string) => void;
  /** A recording made on another seller's phone: true to add it here anyway. */
  confirmOtherSeller: (filename: string, seller: string) => boolean;
}): Promise<number> {
  const ids: number[] = [];
  for (const [i, { file, callType }] of o.files.entries()) {
    const label = o.files.length > 1 ? `Recording ${i + 1} of ${o.files.length}: ` : "";
    o.onProgress(`${label}starting…`);
    const r = await fetch(`/api/reci/${o.slug}/recordings`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: file.name, mime_type: file.type, size_bytes: file.size, call_type: callType, deal_id: o.dealId }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
    if (j.other_seller && !o.confirmOtherSeller(file.name, j.other_seller)) {
      throw new Error(`Stopped: that recording belongs to ${j.other_seller}. Open their board and add it there.`);
    }
    const total = Math.ceil(file.size / CHUNK);
    for (let seq = 0; seq < total; seq++) {
      o.onProgress(`${label}${Math.round((seq / total) * 100)}%`);
      const pr = await fetch(`/api/reci/recordings/${j.id}/chunk?seq=${seq}`, {
        method: "PUT", headers: { "Content-Type": "application/octet-stream" },
        body: file.slice(seq * CHUNK, Math.min(file.size, (seq + 1) * CHUNK)),
      });
      if (!pr.ok) {
        const pj = await pr.json().catch(() => ({}));
        throw new Error(pj.error || `Upload failed (HTTP ${pr.status})`);
      }
    }
    ids.push(j.id);
  }
  o.onProgress("Saving…");
  const f = await fetch(`/api/reci/${o.slug}/recordings/finish`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ recording_ids: ids, deal_id: o.dealId, surname: o.surname }),
  });
  const fj = await f.json().catch(() => ({}));
  if (!f.ok) throw new Error(fj.error || `HTTP ${f.status}`);
  return fj.deal_id as number;
}
