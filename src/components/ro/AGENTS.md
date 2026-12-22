# Monthly report of operational risk events (PRISMA RF-01 to RF-09)

- One report per person, month and organization (ro_reports), with one row per validated risk in scope (ro_items) and one per open plan (ro_report_plans). It lives beside the earlier "Actualizar matriz" (matrix_updates), which only changes risks and declares no events. Why: the bank uses both.
- Nothing official changes before ro_approve: risks, plans and codes move only there, in one transaction; if one entry fails, everything rolls back and no code is used. Don't add partial approvals or write official tables from other ro_ functions. Approvals run one at a time per organization (advisory lock).
- Every write goes through the ro_* RPCs with the row's `rev`; 'ro: conflict' means someone else saved first. The tables are read-only for the API. The screens autosave with useAutosave; don't keep a draft only in the browser.
- PT = no event; OC = one or more. The owner must confirm explicitly that a risk needs no changes (no_changes_confirmed); the analyst must state they checked it (change_checked) before accepting an OC. The analyst may complete data (logged as 'ajuste_riesgos') but never declares for the owner, and nobody reviews their own report.
- ro_problems() is the only list of what is missing; the screens show it and ro_submit / ro_approve enforce it. Add new rules there.
- ro_items.base is the official risk as compared; screens and the owner's proposal work from it, because someone reporting for a whole unit can't read other departments' risks. If the risk or its methodology changed, closing is blocked until ro_rebase_item.
- ro_score() repeats scoreRisk() (src/lib/scoring.ts) in SQL for the official levels. Change both together and compare them over random cases.
- ro_records is the event database: `data` is a photograph and is never updated. Codes come only from ro_next_code (OC/PT + 4 digits + month + year; counters by organization, year and class).
- Loading plans with their risk needs risks!action_plans_risk_id_fkey: ro_plan_links is a second path between both tables.

- The BDD RO screen (routes/_authenticated/bdd-ro.tsx) and the exports read only the photograph in ro_records, never the current risk or catalogs. src/lib/ro-records.ts holds the filters, totals and the columns of R1 (OC) and R2 (PT): national and foreign currency are never added together, and PT rows never carry dates, amounts or places.
- Excel files come from src/lib/xlsx.ts: codes and typed text are written as text cells, so a text that starts with "=" can't run. Don't switch to CSV, which would lose that and the leading zeros.
- PDFs (src/lib/pdf*.ts) use the common sheet in pdf.ts and load jsPDF only on demand. A report's PDF always says its status, and shows OC/PT codes only when it is approved. The built-in fonts cover Western European text only; pass every text through pdfText().
