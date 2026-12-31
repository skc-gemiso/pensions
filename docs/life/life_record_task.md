# 생활 기록 공용 모듈 — 기술 명세

건강·보험·자동차·자료실는 화면 구성이 같아 코드를 공유하고 **테이블만 메뉴별로 분리**한다.

| 파일 | 역할 |
|------|------|
| `lib/life-record.ts` | 메뉴별 차이(`LIFE_SPECS`: 테이블·컬럼명·표시명), 타입, 상수. 화면·서버 공용 |
| `app/life/RecordBoard.tsx` | 공용 화면. 각 메뉴의 `page.tsx` 는 `kind` 만 넘긴다 |
| `app/life/record-actions.ts` | 공용 서버 액션. 전부 admin 전용이고 `kind` 를 검증한다 |
| `app/api/life/upload/route.ts` | 첨부파일 업로드 (`file`, `kind`, `recordId`) |
| `app/api/life/image/route.ts` | 본문 이미지 업로드(POST) · 보기(GET) |
| `components/FileAttach.tsx`, `lib/attach.ts` | 첨부파일 목록·드롭존, 크기 제한. 투자 이력과 공용 |

## 메뉴별 차이

| kind | 테이블 | 구분 컬럼 | 일자 컬럼 | 구분 목록 | 추가 항목 |
|------|--------|-----------|-----------|-----------|-----------|
| `health` | `my_health` | `member_nm` | `health_date` | 환경 변수 `HEALTH_MEMBERS` | |
| `insurance` | `my_insurance` | `category` | `record_date` | 환경 변수 `INSURANCE_CATEGORIES` | |
| `car` | `my_car` | `category` | `record_date` | 코드 `CAR_CATEGORIES` | `car_nm` (차량) |
| `archive` | `my_archive` | `category` | `record_date` | 코드 `ARCHIVE_CATEGORIES` | |

첨부파일 테이블은 `{테이블}_file` 이고 기록을 지우면 `ON DELETE CASCADE` 로 함께 지워진다.

## 공통 규칙

- **참고 자료**: 구분 컬럼에 `'ref'`(`REF_GROUP`)를 넣어 나타낸다. 일자·결제수단·차량은 `NULL`, 구매처(`place`)는 참고 자료만 쓴다.
  참고 자료가 아니면 일자가 필수다 (DB `CHECK` + 서버 검증)
- **구분값은 이름 그대로 저장**한다. 목록에서 빼거나 바꿔도 기존 기록은 남고 편집 화면에서도 원래 값이 유지된다
- **새 기록 기본값**: 필터가 걸려 있으면 그 구분, 아니면 `getLifeOptions()` 의 `default_group`.
  결제수단은 `default_card_nm` 을 이름에 포함하는 첫 카드
- **첨부파일**: 비공개 버킷 `shopping` 의 `{kind}/{id}/{uuid}.{ext}`. 1시간짜리 Signed URL 로 조회, 파일당 4MB (Vercel 본문 한도 4.5MB).
- **본문 이미지**: 편집기에 붙여넣으면 본문 안에 바로 보인다. 쇼핑·투자 이력과 달리 공개 버킷이 아니라
  비공개 버킷의 `{kind}/content/{uuid}.{ext}` 에 두고, 본문에는 `/api/life/image?path=…` 주소를 넣는다.
  이 주소는 열 때마다 admin 인지 확인한 뒤 Signed URL 로 넘기므로 만료되지 않고, 주소가 알려져도 열리지 않는다.
  본문에서 빠지거나 기록이 지워지면 어느 기록에도 쓰이지 않는 이미지만 Storage 에서 지운다
  (붙여넣고 저장하지 않은 이미지는 남는다)
- **기간**: 기록 탭 상단 오른쪽의 기간 선택(`components/DateRangeBar.tsx`), 기본 최근 1년·종료일 비움.
  `getLifeList(kind, from?, to?)` 가 서버에서 거르고, 일자가 없는 참고 자료는 항상 전부 온다.
  종료일을 비워 두는 건 상단 고정용으로 먼 미래 일자(예: 2099-01-01)를 넣은 기록이 사라지지 않게 하려는 것이다
- **검색**: 목록 위 검색창. 목록 전체를 이미 받아 두므로 서버 요청 없이 화면에서 거른다 (`lib/search.ts`).
  제목·구분·구매처·결제수단·차량·금액·본문 글자(HTML 태그 제외)에서 찾고, 띄어쓰기로 나눈 단어를 모두 포함해야 걸린다.
  구분 필터·기간·탭과 함께 적용된다
- **삭제**: Storage → DB 순. Storage 삭제가 실패하면 기록을 남겨 다시 시도할 수 있게 한다
- **결제수단 보호**: 기록이 참조하는 카드 항목은 생활비 관리에서 삭제할 수 없다 (`life_cnt`, [cost_task.md](cost/cost_task.md))
- GitHub 저장소가 공개라 가족 이름·보험 구분·차량명은 **코드·문서에 적지 않고 환경 변수에 둔다** (`lib/settings.ts`)

## 메뉴 추가 방법

`LIFE_SPECS` 에 한 줄, `getLifeOptions()` 에 구분 목록, `lib/auth-db.ts` 에 테이블 2개, `page.tsx` 를 더한다.
생활비의 `life_cnt` 집계에도 새 테이블을 넣는다.
