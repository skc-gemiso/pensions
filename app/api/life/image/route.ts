import { NextRequest, NextResponse } from "next/server"
import { randomUUID } from "crypto"
import { getSignedUrl, uploadFile } from "@/lib/supabase-storage"
import { guardApi } from "@/lib/guard"
import { CONTENT_IMAGE_PATH, CONTENT_IMAGE_URL, MAX_FILE_SIZE, isLifeKind } from "@/lib/life-record"

const EXT: Record<string, string> = {
  "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp",
}

/** 본문 이미지 업로드 — 비공개 버킷에 두고, 아래 GET 을 거치는 주소를 돌려준다 */
export async function POST(req: NextRequest) {
  const denied = await guardApi()
  if (denied) return denied

  try {
    const formData = await req.formData()
    const file = formData.get("file")
    const kind = formData.get("kind")
    if (!(file instanceof File) || !isLifeKind(kind) || !EXT[file.type]) {
      return NextResponse.json({ error: "kind 와 이미지 파일(png·jpg·gif·webp) 필수" }, { status: 400 })
    }
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json({ error: "이미지는 4MB 이하만 올릴 수 있습니다" }, { status: 413 })
    }

    const path = `${kind}/content/${randomUUID()}.${EXT[file.type]}`
    await uploadFile(path, Buffer.from(await file.arrayBuffer()), file.type)
    return NextResponse.json({ url: CONTENT_IMAGE_URL + path })
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e)
    return NextResponse.json({ error: msg }, { status: 500 })
  }
}

/** 본문 이미지 보기 — 권한을 확인하고 1시간짜리 Signed URL 로 넘긴다 */
export async function GET(req: NextRequest) {
  const denied = await guardApi()
  if (denied) return denied

  const path = req.nextUrl.searchParams.get("path") ?? ""
  // 첨부파일이나 쇼핑 파일까지 열리지 않도록 본문 이미지 경로만 허용한다
  if (!new RegExp(`^${CONTENT_IMAGE_PATH}$`).test(path)) {
    return NextResponse.json({ error: "잘못된 경로" }, { status: 400 })
  }
  try {
    const res = NextResponse.redirect(await getSignedUrl(path))
    res.headers.set("Cache-Control", "private, max-age=3000")
    return res
  } catch {
    return NextResponse.json({ error: "이미지를 찾을 수 없습니다" }, { status: 404 })
  }
}
