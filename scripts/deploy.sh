#!/usr/bin/env bash
# 운영 서버(EC2)에 한 버전을 배포한다. 보통은 태그 push 때 GitHub Actions(deploy.yml)가 SSM으로 이 스크립트를 실행하고,
# 이미지도 그 워크플로가 미리 빌드해 GHCR에 올려 둔다(docs/deploy.md 2·3장). 손으로 실행해도 된다.
#   ~/intranet/scripts/deploy.sh v1.0.3
#
# 하는 일
#   1. 그 태그 시점의 설정 파일을 GitHub에서 받는다(compose·nginx·db/init·데모 초기화 스크립트).
#      main이 아니라 태그 기준이라 이미지와 설정 버전이 항상 맞고, 예전 태그를 넣으면 그 버전으로 되돌아간다.
#   2. compose의 이미지 태그를 그 버전으로 바꾸고 pull → up -d(healthy까지 대기) → nginx 검사·reload
#   3. 어느 컨테이너도 쓰지 않는 옛 이미지 삭제(볼륨은 그대로)
# 하지 않는 일: env 수정(새 환경변수는 먼저 넣는다), DB 되돌리기(마이그레이션은 자동으로 되돌아가지 않는다),
#   이 스크립트 자신의 갱신(바꾸려면 직접 받는다: docs/deploy.md 6장)

set -euo pipefail

TAG="${1:-}"
if [[ ! "$TAG" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "사용법: $0 v1.0.3" >&2
    exit 1
fi

DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )/.." && pwd )"   # ~/intranet
RAW="https://raw.githubusercontent.com/hyunw0517/intranet/$TAG"
COMPOSE=( docker compose -f "$DIR/docker-compose.prod.yaml" )
FILES=(
    docker-compose.prod.yaml
    nginx/conf.d/intranet.conf
    db/init/01-create-app-db.sh
    scripts/demo-reset.sh
)

log(){ echo "[$( TZ=Asia/Seoul date '+%Y-%m-%d %H:%M:%S' )] $*"; }

# 데모 초기화(cron)와 겹치지 않게 같은 잠금 파일을 쓴다
mkdir -p "$DIR/demo"
exec 9>"$DIR/demo/.reset.lock"
if ! flock -n 9; then
    log "데모 초기화나 다른 배포가 진행 중이라 중단"
    exit 1
fi

log "배포 시작: $TAG"

# 1) 설정 파일: 모두 임시 폴더에 받은 뒤 바꾼다(하나라도 실패하면 아무것도 바꾸지 않음)
TMP="$( mktemp -d )"
trap 'rm -rf "$TMP"' EXIT
for f in "${FILES[@]}"; do
    mkdir -p "$TMP/$( dirname "$f" )"
    curl -fsSL -o "$TMP/$f" "$RAW/$f" || { log "받기 실패: $RAW/$f (태그가 GitHub에 있는지 확인)"; exit 1; }
done

# 저장소의 compose에는 예전 태그가 적혀 있을 수 있어 배포할 태그로 맞춘다(우리 이미지 세 줄만)
sed -i -E "s#(ghcr\.io/hyunw0517/intranet-(backend|frontend)):v[0-9]+\.[0-9]+\.[0-9]+#\1:$TAG#" "$TMP/docker-compose.prod.yaml"

# 지금 파일은 .bak으로 남겨 둔다(직전 상태를 눈으로 비교할 때)
for f in "${FILES[@]}"; do
    mkdir -p "$DIR/$( dirname "$f" )"
    [ -f "$DIR/$f" ] && cp -p "$DIR/$f" "$DIR/$f.bak"
    mv "$TMP/$f" "$DIR/$f"
done
chmod +x "$DIR/scripts/demo-reset.sh" "$DIR/db/init/01-create-app-db.sh"
grep -n "image: ghcr" "$DIR/docker-compose.prod.yaml"

# 2) 이미지 받기 → 띄우기. pull이 실패하면(이미지를 아직 안 올림) 여기서 멈추고 컨테이너는 그대로다
"${COMPOSE[@]}" pull
# 서비스 이름을 적으면 의존하는 db·migrate도 함께 올라간다. 끝나고 바로 멈추는 migrate는 목록에서 빼야
# --wait이 "실행 중이 아님"으로 실패하지 않는다(데모 초기화 스크립트와 같은 방식)
# --wait은 의존 서비스(redis)까지 기다린다. redis만 고장 나도 실패하므로, 여기서 끝내지 않고 nginx reload까지 한 뒤 실패로 끝낸다
UP_OK=1
"${COMPOSE[@]}" up -d --wait --wait-timeout 180 intranet-backend intranet-frontend nginx || UP_OK=0

# 3) 새로 만들어진 컨테이너의 주소를 nginx가 다시 찾게 한다(빼면 502가 날 수 있다)
"${COMPOSE[@]}" exec -T nginx nginx -t
"${COMPOSE[@]}" exec -T nginx nginx -s reload

"${COMPOSE[@]}" ps

if [ "$UP_OK" -eq 0 ]; then
    log "배포 실패: 정상이 아닌 컨테이너가 있음(위 목록 확인). nginx reload는 했고, 되돌릴 때를 위해 옛 이미지는 지우지 않음"
    exit 1
fi

# 4) 어느 컨테이너도 쓰지 않는 옛 이미지를 지운다(디스크 30GB). 볼륨(DB 데이터)은 건드리지 않는다.
#    옛 버전으로 되돌릴 때는 GHCR에서 다시 받는다. 정리에 실패해도 배포는 성공이다
if docker image prune -af > /dev/null; then
    log "쓰지 않는 이미지 정리"
else
    log "이미지 정리 실패(배포는 성공)"
fi

log "배포 완료: $TAG"
