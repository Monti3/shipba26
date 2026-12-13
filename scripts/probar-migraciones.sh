#!/usr/bin/env bash
# Prueba las migraciones de supabase/migrations en un Postgres local descartable (nunca la base real):
# simula lo mínimo de Supabase, aplica cada migración DOS veces (tienen que ser idempotentes) y corre
# las pruebas de RLS de supabase/tests. Necesita los binarios de PostgreSQL (initdb, pg_ctl, psql).
set -euo pipefail
cd "$(dirname "$0")/.."

BIN="$(dirname "$(command -v initdb 2>/dev/null || ls /usr/lib/postgresql/*/bin/initdb 2>/dev/null | tail -1)")"
[ -x "$BIN/initdb" ] || { echo "No encontré PostgreSQL (initdb)."; exit 1; }
PUERTO="${PGPORT_PRUEBA:-55433}"
DIR="$(mktemp -d)"
COPIA="$DIR/sql"
mkdir -p "$COPIA" && cp supabase/tests/*.sql supabase/migrations/*.sql "$COPIA"/
# Postgres no corre como root: si lo somos, se usa el usuario postgres.
COMO=()
if [ "$(id -u)" = 0 ]; then chown -R postgres "$DIR"; chmod 755 "$DIR"; COMO=(runuser -u postgres --); fi

"${COMO[@]}" "$BIN/initdb" -D "$DIR/datos" -A trust -U postgres >/dev/null
"${COMO[@]}" "$BIN/pg_ctl" -D "$DIR/datos" -o "-p $PUERTO -c listen_addresses='' -k $DIR" -l "$DIR/log" -w start >/dev/null
trap '"${COMO[@]}" "$BIN/pg_ctl" -D "$DIR/datos" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT

sql() { "${COMO[@]}" "$BIN/psql" -h "$DIR" -p "$PUERTO" -U postgres -v ON_ERROR_STOP=1 -q "$@"; }
# Corre un archivo; si falla, muestra la salida entera y corta.
correr() {
  if ! sql -f "$COPIA/$1" >"$DIR/salida" 2>&1; then cat "$DIR/salida"; echo "FALLÓ $1"; exit 1; fi
}
correr 00_simular_supabase.sql
for vuelta in 1 2; do
  for m in $(ls "$COPIA" | grep -E '^[0-9]{14}_'); do
    echo "· migración $m (vuelta $vuelta)"
    correr "$m"
  done
done
correr 10_rls.sql
sed -n 's/^.*NOTICE:  //p' "$DIR/salida"
echo "TODO OK"
