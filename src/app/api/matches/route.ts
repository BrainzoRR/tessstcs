import { NextRequest, NextResponse } from "next/server";
import { db, archiveDisabled } from "@/lib/db";
import { rowToEntry, entryToRow, saveRecord } from "@/lib/db-sync";
import { isValidHistoryId, validateHistoryEntry } from "@/lib/historyValidation.js";

export const dynamic = "force-dynamic";

// Leave room for the JSON envelope below Vercel's buffered response limit.
const PAGE_BYTES = 4_000_000;
const PAGE_ROWS = 8;

export async function GET(req: NextRequest) {
  if (archiveDisabled) return NextResponse.json({ error: "Local preview" }, { status: 403 });
  try {
    // Keyset pagination also works if the previous last row was deleted.
    // Keep the unpaged response for existing clients and exports.
    if (req.nextUrl.searchParams.get("paged") === "1") {
      const after = req.nextUrl.searchParams.get("after");
      if (after !== null && !isValidHistoryId(after)) {
        return NextResponse.json({ error: "Invalid cursor" }, { status: 400 });
      }
      const rows = await db.matchRecord.findMany({
        where: after ? { id: { gt: after } } : {},
        orderBy: { id: "asc" },
        take: PAGE_ROWS + 1,
      });
      const entries: ReturnType<typeof rowToEntry>[] = [];
      let bytes = 0;
      for (const row of rows.slice(0, PAGE_ROWS)) {
        const entry = rowToEntry(row);
        bytes += Buffer.byteLength(JSON.stringify(entry));
        if (bytes > PAGE_BYTES && entries.length) break;
        entries.push(entry);
      }
      const nextCursor = rows.length > entries.length ? entries[entries.length - 1].id : null;
      return NextResponse.json({ entries, count: entries.length, nextCursor });
    }
    const rows = await db.matchRecord.findMany({
      orderBy: { finishedAt: "desc" },
    });
    const entries = rows.map(rowToEntry);
    return NextResponse.json({ entries, count: entries.length });
  } catch (err) {
    console.error("[api/matches GET]", err);
    return NextResponse.json({ error: "DB error" }, { status: 500 });
  }
}

/** POST /api/matches — save a single entry (upsert by id). */
export async function POST(req: NextRequest) {
  if (archiveDisabled) return NextResponse.json({ error: "Local preview" }, { status: 403 });
  let body;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const entry = body && typeof body === "object" && Object.prototype.hasOwnProperty.call(body, "entry")
    ? body.entry
    : body;
  const error = validateHistoryEntry(entry);
  if (error) {
    return NextResponse.json({ error }, { status: 400 });
  }
  try {
    const row = entryToRow(entry);
    const dataJsonSize = Buffer.byteLength(row.dataJson);
    console.log(`[api/matches POST] id=${row.id} | dataJson=${dataJsonSize} bytes (${(dataJsonSize/1024).toFixed(1)} KB) | maps=${row.mapsLabel}`);
    if (dataJsonSize > 4_000_000) {
      console.error(`[api/matches POST] dataJson too large (${dataJsonSize} bytes) — would exceed Vercel 4.5MB limit`);
    }
    const saved = await saveRecord(db.matchRecord, row);
    if (!saved) return NextResponse.json({error:"Series already recorded with different data"},{status:409});
    return NextResponse.json({ ok: true, id: saved.id, size: dataJsonSize });
  } catch (err) {
    console.error("[api/matches POST]", err);
    return NextResponse.json({ error: "Save failed" }, { status: 500 });
  }
}

/** DELETE /api/matches?ids=a,b,c — only explicit, nonempty ids may be deleted. */
export async function DELETE(req: NextRequest) {
  if (archiveDisabled) return NextResponse.json({ error: "Local preview" }, { status: 403 });
  try {
    const idsParam = req.nextUrl.searchParams.get("ids");
    const ids = idsParam?.split(",") ?? [];
    if (ids.length === 0 || ids.some((id) => !isValidHistoryId(id))) {
      return NextResponse.json({ error: "Explicit nonempty ids are required" }, { status: 400 });
    }
    const result = await db.matchRecord.deleteMany({ where: { id: { in: [...new Set(ids)] } } });
    return NextResponse.json({ deleted: result.count });
  } catch (err) {
    console.error("[api/matches DELETE]", err);
    return NextResponse.json({ error: "Delete failed" }, { status: 500 });
  }
}
