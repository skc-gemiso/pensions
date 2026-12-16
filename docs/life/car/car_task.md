# 자동차 기록 — 기술 명세

화면·서버 액션·첨부파일 규칙은 공용이다 → [life_record_task.md](../life_record_task.md)

## DB 스키마 — `v035_add_insurance_car` (lib/auth-db.ts)

```sql
CREATE TABLE my_car (
  id           SERIAL PRIMARY KEY,
  category     TEXT NOT NULL,                     -- 구분 | 'ref' 참고 자료
  title        TEXT NOT NULL,
  record_date  DATE,                              -- 참고 자료만 NULL
  card_item_id INT  REFERENCES my_cost_item(id),  -- 결제수단
  price        INT,                               -- 금액 (원)
  place        TEXT,                              -- 구매처 (참고 자료만)
  car_nm       TEXT,                              -- 차량
  content      TEXT,                              -- RichEditor HTML
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (category = 'ref' OR record_date IS NOT NULL)
);
```

첨부파일은 `my_car_file` (`car_id` → `my_car.id`, 컬럼 구성은 `my_health_file` 과 같다).
