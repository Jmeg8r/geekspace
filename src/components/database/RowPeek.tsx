import { Suspense, useEffect, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { LayoutTemplate, Trash2 } from "lucide-react";
import { api } from "../../../convex/_generated/api";
import type { Id } from "../../../convex/_generated/dataModel";
import type { PropertyDef } from "../../../convex/lib/types";
import type { RowDoc } from "../../lib/viewLogic";
import { useUI } from "../../state/ui";
import { tzOffsetMin } from "../../lib/utils";
import { ShareMenu } from "../common/ShareMenu";
import { trackTitleSaves } from "../../lib/titleSaves";

const TITLE_PAUSE_MS = 350;
import { Modal } from "../common/Modal";
import { PROP_ICONS } from "../common/bits";
import { PropertyValueCell } from "./cells";
import { LazyEditor } from "../../lib/lazyEditor";
import { ViewLoading } from "../common/ViewLoading";

// WHAT: Notion-style "open row as page" — properties panel + full block editor.
export function RowPeek() {
  const openRowId = useUI((s) => s.openRowId);
  const openRow = useUI((s) => s.openRow);
  if (!openRowId) return null;
  return (
    <RowPeekInner key={openRowId} rowId={openRowId as Id<"rows">} onClose={() => openRow(null)} />
  );
}

function RowPeekInner({ rowId, onClose }: { rowId: Id<"rows">; onClose: () => void }) {
  const data = useQuery(api.rows.get, { rowId });
  const setContent = useMutation(api.rows.setContent);
  const removeRow = useMutation(api.rows.remove);
  // The title being typed, which Share uses: it is saved a moment later.
  const shownTitle = useRef<{ rowId: Id<"rows">; title: string } | null>(null);

  if (data === undefined) {
    return (
      <Modal onClose={onClose}>
        <div className="p-10 text-center text-ink-3">Loading…</div>
      </Modal>
    );
  }
  if (data === null) {
    onClose();
    return null;
  }

  const { row, database, relationTitles } = data;
  const props = database.properties as PropertyDef[];

  return (
    <Modal onClose={onClose} width="min(760px, 94vw)" top="7vh">
      <div className="overflow-y-auto px-10 pb-16 pt-9">
        <div className="flex items-start justify-between gap-3">
          <TitleInput row={row as RowDoc} onTitle={(title) => (shownTitle.current = { rowId, title })} />
          <ShareMenu source={{ kind: "row", id: row._id }} key={row._id} title={() => (shownTitle.current?.rowId === rowId ? shownTitle.current.title : row.title)} />
          <SaveAsTemplateButton row={row as RowDoc} />
          <button
            title="Delete row"
            onClick={() => {
              if (confirm(`Delete "${row.title || "Untitled"}"?`)) {
                onClose();
                void removeRow({ rowId, tzOffsetMin: tzOffsetMin() });
              }
            }}
            className="mt-1.5 rounded-md p-1.5 text-ink-3 hover:bg-hov hover:text-[var(--pal-red)]"
          >
            <Trash2 size={15} />
          </button>
        </div>

        <div className="mt-3 space-y-0.5 border-b border-border pb-3">
          {props
            .filter((p) => p.type !== "title")
            .map((def) => {
              const Icon = PROP_ICONS[def.type];
              return (
                <div key={def.id} className="flex items-start">
                  <div className="flex w-40 shrink-0 items-center gap-1.5 px-2 py-2 text-[13px] text-ink-2">
                    <Icon size={14} className="text-ink-3" />
                    <span className="truncate">{def.name}</span>
                  </div>
                  <div className="min-w-0 flex-1 rounded-md hover:bg-[color-mix(in_srgb,var(--hover)_50%,transparent)]">
                    <PropertyValueCell
                      def={def}
                      row={row as RowDoc}
                      relationTitles={relationTitles}
                      variant="peek"
                    />
                  </div>
                </div>
              );
            })}
        </div>

        <div className="pt-4">
          <Suspense fallback={<ViewLoading />}>
            <LazyEditor
              key={row._id}
              documentId={row._id}
              content={row.content}
              onSave={(json) => setContent({ rowId, content: json })}
            />
          </Suspense>
        </div>
      </div>
    </Modal>
  );
}

function SaveAsTemplateButton({ row }: { row: RowDoc }) {
  const allDbs = useQuery(api.databases.listAll) ?? [];
  const saveFromProject = useMutation(api.templates.saveFromProject);
  const isProject = allDbs.some(
    (d) =>
      d.isTaskSource &&
      (d.properties as PropertyDef[]).some(
        (p) =>
          p.type === "relation" &&
          p.relation?.databaseId === row.databaseId &&
          p.relation?.syncedPropId
      )
  );
  if (!isProject) return null;
  return (
    <button
      title="Save this project (and its tasks) as a reusable template"
      onClick={async () => {
        const name = prompt("Template name", row.title || "My template");
        if (!name) return;
        await saveFromProject({
          projectRowId: row._id,
          name,
          tzOffsetMin: tzOffsetMin(),
        });
        alert(`Template "${name}" saved — find it under “From template”.`);
      }}
      className="mt-1.5 rounded-md p-1.5 text-ink-3 hover:bg-hov hover:text-accent"
    >
      <LayoutTemplate size={15} />
    </button>
  );
}

function TitleInput({ row, onTitle }: { row: RowDoc; onTitle: (title: string) => void }) {
  const update = useMutation(api.rows.updateProperty);
  const [title, setTitle] = useState(row.title);
  const rowRef = useRef(row._id);
  useEffect(() => {
    if (rowRef.current !== row._id) {
      rowRef.current = row._id;
      setTitle(row.title);
    }
  }, [row._id, row.title]);

  // Made in an effect, not at render: React's development double-mount would otherwise detach it.
  const saver = useRef<ReturnType<typeof trackTitleSaves> | null>(null);
  useEffect(() => {
    const rowId = row._id;
    const s = trackTitleSaves(rowId, async (value) => void (await update({ rowId, propId: "title", value, tzOffsetMin: tzOffsetMin() })), TITLE_PAUSE_MS);
    saver.current = s;
    return () => s.detach();
  }, [row._id, update]);

  return (
    <input
      value={title}
      autoFocus={!row.title}
      placeholder="Untitled"
      onChange={(e) => {
        setTitle(e.target.value);
        onTitle(e.target.value);
        saver.current?.set(e.target.value);
      }}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      className="w-full bg-transparent text-[26px] font-extrabold tracking-tight outline-none placeholder:text-ink-3"
    />
  );
}
