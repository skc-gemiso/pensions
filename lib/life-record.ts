/**
 * 생활 > 건강·보험·자동차·자료실 기록의 공용 정의. 화면(클라이언트)과 서버가 함께 쓴다.
 *
 * 네 메뉴는 화면 구성이 같고 테이블만 다르다. 다른 점은 전부 아래 LIFE_SPECS 에 모은다.
 * 개인 정보가 섞인 값(대상자·보험 구분·차량명)은 여기가 아니라 환경 변수에 둔다 → lib/settings.ts
 */

/** 참고 자료를 나타내는 구분값. 구분 컬럼(대상자/구분)에 이 값을 넣는다 (쇼핑의 `category = 'ref'` 와 같은 방식) */
export const REF_GROUP = "ref"

/** Vercel 함수는 요청 본문 4.5MB 초과를 거부한다. multipart 여유분을 빼고 4MB 로 제한한다 */
export const MAX_FILE_SIZE = 4 * 1024 * 1024

/** 본문 이미지는 이 주소 + 경로로 넣는다. 열 때마다 권한을 확인한다 (app/api/life/image) */
export const CONTENT_IMAGE_URL = "/api/life/image?path="
/** 본문 이미지의 Storage 경로 형식 (정규식) */
export const CONTENT_IMAGE_PATH = "(?:health|insurance|car|archive)/content/[0-9a-f-]{36}\\.[a-z]+"

export type LifeKind = "health" | "insurance" | "car" | "archive"

type LifeSpec = {
  /** 첨부파일 테이블은 `{table}_file` */
  table: string
  fileFkCol: string
  groupCol: "member_nm" | "category"
  dateCol: "health_date" | "record_date"
  hasCar: boolean
  recordLabel: string
  groupLabel: string
  priceLabel: string
  /** 구분 목록이 비었을 때 안내할 환경 변수. 없으면 코드에 고정된 목록을 쓴다 */
  groupEnv: string | null
}

export const LIFE_SPECS: Record<LifeKind, LifeSpec> = {
  health: {
    table: "my_health", fileFkCol: "health_id", groupCol: "member_nm", dateCol: "health_date", hasCar: false,
    recordLabel: "건강 기록", groupLabel: "대상", priceLabel: "가격", groupEnv: "HEALTH_MEMBERS",
  },
  insurance: {
    table: "my_insurance", fileFkCol: "insurance_id", groupCol: "category", dateCol: "record_date", hasCar: false,
    recordLabel: "보험 기록", groupLabel: "구분", priceLabel: "금액", groupEnv: "INSURANCE_CATEGORIES",
  },
  car: {
    table: "my_car", fileFkCol: "car_id", groupCol: "category", dateCol: "record_date", hasCar: true,
    recordLabel: "자동차 기록", groupLabel: "구분", priceLabel: "금액", groupEnv: null,
  },
  archive: {
    table: "my_archive", fileFkCol: "archive_id", groupCol: "category", dateCol: "record_date", hasCar: false,
    recordLabel: "자료 기록", groupLabel: "구분", priceLabel: "금액", groupEnv: null,
  },
}

export const CAR_CATEGORIES = ["정비 이력", "보험·검사", "주유비"]
export const ARCHIVE_CATEGORIES = ["개인자료", "IT자료", "생활자료", "기타자료"]

/** 서버 액션·API 는 화면 밖에서도 호출되므로 kind 를 테이블명으로 쓰기 전에 반드시 확인한다 */
export function isLifeKind(v: unknown): v is LifeKind {
  return typeof v === "string" && Object.hasOwn(LIFE_SPECS, v)
}

export type LifeRecord = {
  id: number
  member_nm?: string
  category?: string
  title: string
  health_date?: string | null
  record_date?: string | null
  card_item_id: number | null
  card_item_nm: string | null
  price: number | null
  place: string | null
  car_nm?: string | null
  content: string | null
  created_at: string
}

export type LifeInput = {
  /** 대상자/구분. 참고 자료면 REF_GROUP */
  group: string
  title: string
  date: string | null
  card_item_id: number | null
  price: number | null
  place: string | null
  car_nm: string | null
  content: string | null
}

export type LifeFile = {
  id: number
  file_nm: string
  mime_type: string | null
  signed_url: string
}

export type LifeOptions = {
  groups: string[]
  /** 새 기록의 구분 기본값. 없으면 빈 문자열 */
  default_group: string
  /** 새 기록의 결제수단 기본값 — 이 글자를 포함하는 첫 카드. 없으면 빈 문자열 */
  default_card_nm: string
  /** 새 기록의 차량 기본값 */
  car_nm: string
}
