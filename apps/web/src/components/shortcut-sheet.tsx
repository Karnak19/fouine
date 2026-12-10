import { useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Kbd } from "@/components/kbd";
import { useHotkey, useRegisteredShortcuts } from "@/lib/hotkeys";

// The `?` sheet: every labelled hotkey currently mounted, grouped. Mount once
// in the shell. It lists what is live on *this* page, so a list's j/k only
// shows where there is a list. Being a dialog, it suspends every other hotkey
// while open (see hotkeysSuspended).

export function ShortcutSheet() {
  const [open, setOpen] = useState(false);
  useHotkey("?", () => setOpen(true), { label: "Keyboard shortcuts", group: "General" });
  const shortcuts = useRegisteredShortcuts();

  const groups = new Map<string, typeof shortcuts>();
  for (const s of shortcuts) groups.set(s.group, [...(groups.get(s.group) ?? []), s]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="gap-0 p-0 sm:max-w-md">
        <div className="border-b border-zinc-800 px-5 py-4">
          <DialogTitle className="text-body font-semibold">Keyboard shortcuts</DialogTitle>
          <DialogDescription className="text-label text-zinc-500">
            Off while you type in a field or a dialog is open.
          </DialogDescription>
        </div>
        <div className="max-h-[60vh] space-y-5 overflow-y-auto px-5 py-4">
          {[...groups].map(([group, items]) => (
            <section key={group} className="space-y-1.5">
              <h3 className="text-meta font-medium uppercase tracking-wide text-zinc-500">{group}</h3>
              <ul className="divide-y divide-zinc-800/60">
                {items.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-4 py-1.5 text-row text-zinc-300">
                    {s.label}
                    <span className="flex shrink-0 items-center gap-1.5">
                      {s.keys.map((k, i) => (
                        <Kbd key={i} keys={k} />
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
