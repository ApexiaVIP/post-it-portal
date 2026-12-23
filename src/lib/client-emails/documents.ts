/** The PDFs that go with emails 1, 2 and 3, as James Evans sent them (23 Dec 2026, the corrected set). To replace one, swap the file and keep its name. */
import { readFile } from "node:fs/promises";
import path from "node:path";
import { documentsFor } from "./templates";
import type { Kind } from "./lists";

/** Throws if a file is missing: better no email than one that promises a document it doesn't carry. */
export async function attachmentsFor(kind: Kind): Promise<{ filename: string; content: Buffer }[]> {
  return Promise.all(documentsFor(kind).map(async (title) => {
    const filename = `${title}.pdf`;
    return { filename, content: await readFile(path.join(process.cwd(), "assets", "client-emails", filename)) };
  }));
}
