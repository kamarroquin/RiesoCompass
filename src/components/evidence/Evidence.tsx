import { useRef, useState, type ReactNode } from "react";
import { useIsMutating, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Ban, CheckCheck, Download, MessageSquareWarning, Paperclip, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { useI18n, type TKey } from "@/lib/i18n";
import { evidenceError, fileSize, preCheck, type EvidenceItem } from "@/lib/evidence";
import { evidenceConfigQuery, evidenceQuery, meQuery } from "@/lib/queries";
import { discardEvidence, downloadEvidence, rescanEvidence, uploadEvidence, type EvidenceKind, type EvidencePurpose } from "@/lib/evidence.functions";

const UPLOAD_KEY = ["evidence-upload"];
/** True while any file is still being sent: the form it supports must wait. */
export const useUploading = () => useIsMutating({ mutationKey: UPLOAD_KEY }) > 0;

type Target = { kind: EvidenceKind; id: string; purpose: EvidencePurpose; step?: string };

/** One file: what it is, who attached it, its state and what this user may do with it. */
function Row({ item, context }: { item: EvidenceItem; context?: ReactNode }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const { data: me } = useQuery(meQuery);
  const [download, discard, rescan] = [useServerFn(downloadEvidence), useServerFn(discardEvidence), useServerFn(rescanEvidence)];
  const [busy, setBusy] = useState(false);
  const f = item.file;
  const refresh = () => qc.invalidateQueries({ queryKey: ["evidence"] });
  async function act(fn: () => Promise<string | null | undefined>, done?: TKey) {
    setBusy(true);
    try {
      const error = await fn();
      if (error) toast.error(evidenceError(error, t)); else if (done) toast.success(t(done));
    } catch {
      toast.error(t("evErrNetwork"));
    }
    setBusy(false);
    await refresh();
  }
  const save = () => act(async () => {
    const r = await download({ data: { id: f.id } });
    if (!r.ok) return ((await r.json().catch(() => ({}))) as { error?: string }).error ?? "evidence: storage";
    const url = URL.createObjectURL(await r.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = f.original_name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return null;
  });
  const voidIt = () => { const why = prompt(t("evVoidReason"))?.trim(); if (why) void act(async () => (await supabase.rpc("evidence_void", { p_id: f.id, p_reason: why.slice(0, 300) })).error?.message, "saved"); };
  const review = (kind: "verificada" | "observada") => {
    const note = kind === "observada" ? prompt(t("evObserveNote"))?.trim() : "";
    if (kind === "observada" && !note) return;
    void act(async () => (await supabase.rpc("evidence_review", { p_id: f.id, p_review: kind, ...(note ? { p_note: note.slice(0, 500) } : {}) })).error?.message, "saved");
  };
  const ready = f.status === "ready";
  const icon = "size-8";
  return (
    <li className="flex items-start justify-between gap-2 py-2 text-sm" data-testid="evidence-row" data-status={f.status}>
      <div className="min-w-0">
        <p className={`break-words ${f.status === "voided" ? "text-muted-foreground line-through" : ""}`}>{f.original_name}</p>
        <p className="text-xs text-muted-foreground">{f.extension.toUpperCase()} · {fileSize(f.size_bytes)} · {f.uploaded_by_name ?? "—"} · {new Date(f.created_at).toLocaleString()}</p>
        {context && <p className="text-xs text-muted-foreground">{context}</p>}
        {f.note && <p className="text-xs">{f.note}</p>}
        <p className="mt-0.5 flex flex-wrap gap-1 text-xs">
          {f.status === "quarantine" && <span className="rounded border border-warning bg-warning/15 px-1.5">{t("evQuarantine")}</span>}
          {ready && f.scan === "omitido" && <span className="rounded border border-dashed px-1.5 text-muted-foreground">{t("evNotScanned")}</span>}
          {f.status === "voided" && <span className="rounded border border-destructive px-1.5">{t("evVoided")}: {f.status_note}</span>}
          {f.review && f.status !== "voided" && <span className={`rounded border px-1.5 ${f.review === "observada" ? "border-warning bg-warning/15" : "border-brand-emerald"}`}>{t(f.review === "observada" ? "evObserved" : "evVerified")} · {f.reviewed_by_name}{f.review_note ? `: ${f.review_note}` : ""}</span>}
        </p>
      </div>
      <span className="flex shrink-0">
        {ready && <Button type="button" size="icon" variant="ghost" className={icon} disabled={busy} title={t("evDownload")} aria-label={`${t("evDownload")} ${f.original_name}`} onClick={() => void save()}><Download /></Button>}
        {f.status === "quarantine" && <Button type="button" size="icon" variant="ghost" className={icon} disabled={busy} title={t("evRescan")} aria-label={`${t("evRescan")} ${f.original_name}`}
          onClick={() => void act(async () => { const r = await rescan({ data: { id: f.id } }); return r.ok ? null : r.error; }, "evAttached")}><RefreshCw /></Button>}
        {item.pending && <Button type="button" size="icon" variant="ghost" className={icon} disabled={busy} title={t("removeWord")} aria-label={`${t("removeWord")} ${f.original_name}`}
          onClick={() => { if (confirm(t("evDiscardConfirm"))) void act(async () => { const r = await discard({ data: { id: f.id } }); return r.ok ? null : (r.error ?? "not allowed"); }); }}><X /></Button>}
        {!item.pending && me?.isStaff && ready && f.uploaded_by !== me.id && <>
          {f.review !== "verificada" && <Button type="button" size="icon" variant="ghost" className={icon} disabled={busy} title={t("evVerify")} aria-label={`${t("evVerify")} ${f.original_name}`} onClick={() => review("verificada")}><CheckCheck /></Button>}
          <Button type="button" size="icon" variant="ghost" className={icon} disabled={busy} title={t("evObserve")} aria-label={`${t("evObserve")} ${f.original_name}`} onClick={() => review("observada")}><MessageSquareWarning /></Button>
        </>}
        {!item.pending && me?.isStaff && (ready || f.status === "quarantine") && <Button type="button" size="icon" variant="ghost" className={icon} disabled={busy} title={t("evVoid")} aria-label={`${t("evVoid")} ${f.original_name}`} onClick={voidIt}><Ban /></Button>}
      </span>
    </li>
  );
}

/** Chooses and sends files one at a time: a failed one stays listed with its reason and can be tried again; the others are kept. */
function Attach({ target, count, required }: { target: Target; count: number; required: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const send = useServerFn(uploadEvidence);
  const { data: cfg } = useQuery(evidenceConfigQuery);
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState("");
  const [now, setNow] = useState("");
  const [failed, setFailed] = useState<Array<{ file: File; error: string }>>([]);
  const upload = useMutation({
    mutationKey: UPLOAD_KEY,
    mutationFn: async (files: File[]) => {
      const bad: Array<{ file: File; error: string }> = [];
      let good = 0, held = false;
      for (const file of files) {
        const early = cfg ? preCheck(file, cfg) : null;
        if (early) { bad.push({ file, error: early }); continue; }
        setNow(file.name);
        const form = new FormData();
        for (const [k, v] of Object.entries({ kind: target.kind, id: target.id, purpose: target.purpose, step: target.step ?? "", note: note.trim().slice(0, 500) })) if (v) form.set(k, v);
        form.set("file", file);
        try {
          const r = await send({ data: form });
          if (r.ok) { good++; held ||= r.status === "quarantine"; } else bad.push({ file, error: r.error });
        } catch {
          bad.push({ file, error: "network" });
        }
        await qc.invalidateQueries({ queryKey: ["evidence"] });
      }
      return { bad, good, held };
    },
    onSuccess: ({ bad, good, held }) => {
      setFailed(bad);
      setNow("");
      if (good > 0) { setNote(""); toast.success(t(held ? "evHeld" : "evAttached")); }
    },
  });
  if (!cfg) return null;
  const perMovement = target.purpose !== "general" || target.kind === "batch";
  const full = perMovement && count >= cfg.maxFiles;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="h-8 max-w-64 text-sm" aria-label={t("evNote")} placeholder={t("evNote")} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} />
        <Button type="button" size="sm" variant="outline" disabled={upload.isPending || full} onClick={() => input.current?.click()}><Paperclip />{upload.isPending ? `${t("evSending")} ${now}` : t("evAttach")}</Button>
        <input ref={input} type="file" multiple className="hidden" data-testid="evidence-input" aria-label={t("evAttach")} accept={cfg.extensions.map((x) => `.${x}`).join(",")}
          onChange={(e) => { const files = [...(e.target.files ?? [])]; e.target.value = ""; if (files.length) upload.mutate(files); }} />
      </div>
      <p className="text-xs text-muted-foreground">{required ? <strong>{t("evRequired")} </strong> : null}{cfg.extensions.map((x) => x.toUpperCase()).join(", ")} · {t("evMax")} {cfg.maxMb} MB{perMovement ? ` · ${t("evUpTo")} ${cfg.maxFiles} ${t("evFiles")}` : ""}</p>
      {failed.map(({ file, error }, i) => (
        <p key={`${file.name}-${i}`} className="flex items-center justify-between gap-2 rounded border border-destructive bg-destructive/10 px-2 py-1 text-xs" data-testid="evidence-failed">
          <span className="min-w-0 break-words"><b>{file.name}</b>: {error === "network" ? t("evErrNetwork") : evidenceError(error, t)}</span>
          <span className="flex shrink-0">
            <Button type="button" size="sm" variant="ghost" className="h-6" disabled={upload.isPending} onClick={() => upload.mutate([file])}>{t("evRetry")}</Button>
            <Button type="button" size="icon" variant="ghost" className="size-6" aria-label={`${t("close")} ${file.name}`} onClick={() => setFailed(failed.filter((_, k) => k !== i))}><X /></Button>
          </span>
        </p>
      ))}
    </div>
  );
}

/**
 * Files that support the change being written: they are saved at once, seen only by this user, and join the change when it is saved.
 * `movement` is its key in the settings, to say when evidence is mandatory.
 */
export function PendingEvidence({ target, movement, title, required = false, canAttach = true }: { target: Target; movement?: string; title?: string; required?: boolean; canAttach?: boolean }) {
  const { t } = useI18n();
  const { data } = useQuery(evidenceQuery(target.kind, target.id));
  const { data: cfg } = useQuery(evidenceConfigQuery);
  const sent = target.purpose === "report" ? (data ?? []).filter((x) => !x.pending) : [];
  const mine = (data ?? []).filter((x) => x.pending && x.purpose === target.purpose && (x.plan_step_id ?? undefined) === target.step && ["ready", "quarantine"].includes(x.file.status));
  return (
    <div className="space-y-2 rounded border border-dashed p-3" data-testid={`pending-evidence-${target.purpose}`}>
      <p className="flex items-center gap-1.5 text-sm font-medium"><Paperclip className="size-4" />{title ?? t("evForChange")}</p>
      {sent.length > 0 && <ul className="divide-y">{sent.map((x) => <Row key={x.id} item={x} />)}</ul>}
      {mine.length > 0 && <ul className="divide-y">{mine.map((x) => <Row key={x.id} item={x} />)}</ul>}
      {canAttach && <Attach target={target} count={mine.length + sent.filter((x) => x.file.status !== "voided").length} required={required || (!!movement && !!cfg?.required.includes(movement))} />}
    </div>
  );
}

/** The files of one recorded movement, shown on its entry in the history. */
export function MovementEvidence({ kind, id, match }: { kind: EvidenceKind; id: string; match: (x: EvidenceItem) => boolean }) {
  const { data } = useQuery(evidenceQuery(kind, id));
  const items = (data ?? []).filter((x) => !x.pending && match(x));
  if (items.length === 0) return null;
  return <ul className="mt-1 divide-y rounded border bg-card px-2" data-testid="movement-evidence">{items.map((x) => <Row key={x.id} item={x} />)}</ul>;
}

/** Everything attached to a record, with what each file supports, and the place to attach a general document. */
export function EvidencePanel({ kind, id, canAttach = true }: { kind: EvidenceKind; id: string; canAttach?: boolean }) {
  const { t } = useI18n();
  const { data, error } = useQuery(evidenceQuery(kind, id));
  if (error) return <p className="text-sm text-destructive">{error.message}</p>;
  const items = (data ?? []).filter((x) => !x.pending).sort((a, b) => b.created_at.localeCompare(a.created_at));
  return (
    <div className="space-y-3" data-testid="evidence-panel">
      {items.length === 0 && <p className="text-sm text-muted-foreground">{t("none")}</p>}
      {items.length > 0 && <ul className="divide-y">{items.map((x) => <Row key={x.id} item={x} context={t(`evFor_${x.purpose}` as TKey)} />)}</ul>}
      {canAttach && <Attach target={{ kind, id, purpose: "general" }} count={0} required={false} />}
    </div>
  );
}

/** Clip button with the number of files the user may see (none shown when there are none); opens them in a window. */
export function EvidenceButton({ kind, id, name, canAttach = true, size = "default" }: { kind: EvidenceKind; id: string; name: string; canAttach?: boolean; size?: "default" | "sm" }) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const { data } = useQuery(evidenceQuery(kind, id));
  const n = (data ?? []).filter((x) => !x.pending && x.file.status !== "rejected").length;
  return (
    <>
      <Button type="button" size={size} variant="outline" aria-label={`${t("evidences")} ${name}`} onClick={() => setOpen(true)}><Paperclip />{t("evidences")}{n > 0 && ` (${n})`}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent aria-describedby={undefined} className="max-h-[90vh] max-w-2xl overflow-y-auto">
          <DialogHeader><DialogTitle>{t("evidences")} · {name}</DialogTitle></DialogHeader>
          <EvidencePanel kind={kind} id={id} canAttach={canAttach} />
        </DialogContent>
      </Dialog>
    </>
  );
}
