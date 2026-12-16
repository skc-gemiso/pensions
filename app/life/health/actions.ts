"use server"

import { getPensionPool } from "@/lib/pension-db"
import { requireAdmin } from "@/lib/guard"
import { deleteFile, getSignedUrl } from "@/lib/supabase-storage"
import { healthMembersFromEnv } from "@/lib/settings"
import { REF_MEMBER } from "./ref-member"

export type Health = {
  id: number
  /** 대상자. 참고 자료면 REF_MEMBER */
  member_nm: string
  title: string
  health_date: string | null
  card_item_id: number | null
  card_item_nm: string | null
  price: number | null
  place: string | null
  content: string | null
  created_at: string
}

export type HealthFile = {
  id: number
  file_nm: string
  mime_type: string | null
  signed_url: string
}

export type HealthInput = Omit<Health, "id" | "card_item_nm" | "created_at">

export async function getHealthMembers(): Promise<string[]> {
  await requireAdmin()
  return healthMembersFromEnv()
}

export async function getHealthList(): Promise<Health[]> {
  await requireAdmin()

  const { rows } = await getPensionPool().query<Health>(
    `SELECT h.id, h.member_nm, h.title, h.health_date::text, h.card_item_id,
            COALESCE(cd.card_nm, c.item_nm) AS card_item_nm,
            h.price, h.place, h.content,
            (h.created_at AT TIME ZONE 'Asia/Seoul')::date::text AS created_at
     FROM my_health h
     LEFT JOIN my_cost_item c ON c.id = h.card_item_id
     LEFT JOIN my_card cd ON cd.id = c.card_id
     ORDER BY h.health_date DESC NULLS LAST, h.id DESC`
  )
  return rows
}

function validate(data: HealthInput) {
  if (!data.title.trim()) throw new Error("제목을 입력하세요")
  if (data.member_nm === REF_MEMBER) return
  if (!data.member_nm.trim()) throw new Error("대상을 선택하세요")
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data.health_date ?? "")) throw new Error("일자를 입력하세요")
}

/** 해당 없는 항목은 비운다 — 참고 자료는 일자·결제수단이, 건강 기록은 구매처가 없다 */
function toParams(data: HealthInput) {
  const isRef = data.member_nm === REF_MEMBER
  return [
    data.member_nm,
    data.title.trim(),
    isRef ? null : data.health_date,
    isRef ? null : data.card_item_id,
    data.price,
    isRef ? data.place : null,
    data.content,
  ]
}

export async function addHealth(data: HealthInput): Promise<number> {
  await requireAdmin()
  validate(data)

  const { rows } = await getPensionPool().query<{ id: number }>(
    `INSERT INTO my_health (member_nm, title, health_date, card_item_id, price, place, content)
     VALUES ($1, $2, $3::date, $4, $5, $6, $7) RETURNING id`,
    toParams(data)
  )
  return rows[0].id
}

export async function updateHealth(id: number, data: HealthInput): Promise<void> {
  await requireAdmin()
  validate(data)

  await getPensionPool().query(
    `UPDATE my_health
     SET member_nm = $1, title = $2, health_date = $3::date, card_item_id = $4, price = $5, place = $6,
         content = $7, updated_at = NOW()
     WHERE id = $8`,
    [...toParams(data), id]
  )
}

/** 첨부파일을 Storage 에서 먼저 지운다. 실패하면 기록도 남겨 다시 시도할 수 있게 한다 */
export async function deleteHealth(id: number): Promise<void> {
  await requireAdmin()

  const pool = getPensionPool()
  const { rows } = await pool.query<{ storage_path: string }>(
    `SELECT storage_path FROM my_health_file WHERE health_id = $1`,
    [id]
  )
  await Promise.all(rows.map((r) => deleteFile(r.storage_path)))
  // my_health_file 은 ON DELETE CASCADE 로 함께 지워진다
  await pool.query(`DELETE FROM my_health WHERE id = $1`, [id])
}

export async function getHealthFiles(healthId: number): Promise<HealthFile[]> {
  await requireAdmin()

  const { rows } = await getPensionPool().query<Omit<HealthFile, "signed_url"> & { storage_path: string }>(
    `SELECT id, file_nm, mime_type, storage_path FROM my_health_file WHERE health_id = $1 ORDER BY id`,
    [healthId]
  )
  return Promise.all(
    rows.map(async ({ storage_path, ...r }) => ({ ...r, signed_url: await getSignedUrl(storage_path) }))
  )
}

export async function deleteHealthFile(fileId: number): Promise<void> {
  await requireAdmin()

  const pool = getPensionPool()
  const { rows } = await pool.query<{ storage_path: string }>(
    `SELECT storage_path FROM my_health_file WHERE id = $1`,
    [fileId]
  )
  if (rows.length === 0) return
  await deleteFile(rows[0].storage_path)
  await pool.query(`DELETE FROM my_health_file WHERE id = $1`, [fileId])
}
