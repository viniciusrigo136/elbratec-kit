#!/usr/bin/env bash
# Ensaio de backup/restauração e de "rollback" de migração por restauração (TESTES_E_HOMOLOGACAO.md §3.7).
# LOCAL: usa o contêiner do Supabase local. Em homologação, o mesmo roteiro vale com o backup/PITR do projeto
# (docs/runbooks/restaurar-backup.md) — este script nunca toca em produção.
# Uso: bash scripts/ops/ensaio-backup.sh
set -euo pipefail
DB=$(docker ps --format '{{.Names}}' | grep -E '^supabase_db_' | head -1)
[ -n "$DB" ] || { echo "Supabase local não está rodando"; exit 1; }
q() { docker exec "$DB" psql -U supabase_admin -X -v ON_ERROR_STOP=1 -Atq "$@"; }
# Garantia: aconteça o que acontecer, a simulação é desfeita no banco de origem e o banco de ensaio é removido
limpar() {
  q -d postgres -c "do \$\$ begin
    if exists (select 1 from information_schema.columns where table_name='parts' and column_name='ensaio_rollback') then
      update public.parts set name = replace(name, ' (ALTERADO)', ''); alter table public.parts drop column ensaio_rollback;
    end if; end \$\$;" || true
  q -d postgres -c "drop database if exists elb_ensaio_restore" || true
  docker exec "$DB" rm -f /tmp/ensaio.dump || true
}
trap limpar EXIT
TABELAS="tickets ticket_events messages attachments decisions technical_reviews warranty_claims knowledge_versions audit_events commissionings maintenance_records"
contagem() { # $1 = banco
  for t in $TABELAS; do
    s=public; [ "$t" = audit_events ] && s=private
    printf '%s=%s ' "$t" "$(q -d "$1" -c "select count(*) from $s.$t")"
  done
}

echo "1) Backup lógico (pg_dump formato custom) do banco de origem"
docker exec "$DB" pg_dump -U supabase_admin -d postgres -Fc -f /tmp/ensaio.dump
docker exec "$DB" ls -la /tmp/ensaio.dump | awk '{print "   tamanho:", $5, "bytes"}'
ANTES=$(contagem postgres)
[ -n "$ANTES" ] || exit 1
echo "   contagens: $ANTES"

echo "2) Simula migração ruim aplicada DEPOIS do backup (coluna nova + dado alterado)"
q -d postgres -c "alter table public.parts add column ensaio_rollback text; update public.parts set name = name || ' (ALTERADO)';"

echo "3) Restaura o backup em um banco separado (sem tocar no original)"
q -d postgres -c "drop database if exists elb_ensaio_restore"
q -d postgres -c "create database elb_ensaio_restore"
# Erros esperados e inofensivos de objetos globais/extensões do Supabase ficam no log; o que importa são as checagens abaixo
docker exec "$DB" pg_restore -U supabase_admin -d elb_ensaio_restore --no-owner /tmp/ensaio.dump >"${TMPDIR:-/tmp}/ensaio-restore.log" 2>&1 || true
echo "   avisos do pg_restore: $(grep -c 'error' "${TMPDIR:-/tmp}/ensaio-restore.log" || true) (ver ${TMPDIR:-/tmp}/ensaio-restore.log)"

echo "4) Conferências no banco restaurado"
DEPOIS=$(contagem elb_ensaio_restore)
echo "   contagens: $DEPOIS"
[ "$ANTES" = "$DEPOIS" ] && echo "   OK contagens idênticas às do backup" || { echo "   FALHOU contagens diferentes"; FALHA=1; }
COL=$(q -d elb_ensaio_restore -c "select count(*) from information_schema.columns where table_name='parts' and column_name='ensaio_rollback'")
ALT=$(q -d elb_ensaio_restore -c "select count(*) from public.parts where name like '%(ALTERADO)'")
[ "$COL" = 0 ] && [ "$ALT" = 0 ] && echo "   OK migração ruim desfeita pela restauração (sem coluna nova, dados originais)" || { echo "   FALHOU rollback"; FALHA=1; }
RLS=$(q -d elb_ensaio_restore -c "select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not (c.relrowsecurity and c.relforcerowsecurity)")
POL=$(q -d elb_ensaio_restore -c "select count(*) from pg_policies where schemaname='public'")
[ "$RLS" = 0 ] && [ "$POL" -gt 50 ] && echo "   OK RLS forçada em todas as tabelas e $POL políticas restauradas" || { echo "   FALHOU RLS/políticas ($RLS sem RLS, $POL políticas)"; FALHA=1; }
MIG=$(q -d elb_ensaio_restore -c "select max(version) from supabase_migrations.schema_migrations")
echo "   última migração registrada no restaurado: $MIG"
PROT=$(q -d elb_ensaio_restore -c "select count(*) - count(distinct protocol_number) from public.tickets")
[ "$PROT" = 0 ] && echo "   OK números de protocolo únicos" || { echo "   FALHOU protocolos duplicados"; FALHA=1; }

echo "5) Limpeza: desfaz a simulação no banco de origem e remove o banco de ensaio (trap)"
[ -z "${FALHA:-}" ] && echo "Ensaio concluído: backup restaurável e rollback por restauração verificado." || { echo "Ensaio com FALHAS."; exit 1; }
