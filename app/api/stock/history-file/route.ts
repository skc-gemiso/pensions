import { NextRequest, NextResponse } from "next/server"
import { randomUUID } from "crypto"
import { uploadFile, deleteFile } from "@/lib/supabase-storage"
import { getPensionPool } from "@/lib/pension-db"
import { guardApi } from "@/lib/guard"
import { MAX_FILE_SIZE } from "@/lib/attach"

/** 투자 이력 첨부파일 업로드 */
export async function POST(req: NextRequest) {
  const denied = await guardApi()
  if (denied) return denied

  try {
    const formData = await req.formData()
    const file = formData.get("file")
    const historyId = Number(formData.get("historyId"))

    if (!(file instanceof File) || !Number.isInteger(historyId) || historyId <= 0) {
      return NextResponse.json({ error: "file, historyId 필수" }, { status: 400 })
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "파일은 4MB 이하만 올릴 수 있습니다" }, { status: 413 })
    }

    const ext = file.name.match(/\.([A-Za-z0-9]{1,10})$/)?.[1] ?? "bin"
    const storagePath = `history/${historyId}/${randomUUID()}.${ext}`
    await uploadFile(storagePath, Buffer.from(await file.arrayBuffer()), file.type || "application/octet-stream")

    try {
      const { rows } = await getPensionPool().query<{ id: number }>(
        `INSERT INTO my_history_file (history_id, file_nm, storage_path, mime_type, file_size)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [historyId, file.name, storagePath, file.type || null, file.size]
      )
      return NextResponse.json({ fileId: rows[0].id })
    } catch (e) {
      // DB 에 기록되지 않은 파일은 화면에서 지울 방법이 없으므로 바로 되돌린다
      await deleteFile(storagePath).catch(() => {})
      throw e
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}
