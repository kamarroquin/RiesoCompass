-- PRISMA phase 1 (RF-07): code catalogs of the operational risk event database (BDD RO) and the equivalences from the
-- organization's own business lines and risk factors to those codes. Additive only: no existing catalog or risk changes.

create table public.ro_catalog (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  kind text not null check (kind in ('process', 'associated_risk', 'business_line_group', 'business_line', 'municipality_group', 'municipality', 'currency')),
  code text not null check (code ~ '^[0-9]{1,10}$'),
  label text not null check (char_length(btrim(label)) between 1 and 300),
  parent_code text,
  active boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  unique (organization_id, kind, code)
);
comment on table public.ro_catalog is 'BDD RO codes supplied by GAR (Catalogos P2.xlsx). Codes are text and never change; administrators correct labels or deactivate entries.';

create or replace function public.touch_ro_catalog() returns trigger language plpgsql set search_path = public as $$
begin
  new.label := btrim(new.label);
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
create trigger ro_catalog_touch before update on public.ro_catalog for each row execute function public.touch_ro_catalog();

-- Entries come only from seed_ro_catalog; the API may correct a label or deactivate an entry, never add, delete or re-code.
revoke all on public.ro_catalog from public, anon, authenticated;
grant select, update (label, active) on public.ro_catalog to authenticated;
grant all on public.ro_catalog to service_role;
alter table public.ro_catalog enable row level security;
create policy "read ro catalog" on public.ro_catalog for select to authenticated using (organization_id = (select public.current_org_id()));
create policy "admin update ro catalog" on public.ro_catalog for update to authenticated
  using (organization_id = (select public.current_org_id()) and (select public.is_org_admin()))
  with check (organization_id = (select public.current_org_id()));

-- ===== equivalences =====
create table public.ro_business_line_map (
  business_line_id uuid primary key references public.business_lines(id) on delete cascade,
  organization_id uuid not null default public.current_org_id() references public.organizations(id) on delete cascade,
  kind text not null default 'business_line' check (kind = 'business_line'),
  code text not null,
  auto boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  foreign key (organization_id, kind, code) references public.ro_catalog (organization_id, kind, code)
);
comment on column public.ro_business_line_map.auto is 'Set by an exact name match, not by a person.';
create index ro_business_line_map_code_idx on public.ro_business_line_map (organization_id, kind, code);

create or replace function public.check_ro_line_map() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.business_lines b where b.id = new.business_line_id and b.organization_id = new.organization_id) then
    raise exception 'business line not found in this organization';
  end if;
  if not exists (select 1 from public.ro_catalog c where c.organization_id = new.organization_id and c.kind = 'business_line' and c.code = new.code and c.active) then
    raise exception 'business line code not in the BDD RO catalog';
  end if;
  new.auto := coalesce(current_setting('app.ro_auto_map', true), '') = '1';
  new.updated_at := now();
  new.updated_by := case when new.auto then null else auth.uid() end;
  return new;
end $$;
create trigger ro_line_map_check before insert or update on public.ro_business_line_map for each row execute function public.check_ro_line_map();

revoke all on public.ro_business_line_map from public, anon, authenticated;
grant select, insert, update, delete on public.ro_business_line_map to authenticated;
grant all on public.ro_business_line_map to service_role;
alter table public.ro_business_line_map enable row level security;
create policy "read ro line map" on public.ro_business_line_map for select to authenticated using (organization_id = (select public.current_org_id()));
create policy "admin insert ro line map" on public.ro_business_line_map for insert to authenticated
  with check (organization_id = (select public.current_org_id()) and (select public.is_org_admin()));
create policy "admin update ro line map" on public.ro_business_line_map for update to authenticated
  using (organization_id = (select public.current_org_id()) and (select public.is_org_admin()))
  with check (organization_id = (select public.current_org_id()));
create policy "admin delete ro line map" on public.ro_business_line_map for delete to authenticated
  using (organization_id = (select public.current_org_id()) and (select public.is_org_admin()));

-- Risk factors: 1 people, 2 internal processes, 3 information technology, 4 external factors.
alter table public.risk_factors add column ro_code text check (ro_code in ('1', '2', '3', '4'));
comment on column public.risk_factors.ro_code is 'BDD RO factor code. Null = no equivalence yet.';

-- Maps a line only when exactly one active catalog line has its name (ignoring case, accents and repeated spaces).
create or replace function public.auto_map_ro_line(_line uuid) returns void language plpgsql security definer set search_path = public as $$
declare b public.business_lines; v_codes text[];
begin
  select * into b from public.business_lines where id = _line;
  if not found or exists (select 1 from public.ro_business_line_map where business_line_id = _line) then return; end if;
  select array_agg(c.code) into v_codes from public.ro_catalog c
    where c.organization_id = b.organization_id and c.kind = 'business_line' and c.active and public.norm_name(c.label) = public.norm_name(b.name);
  if coalesce(array_length(v_codes, 1), 0) <> 1 then return; end if;
  perform set_config('app.ro_auto_map', '1', true);
  insert into public.ro_business_line_map (business_line_id, organization_id, code) values (b.id, b.organization_id, v_codes[1]);
  perform set_config('app.ro_auto_map', '', true);
end $$;

-- ===== catalog data: exact codes and texts from Catalogos P2.xlsx (416 rows). Repeatable; keeps labels corrected later. =====
create or replace function public.seed_ro_catalog(_org uuid) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into public.ro_catalog (organization_id, kind, code, label, parent_code)
  select _org, v.kind, v.code, v.label, v.parent_code from (values
    ('process','1','Desarrollo, diseño y mantenimiento de productos y servicios',null),
    ('process','2','Captura y documentación de las transacciones',null),
    ('process','3','Entrega de productos y servicios',null),
    ('process','4','Registro contable de transacciones',null),
    ('process','5','Gestión de recursos humanos',null),
    ('process','6','Gestión de la tecnología de información',null),
    ('process','7','Gestión de proveedores',null),
    ('process','8','Gestión de activos físicos',null),
    ('process','9','Gestión de riesgos y continuidad de negocio',null),
    ('process','10','Gestión legal',null),
    ('process','11','Gestión de cumplimiento',null),
    ('process','12','Gestión de auditoría',null),
    ('process','13','Gestión de proyectos',null),
    ('process','14','Gestión financiera y contable',null),
    ('process','15','Otro proceso o área con la que guarda relación el evento',null),
    ('associated_risk','1','Riesgo de crédito -RC-',null),
    ('associated_risk','2','Riesgo de liquidez -RL-',null),
    ('associated_risk','3','Riesgo de mercado -RM-',null),
    ('associated_risk','4','Riesgo estratégico -RE-',null),
    ('associated_risk','5','Riesgo legal -RLE-',null),
    ('associated_risk','6','Riesgo tecnológico -RT-',null),
    ('associated_risk','7','Riesgo de reputación -RR-',null),
    ('associated_risk','8','Otro tipo de riesgo asociado',null),
    ('business_line_group','1','FINANZAS CORPORATIVAS',null),
    ('business_line_group','2','NEGOCIACIÓN Y VENTAS',null),
    ('business_line_group','3','BANCA MINORISTA',null),
    ('business_line_group','4','BANCA COMERCIAL',null),
    ('business_line_group','5','PAGOS Y LIQUIDACIÓN',null),
    ('business_line_group','6','SERVICIOS DE AGENCIA',null),
    ('business_line_group','7','ADMINISTRACIÓN DE ACTIVOS',null),
    ('business_line_group','8','INTERMEDIACIÓN MINORISTA',null),
    ('business_line','11','Finanzas corporativas','1'),
    ('business_line','12','Finanzas de administraciones municipales y de gobierno','1'),
    ('business_line','13','Banca de inversión','1'),
    ('business_line','14','Servicios de asesoramiento','1'),
    ('business_line','21','Ventas','2'),
    ('business_line','22','Creación de mercado','2'),
    ('business_line','23','Posiciones propias','2'),
    ('business_line','24','Tesorería','2'),
    ('business_line','31','Banca minorista','3'),
    ('business_line','32','Banca privada','3'),
    ('business_line','33','Servicio de tarjetas','3'),
    ('business_line','41','Banca comercial','4'),
    ('business_line','51','Clientes externos','5'),
    ('business_line','61','Custodia','6'),
    ('business_line','62','Agencia para empresas','6'),
    ('business_line','63','Fideicomisos de empresas','6'),
    ('business_line','71','Administración discrecional de fondos','7'),
    ('business_line','72','Administración no discrecional de fondos','7'),
    ('business_line','81','Intermediación minorista','8'),
    ('municipality_group','1001','GUATEMALA',null),
    ('municipality_group','1101','ALTA VERAPAZ',null),
    ('municipality_group','1102','ALTA VERAPAZ',null),
    ('municipality_group','1201','IZABAL',null),
    ('municipality_group','1202','CHIQUIMULA',null),
    ('municipality_group','1203','ZACAPA',null),
    ('municipality_group','1204','EL PROGRESO',null),
    ('municipality_group','1301','JUTIAPA',null),
    ('municipality_group','1302','JALAPA',null),
    ('municipality_group','1303','SANTA',null),
    ('municipality_group','1401','CHIMALTENANGO',null),
    ('municipality_group','1402','SACATEPÉQUEZ',null),
    ('municipality_group','1403','ESCUINTLA',null),
    ('municipality_group','1501','SAN MARCOS',null),
    ('municipality_group','1502','QUETZALTENANGO',null),
    ('municipality_group','1503','TOTONICAPÁN',null),
    ('municipality_group','1504','SOLOLÁ',null),
    ('municipality_group','1505','RETALHULEU',null),
    ('municipality_group','1506','SUCHITEPÉQUEZ',null),
    ('municipality_group','1601','HUEHUETENANGO',null),
    ('municipality_group','1602','QUICHÉ',null),
    ('municipality_group','1701','PETEN',null),
    ('municipality','100101','AMATITLÁN','1001'),
    ('municipality','100102','CHINAUTLA','1001'),
    ('municipality','100103','CHUARRANCHO','1001'),
    ('municipality','100104','FRAIJANES','1001'),
    ('municipality','100105','GUATEMALA','1001'),
    ('municipality','100106','MIXCO','1001'),
    ('municipality','100107','PALENCIA','1001'),
    ('municipality','100108','SAN JOSÉ DEL GOLFO','1001'),
    ('municipality','100109','SAN JOSÉ PINULA','1001'),
    ('municipality','100110','SAN JUAN SACATEPÉQUEZ','1001'),
    ('municipality','100111','SAN MIGUEL PETAPA','1001'),
    ('municipality','100112','SAN PEDRO AYAMPUC','1001'),
    ('municipality','100113','SAN PEDRO SACATEPÉQUEZ','1001'),
    ('municipality','100114','SAN RAYMUNDO','1001'),
    ('municipality','100115','SANTA CATARINA PINULA','1001'),
    ('municipality','100116','VILLA CANALES','1001'),
    ('municipality','100117','VILLA NUEVA','1001'),
    ('municipality','110101','CAHABÓN','1101'),
    ('municipality','110102','CHAHAL','1101'),
    ('municipality','110103','CHISEC','1101'),
    ('municipality','110104','COBAN','1101'),
    ('municipality','110105','FRAY BARTOLOMÉ DE LAS CASAS','1101'),
    ('municipality','110106','LANQUÍN','1101'),
    ('municipality','110107','PANZOS','1101'),
    ('municipality','110108','SAN CRISTÓBAL VERAPAZ','1101'),
    ('municipality','110109','SAN JUAN CHAMELCO','1101'),
    ('municipality','110110','SAN PEDRO CARCHÁ','1101'),
    ('municipality','110111','SANTA CRUZ VERAPAZ','1101'),
    ('municipality','110112','SENAHÚ','1101'),
    ('municipality','110113','TACTIC','1101'),
    ('municipality','110114','TAMAHU','1101'),
    ('municipality','110115','TUCURÚ','1101'),
    ('municipality','110116','SANTA CATALINA LA TINTA','1101'),
    ('municipality','110117','RAXRUHÁ','1101'),
    ('municipality','110201','CUBULCO','1102'),
    ('municipality','110202','EL CHOL','1102'),
    ('municipality','110203','GRANADOS','1102'),
    ('municipality','110204','PURULHÁ','1102'),
    ('municipality','110205','RABINAL','1102'),
    ('municipality','110206','SALAMÁ','1102'),
    ('municipality','110207','SAN JERÓNIMO','1102'),
    ('municipality','110208','SAN MIGUEL CHICAJ','1102'),
    ('municipality','120101','EL ESTOR','1201'),
    ('municipality','120102','LIVINGSTON','1201'),
    ('municipality','120103','LOS AMATES','1201'),
    ('municipality','120104','MORALES','1201'),
    ('municipality','120105','PUERTO BARRIOS','1201'),
    ('municipality','120201','CAMOTÁN','1202'),
    ('municipality','120202','CHIQUIMULA','1202'),
    ('municipality','120203','CONCEPCIÓN LAS MINAS','1202'),
    ('municipality','120204','ESQUIPULAS','1202'),
    ('municipality','120205','IPALA','1202'),
    ('municipality','120206','JOCOTÁN','1202'),
    ('municipality','120207','OLOPA','1202'),
    ('municipality','120208','QUEZALTEPEQUE','1202'),
    ('municipality','120209','SAN JACINTO','1202'),
    ('municipality','120210','SAN JOSÉ LA ARADA','1202'),
    ('municipality','120211','SAN JUAN ERMITA','1202'),
    ('municipality','120301','CABAÑAS','1203'),
    ('municipality','120302','ESTANZUELA','1203'),
    ('municipality','120303','GUALÁN','1203'),
    ('municipality','120304','HUITE','1203'),
    ('municipality','120305','LA UNIÓN','1203'),
    ('municipality','120306','RIO HONDO','1203'),
    ('municipality','120307','SAN DIEGO','1203'),
    ('municipality','120308','TECULUTÁN','1203'),
    ('municipality','120309','USUMATLÁN','1203'),
    ('municipality','120310','ZACAPA','1203'),
    ('municipality','120311','SAN JORGE','1203'),
    ('municipality','120401','EL JÍCARO','1204'),
    ('municipality','120402','GUASTATOYA','1204'),
    ('municipality','120403','MORAZÁN','1204'),
    ('municipality','120404','SAN AGUSTÍN ACASAGUASTLÁN','1204'),
    ('municipality','120405','SAN ANTONIO LA PAZ','1204'),
    ('municipality','120406','SAN CRISTÓBAL ACASAGUASTLÁN','1204'),
    ('municipality','120407','SANARATE','1204'),
    ('municipality','120408','SANSARE','1204'),
    ('municipality','130101','AGUA BLANCA','1301'),
    ('municipality','130102','ASUNCIÓN MITA','1301'),
    ('municipality','130103','ATESCATEMPA','1301'),
    ('municipality','130104','COMAPA','1301'),
    ('municipality','130105','CONGUACO','1301'),
    ('municipality','130106','EL ADELANTO','1301'),
    ('municipality','130107','EL PROGRESO','1301'),
    ('municipality','130108','JALPATAGUA','1301'),
    ('municipality','130109','JERÉZ','1301'),
    ('municipality','130110','JUTIAPA','1301'),
    ('municipality','130111','MOYUTA','1301'),
    ('municipality','130112','PASACO','1301'),
    ('municipality','130113','QUEZADA','1301'),
    ('municipality','130114','SAN JOSÉ ACATEMPA','1301'),
    ('municipality','130115','SANTA CATARINA MITA','1301'),
    ('municipality','130116','YUPILTEPEQUE','1301'),
    ('municipality','130117','ZAPOTITLÁN','1301'),
    ('municipality','130201','JALAPA','1302'),
    ('municipality','130202','MATAQUESCUINTLA','1302'),
    ('municipality','130203','MONJAS','1302'),
    ('municipality','130204','SAN CARLOS ALZATATE','1302'),
    ('municipality','130205','SAN LUIS JILOTEPEQUE','1302'),
    ('municipality','130206','SAN MANUEL CHAPARRÓN','1302'),
    ('municipality','130207','SAN PEDRO PINULA','1302'),
    ('municipality','130301','BARBERENA','1303'),
    ('municipality','130302','CASILLAS','1303'),
    ('municipality','130303','CHIQUIMULILLA','1303'),
    ('municipality','130304','CUILAPA','1303'),
    ('municipality','130305','GUAZACAPÁN','1303'),
    ('municipality','130306','NUEVA SANTA ROSA','1303'),
    ('municipality','130307','ORATORIO','1303'),
    ('municipality','130308','PUEBLO NUEVO VIÑAS','1303'),
    ('municipality','130309','SAN JUAN TECUACO','1303'),
    ('municipality','130310','SAN RAFAEL LAS FLORES','1303'),
    ('municipality','130311','SANTA CRUZ NARANJO','1303'),
    ('municipality','130312','SANTA MARÍA IXHUATÁN','1303'),
    ('municipality','130313','SANTA ROSA DE LIMA','1303'),
    ('municipality','130314','TAXISCO','1303'),
    ('municipality','140101','ACATENANGO','1401'),
    ('municipality','140102','CHIMALTENANGO','1401'),
    ('municipality','140103','EL TEJAR','1401'),
    ('municipality','140104','PARRAMOS','1401'),
    ('municipality','140105','PATZICIA','1401'),
    ('municipality','140106','PATZÚN','1401'),
    ('municipality','140107','SAN ANDRÉS ITZAPA','1401'),
    ('municipality','140108','SAN JOSÉ POAQUIL','1401'),
    ('municipality','140109','SAN JUAN COMALAPA','1401'),
    ('municipality','140110','SAN MARTÍN JILOTEPEQUE','1401'),
    ('municipality','140111','SAN MIGUEL POCHUTA','1401'),
    ('municipality','140112','SAN PEDRO YEPOCAPA','1401'),
    ('municipality','140113','SANTA APOLONIA','1401'),
    ('municipality','140114','SANTA CRUZ BALANYA','1401'),
    ('municipality','140115','TECPÁN','1401'),
    ('municipality','140116','ZARAGOZA','1401'),
    ('municipality','140201','ALOTENANGO','1402'),
    ('municipality','140202','ANTIGUA GUATEMALA','1402'),
    ('municipality','140203','CIUDAD VIEJA','1402'),
    ('municipality','140204','JOCOTENANGO','1402'),
    ('municipality','140205','MAGDALENA MILPAS ALTAS','1402'),
    ('municipality','140206','PASTORES','1402'),
    ('municipality','140207','SAN ANTONIO AGUAS CALIENTES','1402'),
    ('municipality','140208','SAN BARTOLOMÉ MILPAS ALTAS','1402'),
    ('municipality','140209','SAN LUCAS SACATEPÉQUEZ','1402'),
    ('municipality','140210','SAN MIGUEL DUEÑAS','1402'),
    ('municipality','140211','SANTA CATARINA BARAHONA','1402'),
    ('municipality','140212','SANTA LUCÍA MILPAS ALTAS','1402'),
    ('municipality','140213','SANTA MARÍA DE JESÚS','1402'),
    ('municipality','140214','SANTIAGO SACATEPÉQUEZ','1402'),
    ('municipality','140215','SANTO DOMINGO XENACOJ','1402'),
    ('municipality','140216','SUMPANGO','1402'),
    ('municipality','140301','ESCUINTLA','1403'),
    ('municipality','140302','GUANAGAZAPA','1403'),
    ('municipality','140303','IZTAPA','1403'),
    ('municipality','140304','LA DEMOCRACIA','1403'),
    ('municipality','140305','LA GOMERA','1403'),
    ('municipality','140306','MASAGUA','1403'),
    ('municipality','140307','NUEVA CONCEPCIÓN','1403'),
    ('municipality','140308','PALÍN','1403'),
    ('municipality','140309','PUERTO DE SAN JOSÉ','1403'),
    ('municipality','140310','SAN VICENTE PACAYA','1403'),
    ('municipality','140311','SANTA LUCÍA COTZUMALGUAPA','1403'),
    ('municipality','140312','SIQUINALÁ','1403'),
    ('municipality','140313','TIQUISATE','1403'),
    ('municipality','140314','SIPACATE','1403'),
    ('municipality','150101','AYUTLA','1501'),
    ('municipality','150102','CATARINA','1501'),
    ('municipality','150103','COMITANCILLO','1501'),
    ('municipality','150104','CONCEPCIÓN TUTUAPA','1501'),
    ('municipality','150105','EL QUETZAL','1501'),
    ('municipality','150106','EL RODEO','1501'),
    ('municipality','150107','EL TUMBADOR','1501'),
    ('municipality','150108','ESQUIPULAS PALO GORDO','1501'),
    ('municipality','150109','IXCHIGUÁN','1501'),
    ('municipality','150110','LA REFORMA','1501'),
    ('municipality','150111','MALACATÁN','1501'),
    ('municipality','150112','NUEVO PROGRESO','1501'),
    ('municipality','150113','OCOS','1501'),
    ('municipality','150114','PAJAPITA','1501'),
    ('municipality','150115','RÍO BLANCO','1501'),
    ('municipality','150116','SAN ANTONIO SACATEPÉQUEZ','1501'),
    ('municipality','150117','SAN CRISTÓBAL CUCHO','1501'),
    ('municipality','150118','SAN JOSÉ OJETENAM','1501'),
    ('municipality','150119','SAN LORENZO','1501'),
    ('municipality','150120','SAN MARCOS','1501'),
    ('municipality','150121','SAN MIGUEL IXTAHUACÁN','1501'),
    ('municipality','150122','SAN PABLO','1501'),
    ('municipality','150123','SAN PEDRO SACATEPÉQUEZ','1501'),
    ('municipality','150124','SAN RAFAEL PIE DE LA CUESTA','1501'),
    ('municipality','150125','SIBINAL','1501'),
    ('municipality','150126','SIPACAPA','1501'),
    ('municipality','150127','TACANÁ','1501'),
    ('municipality','150128','TAJUMULCO','1501'),
    ('municipality','150129','TEJUTLA','1501'),
    ('municipality','150130','TECÚN UMÁN (ciudad del municipio de Ayutla)','1501'),
    ('municipality','150131','LA BLANCA','1501'),
    ('municipality','150201','ALMOLONGA','1502'),
    ('municipality','150202','CABRICÁN','1502'),
    ('municipality','150203','CAJOLA','1502'),
    ('municipality','150204','CANTEL','1502'),
    ('municipality','150205','COATEPEQUE','1502'),
    ('municipality','150206','COLOMBA','1502'),
    ('municipality','150207','CONCEPCIÓN CHIQUIRICHAPA','1502'),
    ('municipality','150208','EL PALMAR','1502'),
    ('municipality','150209','FLORES COSTA CUCA','1502'),
    ('municipality','150210','GÉNOVA','1502'),
    ('municipality','150211','HUITÁN','1502'),
    ('municipality','150212','LA ESPERANZA','1502'),
    ('municipality','150213','OLINTEPEQUE','1502'),
    ('municipality','150214','PALESTINA DE LOS ALTOS','1502'),
    ('municipality','150215','QUEZALTENANGO','1502'),
    ('municipality','150216','SALCAJÁ','1502'),
    ('municipality','150217','SAN CARLOS SIJA','1502'),
    ('municipality','150218','SAN FRANCISCO LA UNIÓN','1502'),
    ('municipality','150219','SAN JUAN OSTUNCALCO','1502'),
    ('municipality','150220','SAN MARTÍN SACATEPÉQUEZ','1502'),
    ('municipality','150221','SAN MATEO','1502'),
    ('municipality','150222','SAN MIGUEL SIGUILÁ','1502'),
    ('municipality','150223','SIBILIA','1502'),
    ('municipality','150224','ZUNIL','1502'),
    ('municipality','150301','MOMOSTENANGO','1503'),
    ('municipality','150302','SAN ANDRÉS XECUL','1503'),
    ('municipality','150303','SAN BARTOLO','1503'),
    ('municipality','150304','SAN CRISTÓBAL TOTONICAPÁN','1503'),
    ('municipality','150305','SAN FRANCISCO EL ALTO','1503'),
    ('municipality','150306','SANTA LUCÍA LA REFORMA','1503'),
    ('municipality','150307','SANTA MARÍA CHIQUIMULA','1503'),
    ('municipality','150308','TOTONICAPÁN','1503'),
    ('municipality','150401','CONCEPCIÓN','1504'),
    ('municipality','150402','NAHUALÁ','1504'),
    ('municipality','150403','PANAJACHEL','1504'),
    ('municipality','150404','SAN ANDRÉS SEMETABAJ','1504'),
    ('municipality','150405','SAN ANTONIO PALOPÓ','1504'),
    ('municipality','150406','SAN JOSÉ CHACAYA','1504'),
    ('municipality','150407','SAN JUAN LA LAGUNA','1504'),
    ('municipality','150408','SAN LUCAS TOLIMÁN','1504'),
    ('municipality','150409','SAN MARCOS LA LAGUNA','1504'),
    ('municipality','150410','SAN PABLO LA LAGUNA','1504'),
    ('municipality','150411','SAN PEDRO LA LAGUNA','1504'),
    ('municipality','150412','SANTA CATARINA IXTAHUACÁN','1504'),
    ('municipality','150413','SANTA CATARINA PALOPÓ','1504'),
    ('municipality','150414','SANTA CLARA LA LAGUNA','1504'),
    ('municipality','150415','SANTA CRUZ LA LAGUNA','1504'),
    ('municipality','150416','SANTA LUCÍA UTATLÁN','1504'),
    ('municipality','150417','SANTA MARÍA VISITACIÓN','1504'),
    ('municipality','150418','SANTIAGO ATITLÁN','1504'),
    ('municipality','150419','SOLOLÁ','1504'),
    ('municipality','150501','ASINTAL','1505'),
    ('municipality','150502','CHAMPERICO','1505'),
    ('municipality','150503','NUEVO SAN CARLOS','1505'),
    ('municipality','150504','RETALHULEU','1505'),
    ('municipality','150505','SAN ANDRÉS VILLA SECA','1505'),
    ('municipality','150506','SANTA CRUZ MULUA','1505'),
    ('municipality','150507','SAN FELIPE','1505'),
    ('municipality','150508','SAN MARTÍN ZAPOTITLÁN','1505'),
    ('municipality','150509','SAN SEBASTIÁN','1505'),
    ('municipality','150601','CHICACAO','1506'),
    ('municipality','150602','CUYOTENANGO','1506'),
    ('municipality','150603','MAZATENANGO','1506'),
    ('municipality','150604','PATULUL','1506'),
    ('municipality','150605','PUEBLO NUEVO','1506'),
    ('municipality','150606','RÍO BRAVO','1506'),
    ('municipality','150607','SAMAYAC','1506'),
    ('municipality','150608','SAN ANTONIO SUCHITEPÉQUEZ','1506'),
    ('municipality','150609','SAN BERNARDINO','1506'),
    ('municipality','150610','SAN FRANCISCO ZAPOTITLÁN','1506'),
    ('municipality','150611','SAN GABRIEL','1506'),
    ('municipality','150612','SAN JOSÉ EL ÍDOLO','1506'),
    ('municipality','150613','SAN JUAN BAUTISTA','1506'),
    ('municipality','150614','SAN LORENZO','1506'),
    ('municipality','150615','SAN MIGUEL PANAN','1506'),
    ('municipality','150616','SAN PABLO JOCOPILAS','1506'),
    ('municipality','150617','SANTA BÁRBARA','1506'),
    ('municipality','150618','SANTO DOMINGO SUCHITEPÉQUEZ','1506'),
    ('municipality','150619','SANTO TOMÁS LA UNIÓN','1506'),
    ('municipality','150620','ZUNILITO','1506'),
    ('municipality','150621','SAN JOSÉ LA MÁQUINA','1506'),
    ('municipality','160101','AGUACATÁN','1601'),
    ('municipality','160102','BARILLAS','1601'),
    ('municipality','160103','CHIANTLA','1601'),
    ('municipality','160104','COLOTENANGO','1601'),
    ('municipality','160105','CONCEPCIÓN','1601'),
    ('municipality','160106','CUILCO','1601'),
    ('municipality','160107','HUEHUETENANGO','1601'),
    ('municipality','160108','IXTAHUACÁN','1601'),
    ('municipality','160109','JACALTENANGO','1601'),
    ('municipality','160110','LA DEMOCRACIA','1601'),
    ('municipality','160111','LA LIBERTAD','1601'),
    ('municipality','160112','MALACATANCITO','1601'),
    ('municipality','160113','NENTON','1601'),
    ('municipality','160114','SAN ANTONIO HUISTA','1601'),
    ('municipality','160115','SAN GASPAR IXCHIL','1601'),
    ('municipality','160116','SAN JUAN ATITLÁN','1601'),
    ('municipality','160117','SAN JUAN IXCOY','1601'),
    ('municipality','160118','SAN MATEO IXTATAN','1601'),
    ('municipality','160119','SAN MIGUEL ACATÁN','1601'),
    ('municipality','160120','SAN PEDRO NECTA','1601'),
    ('municipality','160121','SAN RAFAEL LA INDEPENDENCIA','1601'),
    ('municipality','160122','SAN RAFAEL PETZAL','1601'),
    ('municipality','160123','SAN SEBASTIÁN COATAN','1601'),
    ('municipality','160124','SAN SEBASTIÁN HUEHUETENANGO','1601'),
    ('municipality','160125','SANTA ANA HUISTA','1601'),
    ('municipality','160126','SANTA BÁRBARA','1601'),
    ('municipality','160127','SANTA EULALIA','1601'),
    ('municipality','160128','SANTIAGO CHIMALTENANGO','1601'),
    ('municipality','160129','SOLOMA','1601'),
    ('municipality','160130','TECTITLÁN','1601'),
    ('municipality','160131','TODOS SANTOS CUCHUMATANES','1601'),
    ('municipality','160132','UNIÓN CANTINIL','1601'),
    ('municipality','160133','PETATÁN','1601'),
    ('municipality','160201','CANILLA','1602'),
    ('municipality','160202','CHAJUL','1602'),
    ('municipality','160203','CHICAMÁN','1602'),
    ('municipality','160204','CHICHÉ','1602'),
    ('municipality','160205','CHICHICASTENANGO','1602'),
    ('municipality','160206','CHINIQUÉ','1602'),
    ('municipality','160207','CUNEN','1602'),
    ('municipality','160208','IXCÁN','1602'),
    ('municipality','160209','JOYABAJ','1602'),
    ('municipality','160210','NEBAJ','1602'),
    ('municipality','160211','PACHALÚN','1602'),
    ('municipality','160212','PATZITE','1602'),
    ('municipality','160213','SACAPULAS','1602'),
    ('municipality','160214','SAN ANDRÉS SALCABAJA','1602'),
    ('municipality','160215','SAN ANTONIO ILOTENANGO','1602'),
    ('municipality','160216','SAN BARTOLOMÉ JOCOTENANGO','1602'),
    ('municipality','160217','SAN JUAN COTZAL','1602'),
    ('municipality','160218','SAN MIGUEL USPANTÁN','1602'),
    ('municipality','160219','SAN PEDRO JOCOPILAS','1602'),
    ('municipality','160220','SANTA CRUZ DEL QUICHÉ','1602'),
    ('municipality','160221','ZACUALPA','1602'),
    ('municipality','170101','DOLORES','1701'),
    ('municipality','170102','FLORES','1701'),
    ('municipality','170103','LA LIBERTAD','1701'),
    ('municipality','170104','MELCHOR DE MENCOS','1701'),
    ('municipality','170105','POPTÚN','1701'),
    ('municipality','170106','SAN ANDRÉS','1701'),
    ('municipality','170107','SAN BENITO','1701'),
    ('municipality','170108','SAN FRANCISCO','1701'),
    ('municipality','170109','SAN JOSÉ','1701'),
    ('municipality','170110','SAN LUIS','1701'),
    ('municipality','170111','SANTA ANA','1701'),
    ('municipality','170112','SAYAXCHE','1701'),
    ('municipality','170113','SANTA ELENA (ciudad del municipio de Flores)','1701'),
    ('municipality','170114','LAS CRUCES','1701'),
    ('municipality','170115','EL CHAL','1701'),
    ('currency','1','Nacional',null),
    ('currency','2','Extranjera',null)
  ) v(kind, code, label, parent_code)
  on conflict (organization_id, kind, code) do nothing;
end $$;

create or replace function public.ro_setup_organization() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.seed_ro_catalog(new.id);
  return null;
end $$;
create trigger organizations_ro_setup after insert on public.organizations for each row execute function public.ro_setup_organization();

create or replace function public.ro_setup_line() returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.auto_map_ro_line(new.id);
  return null;
end $$;
create trigger business_lines_ro_setup after insert on public.business_lines for each row execute function public.ro_setup_line();

create or replace function public.ro_factor_code(_name text) returns text language sql immutable set search_path = public as $$
  select case public.norm_name(_name)
    when 'recursos humanos' then '1' when 'personas' then '1' when 'procesos internos' then '2' when 'procesos' then '2'
    when 'tecnologia de la informacion' then '3' when 'tecnologia de informacion' then '3' when 'tecnologia' then '3'
    when 'factores externos' then '4' when 'eventos externos' then '4' end
$$;
create or replace function public.ro_setup_factor() returns trigger language plpgsql set search_path = public as $$
begin
  new.ro_code := coalesce(new.ro_code, public.ro_factor_code(new.name));
  return new;
end $$;
create trigger risk_factors_ro_setup before insert on public.risk_factors for each row execute function public.ro_setup_factor();

revoke execute on function public.seed_ro_catalog(uuid), public.auto_map_ro_line(uuid), public.ro_setup_organization(), public.ro_setup_line(),
  public.ro_setup_factor(), public.check_ro_line_map(), public.touch_ro_catalog() from public, anon, authenticated;

-- ===== existing organizations =====
select public.seed_ro_catalog(id) from public.organizations;
select public.auto_map_ro_line(id) from public.business_lines;
update public.risk_factors set ro_code = public.ro_factor_code(name) where ro_code is null;
