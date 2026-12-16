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

- 참고 자료는 `member_nm = 'ref'` 로 나타낸다. `my_health_date_check` 가 건강 기록의 일자 누락을 막는다

## 환경 변수

| 변수 | 설명 |
|------|------|
| `HEALTH_MEMBERS` | 대상자 목록 (쉼표 구분) |
| `HEALTH_DEFAULT_MEMBER` | 새 기록의 대상자 기본값. 대상자 필터가 걸려 있으면 필터가 우선 |
| `HEALTH_DEFAULT_CARD` | 새 기록의 결제수단 기본값 (카드명 일부) |

화면·서버 액션·첨부파일·카드 삭제 방지는 공용이다 → [life_record_task.md](../life_record_task.md)
