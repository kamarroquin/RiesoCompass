# Evidence files (PRISMA RF-10)

- The browser never talks to Storage. Upload, download, discard and rescan are server functions (src/lib/evidence.functions.ts): the database checks the permission as the user (evidence_begin / evidence_open), the server checks the content, scans, hashes and stores. Only the service role may run evidence_finish. Why: buckets stay private and a user can't declare their own file checked.
- One file per request, never base64 or several in one body. Why: the gateway accepts 6 MB per request.
- A file for a change is attached first (`evidence_links.pending`, seen only by who attached it) and bound to the exact history row by triggers in that change's transaction: risk_changes, control_movements, action_plan_updates / action_plan_steps, events (through `events.evidence_batch`). Don't bind from app code. New audited movements need their own trigger. Why: evidence can't end up on another change, and a refused change leaves nothing half done.
- Mandatory evidence (evidence_settings.required) is enforced in those same triggers with 'evidence required'; only `ready` files bound to the current movement count. The screen only explains it.
- Visibility is can_see_evidence(): linking a shared control or an event to another risk never opens its files. A sent file is annulled by Risk with a reason, never replaced or deleted. Every action writes evidence_log.
- Without a virus scan a file stays in `quarantine`; never mark it clean without a real result. `EVIDENCE_SCAN=off` marks files 'omitido' and the screen says so.
- control_movements is the control's own history (created, changed, execution, review). Recording an execution never changes ratings. save_control is a wrapper that keeps the reason for that history; its rules are in save_control_core.
- Use newId() (src/lib/evidence.ts), not crypto.randomUUID: it doesn't exist on http pages.
