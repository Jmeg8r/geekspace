import { useState } from "react";
import { FileDown, FolderOpen, Loader2, Share, Share2 } from "lucide-react";
import { settleDocument } from "../../lib/documentSaves";
import {
  FORMATS,
  exportAvailable,
  revealExport,
  saveExport,
  shareExport,
  type ExportFormat,
  type ExportSource,
  type FormatChoice,
} from "../../lib/exportBridge";
import { MenuItem, MenuLabel, MenuList, MenuSeparator } from "./Menu";
import { Popover } from "./Popover";

// WHAT: the Share button: pick a format, save the file, then open or share it.
// `title` reads the title on screen, which can be newer than the saved one. `settle` is the document
// to save first, when it is not the source itself (a meeting's notes page).

type Saved = { exportId: string; fileName: string; warnings: string[]; canShare: boolean };
type State = { kind: "ready" } | { kind: "working" } | { kind: "saved"; saved: Saved } | { kind: "failed"; message: string };

type ShareMenuProps = { source: ExportSource; title?: () => string; settle?: string; formats?: FormatChoice[] };

export function ShareMenu({ source, title, settle, formats = FORMATS }: ShareMenuProps) {
  const [state, setState] = useState<State>({ kind: "ready" });
  const fail = (message: string) => setState({ kind: "failed", message });

  async function save(format: ExportFormat) {
    setState({ kind: "working" });
    try {
      const problem = await settleDocument(settle ?? (source.kind === "knowledge" ? "" : source.id));
      if (problem) return fail(problem);
      const result = await saveExport({ ...source, format, title: title?.() });
      if (!result.ok) return fail(result.error);
      setState(result.data.status === "saved" ? { kind: "saved", saved: result.data } : { kind: "ready" });
    } catch (error) {
      fail(String(error));
    }
  }

  async function act(call: typeof revealExport, exportId: string) {
    const result = await call(exportId);
    if (!result.ok) fail(result.error);
  }

  if (!exportAvailable()) {
    return (
      <button disabled title="Needs the desktop app" className="rounded-md p-1.5 text-ink-3 opacity-50">
        <Share2 size={16} />
      </button>
    );
  }

  return (
    <Popover
      placement="bottom-end"
      trigger={(props) => (
        <button {...props} title="Share" aria-label="Share" className="rounded-md p-1.5 text-ink-3 hover:bg-hov">
          {state.kind === "working" ? <Loader2 size={16} className="animate-spin" /> : <Share2 size={16} />}
        </button>
      )}
    >
      {() => (
        <MenuList className="w-64">
          {state.kind === "working" && <Note>Making the file…</Note>}
          {state.kind === "failed" && <Note tone="error">{state.message}</Note>}
          {state.kind === "saved" && (
            <>
              <Note>Saved {state.saved.fileName}</Note>
              {state.saved.warnings.map((warning) => (
                <Note key={warning}>{warning}</Note>
              ))}
              <MenuItem icon={FolderOpen} label="Show in folder" onClick={() => void act(revealExport, state.saved.exportId)} />
              {state.saved.canShare && (
                <MenuItem icon={Share} label="Share…" onClick={() => void act(shareExport, state.saved.exportId)} />
              )}
              <MenuSeparator />
            </>
          )}
          <MenuLabel>Export as</MenuLabel>
          {formats.map(({ format, label }) => (
            <MenuItem key={format} icon={FileDown} label={label} onClick={() => state.kind !== "working" && void save(format)} />
          ))}
        </MenuList>
      )}
    </Popover>
  );
}

function Note({ children, tone }: { children: string | string[]; tone?: "error" }) {
  return (
    <p role={tone === "error" ? "alert" : "status"} className={`px-2 py-1 text-[12px] [overflow-wrap:anywhere] ${tone === "error" ? "text-[var(--pal-red)]" : "text-ink-2"}`}>
      {children}
    </p>
  );
}
