#!/usr/bin/env bash
# Local, user-space PostgreSQL 16 cluster for MESA development (no root needed).
# Usage: scripts/db.sh start|stop|status
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PGBIN="${PGBIN:-$(pg_config --bindir 2>/dev/null || echo /usr/lib/postgresql/16/bin)}"
DATA="$ROOT/.pgdata"
PORT="${MESA_PG_PORT:-5544}"
case "${1:-start}" in
  start)
    if [ ! -d "$DATA" ]; then
      "$PGBIN/initdb" -D "$DATA" -U mesa --auth=trust -E UTF8 >/dev/null
      echo "listen_addresses = '127.0.0.1'" >> "$DATA/postgresql.conf"
      echo "port = $PORT" >> "$DATA/postgresql.conf"
      echo "unix_socket_directories = '$DATA'" >> "$DATA/postgresql.conf"
      echo "shared_buffers = 64MB" >> "$DATA/postgresql.conf"
    fi
    "$PGBIN/pg_ctl" -D "$DATA" -l "$DATA/server.log" status >/dev/null 2>&1 || "$PGBIN/pg_ctl" -D "$DATA" -l "$DATA/server.log" -w start >/dev/null
    for db in mesa mesa_test mesa_e2e; do
      "$PGBIN/psql" -h 127.0.0.1 -p "$PORT" -U mesa -d postgres -tAc "select 1 from pg_database where datname='$db'" | grep -q 1 \
        || "$PGBIN/createdb" -h 127.0.0.1 -p "$PORT" -U mesa "$db"
    done
    echo "PostgreSQL running on 127.0.0.1:$PORT (databases: mesa, mesa_test, mesa_e2e)";;
  stop) "$PGBIN/pg_ctl" -D "$DATA" stop;;
  status) "$PGBIN/pg_ctl" -D "$DATA" status;;
esac
