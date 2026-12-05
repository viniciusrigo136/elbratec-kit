# Runbook: rollback de migração

Migrações são só para frente (CLAUDE.md). Existem dois caminhos, nessa ordem de preferência:

1. **Migração corretiva** (sem perda de dados): nova migração que desfaz/ajusta o efeito da anterior (`supabase migration new corrige_<nome>`), testada localmente (`pnpm db:reset && pnpm test:db`) e aplicada pelo workflow. É o caminho normal para erro de lógica, permissão ou índice.
2. **Restauração** (quando a migração destruiu ou corrompeu dados): seguir `restaurar-backup.md` para o ponto **anterior** à implantação. Ensaiado em `scripts/ops/ensaio-backup.sh`: uma alteração de esquema e de dados aplicada depois do backup desaparece no banco restaurado, que mantém as contagens, RLS forçada, políticas e protocolos únicos.

Antes de toda implantação em produção:

- dump lógico guardado (restaurar-backup.md);
- revisar o `db push --dry-run` no log do workflow;
- migração destrutiva só com aprovação expressa registrada.
