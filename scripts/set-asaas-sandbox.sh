#!/usr/bin/env bash
# ⭐⭐ A CHAVE DO SANDBOX DO ASAAS, SEM PASSAR PELO CHAT (Sprint Admin 1, 02/12/2026).
#
# Lei: docs/admin-referencia-v4.html ("CURAS DE FERRO: webhook ganha ASAAS_WEBHOOK_TOKEN no .env").
# Roda NO SERVIDOR, no terminal DO DONO:
#
#   ssh -t root@198.211.103.10 'bash /opt/conta-ia/scripts/set-asaas-sandbox.sh'
#
# O que faz, em ordem (para no primeiro erro, sem tocar no .env se a chave for recusada):
#   1. confere o servidor (hostname contaia-prod) e o .env;
#   2. pede a API key com `read -s` (invisível, fora do history) e valida o formato — SÓ aceita chave
#      de SANDBOX (`$aact_hmlg_...`); chave de produção é RECUSADA (nenhuma cobrança real neste sprint);
#   3. valida a chave contra o sandbox (GET /v3/customers) ANTES de gravar — chave que o Asaas não
#      aceita não entra no .env;
#   4. backup do .env (chmod 600) e grava ASAAS_ENV=sandbox + ASAAS_API_KEY (com o `$` escapado pro
#      dotenv) + ASAAS_WEBHOOK_TOKEN (openssl rand -hex 32; reaproveita o atual se já existe, a menos
#      que rode com --novo-token);
#   5. prova que o dotenv lê a chave com o tamanho certo (pegadinha Asaas nº 1 do CLAUDE.md);
#   6. imprime o WEBHOOK TOKEN NA TELA DO DONO (só ali) com a instrução do painel;
#   7. pm2 reload conta-ia --update-env.
#
# ⛔ NUNCA imprime a API key. A chave só existe na memória deste processo, num arquivo de header
# temporário chmod 600 (apagado no fim, até em erro) e no .env (chmod 600 root:root).
set -euo pipefail
umask 077

APP_DIR="${APP_DIR:-/opt/conta-ia}"
ENV_FILE="$APP_DIR/.env"
SANDBOX_URL="https://api-sandbox.asaas.com/v3"
NOVO_TOKEN=0
[[ "${1:-}" == "--novo-token" ]] && NOVO_TOKEN=1

ok()   { printf '  \033[32m✓\033[0m %s\n' "$*"; }
fail() { printf '  \033[31m✗ %s\033[0m\n' "$*"; exit 1; }

HDR=""
NOVO_ENV=""
limpar() {
  [[ -n "$HDR" && -f "$HDR" ]] && rm -f "$HDR"
  [[ -n "$NOVO_ENV" && -f "$NOVO_ENV" ]] && rm -f "$NOVO_ENV"
  unset ASAAS_KEY_LIDA || true
}
trap limpar EXIT

printf '\n\033[1m▸ Asaas SANDBOX — chave + token do webhook\033[0m\n'

# 1. servidor certo
HOSTNAME_ESPERADO="${HOSTNAME_ESPERADO:-contaia-prod}"
[[ "$(hostname)" == "$HOSTNAME_ESPERADO" ]] || fail "este não é o servidor do CAIXAOS (hostname=$(hostname)) — abortado"
[[ -f "$ENV_FILE" ]] || fail "$ENV_FILE não existe"
ok "servidor $HOSTNAME_ESPERADO · $ENV_FILE"

# 2. a chave, invisível
printf '\n  Cole a API key do SANDBOX (nota segura "ASAAS SANDBOX") e tecle Enter.\n'
printf '  (nada aparece enquanto você cola — é de propósito)\n  > '
IFS= read -rs ASAAS_KEY_LIDA
printf '\n'
ASAAS_KEY_LIDA="${ASAAS_KEY_LIDA//[$'\r\n\t ']/}"
[[ -n "$ASAAS_KEY_LIDA" ]] || fail "nenhuma chave colada"
[[ "$ASAAS_KEY_LIDA" == \$aact_* ]] || fail "formato inválido: a chave do Asaas começa com \$aact_"
if [[ "$ASAAS_KEY_LIDA" == \$aact_prod_* ]]; then
  fail "essa é uma chave de PRODUÇÃO — este script só aceita SANDBOX (\$aact_hmlg_...). Nada foi gravado."
fi
[[ "$ASAAS_KEY_LIDA" == \$aact_hmlg_* ]] || fail "não reconheço o ambiente da chave (esperado \$aact_hmlg_...). Nada foi gravado."
ok "formato de chave SANDBOX (${#ASAAS_KEY_LIDA} caracteres)"

# 3. valida contra o sandbox ANTES de gravar (header por arquivo: a chave não aparece no `ps`)
HDR="$(mktemp "${TMPDIR:-/tmp}/asaas-hdr.XXXXXX")"
printf 'access_token: %s\n' "$ASAAS_KEY_LIDA" > "$HDR"
CODE=$(curl -s -o /dev/null -w '%{http_code}' --max-time 20 \
  -H @"$HDR" -H 'User-Agent: caixaos-setup' "$SANDBOX_URL/customers?limit=1" || echo "000")
rm -f "$HDR"; HDR=""
case "$CODE" in
  200) ok "sandbox respondeu (GET /v3/customers → 200)" ;;
  401) fail "o sandbox RECUSOU a chave (401) — confira a nota segura. Nada foi gravado." ;;
  000) fail "sem resposta do sandbox (rede/timeout). Nada foi gravado." ;;
  *)   fail "o sandbox respondeu HTTP $CODE. Nada foi gravado." ;;
esac

# 4. grava (backup antes, troca atômica, 600 root:root)
STAMP=$(date +%Y%m%d-%H%M%S)
cp -p "$ENV_FILE" "$ENV_FILE.bak-asaas-$STAMP"
chmod 600 "$ENV_FILE.bak-asaas-$STAMP"

TOKEN_ATUAL=$(grep -E '^ASAAS_WEBHOOK_TOKEN=' "$ENV_FILE" | tail -1 | cut -d= -f2- || true)
TOKEN_ATUAL="${TOKEN_ATUAL%\"}"; TOKEN_ATUAL="${TOKEN_ATUAL#\"}"
if (( NOVO_TOKEN )) || [[ ! "$TOKEN_ATUAL" =~ ^[0-9a-f]{64}$ ]]; then
  WEBHOOK_TOKEN=$(openssl rand -hex 32)
  TOKEN_ORIGEM="NOVO"
else
  WEBHOOK_TOKEN="$TOKEN_ATUAL"
  TOKEN_ORIGEM="o MESMO de antes (rode com --novo-token pra trocar)"
fi

NOVO_ENV="$(mktemp "$APP_DIR/.env.novo.XXXXXX")"
grep -vE '^(ASAAS_API_KEY|ASAAS_ENV|ASAAS_WEBHOOK_TOKEN)=' "$ENV_FILE" > "$NOVO_ENV" || true
{
  printf 'ASAAS_ENV=sandbox\n'
  # dotenv-expand: o `$` da chave PRECISA de `\$` (sem isso a chave vira string vazia)
  printf 'ASAAS_API_KEY=%s\n' "${ASAAS_KEY_LIDA//\$/\\\$}"
  printf 'ASAAS_WEBHOOK_TOKEN=%s\n' "$WEBHOOK_TOKEN"
} >> "$NOVO_ENV"
chown root:root "$NOVO_ENV"; chmod 600 "$NOVO_ENV"
mv -f "$NOVO_ENV" "$ENV_FILE"; NOVO_ENV=""
chown root:root "$ENV_FILE"; chmod 600 "$ENV_FILE"
ok ".env gravado (600 root:root) · backup: $ENV_FILE.bak-asaas-$STAMP"

# 5. o dotenv lê a chave inteira?
LIDO=$(cd "$APP_DIR" && node -e "require('@next/env').loadEnvConfig(process.cwd()); const e=process.env; process.stdout.write([(e.ASAAS_API_KEY||'').length, e.ASAAS_ENV||'', (e.ASAAS_WEBHOOK_TOKEN||'').length].join(' '))" 2>/dev/null || echo "erro")
read -r LEN_KEY ENV_LIDO LEN_TOKEN <<<"$LIDO"
[[ "$LEN_KEY" == "${#ASAAS_KEY_LIDA}" ]] || fail "o app leria a chave com $LEN_KEY caracteres (esperado ${#ASAAS_KEY_LIDA}) — restaure: cp -p $ENV_FILE.bak-asaas-$STAMP $ENV_FILE"
[[ "$ENV_LIDO" == "sandbox" ]] || fail "o app leria ASAAS_ENV='$ENV_LIDO' (esperado sandbox)"
[[ "$LEN_TOKEN" == "64" ]] || fail "o app leria o token do webhook com $LEN_TOKEN caracteres (esperado 64)"
ok "o app lê: ASAAS_ENV=sandbox · chave com ${LEN_KEY} caracteres · token com 64"
unset ASAAS_KEY_LIDA

# 6. o token, SÓ na tela do dono
printf '\n\033[1m▸ TOKEN DO WEBHOOK (%s)\033[0m\n\n' "$TOKEN_ORIGEM"
printf '      %s\n\n' "$WEBHOOK_TOKEN"
printf '  Cola este token no painel do sandbox → Webhooks (campo "Token de autenticação").\n'
printf '  URL do webhook: https://app.caixaos.com.br/api/webhooks/asaas\n\n'

# 7. o app passa a ler o .env novo
pm2 reload conta-ia --update-env >/dev/null 2>&1 || fail "pm2 reload falhou — rode: pm2 reload conta-ia --update-env"
sleep 4
STATUS=$(pm2 jlist 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const a=JSON.parse(s).find(p=>p.name==='conta-ia');process.stdout.write(a?a.pm2_env.status:'?')})" || echo "?")
[[ "$STATUS" == "online" ]] || fail "pm2 está '$STATUS' depois do reload"
ok "pm2 conta-ia online com o .env novo"
printf '\n  Pronto. Agora: painel do sandbox → Webhooks (instruções no relatório).\n\n'
