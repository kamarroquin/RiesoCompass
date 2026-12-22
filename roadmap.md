# Roadmap

Bank scoring method (brief of 2026-12-16):
- [x] Database: companies, scale sets, control catalog with links, save_control, new save_risk and history, sample data
- [x] Scoring library with the bank's method, worked-example tests, legacy scoring for old snapshots
- [x] Risk form: valuation by company scale, shared controls (add, link, unlink, edit)
- [x] Heat map, dashboard and matrix with the company's grid, colours and filters
- [x] Controls page (catalog, filters, linked risks, CSV)
- [x] Admin: Metodología tab, Empresas catalog, company per management unit
- [x] History: new snapshots, "Método anterior" for old ones, scale-set change log
- [x] Checks in the running app against the brief's "Done when" list

Import the bank's matrix (brief of 2026-12-17):
- [x] Database: saved coverage on links, original data on risks, mappings, import log, import / undo / use-calculation, bank impact descriptions
- [x] File reader for the four sheets with tests; "Importar matriz" tab; comparison report; undo
- [x] Risk page: original matrix data, saved coverage with "Usar el cálculo"; Controls filter and "Usar el cálculo en todos"
- [x] Dashboard: departments with risks only, "Mostrar todos"
- [x] Check in the running app with made-up files, then with the bank's workbook (MATRIZ DE RIESGOS AL OCTUBRE2026.xlsx) in a temporary organization
- [x] Catalog import of the bank's procedures file failed with a time limit: fixed

Import December 18 workbook:
- [x] Equal multiple procedures, including other departments, with audited save/import/undo
- [x] UTF-8 workbook CSV files, supplementary procedure sheets, and unmatched-name review
- [x] Regression tests and browser check: multi-procedure save, origin department, history, matrix and CSV
- [x] Imported 664 risks / 555 controls / 1,027 valid control links into each of Banco Andino (ejemplo), BANCO TEST and Banco 123; verified their matrices in the browser and removed the isolated test organization
- [x] Six remaining organizations: no longer needed, the bank uses one home organization
- [ ] Unmatched catalog names and missing risk/control codes: waiting for the bank's reviewed matches; original data is preserved

Bank feedback of 19 December:
- [x] Companies hidden behind organizations.companies_enabled (off everywhere)
- [x] Alerts: filters, counts, mark all as read, archive / restore, paging, unread count without archived
- [x] Event review: new first label and three help lines (es / en)
- [x] Risk form: owner's unit and department as text, no-department message, filter hints, labels for repeated names; procedures without unit ("Sin gerencia"); "Nombres repetidos" filters
- [x] Password validity: setting, change screen, user menu, password age in the user list
- [x] Checks in the running app against the brief's "Done when" list (temporary organization, removed afterwards)
- [x] A real password change: done on 21 Dec through a one-time link (new password accepted, sign-in with it worked)
- [x] Review follow-up: code-less procedures without management unit re-import without duplicates; expired users cannot read or update alerts; live regression checks and browser check passed; temporary data removed

Official organization (brief of 2026-12-19, data changes only, no code or schema):
- [x] "El Crédito Hipotecario Nacional de Guatemala" created empty and set as home organization; every profile is a member with it as active organization; a new sign-up joined as owner without department
- [x] Admins nofatetech@gmail.com and fmrodas1.jm@gmail.com; analysts esdras.aguilar@chn.com.gt and aguilaresdras88@gmail.com; temporary accounts removed from it
- [x] Catalogs loaded (33 units, 80 departments, 381 procedures of which 96 "Sin gerencia", 20 + 79 event types, 15 business lines); scale set checked
- [x] Matrix imported: 664 risks, 555 controls, 1,027 links; operational 466/466 and 466/466, bribery 166/166 and 164/166
- [ ] Other organizations (12): listed, nothing deleted; waiting for the user's confirmation
- [x] Event type level 2 code 72 and level 3 code 720 "Mantenimiento de datos de referencia" added on 21 Dec

Bank changes of 21 December (file "Haremos los siguientes cambios…"):
- [x] Panel: the user's management unit and department; "Matriz de Riesgos de:" heading
- [x] Matrix: typed filters for procedure and risk; monthly report (owners only) with bulk changes, reasons and one alert
- [x] Several methodologies (Admin → Metodología) and "Criterio de evaluación" on the risk form, default the main one
- [x] Event report: timing choice, "Descripción o detalle", affectations (at least one), optional date and event types, mandatory procedure choice (own / other unit / unknown), related risk only for Risk staff
- [x] Action plans: only Risk staff finish them; several stages with due date and responsible, verified by the analyst
- [x] Admin: one "Gerencias y Departamentos"; procedure edit window (name, code, unit, department) with copy-or-unlink of its risks; risk type edit window with prefix
- [x] Access: no Google and no self sign-up on the login screen (sign-ups also disabled in the sign-in service); admin creates users and issues recovery emails / one-time links; analysts read-only in Admin
- [x] Event type 72 "Mantenimiento de datos de referencia" (level 2, and level 3 as 720) in the bank's organization
- [x] Checks in the running app (temporary department, removed afterwards) and tests for the new rules; a real password change through a one-time link worked
- [ ] Not exercised: delivery of the recovery email; the link's landing page on the published site (checked only on the local copy); "Marcar como principal" on screen (checked in the database only); creating a user after sign-ups were turned off
- [ ] Four accounts sign in only with Google and have no password (nofatetech, aguilaresdras88, luckysilva, 201709899franciscomartinez): an administrator has to issue each a one-time link
- [ ] A test account zz-prueba-1797877802@example.com remains in the sign-in service without access to the organization (accounts cannot be deleted from here)

Bank adjustments of 21 December, second file ("Cuando se validan cambios en una alerta…"):
- [x] Monthly update review: window /reportes/$updateId listing the report's risks with the owner's change and a decision per risk; risk page in review mode offers only validate / send back and returns to that window; decisions wait and are applied together ("Aprobar y aplicar")
- [x] Risk page: plans and events as buttons with counts opening windows; history hidden behind a clock button, opening on the left half
- [x] Event report: "Guardar sin enviar" keeps a draft the reporter finishes and sends later
- [x] Bug: drafts not saved when adding risks (cause found: a draft without the risk text was refused with an unclear message); a draft now saves with any of its four texts
- [x] Linking an event to a risk assigns the risk to the analyst who attended it; analysts cannot reassign (already enforced, re-checked)
- [x] Risk buttons by role and stage, with what each does; stage and "who acts now / next" on the risk page and in the matrix
- [x] Checks in the running app (temporary department, removed afterwards) and tests
- [ ] Not exercised: the owner's "Revisado" alert after a review (the test report's sender and reviewer were the same account); reporting an event from a risk's window as Risk staff; an administrator taking over a report another analyst started
