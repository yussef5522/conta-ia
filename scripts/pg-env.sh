# ⛔ SENHA NUNCA EM ARGUMENTO (10/12/2026) — o padrão de acesso ao Postgres de prod.
#
# Uso (no servidor, de dentro de /opt/conta-ia):
#     . scripts/pg-env.sh && psql -At -c "SELECT 1"
#     . scripts/pg-env.sh && pg_dump -Fc -f /var/backups/conta-ia/x.dump
#
# Por quê: `psql "$U"` / `pg_dump "$U"` põem a URI COM A SENHA no argv do processo — qualquer usuário da máquina
# a lê em `ps aux` / `/proc/<pid>/cmdline` enquanto o comando roda, e ela pode cair em log de shell. Este arquivo
# lê o DATABASE_URL do `.env`, decompõe em PGHOST/PGPORT/PGUSER/PGDATABASE e grava a senha num PGPASSFILE 0600
# temporário (apagado na saída do shell) — psql e pg_dump leem tudo do AMBIENTE, nenhum argumento leva segredo.
#
# ⛔ Não imprime nada: nem valor, nem erro com a URI. Falha = mensagem fixa + retorno 1.
# ⚠️ Read-only continua sendo responsabilidade do chamador: `PGOPTIONS="-c default_transaction_read_only=on"`.

__pg_env_url=$(grep -E '^DATABASE_URL=' .env 2>/dev/null | head -1 | cut -d= -f2- | tr -d "\"'")
if [ -z "$__pg_env_url" ]; then
  echo "pg-env: DATABASE_URL ausente no .env (rode de dentro de /opt/conta-ia)" >&2
  unset __pg_env_url
  return 1 2>/dev/null || exit 1
fi

# decompõe e decodifica (%XX) sem imprimir: python3 lê a URI pela ENTRADA PADRÃO, nunca por argumento
__pg_env_vars=$(printf '%s' "$__pg_env_url" | python3 -c '
import sys, urllib.parse as u, shlex
p = u.urlsplit(sys.stdin.read().strip())
q = dict(u.parse_qsl(p.query))
out = {"PGHOST": p.hostname or "", "PGPORT": str(p.port or 5432), "PGUSER": u.unquote(p.username or ""),
       "PGDATABASE": u.unquote(p.path.lstrip("/")), "__PG_SENHA": u.unquote(p.password or "")}
if q.get("sslmode"): out["PGSSLMODE"] = q["sslmode"]
print("\n".join(f"{k}={shlex.quote(v)}" for k, v in out.items()))
' 2>/dev/null)
unset __pg_env_url
if [ -z "$__pg_env_vars" ]; then
  echo "pg-env: não consegui ler o DATABASE_URL (mensagem suprimida)" >&2
  return 1 2>/dev/null || exit 1
fi
eval "$__pg_env_vars"
unset __pg_env_vars
export PGHOST PGPORT PGUSER PGDATABASE
[ -n "${PGSSLMODE:-}" ] && export PGSSLMODE

# a senha vai pra um PGPASSFILE 0600 (nunca PGPASSWORD no ambiente, nunca argumento)
PGPASSFILE=$(mktemp /tmp/.pgpass.XXXXXX)
chmod 600 "$PGPASSFILE"
printf '%s:%s:%s:%s:%s\n' "$PGHOST" "$PGPORT" "$PGDATABASE" "$PGUSER" "$(printf '%s' "$__PG_SENHA" | sed 's/\\/\\\\/g; s/:/\\:/g')" > "$PGPASSFILE"
unset __PG_SENHA
export PGPASSFILE
trap 'rm -f "$PGPASSFILE"' EXIT
