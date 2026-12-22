#!/usr/bin/env bash
# 데모 DB를 기준 덤프(demo/demo-base.dump)로 되돌린다. 운영 서버(EC2)에서 실행한다.
#   직접: ~/intranet/scripts/demo-reset.sh
#   매일: crontab (docs/deploy.md 6장 "데모 매일 초기화")
#
# 데모는 체험 계정 비밀번호를 공개하므로, 하루 동안 누가 무엇을 바꿨든 다음 날 같은 상태로 돌아간다.
# 순서: 백엔드 정지 → 한 트랜잭션으로 복원(실패하면 그대로 롤백) → Redis 비우기 → 백엔드 시작·healthy 대기 → nginx reload
# 로그인 세션은 기준 덤프에 없으므로 모든 사용자가 로그아웃된다.
# 그날 화면에서 올린 파일은 S3에 남는다(DB 행만 사라짐). 데모 규모라 따로 지우지 않는다.

set -euo pipefail

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"   # ~/intranet
DUMP="$DIR/demo/demo-base.dump"
COMPOSE=( docker compose -f "$DIR/docker-compose.prod.yaml" )

log(){ echo "[$( TZ=Asia/Seoul date '+%Y-%m-%d %H:%M:%S' )] $*"; }

# 두 번 겹쳐 실행되지 않게 (cron과 손으로 실행한 것이 겹칠 때)
exec 9>"$DIR/demo/.reset.lock"
if ! flock -n 9; then
    log "이미 초기화가 진행 중이라 건너뜀"
    exit 0
fi

if [ ! -s "$DUMP" ]; then
    log "기준 덤프가 없음: $DUMP"
    exit 1
fi

# 어느 단계에서 실패해도 백엔드는 다시 켠다(DB는 트랜잭션이 롤백되어 초기화 전 상태)
# --wait은 의존 서비스(redis)까지 기다려 redis만 고장 나도 실패하므로, 실패해도 nginx reload는 한다(빼면 502가 날 수 있다)
restart_backend(){
    local ok=0
    "${COMPOSE[@]}" up -d --wait --wait-timeout 120 intranet-backend || ok=1
    "${COMPOSE[@]}" exec -T nginx nginx -s reload || ok=1
    return "$ok"
}
trap 'log "실패: 백엔드를 다시 켬"; restart_backend || true' ERR

log "초기화 시작 ($( du -h "$DUMP" | cut -f1 ))"

"${COMPOSE[@]}" stop intranet-backend
"${COMPOSE[@]}" cp "$DUMP" intranet-db:/tmp/demo-base.dump

# --single-transaction: 중간에 실패하면 지운 것까지 모두 되돌린다
# lock_timeout: SSH 터널로 붙은 DB 툴 등이 테이블을 잡고 있으면 무한정 기다리지 않고 실패한다
"${COMPOSE[@]}" exec -T -e PGOPTIONS='-c lock_timeout=60s' intranet-db \
    pg_restore -U intranet_user -d intranet --clean --if-exists --no-owner --no-privileges \
    --single-transaction --exit-on-error /tmp/demo-base.dump
"${COMPOSE[@]}" exec -T intranet-db rm -f /tmp/demo-base.dump

# Redis에는 초기화 전 tokenVersion이 남아 있어, 비우지 않으면 초기화 전 access token이 최대 10분 통한다.
# 사라져도 되는 데이터만 있다. 실패해도(redis 고장) 복원은 성공이라 계속한다
timeout 10 "${COMPOSE[@]}" exec -T intranet-redis redis-cli FLUSHALL > /dev/null || log "Redis를 비우지 못함(복원은 계속)"

trap - ERR
if ! restart_backend; then
    log "복원은 끝났지만 정상이 아닌 컨테이너가 있음(docker compose ps로 확인)"
    exit 1
fi
log "초기화 완료"
