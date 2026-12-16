# 건강 기록 — 기술 명세

## DB 스키마 — `v033_add_health` · `v034_health_ref` (lib/auth-db.ts)

```sql
CREATE TABLE my_health (
  id           SERIAL PRIMARY KEY,
  member_nm    TEXT NOT NULL,                     -- 대상 (HEALTH_MEMBERS 중 하나) | 'ref' 참고 자료
  title        TEXT NOT NULL,
  health_date  DATE,                              -- 참고 자료만 NULL
  card_item_id INT  REFERENCES my_cost_item(id),  -- 결제수단 (item_type1='4')
  price        INT,                               -- 원
  place        TEXT,                              -- 구매처 (참고 자료만)
  content      TEXT,                              -- RichEditor HTML
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE my_health_file (
  id           SERIAL PRIMARY KEY,
  health_id    INT  NOT NULL REFERENCES my_health(id) ON DELETE CASCADE,
  file_nm      TEXT NOT NULL,
  storage_path TEXT NOT NULL,                     -- health/{health_id}/{uuid}.{ext}
  mime_type    TEXT,
  file_size    INT,                               -- bytes
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
```

- 참고 자료는 `my_shopping` 이 아니라 이 테이블에 저장한다 (쇼핑과 섞이지 않는다)
- 구분 컬럼 없이 `member_nm = 'ref'` 로 참고 자료를 나타낸다 (`ref-member.ts` `REF_MEMBER`). 쇼핑 참고 자료의 `category = 'ref'` 와 같은 방식
- `my_health_date_check` 가 건강 기록의 일자 누락을 막는다
- 저장할 때 해당 없는 항목은 `NULL` 로 비운다 (참고 자료: 일자·결제수단 / 건강 기록: 구매처)
- 첨부파일은 구분 없이 `my_health_file.health_id` 로 연결한다

대상자는 이름 그대로 저장한다. `HEALTH_MEMBERS` 에서 이름을 바꾸거나 빼도 기존 기록은 남고,
편집 화면에서도 원래 이름이 선택지로 유지된다.

---

## 대상자 — `HEALTH_MEMBERS`

`lib/settings.ts` `healthMembersFromEnv()` 가 쉼표로 나눠 읽는다. GitHub 저장소가 공개라 **이름을 코드·문서에 적지 않는다.**
값이 없으면 기본값 없이 화면에 설정 안내를 띄운다.

---

## 서버 액션 (`app/life/health/actions.ts`) — 전부 `requireAdmin()`

| 함수 | 설명 |
|------|------|
| `getHealthMembers()` | 대상자 목록 |
| `getHealthList()` | 건강 기록 + 참고 자료 전체. 참고 자료 구분과 대상자 필터는 화면에서 건다 |
| `addHealth(data)` / `updateHealth(id, data)` | 추가 / 수정. 대상·제목·일자를 서버에서도 검증 |
| `deleteHealth(id)` | Storage 파일 → 기록 순으로 삭제. Storage 삭제가 실패하면 기록도 남긴다 |
| `getHealthFiles(healthId)` | 첨부파일 + 1시간짜리 Signed URL |
| `deleteHealthFile(fileId)` | 첨부파일 단건 삭제 |

결제수단 목록은 쇼핑의 `getCardItems()` 를 그대로 쓴다.

### `app/api/health/upload/route.ts` (POST)

- `multipart/form-data` (`file`, `healthId`), `guardApi()` 보호
- 비공개 버킷 `shopping` 의 `health/` 아래에 저장. DB 기록에 실패하면 올린 파일을 지운다
- Vercel 요청 본문 한도(4.5MB) 때문에 파일당 4MB 로 제한한다 (`file-limit.ts`, 화면과 서버가 함께 씀)

---

## 결제수단 삭제 방지

`my_health.card_item_id` 가 참조하는 카드 항목은 생활비 관리에서 삭제할 수 없다 (`health_cnt`, [cost_task.md](../cost/cost_task.md)).
