# Criticality of outsourced services

- The method is GAR's workbook "EVALUACIÓN DE CRITICIDAD" . Don't change its criteria, weights, ranges, filter or measures in code; administrators do it in the parameters screen. The bank asked on 22 Dec 2026 to treat them as definitive: no "beta" or "pending" notices. Criticality is never raised automatically: a factor rated 5 only shows a warning.
- The official result is computed by the tp_compute() trigger. src/lib/outsourcing.ts repeats it to show it while typing. Change both together; src/test/fixtures/outsourcing-excel.json holds what the workbook itself gave for 120 cases.
- Parameters live in tp_params, one immutable row per version; an evaluation points to its version. Saving parameters adds a version (administrators only). Never update a version or copy parameters into code.
- One evaluation per row, numbered within its service. Finished ones keep their ratings and result; only measures, capacity, contingency, validated_by, next_review and follow_up stay open, and only until a later evaluation is finished. Cancelling keeps the row.
- The provider's capacity never enters the score.
- Writes go only through the tp_* RPCs with the row's `rev`; every save writes tp_log with the values before and after. The page saves with a button, not automatically, so that log stays readable.
- After a save read the row itself, not tpEvaluationsQuery: a refresh already on its way can bring the row as it was before.
- Only Risk staff (administrators and analysts) create, edit, attach or finish. Process owners read the finished evaluations of their management unit, never drafts or cancelled ones. RLS and tp_can_edit() enforce it (migration 0040).
