"use server"

import { getPensionPool } from "@/lib/pension-db"
import { requireAdmin } from "@/lib/guard"
import { deleteFile, getSignedUrl } from "@/lib/supabase-storage"
import { carNameFromEnv, healthDefaultsFromEnv, healthMembersFromEnv, insuranceCategoriesFromEnv } from "@/lib/settings"
import {
  CAR_CATEGORIES, LIFE_SPECS, REF_GROUP, isLifeKind,
  type LifeFile, type LifeInput, type LifeKind, type LifeOptions, type LifeRecord,
} from "@/lib/life-record"

/** 권한과 kind 를 확인한다. 아래 SQL 에 끼워 넣는 테이블·컬럼명은 전부 여기서 나온 상수다 */
async function guardSpec(kind: LifeKind) {
  await requireAdmin()
  if (!isLifeKind(kind)) throw new Error("알 수 없는 기록 종류입니다")
  return LIFE_SPECS[kind]
}

export async function getLifeOptions(kind: LifeKind): Promise<LifeOptions> {
  await guardSpec(kind)
  const none = { default_group: "", default_card_nm: "", car_nm: "" }
  if (kind === "health") return { ...none, ...healthDefaultsFromEnv(), groups: healthMembersFromEnv() }
  if (kind === "insurance") return { ...none, groups: insuranceCategoriesFromEnv() }
  return { ...none, groups: CAR_CATEGORIES, car_nm: carNameFromEnv() }
}

export async function getLifeList(kind: LifeKind): Promise<LifeRecord[]> {
  const { table, groupCol, dateCol, hasCar } = await guardSpec(kind)

  const { rows } = await getPensionPool().query<LifeRecord>(
    `SELECT r.id, r.${groupCol}, r.title, r.${dateCol}::text, r.card_item_id,
            COALESCE(cd.card_nm, c.item_nm) AS card_item_nm,
            r.price, r.place, r.content, ${hasCar ? "r.car_nm," : ""}
            (r.created_at AT TIME ZONE 'Asia/Seoul')::date::text AS created_at
     FROM ${table} r
     LEFT JOIN my_cost_item c ON c.id = r.card_item_id
     LEFT JOIN my_card cd ON cd.id = c.card_id
     ORDER BY r.${dateCol} DESC NULLS LAST, r.id DESC`
  )
  return rows
}

/** 저장할 컬럼과 값. 해당 없는 항목은 비운다 — 참고 자료는 일자·결제수단·차량이, 기록은 구매처가 없다 */
function toColumns(kind: LifeKind, data: LifeInput): [string, unknown][] {
  const { groupCol, dateCol, hasCar, groupLabel } = LIFE_SPECS[kind]
  const isRef = data.group === REF_GROUP
  if (!data.title.trim()) throw new Error("제목을 입력하세요")
  if (!data.group.trim()) throw new Error(`${groupLabel}을 선택하세요`)
  if (!isRef && !/^\d{4}-\d{2}-\d{2}$/.test(data.date ?? "")) throw new Error("일자를 입력하세요")

  const columns: [string, unknown][] = [
    [groupCol, data.group],
    ["title", data.title.trim()],
    [dateCol, isRef ? null : data.date],
    ["card_item_id", isRef ? null : data.card_item_id],
    ["price", data.price],
    ["place", isRef ? data.place : null],
    ["content", data.content],
  ]
  if (hasCar) columns.push(["car_nm", isRef ? null : data.car_nm])
  return columns
}

export async function addLifeRecord(kind: LifeKind, data: LifeInput): Promise<number> {
  const { table } = await guardSpec(kind)
  const columns = toColumns(kind, data)

  const { rows } = await getPensionPool().query<{ id: number }>(
    `INSERT INTO ${table} (${columns.map(([c]) => c).join(", ")})
     VALUES (${columns.map((_, i) => `$${i + 1}`).join(", ")}) RETURNING id`,
    columns.map(([, v]) => v)
  )
  return rows[0].id
}

export async function updateLifeRecord(kind: LifeKind, id: number, data: LifeInput): Promise<void> {
  const { table } = await guardSpec(kind)
  const columns = toColumns(kind, data)

  await getPensionPool().query(
    `UPDATE ${table} SET ${columns.map(([c], i) => `${c} = $${i + 2}`).join(", ")}, updated_at = NOW() WHERE id = $1`,
    [id, ...columns.map(([, v]) => v)]
  )
}

/** 첨부파일을 Storage 에서 먼저 지운다. 실패하면 기록도 남겨 다시 시도할 수 있게 한다 */
export async function deleteLifeRecord(kind: LifeKind, id: number): Promise<void> {
  const { table, fileFkCol } = await guardSpec(kind)

  const pool = getPensionPool()
  const { rows } = await pool.query<{ storage_path: string }>(
    `SELECT storage_path FROM ${table}_file WHERE ${fileFkCol} = $1`,
    [id]
  )
  await Promise.all(rows.map((r) => deleteFile(r.storage_path)))
  // 첨부파일 행은 ON DELETE CASCADE 로 함께 지워진다
  await pool.query(`DELETE FROM ${table} WHERE id = $1`, [id])
}

export async function getLifeFiles(kind: LifeKind, id: number): Promise<LifeFile[]> {
  const { table, fileFkCol } = await guardSpec(kind)

  const { rows } = await getPensionPool().query<Omit<LifeFile, "signed_url"> & { storage_path: string }>(
    `SELECT id, file_nm, mime_type, storage_path FROM ${table}_file WHERE ${fileFkCol} = $1 ORDER BY id`,
    [id]
  )
  return Promise.all(
    rows.map(async ({ storage_path, ...r }) => ({ ...r, signed_url: await getSignedUrl(storage_path) }))
  )
}

export async function deleteLifeFile(kind: LifeKind, fileId: number): Promise<void> {
  const { table } = await guardSpec(kind)

  const pool = getPensionPool()
  const { rows } = await pool.query<{ storage_path: string }>(
    `SELECT storage_path FROM ${table}_file WHERE id = $1`,
    [fileId]
  )
  if (rows.length === 0) return
  await deleteFile(rows[0].storage_path)
  await pool.query(`DELETE FROM ${table}_file WHERE id = $1`, [fileId])
}
