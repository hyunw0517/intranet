# 운영 환경 구성 (AWS EC2)

> AGENTS.md 4장에서 옮김 (2026-11-10). 원칙 요약은 AGENTS.md 4장, 배포 때 할 일 체크리스트는 `need_list.md`(비공개).

## 1. 노출 범위

외부에는 Nginx(80/443)만 노출하고, 애플리케이션과 DB는 `127.0.0.1` 또는 Docker 내부 네트워크로만 접근한다.
EC2 보안 그룹은 22 / 80 / 443만 연다.

```text
인터넷 → :443 Nginx ─┬ (배포 보류) sns 도메인 → SNS 정적 파일 (vite build 결과물)
                     ├ sns 도메인/api      → SNS NestJS (3101, /api 접두사 제거)
                     ├ sns 도메인/socket.io → SNS NestJS (3101, WebSocket upgrade)
                     ├ intranet 도메인      → Next.js (3000)
                     └ intranet 도메인/api  → Intranet NestJS (3100)
```

## 2. 서버 안의 구성

```text
EC2
├── Nginx
├── PostgreSQL 17 (sns)
├── PostgreSQL 18 (intranet)
│
├── SNS
│   ├── Frontend Container
│   └── Backend Container
│
└── Intranet
    ├── Frontend Container
    └── Backend Container
```

> **첫 배포에서는 SNS와 PostgreSQL 17을 두지 않는다. DB는 같은 EC2의 PostgreSQL 18 컨테이너 하나(`intranet-db`)에 `intranet` DB를 둔다**(2026-12-10 사용자 결정. 그 전에는 RDS 인스턴스 하나로 정했었다: 11/22 인트라넷만 RDS → 11/24 SNS도 함께 → 11/24 SNS는 배포에서 뺌).
> - **RDS를 빼고 EC2 Docker로 바꾼 이유 (2026-12-10)**: 비용. RDS가 월 약 $21로 전체 견적의 3분의 1이었다(5장). 데모 DB는 매일 덤프로 초기화해 지킬 데이터가 적어, RDS의 장점(자동 백업, 서버와 분리된 장애 범위)이 작다. 서버 디스크는 EBS 일일 스냅샷으로 지킨다. **프로젝트 규모가 커지거나 실제 데이터(친구용 인스턴스 등)를 받으면 RDS로 옮긴다**. 앱은 `DATABASE_URL`의 호스트만 바뀌고, 옮길 때는 `pg_dump`로 떠서 복원한다.
> - 구성: `docker-compose.prod.yaml`의 `intranet-db`(`postgres:18`). 데이터는 named volume(`intranet-db-data`), 앱은 compose 네트워크에서 `intranet-db:5432`로 접속한다. 포트는 서버 안(`127.0.0.1:5432`)에만 열어, PC의 DB 툴·Prisma Studio가 SSH 터널(`ssh -N -L 15432:127.0.0.1:5432 ubuntu@<서버>` → `localhost:15432`)로 붙는다. 보안 그룹에 5432가 없어 외부에서는 닿지 않는다(2026-12-10 사용자 요청, 그 전에는 포트를 열지 않았다). 처음 초기화될 때 `db/init` 스크립트가 `intranet_user`(DB owner)를 만들고 `REVOKE ALL ... FROM PUBLIC`을 한다(로컬 `infra-db`와 같은 방식). 비밀번호는 `env/intranet.db.env`(git 제외). 마이그레이션 컨테이너는 DB가 healthy가 된 뒤 실행된다.
> - SNS를 뺀 이유: 학습용이고 프론트엔드를 직접 설명하기 어려워, 면접관이 눌러 볼 공개 사이트로 두기에 맞지 않다. SNS를 올리려던 목적(한 서버에 서비스 여러 개, 서브도메인 라우팅, RDS 하나에 DB 여러 개)은 나중에 추가할 친구용 인트라넷 인스턴스가 대신한다(같은 이미지를 환경변수·DB만 바꿔 두 벌 실행). SNS는 로컬(PostgreSQL 17)과 GitHub 저장소로 남긴다.
> - (RDS로 옮길 때 참고) RDS는 인스턴스 단위로 과금하므로 친구용 DB(`intranet_friends`)를 더 넣어도 인스턴스 비용은 그대로다(스토리지만 데이터만큼).
> - DB·계정 분리는 로컬과 같다: `intranet`(owner `intranet_user`), `REVOKE ALL ... FROM PUBLIC`. DB를 더 넣을 때도 한 DB에 계정만 나누지 않고 DB를 따로 만든다(마이그레이션이 같은 `public` 스키마에 섞인다).
> - (RDS로 옮길 때 참고) RDS 보안 그룹은 EC2 보안 그룹에서 오는 5432만 허용하고, EC2와 같은 가용 영역에 둔다(다른 영역이면 전송 요금).
> - ~~크레딧으로 덮이지 않는 청구가 처음 생긴 달에 EC2 Docker로 DB를 옮긴다~~ → 첫 배포부터 EC2 Docker로 했다(위).

운영 배포 시에는 하나의 `docker-compose.prod.yaml`에서 전체 서비스를 관리할 수 있다.

서비스: `intranet-db`, `intranet-redis`, `intranet-migrate`, `intranet-backend`, `intranet-frontend`, `nginx` (SNS는 배포하지 않음)

### Redis (`intranet-redis`, 2026-12-22 사용자 결정)

- 쓰는 곳: 로그인·가입 요청 수 제한 카운터, 회원별 `tokenVersion`(access 즉시 차단)([features.md](features.md) 5.2). 원본 데이터는 두지 않는다(DB는 PostgreSQL 그대로).
- 같은 EC2의 컨테이너라 추가 요금이 없다. 관리형(ElastiCache)은 서버 1대 규모에 비해 비용이 커서 쓰지 않는다.
- 사라져도 되는 데이터만 있어 디스크 저장을 끄고 볼륨도 두지 않는다. 메모리 상한 64MB(컨테이너 128MB), 넘으면 오래 안 쓴 키부터 지운다.
- 포트를 열지 않아 compose 네트워크 안에서만 접속한다. 접속 주소는 비밀값이 없어 compose의 `environment`(`REDIS_URL`)에 둔다.
- 백엔드는 Redis가 healthy가 되기를 기다리지 않는다. Redis가 고장 나도 로그인과 나머지 기능은 동작해야 한다. 다만 `up --wait`은 Redis까지 기다리므로, 배포·데모 초기화 스크립트는 이때 nginx reload까지 마친 뒤 실패로 끝낸다(고장을 알아채게).
- `REDIS_URL`은 `redis://`로 시작해야 한다. 형식이 틀리면 서버가 시작하지 않는다(설정 실수가 조용히 넘어가지 않게). 비우면 메모리로 동작한다.
- 클라이언트는 `redis`(node-redis). `ioredis`는 자체 README가 새 프로젝트에 node-redis를 권한다. 카운터 저장소는 30줄 남짓이라 외부 패키지 없이 직접 구현했다(장애 시 통과 처리도 필요).

### 이미지 빌드·배포 방식 (2026-11-24 결정, 11/25 빌드를 GitHub Actions로, 12/15 서버 반영까지 자동)

- 운영 서버에서 `git pull` 후 빌드하지 않는다(서버 메모리를 빌드가 차지하고, 서버에 소스·빌드 도구가 필요함). `linux/arm64` 이미지를 빌드해 레지스트리 **GHCR(GitHub Container Registry, 공개 이미지)**에 push하고, EC2는 `docker compose pull && docker compose up -d`만 한다. 서버에는 compose 파일·env 파일·Nginx 설정·DB 초기화 스크립트(`db/init/`)만 둔다.
- **빌드는 GitHub Actions가 한다**(2026-11-25 사용자 결정, 11/24에는 로컬 PC에서 `docker buildx`, 12/15 구현). `main`에 `v*` 태그를 push하면 워크플로([.github/workflows/deploy.yml](../../.github/workflows/deploy.yml))가 ARM 러너에서 빌드 → 이미지 확인(`bcrypt`·`sharp` 로드 등) → GHCR push를 한다. 이미지 태그는 git 태그 이름을 그대로 쓰고, GHCR 로그인은 워크플로의 `GITHUB_TOKEN`으로 한다.
  - 이유: ARM 러너는 에뮬레이션(QEMU)이 없어 느린 arm64 빌드와 크로스 빌드 문제를 피하고, 빌드 결과가 PC 상태(커밋하지 않은 파일, 로그인 토큰)와 무관해진다. 확인을 통과한 이미지만 올라간다(예전 PC 스크립트는 올릴 때 확인을 건너뛰었다).
  - ~~서버 반영은 사람이 한다~~ → **12/15 서버 반영도 자동**(사용자 결정): 두 이미지가 모두 올라가면 같은 워크플로가 **AWS SSM Run Command**로 EC2에서 `deploy.sh <태그>`를 배포 사용자(`ubuntu`)로 실행하고, 실행 결과로 성공·실패를 정한다. AWS 자격 증명은 GitHub OIDC로 받은 임시 값이고(키 저장 없음), 역할은 이 저장소의 `v*` 태그만 맡을 수 있으며 권한은 이 인스턴스에 명령 보내기·결과 읽기뿐이다. SSH는 쓰지 않아 22번은 지금처럼 내 IP만 연다. 배포할 커밋은 `main`에 있어야 하고, 같은 커밋으로 CI([ci.yml](../../.github/workflows/ci.yml))를 다시 통과해야 빌드한다. 같은 태그의 이미지는 덮어쓰지 않는다(이미지 라벨의 커밋이 같을 때만 재실행으로 보고 건너뜀). 설정 방법은 [docs/deploy.md](../deploy.md) 7장. 아래는 처음 결정과 그 이유: Actions가 SSH로 EC2에 접속해 자동 배포하는 방식은 하지 않는다(SSH 키를 GitHub Secrets에 맡기고 22번 포트를 고정 IP가 없는 러너 쪽에도 열어야 함, 사용자 결정).
  - 순서: 첫 배포(1주차)는 지금 로컬 스크립트로 단계를 직접 해 보고, 워크플로는 2주차에 만든다(Claude 제안). ~~`scripts/build-*.ps1`은 로컬에서 이미지를 시험할 때 쓰도록 남긴다~~ → 첫 자동 배포(`v1.0.6`)가 성공해 삭제했다(12/15 사용자 결정). PC에서 시험할 때는 [docs/backend/docker.md](../backend/docker.md) 3장의 `docker buildx` 명령을 직접 쓴다.
  - 확인할 것: Actions가 처음 만든 GHCR 패키지는 비공개일 수 있어 공개로 바꿔야 서버가 로그인 없이 pull한다. 표준 러너(ARM 포함)는 공개 저장소에서 무료다(12/15 GitHub 문서 확인, 비공개면 월 포함 사용량을 넘기면 과금 또는 차단). 기존 패키지는 PC에서 올려 저장소의 Actions 쓰기 권한을 따로 줘야 한다.
  - 다른 클라우드로 옮기면 `deploy` job만 그 클라우드의 원격 실행 방식으로 바꾼다(빌드·CI는 그대로).
- GHCR을 고른 이유: 공개 이미지는 저장·전송이 무료이고 서버에서 로그인 없이 pull한다(ECR은 GB당 과금, 크레딧 만료 후에도 계속). 저장소가 이미 공개라 새로 드러나는 코드는 없다. 대신 **이미지에 비밀값을 넣지 않는다**(`.dockerignore`에 `.env`·`uploads`, 빌드 인자로 비밀값 금지).
- 빌드 방법·Dockerfile 구조·막혔을 때 볼 표는 [docs/backend/docker.md](../backend/docker.md). 매 배포 때 따라 하는 순서는 [docs/deploy.md](../deploy.md).
- 버전은 `main`의 태그(`v1.0.0` 등)로 표시하고 이미지 태그도 같게 붙인다. 되돌리기는 compose의 이미지 태그를 이전 버전으로 바꿔 다시 `up`. `release/` 브랜치는 두지 않는다(혼자 개발).
- EC2 서버 OS는 **Ubuntu Server LTS(arm64)**, 이미지 베이스는 공식 `node` 이미지의 Debian slim(배포판 코드명까지 태그 고정). 컨테이너는 서버 커널만 빌려 쓰므로 둘이 달라도 되고, 맞춰야 하는 것은 CPU 아키텍처(arm64)뿐이다. alpine(musl)은 `bcrypt`·`sharp` 네이티브 모듈 때문에 쓰지 않는다. `prisma` CLI는 마이그레이션 컨테이너가 같은 이미지로 `migrate deploy`를 실행하도록 dependencies에 둔다(2026-11-24).
- 로컬 PC가 x86이라 로컬 arm64 빌드는 에뮬레이션(QEMU)으로 느리다. 이 문제는 위의 GitHub Actions ARM 러너로 해결한다(11/25).
- 쿠버네티스는 쓰지 않는다(AGENTS.md 17장, 서버 1대에서 Compose와 차이가 없고 EKS는 제어부 비용이 따로 든다).
- 첫 배포는 **인트라넷 데모 한 벌**(SNS는 2026-11-24 제외). 친구용 인스턴스는 데모가 안정된 뒤 추가한다(실제 데이터라 초기화 스크립트·백업을 확인한 뒤에 받는다, `domain_allocation.md`(비공개)).

## 3. Frontend와 Backend를 다른 컨테이너로

같은 컨테이너로 합치지 않는다. 목적:

- 독립적인 빌드·재배포·재시작
- 로그 분리
- 장애 범위 분리
- 환경변수 분리

```bash
docker compose up -d --build intranet-frontend
docker compose up -d --build intranet-backend intranet-frontend
```

## 4. SNS 프로젝트 관련 메모

> 2026-11-24 SNS는 배포에서 뺐다(2장). 나중에 배포하게 되면 참고한다.

- SNS의 Vite dev 서버 프록시(`vite.config.ts`의 `/api`, `/public`, `/socket.io`)는 개발 전용이며 백엔드 포트(3101)를 가리킨다.
- SNS 프론트는 상대 경로(`/api`, `/socket.io`)로 요청하므로 운영 도메인이 생겨도 프론트 코드는 변경하지 않는다.
- 운영 도메인이 생기면 SNS 백엔드 `.env`의 `PROTOCOL`, `HOST`(응답 URL 생성용)를 운영 값으로 변경한다.

## 5. 예상 비용 (AWS Pricing Calculator, 2026-11-27)

서울 리전(ap-northeast-2), 온디맨드, 24시간 운영 기준. 크레딧·무료 한도를 빼지 않은 금액이다.

| 서비스 | 구성 | 월 |
|---|---|---|
| EC2 | t4g.medium(2 vCPU, 4GB, $0.0416/시간) | $30.37 |
| EBS | gp3 30GB(IOPS 3000·처리량 125MBps 기본 포함) + 일일 스냅샷(변경 1GB/일) | $4.99 |
| 데이터 전송 | 인터넷 아웃바운드 5GB | $0.63 |
| ~~RDS~~ | ~~PostgreSQL db.t4g.micro, Single-AZ($0.025/시간) + gp3 20GB~~ → 2026-12-10 EC2 Docker로 바꿔 뺌(2장) | ~~$20.87~~ |
| S3 | Standard 5GB, PUT 1만·GET 10만 건 | $0.20 |
| VPC | 퍼블릭 IPv4 1개($0.005/시간) | $3.65 |
| **합계** | | **약 $39.84** (RDS 포함 견적은 $60.71) |

고르지 않은 것과 이유:

- 약정(Savings Plans 1·3년)·스팟: 운영 기간이 몇 달이고, 스팟은 회수될 수 있어 공개 사이트에 맞지 않는다.
- RDS Multi-AZ(비용 2배), RDS 프록시(연결 수가 적은 상시 서버라 불필요, 월 $26), EC2 세부 모니터링(1분 주기, 월 $2.1), Database Insights 고급 모드.
- NAT 게이트웨이(외부로 나갈 사설 서브넷이 없음), Route 53(DNS는 Cloudflare), ECR(이미지는 GHCR 공개).

실제 청구가 견적보다 낮아지는 부분: 인터넷 아웃바운드는 계정 전체 월 100GB 무료, 스냅샷은 보관 개수(7개)를 계산기가 반영하지 않아 상한이다. S3에서 받은 파일은 백엔드를 거쳐 나가므로(S3 → 같은 리전 EC2 무료) 아웃바운드는 EC2 쪽에만 잡았다.

줄일 수 있는 곳: (적용함) RDS를 EC2 Docker로 옮겨 약 $21(2장). 실제 메모리 사용량이 낮으면 EC2를 t4g.small(2GB)로 낮춰 약 $15. t4g.nano·micro(0.5~1GB)는 OS·Docker·NestJS·Next.js를 함께 올리기에 부족하다.
