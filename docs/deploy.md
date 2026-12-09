# 배포 루틴

새 버전을 올릴 때 위에서부터 따라 한다.

## 1. 검증하고 main에 합치기 (PC)

```powershell
# backend
npm run typecheck; npm test; npm run test:e2e
# frontend
npm run typecheck; npm run lint:check
```

- 통과하면 작업 브랜치를 `main`에 merge하고 push한다.
- 새 환경변수가 생겼으면 메모해 둔다. 서버에서 먼저 넣어야 한다.

## 2. 태그 달고 이미지 올리기 (PC)

```powershell
git tag v1.0.1
git push origin v1.0.1

git status   # 바뀐 파일이 없어야 한다. 스크립트는 지금 폴더의 파일로 빌드한다

.\scripts\build-backend.ps1 v1.0.1 -Push
.\scripts\build-frontend.ps1 v1.0.1 -Push   # 프론트가 바뀌었을 때만
```

## 3. 서버에 반영

1. 새 환경변수가 있으면 `env/intranet.backend.env`에 넣는다.
2. 이번 배포에 DB 마이그레이션이 있으면 DB를 어떻게 되돌릴지 정해 둔다. 마이그레이션은 자동으로 되돌아가지 않는다.
   - **데모**: 매일 복원하는 데모 덤프가 백업이다. 따로 뜨지 않는다. 대신 배포가 끝나면 새 스키마로 데모 덤프를 다시 떠야 한다(옛 덤프는 새 테이블 구조와 맞지 않음).
   - **실제 데이터가 있는 인스턴스**(친구용 등): 배포 전에 백업한다.

   ```bash
   mkdir -p backup
   docker compose -f docker-compose.prod.yaml exec -T intranet-db pg_dump -U intranet_user -d intranet -Fc > backup/intranet-$(date +%Y%m%d-%H%M).dump
   ```

3. `docker-compose.prod.yaml`의 이미지 태그를 새 버전으로 바꾼다. 백엔드는 `intranet-migrate`와 `intranet-backend` 두 군데다.
4. 실행한다.

```bash
docker compose -f docker-compose.prod.yaml pull
docker compose -f docker-compose.prod.yaml up -d
docker compose -f docker-compose.prod.yaml exec nginx nginx -s reload
```

DB 컨테이너가 준비되면 마이그레이션이 백엔드보다 먼저 자동으로 실행된다. DB 데이터는 볼륨에 있어 `up -d`로 컨테이너를 다시 만들어도 남는다(`down -v`는 데이터까지 지우니 쓰지 않는다).

## 4. 확인

```bash
docker compose -f docker-compose.prod.yaml ps
docker compose -f docker-compose.prod.yaml logs --tail 100 intranet-backend
```

- 컨테이너가 모두 `healthy`인지 본다.
- 브라우저에서 로그인, 파일 업로드·다운로드, 이번에 바꾼 기능을 눌러 본다.

## 5. 문제가 생기면

이미지 태그를 이전 버전으로 돌리고 3번의 명령을 다시 실행한다.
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

## 버전 기록

| 버전 | 배포할 때 주의할 점 |
|---|---|
| v1.0.0 | 첫 배포 |
| v1.0.1 | S3 사용. 서버 env에 `S3_BUCKET` 추가, EC2에 IAM 역할 연결(그 버킷의 Put·Get·Delete + `ListBucket`). DB를 같은 서버의 `intranet-db` 컨테이너로(서버에 `db/init` 폴더와 `env/intranet.db.env` 필요, `DATABASE_URL` 호스트는 `intranet-db:5432`) |

---

처음 서버를 만들 때 할 일은 `docs/design/need_list.md`(비공개), 배포 구조를 이렇게 정한 이유는 [design/deploy.md](design/deploy.md)에 있다.
