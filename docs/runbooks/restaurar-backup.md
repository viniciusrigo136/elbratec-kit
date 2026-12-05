# Runbook: restaurar backup

**Ensaiado localmente** com `bash scripts/ops/ensaio-backup.sh` (dump → restauração em banco separado → conferências de contagem, RLS, políticas, migração e unicidade de protocolos).

## Opções no Supabase gerenciado

- **Backup diário** do plano: restauração do projeto inteiro para o ponto do backup.
- **PITR** (recuperação a um instante; complemento pago, D-27): escolher o minuto anterior ao problema.
- **Dump lógico próprio** (recomendado antes de cada implantação em produção): `supabase db dump` / `pg_dump -Fc` guardado fora do projeto.

## Roteiro

1. Declarar incidente; **parar o worker** (`docker compose stop worker`) para não processar filas durante a restauração.
2. Escolher o ponto de restauração e registrar o porquê. Avisar a equipe que dados criados depois desse ponto precisarão ser reconciliados (mensagens recebidas pelo WhatsApp continuam no provedor; webhooks podem ser reenviados).
3. Preferir restaurar em um **projeto novo** quando possível (comparar antes de trocar); trocar a URL/chaves do ambiente para o novo projeto.
4. Depois de restaurar: conferir contagens das tabelas principais, `scripts/ops/revisao-seguranca.sql` (listas vazias), última migração aplicada (`supabase migration list`), senhas dos roles do worker (podem precisar ser redefinidas).
5. Subir o worker, rodar o smoke test, acompanhar filas por 30 minutos.
6. Registrar o resultado e o tempo total (meta de RTO a definir no go/no-go).

Arquivos do Storage: o backup do banco não inclui os objetos; manter replicação/backup do Storage conforme a política aprovada (D-27).
