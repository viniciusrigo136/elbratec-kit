#!/usr/bin/env bash
# Sobe um clamd LOCAL/CI com assinatura de TESTE (EICAR) quando as assinaturas oficiais não estão disponíveis.
# Em produção use o clamd com freshclam (assinaturas oficiais atualizadas) — ver docs/PERMISSOES_E_SEGURANCA.md §7.
# Uso: bash scripts/clamav-teste.sh [diretorio]   → clamd escutando em 127.0.0.1:3310
set -euo pipefail
DIR="${1:-${TMPDIR:-/tmp}/elbratec-clamav}"
mkdir -p "$DIR/db"
EICAR='X5O!P%@AP[4\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'
HEX=$(printf '%s' "$EICAR" | od -An -tx1 | tr -d ' \n')
echo "Eicar-Test-Signature-Local:0:*:${HEX}" > "$DIR/db/teste-local.ndb"
cat > "$DIR/clamd.conf" <<CONF
DatabaseDirectory $DIR/db
TCPSocket 3310
TCPAddr 127.0.0.1
Foreground no
LogFile $DIR/clamd.log
PidFile $DIR/clamd.pid
StreamMaxLength 100M
MaxFileSize 100M
User $(id -un)
CONF
if [ -f "$DIR/clamd.pid" ] && kill -0 "$(cat "$DIR/clamd.pid")" 2>/dev/null; then echo "clamd já está rodando"; exit 0; fi
clamd --config-file="$DIR/clamd.conf"
for i in $(seq 1 30); do
  if printf 'zPING\0' | timeout 2 bash -c 'cat > /dev/tcp/127.0.0.1/3310' 2>/dev/null; then echo "clamd pronto em 127.0.0.1:3310 (assinatura de teste)"; exit 0; fi
  sleep 1
done
echo "clamd não respondeu"; cat "$DIR/clamd.log" || true; exit 1
