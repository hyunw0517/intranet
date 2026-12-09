#!/bin/bash
# 앱 DB·계정 생성 (운영 compose의 intranet-db 컨테이너가 처음 초기화될 때 한 번 실행된다)
#
# - 데이터 볼륨이 비어 있을 때만 /docker-entrypoint-initdb.d에서 실행된다. 이미 초기화된 볼륨에는 수동 실행:
#     docker compose -f docker-compose.prod.yaml exec intranet-db bash /docker-entrypoint-initdb.d/01-create-app-db.sh
# - 앱은 슈퍼유저(POSTGRES_USER)가 아니라 이 스크립트가 만든 DB owner 계정으로 접속한다.
# - 로컬 infra-db의 init 스크립트와 같은 방식(DB마다 owner 계정, PUBLIC 권한 회수)
set -euo pipefail

: "${APP_DB_NAME:?APP_DB_NAME가 필요합니다}"
: "${APP_DB_PASSWORD:?APP_DB_PASSWORD가 필요합니다}"
user="${APP_DB_NAME}_user"

echo "[init] database=${APP_DB_NAME} user=${user}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v user="$user" -v pw="$APP_DB_PASSWORD" -v db="$APP_DB_NAME" <<'EOSQL'
SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'user', :'pw')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'user') \gexec
SELECT format('ALTER ROLE %I PASSWORD %L', :'user', :'pw') \gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'user')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') \gexec

SELECT format('REVOKE ALL ON DATABASE %I FROM PUBLIC', :'db') \gexec
SELECT format('GRANT ALL ON DATABASE %I TO %I', :'db', :'user') \gexec
EOSQL
