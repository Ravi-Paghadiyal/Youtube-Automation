'use client';

import * as React from 'react';
import { Check, FolderInput, RefreshCw, Sparkles } from 'lucide-react';
import { useAppState } from '@/components/app-state';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';

interface KitRenderClientItem {
  name: string;
  title: string;
  hookLine: string;
  sizeBytes: number;
  mtimeMs: number;
  importStatus: 'new' | 'updated';
  hasScript: boolean;
  suggestedCopy: {
    ytTitle: string;
    ytDescription: string;
    ytTags: string[];
    ytSyntheticMedia?: boolean;
    igCaption: string;
    igHashtags: string[];
  };
}

export function ImportKitDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { settings, refreshState, showNotice } = useAppState();
  const [renders, setRenders] = React.useState<KitRenderClientItem[]>([]);
  const [kitDir, setKitDir] = React.useState<string>('');
  const [selected, setSelected] = React.useState<Record<string, boolean>>({});
  const [loading, setLoading] = React.useState(false);
  const [importing, setImporting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const loadRenders = React.useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/kit/renders', { cache: 'no-store' });
      const data = (await res.json()) as {
        kitDir?: string;
        renders?: KitRenderClientItem[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Failed to scan KIT_DIR');
      }
      const list = data.renders ?? [];
      setKitDir(data.kitDir ?? '');
      setRenders(list);
      const initialSel: Record<string, boolean> = {};
      for (const item of list) {
        initialSel[item.name] = true;
      }
      setSelected(initialSel);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan kit renders');
      setRenders([]);
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!open) return;
    let active = true;
    const run = async () => {
      try {
        const res = await fetch('/api/kit/renders', { cache: 'no-store' });
        const data = (await res.json()) as {
          kitDir?: string;
          renders?: KitRenderClientItem[];
          error?: string;
        };
        if (!active) return;
        if (!res.ok) {
          setError(data.error || 'Failed to scan KIT_DIR');
          setRenders([]);
          return;
        }
        const list = data.renders ?? [];
        setError(null);
        setKitDir(data.kitDir ?? '');
        setRenders(list);
        const initialSel: Record<string, boolean> = {};
        for (const item of list) {
          initialSel[item.name] = true;
        }
        setSelected(initialSel);
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to scan kit renders');
        setRenders([]);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [open]);

  const selectedNames = renders
    .filter((r) => selected[r.name])
    .map((r) => r.name);

  const toggleAll = (checked: boolean) => {
    const next: Record<string, boolean> = {};
    for (const r of renders) {
      next[r.name] = checked;
    }
    setSelected(next);
  };

  const handleImport = async () => {
    if (selectedNames.length === 0) return;
    setImporting(true);
    setError(null);
    try {
      const res = await fetch('/api/kit/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ names: selectedNames }),
      });
      const data = (await res.json()) as {
        imported?: Array<{
          name: string;
          status: string;
          autopilot?: { mode: string; scheduledTargets: number; draftTargets: number; notes: string[] };
        }>;
        errors?: Array<{ name: string; error: string }>;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'Kit import failed');
      }

      await refreshState();
      const importedList = data.imported ?? [];
      const errList = data.errors ?? [];
      const scheduledCount = importedList.reduce(
        (sum, item) => sum + (item.autopilot?.scheduledTargets ?? 0),
        0
      );
      const draftCount = importedList.reduce(
        (sum, item) => sum + (item.autopilot?.draftTargets ?? 0),
        0
      );

      let msg = `Imported ${importedList.length} kit render(s) into storage.`;
      if (scheduledCount > 0) {
        msg += ` Autopilot scheduled ${scheduledCount} target(s).`;
      } else if (draftCount > 0) {
        msg += ` Created ${draftCount} draft target(s) for review.`;
      }
      if (errList.length > 0) {
        msg += ` (${errList.length} failed)`;
      }

      showNotice(msg);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kit import failed');
    } finally {
      setImporting(false);
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Import from origin-paper-kit">
      <div className="space-y-4">
        <div className="nb-card-sm bg-[#FFF6E5] p-3 text-xs font-medium space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono font-bold">
              KIT_DIR: {kitDir || settings.kitDir || 'Not configured'}
            </span>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={loading || importing}
              onClick={() => void loadRenders()}
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Rescan
            </Button>
          </div>
          <p className="text-[#111111]/80">
            Reads <code className="font-mono font-bold">rendered/&lt;name&gt;/&lt;name&gt;.mp4</code> and{' '}
            <code className="font-mono font-bold">reels/&lt;name&gt;/script.json</code> into your storage. Kit imports default YouTube AI/synthetic label <strong>ON</strong>.
          </p>
          {settings.autopilotEnabled ? (
            <p className="font-bold text-[#111111]">
              Autopilot:{' '}
              {settings.autopilotApproveFirst
                ? 'Approve first is ON — creates drafts for your review.'
                : `Auto-schedule ON (max ${settings.autopilotMaxPerDay}/day per account).`}
            </p>
          ) : (
            <p className="text-[#111111]/80">
              Autopilot is OFF (imports go to Library for manual posting, or enable Autopilot in Settings).
            </p>
          )}
        </div>

        {error && (
          <div className="nb-card-sm bg-[#FF6B6B]/25 p-3 text-sm font-bold">
            {error}
          </div>
        )}

        {renders.length === 0 && !loading && !error && (
          <div className="nb-card-sm bg-white p-5 text-sm font-medium">
            No new or updated kit renders found. Everything in <code className="font-mono">rendered/</code> is already up to date.
          </div>
        )}

        {renders.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide">
                {renders.length} ready to import ({selectedNames.length} selected)
              </span>
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => toggleAll(true)}
                >
                  Select all
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => toggleAll(false)}
                >
                  Clear
                </Button>
              </div>
            </div>

            <div className="max-h-72 space-y-2.5 overflow-y-auto pr-1">
              {renders.map((item) => {
                const isChecked = Boolean(selected[item.name]);
                const sizeMb = (item.sizeBytes / (1024 * 1024)).toFixed(1);
                return (
                  <label
                    key={item.name}
                    className={`nb-card-sm flex cursor-pointer items-start gap-3 p-3 transition-colors ${
                      isChecked ? 'bg-[#FFD23F]/25' : 'bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={(e) =>
                        setSelected((prev) => ({
                          ...prev,
                          [item.name]: e.target.checked,
                        }))
                      }
                      className="mt-1 h-5 w-5 shrink-0 accent-[#111111]"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-display text-sm font-bold">
                          {item.title}
                        </span>
                        <Badge
                          className={
                            item.importStatus === 'updated'
                              ? 'bg-[#FFD23F]'
                              : 'bg-[#8BE28B]'
                          }
                        >
                          {item.importStatus === 'updated' ? 'Updated' : 'New'}
                        </Badge>
                        <Badge className="bg-white font-mono">{sizeMb} MB</Badge>
                        <Badge className="bg-[#7CC4FF]">
                          <Sparkles className="h-3 w-3" aria-hidden="true" />
                          AI label ON
                        </Badge>
                      </div>
                      <p className="font-mono text-xs font-bold text-[#111111]/75">
                        {item.name} {item.hasScript ? '· script.json attached' : '· no script.json'}
                      </p>
                      <p className="line-clamp-2 text-xs font-medium text-[#111111]/85">
                        YT: {item.suggestedCopy.ytTitle}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={importing}
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={importing || selectedNames.length === 0}
            onClick={() => void handleImport()}
          >
            {importing ? (
              <>
                <RefreshCw className="h-4 w-4 animate-spin" aria-hidden="true" />
                Importing...
              </>
            ) : (
              <>
                <FolderInput className="h-4 w-4" aria-hidden="true" />
                Import {selectedNames.length} selected
                <Check className="h-4 w-4" aria-hidden="true" />
              </>
            )}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
