# Devolve a URI do Postgres pronta pro pg_dump/psql em $DB_URI.
# NUNCA imprime a URI (a senha vive nela).
#
# Dois jeitos de usar (02/12/2026 — antes o `source` só DEFINIA a função e o $DB_URI ficava vazio:
# o psql caía no socket local como "root" → `FATAL: role "root" does not exist`):
#   1. source:  source /opt/conta-ia/scripts/_db-uri.sh   → $DB_URI já vem pronto (e `_le_db_uri` segue existindo)
#   2. linha única, direto pelo ssh:
#        ssh root@198.211.103.10 'bash /opt/conta-ia/scripts/_db-uri.sh psql -tAc "select count(*) from webhook_events"'
#      (roda o comando com a URI como 1º argumento; sem comando, só diz se achou)
_le_db_uri() {
  local raw
  raw=$(grep -m1 '^DATABASE_URL=' /opt/conta-ia/.env 2>/dev/null | cut -d= -f2-) || return 1
  raw=${raw%\"}; raw=${raw#\"}; raw=${raw%\'}; raw=${raw#\'}
  raw=${raw//\\$/$}          # o .env escapa o $ pro dotenv
  DB_URI=${raw%%\?*}         # pg_dump/psql nao aceitam ?schema=public
  [ -n "$DB_URI" ] || return 1
}

if [ "${BASH_SOURCE[0]}" != "$0" ]; then
  # carregado com `source`: já deixa o $DB_URI pronto (falhar aqui não derruba quem carregou — ele confere)
  _le_db_uri || true
else
  # executado: linha única
  export LC_ALL=C.UTF-8 LANG=C.UTF-8   # o ssh repassa o locale do Mac e o perl do psql reclama
  _le_db_uri || { echo "⛔ nao consegui ler o DATABASE_URL de /opt/conta-ia/.env" >&2; exit 1; }
  if [ $# -eq 0 ]; then echo "DATABASE_URL lido (a URI não é impressa)"; exit 0; fi
  cmd=$1; shift
  exec "$cmd" "$DB_URI" "$@"
fi
