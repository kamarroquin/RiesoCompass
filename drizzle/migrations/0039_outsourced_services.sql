-- Criticality of outsourced services (GAR's workbook "EVALUACIÓN DE CRITICIDAD", beta 0.1).
-- A service has numbered evaluations: a finished one is never overwritten, a re-evaluation is a new row. Each evaluation points to
-- the version of the parameters it was made with, and versions never change. Applicability, score and class are computed here, by
-- trigger, from the answers; the browser repeats the arithmetic only to show it while typing (src/lib/outsourcing.ts).
-- The provider's capacity is stored beside the evaluation and never enters the score.

-- ===== tables =====
create table public.tp_params (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  version integer not null, data jsonb not null, note text not null,
  created_by uuid, created_by_name text, created_at timestamptz not null default now(),
  unique (organization_id, version)
);
comment on table public.tp_params is 'Versions of the outsourcing methodology. The last one is used by new evaluations. Rows are never updated.';
create table public.tp_providers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, created_at timestamptz not null default now()
);
create unique index tp_providers_name_key on public.tp_providers (organization_id, lower(name));
create table public.tp_services (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null, management_unit_id uuid not null references public.management_units(id),
  created_by uuid, created_at timestamptz not null default now()
);
create index tp_services_org_idx on public.tp_services (organization_id, management_unit_id);
create index tp_services_unit_idx on public.tp_services (management_unit_id);
create table public.tp_evaluations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  service_id uuid not null references public.tp_services(id), number integer not null,
  params_id uuid not null references public.tp_params(id),
  status text not null default 'draft' check (status in ('draft', 'completed', 'cancelled')), rev integer not null default 1,
  management_unit_id uuid not null references public.management_units(id), unit_name text not null,
  service_type text, service_name text not null, provider_id uuid references public.tp_providers(id), provider_name text,
  evaluator text, follow_up text, evaluated_on date, amount numeric(18,2) check (amount >= 0), term text,
  evaluation_type text check (evaluation_type in ('Nueva contratación', 'Renovación', 'Modificación', 'Reevaluación')), scope text,
  filter jsonb not null default '{}', filter_note text, ratings jsonb not null default '{}', measures jsonb not null default '{}',
  conclusions text, conditions text, prepared_by text, validated_by text, next_review date,
  capacity jsonb not null default '{}', contingency jsonb not null default '{}',
  applicability text not null default 'pendiente' check (applicability in ('aplica', 'no_aplica', 'pendiente')),
  score numeric(4,2), class_key text, class_name text,
  created_by uuid, created_by_name text, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  completed_by uuid, completed_by_name text, completed_at timestamptz,
  unique (service_id, number)
);
create unique index tp_evaluations_one_draft on public.tp_evaluations (service_id) where status = 'draft';
create index tp_evaluations_org_idx on public.tp_evaluations (organization_id, created_at);
create index tp_evaluations_unit_idx on public.tp_evaluations (management_unit_id);
create index tp_evaluations_provider_idx on public.tp_evaluations (provider_id);
create index tp_evaluations_params_idx on public.tp_evaluations (params_id);
create table public.tp_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  evaluation_id uuid references public.tp_evaluations(id) on delete cascade,
  action text not null, changes jsonb not null default '[]', note text,
  actor uuid, actor_name text, created_at timestamptz not null default now()
);
create index tp_log_evaluation_idx on public.tp_log (evaluation_id, id);
create index tp_log_org_idx on public.tp_log (organization_id);

-- ===== the workbook's parameters, as delivered =====
create or replace function public.tp_default_params() returns jsonb language sql immutable set search_path = public as $$
  select $json${
 "variables": [
  {
   "key": "impacto_al_cliente",
   "name": "Impacto al cliente",
   "weight": 0.1,
   "criteria": [
    "Sin afectación al cliente.",
    "Inconvenientes menores sin impedir el servicio.",
    "Retrasos o limitaciones a un grupo de clientes.",
    "Interrupción importante para numerosos clientes.",
    "Imposibilidad generalizada de acceder a servicios esenciales."
   ]
  },
  {
   "key": "impacto_regulatorio",
   "name": "Impacto regulatorio",
   "weight": 0.09,
   "criteria": [
    "Sin exposición a incumplimiento regulatorio.",
    "Desviación menor corregible sin consecuencias significativas.",
    "Posibles observaciones o requerimientos del supervisor.",
    "Incumplimiento sujeto a medidas correctivas o sanciones.",
    "Incumplimiento grave, sanción significativa o restricción operativa."
   ]
  },
  {
   "key": "impacto_financiero",
   "name": "Impacto financiero",
   "weight": 0.07,
   "criteria": [
    "Impacto económico nivel 1 según manual RO.",
    "Impacto económico nivel 2 según manual RO.",
    "Impacto económico nivel 3 según manual RO.",
    "Impacto económico nivel 4 según manual RO.",
    "Impacto económico nivel 5 según manual RO."
   ]
  },
  {
   "key": "impacto_operativo",
   "name": "Impacto operativo",
   "weight": 0.08,
   "criteria": [
    "Sin afectación a las operaciones.",
    "Inconveniente menor atendible con actividades habituales.",
    "Interrupción parcial que requiere operación alterna.",
    "Interrupción importante con alternativa limitada.",
    "Paralización de operaciones relevantes sin alternativa inmediata."
   ]
  },
  {
   "key": "impacto_reputacional",
   "name": "Impacto reputacional",
   "weight": 0.06,
   "criteria": [
    "Sin afectación reputacional identificable.",
    "Inconformidades aisladas de alcance limitado.",
    "Reclamos recurrentes o exposición pública limitada.",
    "Exposición pública significativa y deterioro de confianza.",
    "Crisis reputacional amplia con afectación significativa de confianza."
   ]
  },
  {
   "key": "acceso_a_informacion_confidencial",
   "name": "Acceso a información confidencial",
   "weight": 0.07,
   "criteria": [
    "Sin acceso o solo información pública.",
    "Información interna de baja sensibilidad.",
    "Información confidencial de alcance limitado.",
    "Información confidencial operativa, comercial, financiera o estratégica relevante.",
    "Información restringida o altamente sensible con consecuencias graves por uso indebido."
   ]
  },
  {
   "key": "acceso_a_datos_personales",
   "name": "Acceso a datos personales",
   "weight": 0.07,
   "criteria": [
    "Sin acceso ni tratamiento de datos personales.",
    "Datos personales básicos de un grupo reducido.",
    "Tratamiento recurrente de alcance limitado.",
    "Volumen significativo o datos de elevada sensibilidad.",
    "Tratamiento extensivo de datos sensibles, biométricos o financieros con consecuencias graves."
   ]
  },
  {
   "key": "acceso_a_infraestructura_tecnologica",
   "name": "Acceso a infraestructura tecnológica",
   "weight": 0.08,
   "criteria": [
    "Sin acceso a infraestructura institucional.",
    "Acceso a recursos aislados de baja relevancia.",
    "Acceso limitado a sistemas o infraestructura.",
    "Acceso privilegiado o intervención en infraestructura relevante.",
    "Administración o control de sistemas críticos o infraestructura central."
   ]
  },
  {
   "key": "dependencia_del_proveedor",
   "name": "Dependencia del proveedor",
   "weight": 0.06,
   "criteria": [
    "Sin dependencia operativa relevante.",
    "Dependencia menor atendible internamente.",
    "Dependencia parcial con capacidades alternativas.",
    "Dependencia elevada de recursos o conocimientos específicos.",
    "Dependencia prácticamente total sin alternativas inmediatas suficientes."
   ]
  },
  {
   "key": "riesgo_de_concentracion",
   "name": "Riesgo de concentración",
   "weight": 0.05,
   "criteria": [
    "Sin concentración relevante.",
    "Concentración limitada en servicios de baja relevancia.",
    "Concentración de varios servicios o recursos relevantes.",
    "Concentración elevada en proveedor, infraestructura o subcontratistas.",
    "Punto único de falla que compromete múltiples operaciones relevantes."
   ]
  },
  {
   "key": "sustitucion_del_proveedor",
   "name": "Sustitución del proveedor",
   "weight": 0.05,
   "criteria": [
    "Sustitución sencilla o inmediata con varias alternativas.",
    "Sustitución factible con esfuerzos y costos menores.",
    "Requiere planificación, recursos y transición.",
    "Esfuerzo, costos o plazos considerables; alternativas limitadas.",
    "Sin alternativa viable a corto plazo o exige transformación significativa."
   ]
  },
  {
   "key": "soporte_a_procesos_criticos",
   "name": "Soporte a procesos críticos",
   "weight": 0.08,
   "criteria": [
    "Sin participación en procesos críticos del BIA.",
    "Soporte indirecto a procesos críticos.",
    "Soporte directo con mecanismos alternos suficientes.",
    "Indisponibilidad compromete tiempos de recuperación.",
    "Indispensable para ejecutar o recuperar procesos críticos sin alternativas suficientes."
   ]
  },
  {
   "key": "participacion_en_servicios_esenciales",
   "name": "Participación en servicios esenciales",
   "weight": 0.08,
   "criteria": [
    "No participa en servicios esenciales.",
    "Soporte complementario.",
    "Participación directa con alternativas temporales.",
    "Indisponibilidad limita significativamente el servicio esencial.",
    "Indisponibilidad impide prestar uno o varios servicios esenciales."
   ]
  },
  {
   "key": "participacion_en_procesos_de_continuidad",
   "name": "Participación en procesos de continuidad",
   "weight": 0.06,
   "criteria": [
    "No participa en estrategias de continuidad.",
    "Apoyo complementario durante eventos disruptivos.",
    "Participa en recuperación con alternativas.",
    "Componente relevante de los planes de recuperación.",
    "Indispensable para activar o mantener estrategias de continuidad de operaciones críticas."
   ]
  }
 ],
 "services": [
  {
   "name": "Tecnología e infraestructura",
   "active": true
  },
  {
   "name": "Software y aplicaciones",
   "active": true
  },
  {
   "name": "Telecomunicaciones y conectividad",
   "active": true
  },
  {
   "name": "Seguridad de la información y ciberseguridad",
   "active": true
  },
  {
   "name": "Procesamiento de operaciones bancarias",
   "active": true
  },
  {
   "name": "Medios de pago",
   "active": true
  },
  {
   "name": "Atención y servicio al cliente",
   "active": true
  },
  {
   "name": "Cobranza y recuperación",
   "active": true
  },
  {
   "name": "Servicios de seguros y fianzas",
   "active": true
  },
  {
   "name": "Seguridad física",
   "active": true
  },
  {
   "name": "Transporte y custodia de valores",
   "active": true
  },
  {
   "name": "Custodia y gestión documental",
   "active": true
  },
  {
   "name": "Mantenimiento e infraestructura física",
   "active": true
  },
  {
   "name": "Servicios generales",
   "active": true
  },
  {
   "name": "Servicios profesionales y consultorías",
   "active": true
  },
  {
   "name": "Recursos humanos y capacitación",
   "active": true
  },
  {
   "name": "Publicidad y comunicación",
   "active": true
  },
  {
   "name": "Continuidad del negocio y recuperación",
   "active": true
  },
  {
   "name": "Servicios administrativos",
   "active": true
  },
  {
   "name": "Otros servicios",
   "active": true
  }
 ],
 "ranges": [
  {
   "key": "bajo",
   "name": "Proveedor de Bajo Riesgo",
   "from": 1,
   "to": 1.49
  },
  {
   "key": "estandar",
   "name": "Proveedor Estándar",
   "from": 1.5,
   "to": 2.49
  },
  {
   "key": "significativo",
   "name": "Proveedor Significativo",
   "from": 2.5,
   "to": 3.49
  },
  {
   "key": "importante",
   "name": "Proveedor Importante",
   "from": 3.5,
   "to": 4.49
  },
  {
   "key": "critico",
   "name": "Proveedor Crítico",
   "from": 4.5,
   "to": 5
  }
 ],
 "threshold": 900000,
 "measures": [
  {
   "key": "seguimiento_contractual",
   "name": "Seguimiento contractual",
   "requirements": [
    "Requerido",
    "Requerido",
    "Requerido",
    "Requerido",
    "Requerido"
   ]
  },
  {
   "key": "niveles_de_servicio_documentados",
   "name": "Niveles de servicio documentados",
   "requirements": [
    "Según aplique",
    "Requerido",
    "Requerido",
    "Requerido",
    "Requerido"
   ]
  },
  {
   "key": "evaluacion_de_capacidad",
   "name": "Evaluación de capacidad",
   "requirements": [
    "Según aplique",
    "Básica",
    "Completa",
    "Completa",
    "Reforzada"
   ]
  },
  {
   "key": "indicadores_de_cumplimiento",
   "name": "Indicadores de cumplimiento",
   "requirements": [
    "No previsto",
    "Según aplique",
    "Requerido",
    "Requerido",
    "Requerido"
   ]
  },
  {
   "key": "plan_de_contingencia_del_area",
   "name": "Plan de contingencia del área",
   "requirements": [
    "No previsto",
    "No previsto",
    "Según aplique",
    "Requerido",
    "Requerido"
   ]
  },
  {
   "key": "plan_de_continuidad_del_proveedor",
   "name": "Plan de continuidad del proveedor",
   "requirements": [
    "No previsto",
    "No previsto",
    "Según aplique",
    "Requerido",
    "Requerido"
   ]
  },
  {
   "key": "prueba_de_continuidad",
   "name": "Prueba de continuidad",
   "requirements": [
    "No previsto",
    "No previsto",
    "No previsto",
    "Según aplique",
    "Requerido"
   ]
  },
  {
   "key": "estrategia_de_sustitucion_o_salida",
   "name": "Estrategia de sustitución o salida",
   "requirements": [
    "No previsto",
    "No previsto",
    "Según aplique",
    "Requerido",
    "Requerido"
   ]
  },
  {
   "key": "reevaluacion_de_criticidad",
   "name": "Reevaluación de criticidad",
   "requirements": [
    "Ante cambios",
    "Ante cambios",
    "Anual",
    "Anual",
    "Semestral"
   ]
  },
  {
   "key": "seguimiento_documentado",
   "name": "Seguimiento documentado",
   "requirements": [
    "Ordinario",
    "Ordinario",
    "Semestral",
    "Trimestral",
    "Mensual"
   ]
  }
 ]
}$json$::jsonb
$$;
create or replace function public.tp_seed_params() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.tp_params (organization_id, version, data, note) values (new.id, 1, public.tp_default_params(), 'Excel EVALUACIÓN DE CRITICIDAD, beta 0.1') on conflict do nothing;
  return null;
end $$;
create trigger organizations_tp_params after insert on public.organizations for each row execute function public.tp_seed_params();
insert into public.tp_params (organization_id, version, data, note) select id, 1, public.tp_default_params(), 'Excel EVALUACIÓN DE CRITICIDAD, beta 0.1' from public.organizations;

-- ===== who sees and edits what: Risk staff everything; everyone else their own management unit =====
create or replace function public.tp_my_unit() returns uuid language sql stable security definer set search_path = public as $$
  select a.management_unit_id from public.areas a where a.id = public.user_area_id()
$$;
create or replace function public.tp_can_edit(_e public.tp_evaluations) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(_e.organization_id = public.current_org_id() and _e.status <> 'cancelled' and (public.is_org_staff() or _e.management_unit_id = public.tp_my_unit())
    -- Once a later evaluation is finished, the earlier one is history.
    and not exists (select 1 from public.tp_evaluations n where n.service_id = _e.service_id and n.number > _e.number and n.status = 'completed'), false)
$$;
do $$
declare t text;
begin
  foreach t in array array['tp_params', 'tp_providers', 'tp_services', 'tp_evaluations', 'tp_log'] loop
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
create policy "read tp params" on public.tp_params for select to authenticated using (organization_id = (select public.current_org_id()));
create policy "read tp evaluations" on public.tp_evaluations for select to authenticated using (organization_id = (select public.current_org_id()) and ((select public.is_org_staff()) or management_unit_id = (select public.tp_my_unit())));
create policy "read tp services" on public.tp_services for select to authenticated using (organization_id = (select public.current_org_id()) and ((select public.is_org_staff()) or management_unit_id = (select public.tp_my_unit())));
create policy "read tp providers" on public.tp_providers for select to authenticated using (organization_id = (select public.current_org_id()) and ((select public.is_org_staff()) or id in (select e.provider_id from public.tp_evaluations e)));
create policy "read tp log" on public.tp_log for select to authenticated using (organization_id = (select public.current_org_id()) and case when evaluation_id is null then (select public.is_org_staff()) else evaluation_id in (select e.id from public.tp_evaluations e) end);

-- ===== the workbook's calculations =====
create or replace function public.tp_compute() returns trigger language plpgsql security definer set search_path = public as $$
declare p jsonb; yes integer; no integer; n integer; total numeric; weights numeric; r jsonb;
begin
  -- A finished evaluation keeps the result it was finished with.
  if tg_op = 'UPDATE' and old.status <> 'draft' then
    new.applicability := old.applicability; new.score := old.score; new.class_key := old.class_key; new.class_name := old.class_name;
    return new;
  end if;
  select data into p from public.tp_params where id = new.params_id;
  select count(*) filter (where value = 'si'), count(*) filter (where value = 'no') into yes, no from jsonb_each_text(new.filter);
  new.applicability := case when new.amount >= (p ->> 'threshold')::numeric or yes > 0 then 'aplica' when new.amount is not null and no = 5 then 'no_aplica' else 'pendiente' end;
  select count(*) filter (where new.ratings -> (v ->> 'key') ->> 'value' ~ '^[1-5]$'), sum((nullif(new.ratings -> (v ->> 'key') ->> 'value', ''))::numeric * (v ->> 'weight')::numeric), sum((v ->> 'weight')::numeric)
    into n, total, weights from jsonb_array_elements(p -> 'variables') v;
  new.score := case when new.applicability = 'aplica' and n = 14 and round(weights, 8) = 1 then round(total, 2) end;
  new.class_key := null; new.class_name := null;
  if new.score is not null then
    select x into r from jsonb_array_elements(p -> 'ranges') x where (x ->> 'from')::numeric <= new.score order by (x ->> 'from')::numeric desc limit 1;
    new.class_key := r ->> 'key'; new.class_name := r ->> 'name';
  end if;
  return new;
end $$;
create trigger tp_evaluations_compute before insert or update on public.tp_evaluations for each row execute function public.tp_compute();

-- ===== helpers =====
-- What changed between two objects, value by value: [{field, old, new}].
create or replace function public.tp_diff(_old jsonb, _new jsonb, _path text default '') returns jsonb language plpgsql immutable set search_path = public as $$
declare k text; o jsonb; n jsonb; res jsonb := '[]';
begin
  for k in select x from (select jsonb_object_keys(_old) union select jsonb_object_keys(_new)) u(x) order by x loop
    o := _old -> k; n := _new -> k;
    if coalesce(nullif(o, 'null'), '""') = coalesce(nullif(n, 'null'), '""') then continue; end if;
    if jsonb_typeof(coalesce(nullif(n, 'null'), o)) = 'object' then
      res := res || public.tp_diff(case when jsonb_typeof(o) = 'object' then o else '{}'::jsonb end, case when jsonb_typeof(n) = 'object' then n else '{}'::jsonb end, _path || k || '.');
    else
      res := res || jsonb_build_array(jsonb_build_object('field', _path || k, 'old', o, 'new', n));
    end if;
  end loop;
  return res;
end $$;
-- Keeps only the known keys and fields, as trimmed text.
create or replace function public.tp_clean(_v jsonb, _keys text[], _fields text[]) returns jsonb language plpgsql immutable set search_path = public as $$
declare k text; f text; o jsonb; res jsonb := '{}'; s text;
begin
  if jsonb_typeof(_v) <> 'object' then raise exception 'invalid input'; end if;
  foreach k in array _keys loop
    o := '{}';
    foreach f in array _fields loop
      s := btrim(coalesce(_v -> k ->> f, ''));
      if length(s) > 2000 then raise exception 'tp: text too long'; end if;
      if s <> '' then o := o || jsonb_build_object(f, s); end if;
    end loop;
    if o <> '{}' then res := res || jsonb_build_object(k, o); end if;
  end loop;
  return res;
end $$;
create or replace function public.tp_keys(_params uuid, _list text) returns text[] language sql stable security definer set search_path = public as $$
  select array_agg(x ->> 'key') from public.tp_params p, jsonb_array_elements(p.data -> _list) x where p.id = _params
$$;
create or replace function public.tp_current_params(_org uuid) returns uuid language sql stable security definer set search_path = public as $$
  select id from public.tp_params where organization_id = _org order by version desc limit 1
$$;
-- The provider with that name, added if it is new. Spaces and capitals don't make another provider.
create or replace function public.tp_provider(_org uuid, _name text) returns uuid language plpgsql security definer set search_path = public as $$
declare v text := left(btrim(regexp_replace(coalesce(_name, ''), '\s+', ' ', 'g')), 200); v_id uuid;
begin
  if v = '' then return null; end if;
  insert into public.tp_providers (organization_id, name) values (_org, v) on conflict (organization_id, lower(name)) do nothing;
  select id into v_id from public.tp_providers where organization_id = _org and lower(name) = lower(v);
  return v_id;
end $$;
create or replace function public.tp_unit_name(_unit uuid) returns text language plpgsql stable security definer set search_path = public as $$
declare v text;
begin
  select name into v from public.management_units where id = _unit and organization_id = public.current_org_id();
  if v is null or not (public.is_org_staff() or _unit = public.tp_my_unit()) then raise exception 'tp: unit'; end if;
  return v;
end $$;

-- ===== evaluations =====
create or replace function public.tp_start(p_unit uuid, p_service text, p_type text default null, p_provider text default null) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := public.current_org_id(); v_name text := left(btrim(regexp_replace(coalesce(p_service, ''), '\s+', ' ', 'g')), 300); v_unit text; v_prov uuid; v_service uuid; v_id uuid;
begin
  if auth.uid() is null or org is null then raise exception 'not allowed'; end if;
  v_unit := public.tp_unit_name(p_unit);
  if v_name = '' then raise exception 'tp: incomplete'; end if;
  perform pg_advisory_xact_lock(hashtextextended('tp' || org::text, 0));
  v_prov := public.tp_provider(org, p_provider);
  if exists (select 1 from public.tp_evaluations e where e.organization_id = org and e.management_unit_id = p_unit and e.status <> 'cancelled' and lower(e.service_name) = lower(v_name) and e.provider_id is not distinct from v_prov) then
    raise exception 'tp: service exists';
  end if;
  insert into public.tp_services (organization_id, name, management_unit_id, created_by) values (org, v_name, p_unit, auth.uid()) returning id into v_service;
  insert into public.tp_evaluations (organization_id, service_id, number, params_id, management_unit_id, unit_name, service_type, service_name, provider_id, provider_name, evaluated_on, evaluation_type, prepared_by, created_by, created_by_name)
    values (org, v_service, 1, public.tp_current_params(org), p_unit, v_unit, nullif(btrim(p_type), ''), v_name, v_prov, (select name from public.tp_providers where id = v_prov), (now() at time zone 'America/Guatemala')::date,
      'Nueva contratación', public.ro_actor(), auth.uid(), public.ro_actor()) returning id into v_id;
  insert into public.tp_log (organization_id, evaluation_id, action, actor, actor_name) values (org, v_id, 'inicio', auth.uid(), public.ro_actor());
  return v_id;
end $$;

create or replace function public.tp_save(p_id uuid, p_rev integer, p_data jsonb) returns integer language plpgsql security definer set search_path = public as $$
declare e public.tp_evaluations; n public.tp_evaluations; d jsonb := p_data; k text; x record; v_open text[] := array['measures', 'capacity', 'contingency', 'validated_by', 'next_review', 'follow_up'];
  v_draft text[] := array['management_unit_id', 'service_type', 'service_name', 'provider_name', 'evaluator', 'evaluated_on', 'amount', 'term', 'evaluation_type', 'scope', 'filter', 'filter_note', 'ratings', 'conclusions', 'conditions', 'prepared_by'];
begin
  select * into e from public.tp_evaluations where id = p_id for update;
  if not found or not public.tp_can_edit(e) then raise exception 'not allowed'; end if;
  if e.rev <> p_rev then raise exception 'tp: conflict'; end if;
  if jsonb_typeof(d) <> 'object' then raise exception 'invalid input'; end if;
  for k in select jsonb_object_keys(d) loop
    if k = any (v_open) then continue; end if;
    if not k = any (v_draft) then raise exception 'invalid input'; end if;
    if e.status <> 'draft' then raise exception 'tp: locked'; end if;
  end loop;
  -- Text fields: trimmed, empty means none.
  for x in select key, value from jsonb_each_text(d) t where t.key not in ('filter', 'ratings', 'measures', 'capacity', 'contingency') loop
    if length(x.value) > 4000 then raise exception 'tp: text too long'; end if;
    d := d || jsonb_build_object(x.key, nullif(btrim(x.value), ''));
  end loop;
  if d ? 'filter' then
    d := d || jsonb_build_object('filter', coalesce((select jsonb_object_agg(q.key, q.value) from jsonb_each_text(d -> 'filter') q where q.key in ('q1', 'q2', 'q3', 'q4', 'q5') and q.value in ('si', 'no')), '{}'));
  end if;
  if d ? 'ratings' then
    d := d || jsonb_build_object('ratings', public.tp_clean(d -> 'ratings', public.tp_keys(e.params_id, 'variables'), array['value', 'note']));
    if exists (select 1 from jsonb_each(d -> 'ratings') r where r.value ->> 'value' !~ '^[1-5]$') then raise exception 'tp: rating'; end if;
  end if;
  if d ? 'measures' then
    d := d || jsonb_build_object('measures', public.tp_clean(d -> 'measures', public.tp_keys(e.params_id, 'measures'), array['decision', 'status', 'responsible', 'due']));
    if exists (select 1 from jsonb_each(d -> 'measures') r where r.value ->> 'status' not in ('pendiente', 'en_proceso', 'cumplida', 'no_aplica') or r.value ->> 'due' !~ '^\d{4}-\d{2}-\d{2}$') then raise exception 'invalid input'; end if;
    -- Closing a measure needs what supports it.
    if exists (select 1 from jsonb_each(d -> 'measures') r where r.value ->> 'status' in ('cumplida', 'no_aplica') and r.value ->> 'decision' is null) then raise exception 'tp: measure note'; end if;
  end if;
  if d ? 'capacity' then
    d := d || jsonb_build_object('capacity', public.tp_clean(d -> 'capacity', array['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'a8', 'a9', 'a10', 'a11', 'a12'], array['result', 'evidence', 'gap', 'action']));
    if exists (select 1 from jsonb_each(d -> 'capacity') r where r.value ->> 'result' not in ('Cumple', 'Parcial', 'No cumple', 'No aplica')) then raise exception 'invalid input'; end if;
  end if;
  if d ? 'contingency' then
    d := d || jsonb_build_object('contingency', coalesce(public.tp_clean(jsonb_build_object('p', d -> 'contingency'), array['p'], array['scenario', 'affected', 'max_downtime', 'rto', 'alternative', 'resources', 'exit', 'activation', 'provider_plan', 'tested_on', 'test_result', 'follow_up', 'notes']) -> 'p', '{}'));
  end if;
  if d ? 'service_name' and d ->> 'service_name' is null then raise exception 'tp: incomplete'; end if;
  n := jsonb_populate_record(e, d);
  if d ? 'management_unit_id' then n.unit_name := public.tp_unit_name(n.management_unit_id); end if;
  if d ? 'provider_name' then n.provider_id := public.tp_provider(e.organization_id, n.provider_name); select name into n.provider_name from public.tp_providers where id = n.provider_id; end if;
  if to_jsonb(n) = to_jsonb(e) then return e.rev; end if;
  n.rev := e.rev + 1; n.updated_at := now();
  update public.tp_evaluations t set (rev, updated_at, management_unit_id, unit_name, service_type, service_name, provider_id, provider_name, evaluator, follow_up, evaluated_on, amount, term, evaluation_type, scope, filter, filter_note, ratings, measures,
      conclusions, conditions, prepared_by, validated_by, next_review, capacity, contingency)
    = (n.rev, n.updated_at, n.management_unit_id, n.unit_name, n.service_type, n.service_name, n.provider_id, n.provider_name, n.evaluator, n.follow_up, n.evaluated_on, n.amount, n.term, n.evaluation_type, n.scope, n.filter, n.filter_note, n.ratings, n.measures,
      n.conclusions, n.conditions, n.prepared_by, n.validated_by, n.next_review, n.capacity, n.contingency) where t.id = e.id returning * into n;
  insert into public.tp_log (organization_id, evaluation_id, action, changes, actor, actor_name)
    values (e.organization_id, e.id, case when e.status = 'draft' then 'cambio' else 'seguimiento' end,
      public.tp_diff(to_jsonb(e) - array['rev', 'updated_at', 'management_unit_id', 'provider_id', 'class_key'], to_jsonb(n) - array['rev', 'updated_at', 'management_unit_id', 'provider_id', 'class_key']), auth.uid(), public.ro_actor());
  return n.rev;
end $$;

create or replace function public.tp_complete(p_id uuid, p_rev integer) returns void language plpgsql security definer set search_path = public as $$
declare e public.tp_evaluations;
begin
  select * into e from public.tp_evaluations where id = p_id for update;
  if not found or not public.tp_can_edit(e) then raise exception 'not allowed'; end if;
  if e.status <> 'draft' then raise exception 'tp: locked'; end if;
  if e.rev <> p_rev then raise exception 'tp: conflict'; end if;
  if e.applicability = 'pendiente' then raise exception 'tp: applicability'; end if;
  if num_nulls(e.service_type, e.evaluator, e.evaluated_on, e.evaluation_type, e.prepared_by) > 0 then raise exception 'tp: incomplete'; end if;
  if e.applicability = 'aplica' and e.score is null then raise exception 'tp: ratings'; end if;
  if e.next_review < e.evaluated_on then raise exception 'tp: next review'; end if;
  update public.tp_evaluations set status = 'completed', rev = rev + 1, updated_at = now(), completed_at = now(), completed_by = auth.uid(), completed_by_name = public.ro_actor() where id = e.id;
  update public.tp_services set name = e.service_name, management_unit_id = e.management_unit_id where id = e.service_id;
  insert into public.tp_log (organization_id, evaluation_id, action, note, actor, actor_name)
    values (e.organization_id, e.id, 'finalizacion', coalesce(e.score || ' · ' || e.class_name, 'No requiere evaluación'), auth.uid(), public.ro_actor());
end $$;

-- A new evaluation of the same service. It takes the contract's data and the contingency plan; ratings, measures and capacity start empty.
create or replace function public.tp_reevaluate(p_id uuid) returns uuid language plpgsql security definer set search_path = public as $$
declare e public.tp_evaluations; v_id uuid;
begin
  select * into e from public.tp_evaluations where id = p_id;
  if not found or not public.tp_can_edit(e) or e.status <> 'completed' then raise exception 'not allowed'; end if;
  perform pg_advisory_xact_lock(hashtextextended('tp' || e.organization_id::text, 0));
  if exists (select 1 from public.tp_evaluations where service_id = e.service_id and status = 'draft') then raise exception 'tp: draft exists'; end if;
  insert into public.tp_evaluations (organization_id, service_id, number, params_id, management_unit_id, unit_name, service_type, service_name, provider_id, provider_name, follow_up, evaluated_on, amount, term, evaluation_type, scope, contingency, prepared_by, created_by, created_by_name)
    select e.organization_id, e.service_id, (select max(number) + 1 from public.tp_evaluations where service_id = e.service_id), public.tp_current_params(e.organization_id), e.management_unit_id, e.unit_name, e.service_type, e.service_name, e.provider_id, e.provider_name,
      e.follow_up, (now() at time zone 'America/Guatemala')::date, e.amount, e.term, 'Reevaluación', e.scope, e.contingency, public.ro_actor(), auth.uid(), public.ro_actor() returning id into v_id;
  insert into public.tp_log (organization_id, evaluation_id, action, note, actor, actor_name) values (e.organization_id, v_id, 'reevaluacion', 'N.º ' || e.number, auth.uid(), public.ro_actor());
  return v_id;
end $$;

create or replace function public.tp_cancel(p_id uuid, p_note text) returns void language plpgsql security definer set search_path = public as $$
declare e public.tp_evaluations; v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), '');
begin
  select * into e from public.tp_evaluations where id = p_id for update;
  if not found or not public.tp_can_edit(e) then raise exception 'not allowed'; end if;
  if e.status <> 'draft' then raise exception 'tp: locked'; end if;
  if v_note is null then raise exception 'note required'; end if;
  update public.tp_evaluations set status = 'cancelled', rev = rev + 1, updated_at = now() where id = e.id;
  insert into public.tp_log (organization_id, evaluation_id, action, note, actor, actor_name) values (e.organization_id, e.id, 'anulacion', v_note, auth.uid(), public.ro_actor());
end $$;

-- A draft started before the parameters changed can move to the current ones.
create or replace function public.tp_use_params(p_id uuid, p_rev integer) returns void language plpgsql security definer set search_path = public as $$
declare e public.tp_evaluations; v_new uuid;
begin
  select * into e from public.tp_evaluations where id = p_id for update;
  if not found or not public.tp_can_edit(e) then raise exception 'not allowed'; end if;
  if e.status <> 'draft' then raise exception 'tp: locked'; end if;
  if e.rev <> p_rev then raise exception 'tp: conflict'; end if;
  v_new := public.tp_current_params(e.organization_id);
  if v_new = e.params_id then return; end if;
  update public.tp_evaluations set params_id = v_new, rev = rev + 1, updated_at = now() where id = e.id;
  insert into public.tp_log (organization_id, evaluation_id, action, note, actor, actor_name)
    values (e.organization_id, e.id, 'parametros', (select o.version || ' → ' || n.version from public.tp_params o, public.tp_params n where o.id = e.params_id and n.id = v_new), auth.uid(), public.ro_actor());
end $$;

-- ===== parameters: administrators only; every change is a new version =====
create or replace function public.tp_save_params(p_base uuid, p_data jsonb, p_note text) returns uuid language plpgsql security definer set search_path = public as $$
declare org uuid := public.current_org_id(); b public.tp_params; d jsonb; v_id uuid; v_note text := nullif(left(btrim(coalesce(p_note, '')), 1000), ''); prev numeric := 0.99; r jsonb; bad boolean;
begin
  if org is null or not public.is_org_admin() then raise exception 'not allowed'; end if;
  perform pg_advisory_xact_lock(hashtextextended('tp' || org::text, 0));
  if p_base is distinct from public.tp_current_params(org) then raise exception 'tp: conflict'; end if;
  if v_note is null then raise exception 'note required'; end if;
  select * into b from public.tp_params where id = p_base;
  -- Rebuilt from the known fields only.
  d := jsonb_build_object(
    'variables', (select jsonb_agg(jsonb_build_object('key', x.v ->> 'key', 'name', btrim(x.v ->> 'name'), 'weight', (x.v ->> 'weight')::numeric, 'criteria', (select jsonb_agg(btrim(c) order by o) from jsonb_array_elements_text(x.v -> 'criteria') with ordinality c(c, o))) order by x.o) from jsonb_array_elements(p_data -> 'variables') with ordinality x(v, o)),
    'services', (select jsonb_agg(jsonb_build_object('name', btrim(x.v ->> 'name'), 'active', (x.v ->> 'active')::boolean) order by x.o) from jsonb_array_elements(p_data -> 'services') with ordinality x(v, o)),
    'ranges', (select jsonb_agg(jsonb_build_object('key', x.v ->> 'key', 'name', btrim(x.v ->> 'name'), 'from', (x.v ->> 'from')::numeric, 'to', (x.v ->> 'to')::numeric) order by x.o) from jsonb_array_elements(p_data -> 'ranges') with ordinality x(v, o)),
    'threshold', (p_data ->> 'threshold')::numeric,
    'measures', (select jsonb_agg(jsonb_build_object('key', x.v ->> 'key', 'name', btrim(x.v ->> 'name'), 'requirements', (select jsonb_agg(btrim(c) order by o) from jsonb_array_elements_text(x.v -> 'requirements') with ordinality c(c, o))) order by x.o) from jsonb_array_elements(p_data -> 'measures') with ordinality x(v, o)));
  -- The variables, classes and measures are the methodology's: they can be reworded and reweighted, not added or removed.
  if (select array_agg(x ->> 'key') from jsonb_array_elements(d -> 'variables') x) is distinct from public.tp_keys(b.id, 'variables')
    or (select array_agg(x ->> 'key') from jsonb_array_elements(d -> 'ranges') x) is distinct from public.tp_keys(b.id, 'ranges')
    or (select array_agg(x ->> 'key') from jsonb_array_elements(d -> 'measures') x) is distinct from public.tp_keys(b.id, 'measures') then raise exception 'invalid input'; end if;
  select exists (select 1 from jsonb_array_elements(d -> 'variables') x where coalesce(x ->> 'name', '') = '' or coalesce((x ->> 'weight')::numeric, -1) not between 0 and 1 or jsonb_array_length(x -> 'criteria') <> 5 or exists (select 1 from jsonb_array_elements_text(x -> 'criteria') c where coalesce(c, '') = ''))
    or exists (select 1 from jsonb_array_elements(d -> 'measures') x where coalesce(x ->> 'name', '') = '' or jsonb_array_length(x -> 'requirements') <> 5 or exists (select 1 from jsonb_array_elements_text(x -> 'requirements') c where coalesce(c, '') = ''))
    or exists (select 1 from jsonb_array_elements(d -> 'ranges') x where coalesce(x ->> 'name', '') = '')
    or exists (select 1 from jsonb_array_elements(d -> 'services') x where coalesce(x ->> 'name', '') = '' or x -> 'active' = 'null') into bad;
  if bad or jsonb_array_length(d -> 'services') is null then raise exception 'tp: empty parameter'; end if;
  if (select count(*) <> count(distinct lower(x ->> 'name')) from jsonb_array_elements(d -> 'services') x) then raise exception 'tp: repeated service type'; end if;
  if (select round(sum((x ->> 'weight')::numeric), 8) from jsonb_array_elements(d -> 'variables') x) <> 1 then raise exception 'tp: weights'; end if;
  if coalesce((d ->> 'threshold')::numeric, -1) < 0 then raise exception 'tp: threshold'; end if;
  -- Scores have two decimals: each range starts 0.01 after the one before, from 1 to 5.
  for r in select x from jsonb_array_elements(d -> 'ranges') x loop
    if (r ->> 'from')::numeric is distinct from prev + 0.01 or coalesce((r ->> 'to')::numeric, 0) < (r ->> 'from')::numeric or round((r ->> 'to')::numeric, 2) <> (r ->> 'to')::numeric then raise exception 'tp: ranges'; end if;
    prev := (r ->> 'to')::numeric;
  end loop;
  if prev <> 5 then raise exception 'tp: ranges'; end if;
  if d = b.data then return b.id; end if;
  insert into public.tp_params (organization_id, version, data, note, created_by, created_by_name) values (org, b.version + 1, d, v_note, auth.uid(), public.ro_actor()) returning id into v_id;
  insert into public.tp_log (organization_id, action, note, actor, actor_name) values (org, 'parametros', 'Versión ' || (b.version + 1) || ': ' || v_note, auth.uid(), public.ro_actor());
  return v_id;
end $$;

-- ===== evidence of an evaluation =====
alter table public.evidence_links add column tp_evaluation_id uuid references public.tp_evaluations(id) on delete cascade;
alter table public.evidence_links drop constraint evidence_links_one_target;
alter table public.evidence_links add constraint evidence_links_one_target check (num_nonnulls(risk_id, control_id, plan_id, event_id, ro_item_id, ro_plan_id, tp_evaluation_id) = 1);
create index evidence_links_tp_idx on public.evidence_links (tp_evaluation_id) where tp_evaluation_id is not null;
create or replace function public.can_see_evidence(_id uuid) returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.evidence_files f where f.id = _id and f.organization_id = public.current_org_id() and (
      (f.uploaded_by = auth.uid() and not exists (select 1 from public.evidence_links l where l.evidence_id = f.id))
      or exists (select 1 from public.evidence_links l where l.evidence_id = f.id and (
        (l.pending and f.uploaded_by = auth.uid()) or (not l.pending and (
          public.is_org_staff()
          or exists (select 1 from public.risks r where r.id = l.risk_id and r.area_id = public.user_area_id())
          or exists (select 1 from public.action_plans p left join public.risks r on r.id = p.risk_id
                where p.id = l.plan_id and (p.responsible_id = auth.uid() or r.area_id = public.user_area_id()))
          or ((l.control_id is not null or l.event_id is not null) and (f.uploaded_by = auth.uid() or f.area_id = public.user_area_id()))
          or exists (select 1 from public.ro_items i where i.id = l.ro_item_id and public.ro_can_read(i.report_id))
          or exists (select 1 from public.ro_report_plans i where i.id = l.ro_plan_id and public.ro_can_read(i.report_id))
          or exists (select 1 from public.tp_evaluations e where e.id = l.tp_evaluation_id and e.management_unit_id = public.tp_my_unit())
        ))))
    ))
$$;
create or replace function public.can_attach_evidence(_kind text, _target uuid) returns boolean language sql stable security definer set search_path = public as $$
  select case _kind
    when 'risk' then exists (select 1 from public.risks r where r.id = _target and r.organization_id = public.current_org_id() and r.archived_at is null
      and (public.is_org_staff() or r.area_id = public.user_area_id()))
    when 'control' then exists (select 1 from public.controls c where c.id = _target and c.organization_id = public.current_org_id()
      and (public.is_org_staff() or c.created_by = auth.uid()
        or exists (select 1 from public.risk_controls k join public.risks r on r.id = k.risk_id where k.control_id = c.id and r.area_id = public.user_area_id() and r.archived_at is null)))
    when 'plan' then exists (select 1 from public.action_plans p left join public.risks r on r.id = p.risk_id
      where p.id = _target and p.organization_id = public.current_org_id()
      and (public.is_org_staff() or ((p.responsible_id = auth.uid() or r.area_id = public.user_area_id()) and p.status not in ('completado', 'cancelado'))))
    when 'event' then exists (select 1 from public.events e where e.id = _target and e.organization_id = public.current_org_id()
      and (public.is_org_staff() or (e.reported_by = auth.uid() and e.reviewed_at is null)))
    -- In a report: its author while they may edit that entry; Risk (never the author) while reviewing.
    when 'ro_item' then exists (select 1 from public.ro_items i join public.ro_reports r on r.id = i.report_id where i.id = _target and r.organization_id = public.current_org_id() and i.declaration = 'OC'
      and ((r.user_id = auth.uid() and (r.status = 'draft' or (r.status = 'returned' and i.review = 'correction'))) or (r.user_id <> auth.uid() and public.is_org_staff() and r.status in ('submitted', 'review') and i.review <> 'accepted')))
    when 'ro_plan' then exists (select 1 from public.ro_report_plans i join public.ro_reports r on r.id = i.report_id where i.id = _target and r.organization_id = public.current_org_id()
      and ((r.user_id = auth.uid() and r.status in ('draft', 'returned')) or (r.user_id <> auth.uid() and public.is_org_staff() and r.status in ('submitted', 'review'))))
    when 'tp' then exists (select 1 from public.tp_evaluations e where e.id = _target and public.tp_can_edit(e))
    else false end
$$;
create or replace function public.evidence_begin(p_kind text, p_target uuid, p_purpose text, p_name text, p_size integer, p_note text default null, p_step uuid default null)
returns table (id uuid, object_path text) language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); org uuid := public.current_org_id(); cfg jsonb := public.evidence_config(); v_ext text; v_id uuid := gen_random_uuid(); v_name text; n integer; v_pending boolean;
begin
  if uid is null or org is null then raise exception 'not allowed'; end if;
  v_name := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]/\\:*?"<>|]', '_', 'g')), 200);
  v_ext := lower(substring(v_name from '\.([A-Za-z0-9]+)$'));
  if v_ext is null or not (cfg -> 'extensions') ? v_ext then raise exception 'evidence: file type not allowed'; end if;
  if p_size is null or p_size <= 0 then raise exception 'evidence: empty file'; end if;
  if p_size > (cfg ->> 'max_mb')::integer * 1048576 then raise exception 'evidence: file too large'; end if;

  if p_kind = 'batch' then
    if p_target is null then raise exception 'not allowed'; end if;
    select count(*) into n from public.evidence_files f where f.batch = p_target and f.uploaded_by = uid and f.status in ('pending', 'quarantine', 'ready');
  else
    if not public.can_attach_evidence(p_kind, p_target) then raise exception 'not allowed'; end if;
    if not ((p_kind = 'risk' and p_purpose in ('general', 'change')) or (p_kind = 'control' and p_purpose in ('general', 'change', 'execution', 'review'))
         or (p_kind = 'plan' and p_purpose in ('general', 'update', 'step')) or (p_kind in ('event', 'tp') and p_purpose = 'general') or (p_kind in ('ro_item', 'ro_plan') and p_purpose = 'report')) then
      raise exception 'invalid input';
    end if;
    if (p_purpose = 'step') <> (p_step is not null) or (p_step is not null and not exists (select 1 from public.action_plan_steps s where s.id = p_step and s.plan_id = p_target)) then
      raise exception 'invalid input';
    end if;
    -- What Risk adds while reviewing a report is part of it at once.
    v_pending := p_purpose <> 'general' and not (p_purpose = 'report' and public.is_org_staff() and not exists (
      select 1 from public.ro_reports r where r.user_id = uid and (r.id = (select i.report_id from public.ro_items i where i.id = p_target) or r.id = (select i.report_id from public.ro_report_plans i where i.id = p_target))));
    select count(*) into n from public.evidence_links l join public.evidence_files f on f.id = l.evidence_id
      where (l.pending or l.purpose = 'report') and l.purpose = p_purpose and p_purpose <> 'general' and (l.purpose = 'report' or f.uploaded_by = uid)
        and coalesce(l.risk_id, l.control_id, l.plan_id, l.ro_item_id, l.ro_plan_id) = p_target
        and l.plan_step_id is not distinct from p_step and f.status in ('pending', 'quarantine', 'ready');
  end if;
  if n >= (cfg ->> 'max_files')::integer then raise exception 'evidence: too many files'; end if;

  insert into public.evidence_files (id, organization_id, object_path, original_name, extension, size_bytes, note, batch, area_id, uploaded_by, uploaded_by_name)
    values (v_id, org, gen_random_uuid()::text || '/' || gen_random_uuid()::text || '.' || v_ext, v_name, v_ext, p_size, nullif(left(btrim(coalesce(p_note, '')), 500), ''),
      case when p_kind = 'batch' then p_target end, public.user_area_id(), uid, (select coalesce(nullif(btrim(p.full_name), ''), p.email) from public.profiles p where p.id = uid));
  if p_kind <> 'batch' then
    insert into public.evidence_links (evidence_id, risk_id, control_id, plan_id, event_id, ro_item_id, ro_plan_id, tp_evaluation_id, purpose, pending, plan_step_id)
      values (v_id, case when p_kind = 'risk' then p_target end, case when p_kind = 'control' then p_target end, case when p_kind = 'plan' then p_target end,
        case when p_kind = 'event' then p_target end, case when p_kind = 'ro_item' then p_target end, case when p_kind = 'ro_plan' then p_target end, case when p_kind = 'tp' then p_target end, p_purpose, v_pending, p_step);
  end if;
  perform public.log_evidence(v_id, 'carga');
  return query select f.id, f.object_path from public.evidence_files f where f.id = v_id;
end $$;

-- Sample organizations can still be reset.
create or replace function public.reset_demo_data() returns void language plpgsql security definer set search_path = public as $$
declare oid uuid := public.current_org_id();
begin
  if oid is null or not public.is_org_admin() or oid = public.home_org_id() or not exists (select 1 from public.organizations o where o.id = oid and o.template in ('retail', 'fintech')) then raise exception 'not allowed'; end if;
  delete from public.tp_evaluations where organization_id = oid;
  delete from public.tp_services where organization_id = oid;
  delete from public.tp_providers where organization_id = oid;
  delete from public.ro_records where organization_id = oid;
  delete from public.ro_finalized_risks where organization_id = oid;
  delete from public.ro_reports where organization_id = oid;
  delete from public.ro_sequences where organization_id = oid;
  perform public.reset_demo_data_core();
end $$;

-- ===== who may run what =====
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname like 'tp\_%' loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.proname in ('tp_my_unit', 'tp_start', 'tp_save', 'tp_complete', 'tp_reevaluate', 'tp_cancel', 'tp_use_params', 'tp_save_params') then execute format('grant execute on function %s to authenticated', f.sig); end if;
  end loop;
end $$;
