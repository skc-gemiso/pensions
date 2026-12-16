# 자료실 (`/life/archive`)

## 개요

개인·IT·생활 자료를 첨부파일과 함께 모아 두는 화면.
자동차와 같이 상단 토글로 **자료 기록**과 **참고 자료**를 전환하는 2-panel 구성이다. admin 전용.

- 기술 명세: [archive_task.md](archive_task.md) · 공용 모듈: [life_record_task.md](../life_record_task.md)

## 관리 항목

| 탭 | 항목 |
|----|------|
| 자료 기록 | 구분(필수) · 제목(필수) · 일자(필수) · 결제수단 · 금액 · 내용 · 첨부파일 |
| 참고 자료 | 제목(필수) · 구매처 · 금액 · 내용 · 첨부파일 |

- 구분: 개인자료 / IT자료 / 생활자료 / 기타자료 (`lib/life-record.ts` `ARCHIVE_CATEGORIES`)
