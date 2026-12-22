# 배포 루틴

새 버전은 **태그를 push하면 GitHub Actions가 서버까지 배포한다.** 아래 순서대로 따라 한다.

```text
PR → CI(.github/workflows/ci.yml) → main merge → 태그 push
   → Deploy(.github/workflows/deploy.yml): 태그 확인 → 같은 커밋으로 CI → arm64 이미지 2개 빌드·검사·GHCR → EC2에서 deploy.sh <태그>
```

## 1. 검증하고 main에 합치기

- PR을 만들거나 `main`에 push하면 CI가 자동으로 돈다: 백엔드 lint·typecheck·단위 테스트·e2e(PostgreSQL 18·Redis 8 서비스 컨테이너)·build, 프론트 lint·typecheck·build.
- CI가 통과하면 작업 브랜치를 `main`에 merge한다. PC에서 미리 돌려 보려면 CI와 같은 명령을 쓴다.

```powershell
# backend
npm run lint:check; npm run typecheck; npm test; npm run test:e2e; npm run build
# frontend
npm run lint:check; npx next typegen; npm run typecheck; npm run build
```

- 새 환경변수가 생겼으면 메모해 둔다. **태그를 달기 전에** 서버에 먼저 넣어야 한다(3장).

## 2. 태그 달기 (PC)

```powershell
git switch main; git pull
git tag vX.Y.Z
git push origin vX.Y.Z
```

- 태그 push가 곧 배포 지시다. GitHub의 **Actions → Deploy**에서 진행을 본다(5~10분).
- 배포는 한 번에 하나씩 돈다. 진행 중일 때 태그를 하나 더 push하면 기다렸다가 이어서 돌지만, **기다리는 자리는 하나뿐**이라 그사이 또 push하면 먼저 기다리던 태그는 취소된다(Actions에 cancelled로 남음, 그 실행을 Re-run 하면 된다).
- 태그는 `vX.Y.Z` 형식이고 **`main`에 들어간 커밋**에만 단다. 아니면 첫 단계에서 멈춘다.
- **같은 태그는 다시 쓰지 않는다.** GHCR에 그 태그 이미지가 이미 있으면 덮어쓰지 않고 멈춘다(Actions 이전에 PC에서 올린 `v1.0.0`~`v1.0.5`도 마찬가지). 고친 내용은 새 버전 태그로 올린다.
- **설정 파일만 바뀌어도(compose·nginx·스크립트) 새 태그를 단다.** `deploy.sh`는 `main`이 아니라 태그 시점의 파일을 받는다. 이미지는 코드가 같아도 새 태그로 다시 만든다. 빌드 캐시는 GHCR 패키지의 `buildcache` 태그에 있어 바뀌지 않은 단계는 건너뛴다(이 태그는 지우지 않는다).
- 백엔드·프론트 이미지는 항상 둘 다 그 태그로 만든다. 서버의 `deploy.sh`가 두 이미지를 같은 태그로 받기 때문이다.

**중간에 실패하면** 실패한 실행 화면에서 **Re-run failed jobs**를 누른다. 이미 이 커밋으로 올라간 이미지는 건너뛰고(이미지 라벨 `org.opencontainers.image.revision`으로 확인), 남은 단계만 다시 한다. 코드를 고쳐야 하는 실패라면 고친 뒤 새 태그를 단다.

## 3. 서버에 반영

Deploy의 마지막 job이 AWS SSM으로 서버에 명령을 보내 `ubuntu` 사용자로 `~/intranet/scripts/deploy.sh <태그>`를 실행하고, 끝날 때까지 기다려 결과로 성공·실패를 정한다(서버 출력이 Actions 로그에 남는다). SSH 포트는 열지 않는다. 설정은 7장.

**태그를 달기 전에** 서버에서 할 일이 있으면 먼저 한다(접속은 6장).

1. 새 환경변수가 있으면 `env/intranet.backend.env`에 넣는다(`nano env/intranet.backend.env`).
2. 이번 배포에 DB 마이그레이션이 있으면 DB를 어떻게 되돌릴지 정해 둔다. 마이그레이션은 배포 때 자동으로 적용되고, 자동으로 되돌아가지 않는다.
   - **데모**: 매일 복원하는 데모 덤프가 백업이다. 따로 뜨지 않는다. 대신 배포가 끝나면 새 스키마로 데모 덤프를 다시 떠야 한다(옛 덤프는 새 테이블 구조와 맞지 않음).
   - **실제 데이터가 있는 인스턴스**(친구용 등): 배포 전에 백업한다.

   ```bash
   mkdir -p backup
   docker compose -f docker-compose.prod.yaml exec -T intranet-db pg_dump -U intranet_user -d intranet -Fc > backup/intranet-$(date +%Y%m%d-%H%M).dump
   ```

Actions를 쓸 수 없을 때는 서버에 접속해 같은 스크립트를 직접 실행해도 된다(이미지가 GHCR에 있어야 한다).

```bash
~/intranet/scripts/deploy.sh vX.Y.Z
```

[scripts/deploy.sh](../scripts/deploy.sh)가 하는 일:

- 그 **태그 시점**의 설정 파일(compose·nginx·`db/init`·데모 초기화 스크립트)을 GitHub에서 받는다. 이미지와 설정 버전이 항상 맞고, 예전 태그를 넣으면 그 버전으로 되돌아간다. 바꾸기 전 파일은 `.bak`으로 남긴다.
- compose의 이미지 태그를 그 버전으로 바꾸고 `pull` → `up -d`(healthy까지 대기) → `nginx -t` → reload. reload는 컨테이너가 새로 만들어져 주소가 바뀌었을 때 nginx가 다시 찾게 하는 것이다(빼면 502가 날 수 있다).
- 이미지가 GHCR에 없으면 `pull`에서 멈추고 컨테이너는 그대로다. 데모 초기화(cron, 매일 04:00)와 같은 잠금을 써서 겹쳐 실행되지 않는다. 겹치면 배포가 실패로 끝나니 끝난 뒤 Re-run 한다.
- 배포가 끝나면 어느 컨테이너도 쓰지 않는 옛 이미지를 지운다(`docker image prune -af`, 서버 디스크 30GB). 지금 떠 있는 버전과 DB 볼륨은 그대로이고, 옛 버전으로 되돌릴 때는 GHCR에서 다시 받는다.
- 하지 않는 것: env 수정, DB 되돌리기, 스크립트 자신의 갱신(`deploy.sh`를 바꾸면 6장 "설정 파일 다시 받기"로 직접 받는다).

DB 컨테이너가 준비되면 마이그레이션이 백엔드보다 먼저 자동으로 실행된다. DB 데이터는 볼륨에 있어 `up -d`로 컨테이너를 다시 만들어도 남는다(`down -v`는 데이터까지 지우니 쓰지 않는다).

## 4. 확인

```bash
docker compose -f docker-compose.prod.yaml ps
docker compose -f docker-compose.prod.yaml logs --tail 100 intranet-backend
```

- 컨테이너가 모두 `healthy`인지 본다.
- 브라우저에서 로그인, 파일 업로드·다운로드, 이번에 바꾼 기능을 눌러 본다.

## 5. 문제가 생기면

서버에 접속해 이전 버전으로 `deploy.sh`를 실행한다(예: `~/intranet/scripts/deploy.sh v1.0.5`). 그 태그의 이미지와 설정 파일로 돌아간다.
DB 마이그레이션은 자동으로 되돌아가지 않는다. DB가 바뀐 배포였다면 데모는 **이전 버전의 데모 덤프**로, 실제 데이터가 있는 인스턴스는 3장 2번에서 뜬 백업으로 복원한다. 복원하는 동안은 백엔드를 멈춘다.

```bash
docker compose -f docker-compose.prod.yaml stop intranet-backend
docker compose -f docker-compose.prod.yaml exec -T intranet-db pg_restore -U intranet_user -d intranet --clean --if-exists < <덤프 파일>
docker compose -f docker-compose.prod.yaml start intranet-backend
```

**처음 띄울 때 DB 초기화가 실패했다면** (예: `env/intranet.db.env`에 값이 빠짐): 초기화 스크립트는 볼륨이 비어 있을 때 한 번만 실행되므로, 값을 고친 뒤 다시 띄워도 `intranet_user`가 없는 채로 남는다. 데이터가 아직 없을 때라 볼륨을 지우고 다시 띄운다.

```bash
docker compose -f docker-compose.prod.yaml down -v   # 첫 초기화 실패 때만. 데이터가 있으면 절대 쓰지 않는다
docker compose -f docker-compose.prod.yaml up -d
```

## 6. 운영 서버에서 평소 하는 일

### 접속과 폴더

```powershell
ssh -i "<키 파일 경로>\intranet-demo-key.pem" ubuntu@<서버 고정 IP>
```

```text
~/intranet/
├── docker-compose.prod.yaml      ← 저장소에서 받음 (이미지 태그만 서버에서 고친다)
├── nginx/conf.d/intranet.conf    ← 저장소에서 받음
├── db/init/01-create-app-db.sh   ← 저장소에서 받음 (DB 볼륨이 비어 있을 때 한 번만 실행)
├── scripts/deploy.sh             ← 저장소에서 받음 (배포: deploy.sh v1.0.3)
├── scripts/demo-reset.sh         ← 저장소에서 받음 (데모 매일 초기화, cron)
├── demo/                         ← 서버에만 있음: demo-base.dump(기준 덤프), reset.log
├── nginx/auth/docs.htpasswd      ← 서버에만 있음: API 문서 Basic 계정
└── env/                          ← 서버에만 있음, git에 없음 (권한 600)
    ├── intranet.db.env           ← DB 슈퍼유저·앱 계정 비밀번호
    └── intranet.backend.env      ← JWT 키, DATABASE_URL, S3_BUCKET, ADDONS, PROTOCOL=https 등

/etc/letsencrypt/                 ← 인증서 (certbot이 관리, nginx가 읽기 전용으로 연결)
/var/www/certbot/                 ← 인증서 발급·갱신 확인 파일 (webroot)
```

- 소스 코드는 서버에 없다. 이미지는 GHCR에서 받는다.
- DB 데이터는 Docker 볼륨(`intranet-db-data`)에, 업로드 파일은 S3에 있다.
- 아래 명령은 `cd ~/intranet` 뒤에 실행한다. 길면 `C="docker compose -f docker-compose.prod.yaml"`로 줄여 `$C ps`처럼 쓴다.

### 상태·로그 (보기만 하는 명령)

```bash
docker compose -f docker-compose.prod.yaml ps -a                       # 모두 Up(healthy), migrate는 Exited (0)
docker compose -f docker-compose.prod.yaml logs --tail 100 intranet-backend
docker compose -f docker-compose.prod.yaml logs -f nginx               # 실시간 (Ctrl+C로 빠져나옴)
docker stats --no-stream                                               # 컨테이너별 메모리·CPU
free -h && swapon --show && df -h /                                    # 서버 메모리·swap·디스크
```

### DB 보기

```bash
# 서버에서 바로 (비밀번호 없이 컨테이너 안에서)
docker compose -f docker-compose.prod.yaml exec intranet-db psql -U intranet_user -d intranet
```

PC의 Prisma Studio·DB 툴로 볼 때는 SSH 터널을 연다. DB 포트는 서버 안(`127.0.0.1:5432`)에만 열려 있다.

```powershell
# 창 A: 터널 (켜 둔 동안만)
ssh -i "<키 파일 경로>\intranet-demo-key.pem" -N -L 15432:127.0.0.1:5432 ubuntu@<서버 고정 IP>

# 창 B: 운영 DB용 Studio (이 창의 환경변수만 바뀐다. backend/.env는 그대로)
cd backend
$env:DATABASE_URL = "postgresql://intranet_user:<APP_DB_PASSWORD>@localhost:15432/intranet?schema=public"
npx prisma studio --port 5556
```

- `APP_DB_PASSWORD`는 서버의 `env/intranet.db.env`에 있다.
- 창 B에서는 Studio만 실행한다. `prisma migrate dev`·`db push`를 치면 운영 DB에 바로 적용된다.
- Studio로 고친 데이터는 앱 검증·감사 로그를 거치지 않는다. 확인용으로 쓴다.

### 설정 파일 다시 받기

서버의 파일은 두 종류다. **저장소에 있는 파일**은 GitHub에서 `curl`로 받고, **저장소에 없는 파일**(비밀값·인증서·데이터)은 서버에서 만든다. `main`에서 직접 받은 compose에는 예전 이미지 태그가 적혀 있을 수 있으니, 받은 뒤 이미지 태그를 지금 버전으로 맞춘다(`deploy.sh <지금 태그>`를 다시 실행하면 태그 기준으로 맞춰진다).

| 저장소에서 받는 파일 | 바뀌면 |
|---|---|
| `docker-compose.prod.yaml` | 태그 확인 → `up -d` |
| `nginx/conf.d/intranet.conf` | `nginx -t` → reload |
| `db/init/01-create-app-db.sh` | DB 볼륨이 비어 있을 때만 실행되므로 평소엔 영향 없음 |
| `scripts/demo-reset.sh` | 받은 뒤 `chmod +x` (다음 cron부터 적용) |
| `scripts/deploy.sh` | 받은 뒤 `chmod +x`. 이 파일만 `deploy.sh`가 스스로 받지 않는다 |

```bash
cd ~/intranet
BASE=https://raw.githubusercontent.com/hyunw0517/intranet/main
curl -fsSL -o docker-compose.prod.yaml        $BASE/docker-compose.prod.yaml
curl -fsSL -o nginx/conf.d/intranet.conf      $BASE/nginx/conf.d/intranet.conf
curl -fsSL -o db/init/01-create-app-db.sh     $BASE/db/init/01-create-app-db.sh
curl -fsSL -o scripts/demo-reset.sh           $BASE/scripts/demo-reset.sh && chmod +x scripts/demo-reset.sh
curl -fsSL -o scripts/deploy.sh               $BASE/scripts/deploy.sh && chmod +x scripts/deploy.sh
```

평소 배포에서는 `deploy.sh`가 위 파일(자신 제외)을 태그 기준으로 받으므로 따로 받을 필요가 없다. 위 명령은 `main`의 최신 파일을 직접 받을 때 쓴다.

| 서버에서 만드는 파일 (저장소에 없음) | 만드는 곳 |
|---|---|
| `env/intranet.db.env`, `env/intranet.backend.env` | 처음 서버를 만들 때 (`docs/design/need_list.md`, 비공개) |
| `nginx/auth/docs.htpasswd` | 아래 "API 문서 계정" |
| `demo/demo-base.dump` | 아래 "데모 매일 초기화" |
| `/etc/letsencrypt/` (인증서), crontab | 아래 "HTTPS 인증서", "데모 매일 초기화" |

nginx 설정만 바뀌었으면 `nginx -t`로 검사한 뒤 reload로 충분하다. compose에서 nginx의 포트·볼륨이 바뀌었으면 컨테이너를 다시 만들어야 한다(`up -d nginx`).

```bash
docker compose -f docker-compose.prod.yaml exec nginx nginx -t          # 실패하면 reload하지 않는다 (지금 설정이 그대로 돈다)
docker compose -f docker-compose.prod.yaml exec nginx nginx -s reload
```

`curl`이 받는 것은 서버 폴더의 파일뿐이다. 받은 뒤 `up -d`나 reload를 해야 컨테이너에 반영된다.

### HTTPS 인증서 (Let's Encrypt)

서버의 certbot이 webroot 방식으로 받는다. nginx가 컨테이너라 certbot의 nginx 플러그인은 쓰지 않고, 인증서만 받아 nginx 설정(`intranet.conf`)에 경로를 직접 적었다.

- 인증서 하나에 `intranet.hyunwlab.com`·`hyunwlab.com`이 함께 들어 있다: `/etc/letsencrypt/live/intranet.hyunwlab.com/`
- 갱신은 certbot 설치 때 생긴 systemd 타이머가 한다(만료 30일 전). 갱신 뒤 nginx reload는 deploy hook(`/etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh`)이 한다.
- 80번은 `/.well-known/acme-challenge/`만 응답하고 나머지는 HTTPS로 보낸다. 이 경로를 지우면 갱신이 실패한다.

```bash
sudo certbot certificates                       # 인증서 도메인·만료일
systemctl list-timers | grep certbot            # 자동 갱신 타이머
sudo certbot renew --dry-run                    # 갱신 시험 (deploy hook은 실행하지 않는다)
sudo /etc/letsencrypt/renewal-hooks/deploy/reload-nginx.sh   # hook만 따로 시험
```

처음 발급(한 번만):

```bash
sudo apt install -y certbot && sudo mkdir -p /var/www/certbot
# nginx에 acme-challenge 경로·/var/www/certbot 볼륨이 들어간 설정으로 up -d nginx 한 뒤
sudo certbot certonly --webroot -w /var/www/certbot \
  -d intranet.hyunwlab.com -d hyunwlab.com --email <알림 메일> --agree-tos --no-eff-email
# 그다음 443 설정을 받고 reload, env의 PROTOCOL=https → up -d intranet-backend, deploy hook 만들기
```

인증서 없이 443 설정을 먼저 넣으면 nginx가 시작하지 못하므로, 순서는 "80에 인증 경로 → 발급 → 443 설정"이다.

### API 문서 계정 (Basic 인증)

`/api/docs`·`/api/docs-json`은 사이트 회원과 별개인 Basic 계정으로 막는다. 계정 파일은 서버의 `nginx/auth/docs.htpasswd`(git 제외)이고, 바꾸면 nginx reload만 하면 된다.

```bash
mkdir -p ~/intranet/nginx/auth
printf 'docs:%s\n' "$(openssl passwd -apr1)" > ~/intranet/nginx/auth/docs.htpasswd   # 비밀번호를 두 번 묻는다
chmod 644 ~/intranet/nginx/auth/docs.htpasswd     # nginx 워커(nginx 사용자)가 읽어야 한다
docker compose -f docker-compose.prod.yaml exec nginx nginx -s reload
```

### 데모 매일 초기화

체험 계정 비밀번호를 공개하므로, 매일 새벽 기준 덤프(`demo/demo-base.dump`)로 DB를 되돌린다. [scripts/demo-reset.sh](../scripts/demo-reset.sh)가 백엔드 정지 → 한 트랜잭션으로 복원(실패하면 롤백) → Redis 비우기 → 백엔드 시작 → nginx reload를 한다. 모든 사용자가 로그아웃된다.

기준 덤프 만들기(보여 줄 데이터를 바꿀 때마다 다시 뜬다. 로그인 세션은 빼고 뜬다):

```bash
cd ~/intranet && mkdir -p demo && umask 077
docker compose -f docker-compose.prod.yaml exec -T intranet-db \
  pg_dump -U intranet_user -d intranet -Fc --exclude-table-data=auth_session_model > demo/demo-base.dump
```

스크립트 받기와 등록(처음 한 번):

```bash
mkdir -p ~/intranet/scripts
curl -fsSL -o ~/intranet/scripts/demo-reset.sh https://raw.githubusercontent.com/hyunw0517/intranet/main/scripts/demo-reset.sh
chmod +x ~/intranet/scripts/demo-reset.sh
~/intranet/scripts/demo-reset.sh                 # 손으로 한 번 실행해 확인 ("초기화 완료")

timedatectl | grep "Time zone"                   # Asia/Seoul (서버 시간대를 KST로 바꿨다. EC2 Ubuntu 기본은 UTC)
crontab -e                                       # 아래 한 줄 추가 (매일 KST 04:00)
# 0 4 * * * /home/ubuntu/intranet/scripts/demo-reset.sh >> /home/ubuntu/intranet/demo/reset.log 2>&1
```

- 확인: `tail ~/intranet/demo/reset.log`, `crontab -l`
- 날짜가 실행 시각 기준인 데이터(게시글 최근 30일, 채팅 최근 90일)는 덤프를 뜬 날에 고정된다. 오래되면 로컬에서 seed를 다시 돌려 덤프를 새로 뜬다.
- S3는 되돌리지 않는다. 앱은 파일을 지울 때 DB에 삭제 표시만 하고 S3 객체는 두므로(실제 삭제는 업로드 실패 정리뿐), 그날 지운 글·첨부도 초기화 뒤 그대로 보인다. 그날 올린 파일은 S3에 남는다(DB 행만 사라진다).
- 삭제 표시 파일을 S3에서 실제로 지우는 정리 배치를 만들면, 데모에서는 끄거나 기준 덤프가 가리키는 파일은 지우지 않게 해야 한다. 아니면 초기화로 되살린 글의 파일이 없어진다.

### 로그·메모리

- 컨테이너 로그는 서비스마다 10MB × 3개까지만 남는다(compose `x-logging`).
- 메모리 제한(`mem_limit`): DB·백엔드 1GB, 프론트 512MB, nginx·Redis 128MB. 넘으면 그 컨테이너만 종료되고 `restart: unless-stopped`로 다시 뜬다. `docker stats`의 LIMIT 열로 확인한다.

### 다시 띄우기·재부팅

```bash
docker compose -f docker-compose.prod.yaml restart intranet-backend    # 백엔드만 다시 시작 (env를 바꾼 뒤 등)
docker compose -f docker-compose.prod.yaml up -d                       # env·compose를 바꾼 뒤 바뀐 컨테이너만 다시 만든다
sudo reboot                                                            # 서버 재부팅. 1~2분 뒤 모든 컨테이너가 자동으로 다시 뜬다
```

- env 파일을 바꾼 뒤에는 `restart`가 아니라 `up -d`여야 새 값이 들어간다(`restart`는 같은 설정으로 다시 켤 뿐).
- 재부팅 뒤 swap은 자동으로 켜진다(`/etc/fstab`). 확인: `swapon --show`.

### 하지 않는 것

- `docker compose ... down -v`: DB 볼륨까지 지운다. 첫 DB 초기화 실패 때(5장)만 쓴다.
- 서버에서 이미지 빌드·`git pull`: 이미지는 GitHub Actions가 만들어 GHCR로 올린다.
- env 파일 내용을 채팅·문서에 붙이기, git에 올리기.
- 보안 그룹에 3000·3100·5432 열기: 바깥에는 nginx(80·443)와 SSH(22, 내 IP만)만 연다. 자동 배포는 SSM으로 하므로 22번을 넓히지 않는다.

## 7. 자동 배포 설정 (처음 한 번)

`.github/workflows/deploy.yml`이 쓰는 GitHub·AWS 설정이다. 키를 저장하지 않는다: GitHub은 OIDC로 AWS 임시 자격 증명을 받고, 서버에는 들어오는 포트를 열지 않고 SSM으로 명령을 보낸다. 계정 ID·인스턴스 ID 같은 실제 값은 이 문서에 쓰지 않는다(저장소 공개).

### GitHub

1. **Settings → Secrets and variables → Actions → Secrets**에 두 개를 넣는다. Secrets에 두는 이유는 공개 저장소의 Actions 로그에서 값이 가려지게 하려는 것이다.

   | 이름 | 값 |
   |---|---|
   | `AWS_DEPLOY_ROLE_ARN` | 아래 배포용 IAM 역할의 ARN |
   | `EC2_INSTANCE_ID` | 운영 EC2 인스턴스 ID |

2. **GHCR 패키지 쓰기 권한**: `intranet-backend`, `intranet-frontend` 패키지 각각 **Package settings → Manage Actions access → Add repository**에서 이 저장소를 **Write**로 추가한다. PC에서 개인 토큰으로 처음 올린 패키지라, 이게 없으면 Actions(`GITHUB_TOKEN`)가 push하지 못한다. 패키지는 지금처럼 **Public**으로 둔다(서버가 로그인 없이 받음).
3. **Settings → Actions → General → Workflow permissions**는 기본값인 읽기 전용으로 둔다. 쓰기가 필요한 job만 워크플로에서 권한을 연다(`packages: write`, `id-token: write`).

### AWS (작업 계정, 서울 리전)

1. **OIDC 공급자**: IAM → ID 공급자 → 추가. 공급자 URL `https://token.actions.githubusercontent.com`, 대상 `sts.amazonaws.com`.
2. **배포용 IAM 역할**(예: `github-deploy`): 신뢰 정책은 이 저장소의 `v*` 태그에서 실행된 워크플로만 맡을 수 있게 한다.

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Principal": { "Federated": "arn:aws:iam::<계정 ID>:oidc-provider/token.actions.githubusercontent.com" },
       "Action": "sts:AssumeRoleWithWebIdentity",
       "Condition": {
         "StringEquals": { "token.actions.githubusercontent.com:aud": "sts.amazonaws.com" },
         "StringLike": { "token.actions.githubusercontent.com:sub": "<sub 접두어>:ref:refs/tags/v*" }
       }
     }]
   }
   ```

   `<sub 접두어>`는 저장소마다 다르다. 이 저장소는 OIDC 토큰의 `sub`에 바뀌지 않는 ID(immutable subject)를 써서 `repo:<소유자>@<소유자 ID>/<저장소>@<저장소 ID>` 형식이다(저장소 이름이 바뀌거나 같은 이름으로 다시 만들어져도 이 역할을 맡지 못한다). 값은 아래 명령의 `sub_claim_prefix`로 확인한다. 이 값이 신뢰 정책과 다르면 배포 job이 `Not authorized to perform sts:AssumeRoleWithWebIdentity`로 실패한다.

   ```bash
   gh api repos/<소유자>/<저장소>/actions/oidc/customization/sub
   ```

   권한(인라인 정책)은 이 인스턴스에 셸 명령을 보내고, 결과를 읽고, 기다리다 끝났을 때 취소하는 것만 준다. `GetCommandInvocation`·`CancelCommand`는 리소스를 좁힐 수 없어 `*`다.

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [
       {
         "Effect": "Allow",
         "Action": "ssm:SendCommand",
         "Resource": [
           "arn:aws:ec2:ap-northeast-2:<계정 ID>:instance/<인스턴스 ID>",
           "arn:aws:ssm:ap-northeast-2::document/AWS-RunShellScript"
         ]
       },
       { "Effect": "Allow", "Action": [ "ssm:GetCommandInvocation", "ssm:CancelCommand" ], "Resource": "*" }
     ]
   }
   ```

3. **EC2 역할**(`intranet-ec2-role`)에 관리형 정책 `AmazonSSMManagedInstanceCore`를 붙인다. 서버의 SSM 에이전트가 이 권한으로 AWS에 등록된다.
4. **서버가 SSM에 등록됐는지 확인**: Ubuntu AMI에는 SSM 에이전트가 snap으로 들어 있다. 역할을 붙이고 몇 분 뒤 **Systems Manager → Fleet Manager**(또는 **Run Command**의 대상 목록)에 인스턴스가 보이면 된다. 안 보이면 서버에서 확인한다.

   ```bash
   sudo snap services amazon-ssm-agent          # active여야 한다
   sudo snap restart amazon-ssm-agent           # 역할을 붙인 뒤 바로 등록되게
   ```

SSM Run Command와 OIDC는 추가 요금이 없다. 명령은 root로 도는 SSM 에이전트가 `runuser -l ubuntu`로 배포 사용자(`ubuntu`, docker 그룹)로 바꿔 실행하므로 서버의 파일 소유자는 지금과 같다. 서버 에이전트가 60초 안에 명령을 받지 못하면 명령을 버리고, 워크플로가 기다리다 끝나면 명령을 취소한다(나중에 늦게 실행되지 않게).

**알고 있는 한계(다음 단계)**

- 이 정책은 `AWS-RunShellScript`라서 역할을 맡은 쪽이 서버에서 root로 아무 명령이나 실행할 수 있다. "`ubuntu`로 `deploy.sh`만"이라는 제한은 워크플로 코드에만 있다. 태그 하나만 받는 전용 SSM 문서(허용 패턴으로 `vX.Y.Z`만)를 만들면 AWS 쪽에서도 좁힐 수 있다.
- "`main`에 있는 커밋만 배포"는 워크플로 안의 검사다. 신뢰 정책은 `v*` 태그만 본다. 저장소에 쓸 수 있는 사람이 늘면 태그 보호 규칙(ruleset)을 둔다.
- 서버 출력(`deploy.sh`)은 시크릿 마스킹 대상이 아니라 공개 저장소의 Actions 로그에 그대로 남는다. `deploy.sh`에 출력을 더할 때 비밀값이 나가지 않게 한다.

### 다른 클라우드로 옮기면

이미지 빌드(GHCR)와 CI는 그대로 쓴다. 바뀌는 것은 `deploy.yml`의 `deploy` job뿐이다: 그 클라우드의 원격 실행 방식(또는 SSH)으로 서버에서 `deploy.sh <태그>`를 실행하게 바꾼다.

## 버전 기록

| 버전 | 배포할 때 주의할 점 |
|---|---|
| v1.0.0 | 이미지만 올림(서버 배포 전) |
| v1.0.1 | S3 사용. 서버 env에 `S3_BUCKET` 추가, EC2에 IAM 역할 연결(그 버킷의 Put·Get·Delete + `ListBucket`). DB를 같은 서버의 `intranet-db` 컨테이너로(서버에 `db/init` 폴더와 `env/intranet.db.env` 필요, `DATABASE_URL` 호스트는 `intranet-db:5432`). **2026-12-10 첫 서버 배포.** 첫 슈퍼관리자는 SQL로 한 명 넣었다 |
| v1.0.1 (설정만) | **2026-12-11 HTTPS.** 이미지는 그대로, compose(443 포트, `/etc/letsencrypt`·`/var/www/certbot` 볼륨)·nginx 설정을 다시 받고 `up -d nginx`. 서버에 certbot 설치·발급·deploy hook, env `PROTOCOL=https` 후 `up -d intranet-backend` (6장 "HTTPS 인증서") |
| v1.0.1 (설정만) | **2026-12-11 운영 설정.** compose(로그 크기 제한, 메모리 제한, `nginx/auth` 볼륨)·nginx(`/api/docs` Basic 인증) 다시 받기 → 서버에 `nginx/auth/docs.htpasswd` 만들기 → `up -d`(로그·메모리 설정이 바뀌어 모든 컨테이너를 다시 만든다) → nginx reload (6장 "API 문서 계정") |
| v1.0.2 | 감사 로그의 IP·접속 환경·변경 내용은 슈퍼관리자만(ADMIN 응답에서 뺌), 로그인 실패 요약에서 입력 사번 제외. 마이그레이션·env 변경 없음. 백엔드·프론트 둘 다 새 이미지. 데모는 반영 후 seed 변경(대표이사 전체 기능)을 SQL로 넣고 기준 덤프를 다시 뜬다 (2026-12-11). 같은 날 `scripts/deploy.sh`를 추가해 `deploy.sh v1.0.2`로 같은 버전 재배포를 시험했다. **다음 버전부터 서버 반영은 `deploy.sh <태그>`** |
| v1.0.3 | 로그인 화면 배경(도시 사진 + 마우스 parallax)과 테마 버튼, 테마 기본값을 시스템 설정으로, 조직도·과제 관리 탭 줄 세로 스크롤바 제거(PR #29·#30). 프론트만 바뀜, 마이그레이션·env 변경 없음. `deploy.sh v1.0.3`으로 반영한 첫 버전 (2026-12-11) |
| v1.0.4 | 인증 화면 하단에 저작권·데모 안내. nginx 설정은 주석만 바뀜. 마이그레이션·env 변경 없음 (2026-12-12) |
| v1.0.5 | 채팅 이전 메시지를 위로 올리면 이어 받기, 연차 재계산 배치를 매일 05:00으로. 마이그레이션·env 변경 없음 (2026-12-12) |
| v1.0.6 | **첫 자동 배포(GitHub Actions).** 관리자 예약 목록이 시간 변경 저장 후 다시 조회되게, nginx `server_tokens off`, `deploy.sh`에 옛 이미지 정리. 마이그레이션·env 변경 없음. 태그 push → CI → arm64 이미지 → SSM으로 `deploy.sh v1.0.6` (2026-12-15) |
| v1.0.7 | 로그인·가입 IP 요청 수 제한 1분 200회 → 20회. 마이그레이션·env 변경 없음 (2026-12-15) |
| v1.0.8 | 인증 화면 페이지 스크롤바 숨김(스크롤은 유지). 마이그레이션·env 변경 없음 (2026-12-17) |
| v1.0.9 | README 수정만. 마이그레이션·env 변경 없음 (2026-12-20) |
| v1.1.0 | 화면 공통 모양(하위 탭·제목 영역), 관리자 대시보드 개편, 색감 개선(강조색 인디고 남색). 마이그레이션·env 변경 없음 (2026-12-21) |
| v1.1.1 | 칸반 가운데 [진행] 컬럼에 카드를 놓지 못하는 문제 수정. 마이그레이션·env 변경 없음 (2026-12-21) |
| v1.1.2 | 게시글 화면 폭·상자 구분, 대댓글 화살표, 첨부 끌어다 놓기, 시설 관리의 분류 목록이 시설 패널을 덮는 문제 수정. 마이그레이션·env 변경 없음 (2026-12-21) |
| v1.1.3 | 헤더 메뉴 검색(Ctrl K)으로 게시글 검색 대체. 마이그레이션·env 변경 없음 (2026-12-21) |
| v1.1.4 | 대시보드 팝업(관리자 기능 `POPUPS`), 로그인 화면 체험계정(compose 프론트 `DEMO_MODE`). **마이그레이션 `20261222060702_popups`**, env 변경 없음 (2026-12-22) |
| v1.1.5 | Redis 컨테이너(`intranet-redis`) 추가, 로그인·가입 요청 수 제한 카운터를 Redis로. 에디터 입력 중 사이드바 단축키(Ctrl B) 무시. 마이그레이션·env 변경 없음. **태그를 달기 전에 서버에서 `scripts/deploy.sh`를 다시 받았다**(대기가 실패해도 nginx reload를 하도록 바뀜, 6장 "설정 파일 다시 받기") (2026-12-22) |
| v1.1.6 | access token 즉시 차단(회원별 `tokenVersion`을 Redis와 비교), 데모 초기화 때 Redis 비우기. 마이그레이션·env 변경 없음 (2026-12-22) |
| (다음 버전, 배포 예정) | 로그인이 끊기면 로그인 폼 위에 안내 문구. 프론트만 바뀜, 마이그레이션·env 변경 없음 |

---

처음 서버를 만들 때 할 일은 `docs/design/need_list.md`(비공개), 배포 구조를 이렇게 정한 이유는 [design/deploy.md](design/deploy.md)에 있다.


