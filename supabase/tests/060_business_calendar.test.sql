begin;
select plan(4);
create temporary table _cal as select id from public.business_calendars where is_default limit 1;

-- Sexta 27/11/2026 17:00 + 120 min úteis → segunda 30/11 09:00
select is(
  private.add_business_minutes('2026-11-27 17:00:00-03', 120, (select id from _cal)),
  '2026-11-30 09:00:00-03'::timestamptz, 'horas úteis atravessam o fim de semana'
);
-- Quinta 19/11/2026 17:30 + 60 → sexta 20/11 é feriado → segunda 23/11 08:30
select is(
  private.add_business_minutes('2026-11-19 17:30:00-03', 60, (select id from _cal)),
  '2026-11-23 08:30:00-03'::timestamptz, 'feriado é pulado'
);
-- Antes do corte: mesmo dia
select is(
  private.same_business_day_cutoff('2026-11-30 10:00:00-03', (select id from _cal)),
  '2026-11-30 16:00:00-03'::timestamptz, 'decisão no mesmo dia útil antes do corte'
);
-- Depois do corte: próximo dia útil
select is(
  private.same_business_day_cutoff('2026-11-30 16:30:00-03', (select id from _cal)),
  '2026-12-01 16:00:00-03'::timestamptz, 'depois do corte passa para o próximo dia útil'
);
select * from finish();
rollback;
