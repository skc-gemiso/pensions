"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import AppLayout from "@/components/AppLayout"
import RichEditor from "@/components/RichEditor"
import { fmt } from "@/lib/fmt"
import { getCardItems, type CardItem } from "@/app/shopping/actions"
import {
  LIFE_SPECS, MAX_FILE_SIZE, REF_GROUP,
  type LifeFile, type LifeKind, type LifeOptions, type LifeRecord,
} from "@/lib/life-record"
import {
  getLifeOptions, getLifeList, addLifeRecord, updateLifeRecord, deleteLifeRecord,
  getLifeFiles, deleteLifeFile,
} from "./record-actions"

const INPUT = "w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:border-blue-500 placeholder:text-gray-400"
const LABEL = "block text-xs text-gray-500 mb-1"
const BTN_PRIMARY = "px-3 py-1.5 bg-blue-600 text-white text-xs rounded-lg hover:bg-blue-700 disabled:opacity-50"
const BTN_GRAY = "px-3 py-1.5 bg-gray-100 text-gray-700 text-xs rounded-lg hover:bg-gray-200 disabled:opacity-50"

const BADGE = [
  "bg-blue-50 text-blue-600", "bg-purple-50 text-purple-600", "bg-green-50 text-green-600",
  "bg-orange-50 text-orange-600", "bg-pink-50 text-pink-600", "bg-teal-50 text-teal-600",
]

const groupOf = (kind: LifeKind, r: LifeRecord) => r[LIFE_SPECS[kind].groupCol] ?? ""
const dateOf = (kind: LifeKind, r: LifeRecord) => r[LIFE_SPECS[kind].dateCol] ?? ""

function GroupBadge({ name, groups }: { name: string; groups: string[] }) {
  const i = groups.indexOf(name)
  const color = i >= 0 ? BADGE[i % BADGE.length] : "bg-gray-100 text-gray-500"
  return <span className={`inline-block px-1.5 py-0.5 text-sm rounded ${color}`}>{name}</span>
}

async function uploadFile(kind: LifeKind, file: File, recordId: number): Promise<boolean> {
  const fd = new FormData()
  fd.append("file", file)
  fd.append("kind", kind)
  fd.append("recordId", String(recordId))
  try {
    return (await fetch("/api/life/upload", { method: "POST", body: fd })).ok
  } catch {
    return false
  }
}

// ── 첨부파일 ──────────────────────────────────────────────────────────────────

function FileList({ files, onDelete }: { files: LifeFile[]; onDelete?: (file: LifeFile) => void }) {
  if (files.length === 0) return <p className="text-xs text-gray-400">첨부파일 없음</p>
  return (
    <ul className="flex flex-wrap gap-3">
      {files.map((f) => (
        <li key={f.id} className="flex flex-col items-center gap-1">
          <a href={f.signed_url} target="_blank" rel="noreferrer" title={f.file_nm}
            className="flex items-center justify-center h-20 w-20 rounded border border-gray-200 bg-gray-50 overflow-hidden text-[10px] text-blue-600 text-center break-all hover:bg-gray-100">
            {f.mime_type?.startsWith("image/")
              // eslint-disable-next-line @next/next/no-img-element -- 1시간짜리 Signed URL 이라 next/image 최적화 대상이 아니다
              ? <img src={f.signed_url} alt={f.file_nm} className="h-full w-full object-cover" />
              : <span className="p-1">{f.file_nm}</span>}
          </a>
          {onDelete && (
            <button onClick={() => onDelete(f)}
              className="px-3 py-0.5 text-xs text-red-500 border border-red-300 rounded hover:bg-red-50 transition-colors">
              삭제
            </button>
          )}
        </li>
      ))}
    </ul>
  )
}

function FileDropZone({ onFiles }: { onFiles: (files: File[]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div
      className="border-2 border-dashed border-gray-300 rounded-lg p-4 text-center cursor-pointer hover:border-blue-400 transition-colors"
      onDrop={(e) => { e.preventDefault(); onFiles(Array.from(e.dataTransfer.files)) }}
      onDragOver={(e) => e.preventDefault()}
      onPaste={(e) => onFiles(Array.from(e.clipboardData.files))}
      onClick={() => inputRef.current?.click()}
      onKeyDown={(e) => e.key === "Enter" && inputRef.current?.click()}
      tabIndex={0}
    >
      <p className="text-xs text-gray-400">파일 선택, 드래그하거나 이미지를 붙여넣기 (Ctrl+V) · 파일당 4MB 이하</p>
      <input ref={inputRef} type="file" multiple className="hidden"
        onChange={(e) => { onFiles(Array.from(e.target.files ?? [])); e.target.value = "" }} />
    </div>
  )
}

// ── 상세 ──────────────────────────────────────────────────────────────────────

function RecordView({ kind, item, groups, onAdd, onEdit, onDeleted }: {
  kind: LifeKind; item: LifeRecord; groups: string[]; onAdd: () => void; onEdit: () => void; onDeleted: () => void
}) {
  const spec = LIFE_SPECS[kind]
  const isRef = groupOf(kind, item) === REF_GROUP
  const [files, setFiles] = useState<LifeFile[] | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    let alive = true
    getLifeFiles(kind, item.id)
      .then((f) => { if (alive) setFiles(f) })
      .catch(() => { if (alive) setError("첨부파일을 불러오지 못했습니다.") })
    return () => { alive = false }
  }, [kind, item.id])

  async function handleDelete() {
    if (!confirm(`"${item.title}" 항목과 첨부파일을 삭제하시겠습니까?`)) return
    try {
      await deleteLifeRecord(kind, item.id)
      onDeleted()
    } catch {
      setError("삭제하지 못했습니다. 잠시 후 다시 시도하세요.")
    }
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h3 className="font-semibold text-gray-800 text-sm">{item.title}</h3>
        <div className="flex gap-2 shrink-0">
          <button onClick={onAdd} className={BTN_PRIMARY}>+ 추가</button>
          <button onClick={onEdit} className={BTN_GRAY}>편집</button>
          <button onClick={handleDelete} className="px-3 py-1.5 bg-red-50 text-red-600 text-xs rounded-lg hover:bg-red-100">삭제</button>
        </div>
      </div>
      {error && <p className="mb-3 text-xs text-red-600">{error}</p>}
      <div className="flex-1 overflow-y-auto space-y-3">
        <table className="w-full text-sm">
          <tbody className="divide-y divide-gray-100">
            {isRef ? (
              <tr>
                <td className="py-2 pr-3 text-xs text-gray-500 whitespace-nowrap">등록일</td>
                <td className="py-2 text-gray-800 whitespace-nowrap" colSpan={3}>{item.created_at}</td>
              </tr>
            ) : (
              <tr>
                <td className="py-2 pr-3 text-xs text-gray-500 whitespace-nowrap">{spec.groupLabel}</td>
                <td className="py-2"><GroupBadge name={groupOf(kind, item)} groups={groups} /></td>
                <td className="py-2 pl-4 pr-3 text-xs text-gray-500 whitespace-nowrap">일자</td>
                <td className="py-2 text-gray-800 whitespace-nowrap">{dateOf(kind, item)}</td>
              </tr>
            )}
            <tr>
              <td className="py-2 pr-3 text-xs text-gray-500 whitespace-nowrap">{isRef ? "구매처" : "결제수단"}</td>
              <td className="py-2 text-gray-800">{(isRef ? item.place : item.card_item_nm) ?? "—"}</td>
              <td className="py-2 pl-4 pr-3 text-xs text-gray-500 whitespace-nowrap">{spec.priceLabel}</td>
              <td className="py-2 text-gray-800">{item.price != null ? `${fmt(item.price)}원` : "—"}</td>
            </tr>
            {spec.hasCar && !isRef && (
              <tr>
                <td className="py-2 pr-3 text-xs text-gray-500 whitespace-nowrap">차량</td>
                <td className="py-2 text-gray-800" colSpan={3}>{item.car_nm ?? "—"}</td>
              </tr>
            )}
          </tbody>
        </table>
        {item.content && (
          <div>
            <p className="text-xs text-gray-500 mb-1">내용</p>
            <div className="rich-content text-sm text-gray-800 bg-gray-50 rounded-lg p-3"
              dangerouslySetInnerHTML={{ __html: item.content }} />
          </div>
        )}
        <div>
          <p className="text-xs text-gray-500 mb-2">첨부파일</p>
          {files ? <FileList files={files} /> : !error && <p className="text-xs text-gray-400">로딩 중…</p>}
        </div>
      </div>
    </div>
  )
}

// ── 추가 / 편집 ───────────────────────────────────────────────────────────────

function RecordForm({ kind, isRef, item, defaultGroup, options, cards, onSaved, onChanged, onCancel }: {
  kind: LifeKind
  isRef: boolean
  item: LifeRecord | null
  defaultGroup: string
  options: LifeOptions
  cards: CardItem[]
  onSaved: (id: number) => void
  onChanged: () => void
  onCancel: () => void
}) {
  // 추가 중 파일 업로드만 실패하면 기록은 이미 저장된 상태라, 다시 저장할 때 중복 추가하지 않도록 id 를 기억한다
  const spec = LIFE_SPECS[kind]
  const [savedId, setSavedId] = useState<number | null>(item?.id ?? null)
  const defaultCard = options.default_card_nm ? cards.find((c) => c.item_nm.includes(options.default_card_nm)) : undefined
  const [form, setForm] = useState({
    group: isRef ? REF_GROUP : item ? groupOf(kind, item) : defaultGroup,
    title: item?.title ?? "",
    date: item ? dateOf(kind, item) : new Date().toLocaleDateString("sv-SE"),
    car_nm: item ? item.car_nm ?? "" : options.car_nm,
    card_item_id: String((item ? item.card_item_id : defaultCard?.id) ?? ""),
    price: item?.price != null ? String(item.price) : "",
    place: item?.place ?? "",
    content: item?.content ?? "",
  })
  const [files, setFiles] = useState<LifeFile[]>([])
  const [pending, setPending] = useState<File[]>([])
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(0)
  const [error, setError] = useState("")

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const itemId = item?.id
  useEffect(() => {
    if (!itemId) return
    let alive = true
    getLifeFiles(kind, itemId)
      .then((f) => { if (alive) setFiles(f) })
      .catch(() => { if (alive) setError("첨부파일을 불러오지 못했습니다.") })
    return () => { alive = false }
  }, [kind, itemId])

  const addPending = useCallback((list: File[]) => {
    const tooBig = list.filter((f) => f.size > MAX_FILE_SIZE)
    setError(tooBig.length > 0 ? `4MB를 넘어 첨부할 수 없습니다: ${tooBig.map((f) => f.name).join(", ")}` : "")
    setPending((p) => [...p, ...list.filter((f) => f.size <= MAX_FILE_SIZE)])
  }, [])

  // 본문에 붙여넣은 이미지. 올리는 중에 저장하면 본문에서 빠지므로 그동안 저장을 막는다
  async function uploadImage(file: File): Promise<string | null> {
    if (file.size > MAX_FILE_SIZE) {
      setError("4MB를 넘는 이미지는 본문에 넣을 수 없습니다.")
      return null
    }
    setError("")
    setUploading((n) => n + 1)
    try {
      const fd = new FormData()
      fd.append("file", file)
      fd.append("kind", kind)
      const res = await fetch("/api/life/image", { method: "POST", body: fd })
      if (!res.ok) throw new Error()
      return (await res.json()).url
    } catch {
      setError("이미지를 본문에 넣지 못했습니다. 다시 붙여넣어 주세요.")
      return null
    } finally {
      setUploading((n) => n - 1)
    }
  }

  async function handleSave() {
    if (!form.group) return setError(`${spec.groupLabel}을 선택하세요.`)
    if (!form.title.trim()) return setError("제목을 입력하세요.")
    if (!isRef && !form.date) return setError("일자를 입력하세요.")
    setSaving(true)
    setError("")
    try {
      const data = {
        group: form.group,
        title: form.title,
        date: form.date || null,
        car_nm: form.car_nm.trim() || null,
        card_item_id: form.card_item_id ? Number(form.card_item_id) : null,
        price: form.price ? Number(form.price) : null,
        place: form.place.trim() || null,
        content: form.content || null,
      }
      let id = savedId
      if (id) await updateLifeRecord(kind, id, data)
      else {
        id = await addLifeRecord(kind, data)
        setSavedId(id)
      }
      const failed: File[] = []
      for (const file of pending) if (!(await uploadFile(kind, file, id))) failed.push(file)
      if (failed.length > 0) {
        setPending(failed)
        setError(`내용은 저장했지만 파일 ${failed.length}개를 올리지 못했습니다. 저장을 눌러 다시 시도하세요.`)
        onChanged()
        return
      }
      onSaved(id)
    } catch {
      setError("저장하지 못했습니다. 잠시 후 다시 시도하세요.")
    } finally {
      setSaving(false)
    }
  }

  async function handleFileDelete(file: LifeFile) {
    if (!confirm(`"${file.file_nm}" 파일을 삭제하시겠습니까?`)) return
    try {
      await deleteLifeFile(kind, file.id)
      setFiles((list) => list.filter((f) => f.id !== file.id))
    } catch {
      setError("파일을 삭제하지 못했습니다.")
    }
  }

  // 목록에서 빠진 대상·구분, 사용 중지된 카드도 기존 기록에서는 그대로 보여야 한다
  const itemGroup = item ? groupOf(kind, item) : ""
  const groupOptions = itemGroup && !options.groups.includes(itemGroup) ? [...options.groups, itemGroup] : options.groups
  const cardOptions = item?.card_item_id && !cards.some((c) => c.id === item.card_item_id)
    ? [...cards, { id: item.card_item_id, item_nm: item.card_item_nm ?? "" }] : cards

  return (
    <div className="flex flex-col h-full">
      <div className="flex items-center justify-between gap-3 mb-4">
        <input type="text" value={form.title} onChange={(e) => set("title", e.target.value)}
          placeholder="제목을 입력하세요" className={`${INPUT} font-semibold`} />
        <div className="flex gap-2 shrink-0">
          <button onClick={handleSave} disabled={saving || uploading > 0} className={BTN_PRIMARY}>
            {saving ? "저장 중…" : uploading > 0 ? "이미지 올리는 중…" : "저장"}</button>
          <button onClick={onCancel} disabled={saving} className={BTN_GRAY}>취소</button>
        </div>
      </div>
      {error && <p className="mb-3 text-xs text-red-600">{error}</p>}
      <div className="flex-1 overflow-y-auto space-y-3">
        <div className="grid grid-cols-2 gap-3">
          {isRef ? (
          <div>
            <label className={LABEL}>구매처</label>
            <input type="text" value={form.place} onChange={(e) => set("place", e.target.value)} placeholder="구매처" className={INPUT} />
          </div>
          ) : (<>
          <div>
            <label className={LABEL}>{spec.groupLabel}</label>
            <select value={form.group} onChange={(e) => set("group", e.target.value)} className={INPUT}>
              <option value="">선택</option>
              {groupOptions.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className={LABEL}>일자</label>
            <input type="date" value={form.date} onChange={(e) => set("date", e.target.value)} className={INPUT} />
          </div>
          <div>
            <label className={LABEL}>결제수단</label>
            <select value={form.card_item_id} onChange={(e) => set("card_item_id", e.target.value)} className={INPUT}>
              <option value="">선택 안 함</option>
              {cardOptions.map((c) => <option key={c.id} value={c.id}>{c.item_nm}</option>)}
            </select>
          </div>
          </>)}
          <div>
            <label className={LABEL}>{spec.priceLabel} (원)</label>
            <input type="text" inputMode="numeric" placeholder="0" maxLength={11}
              value={form.price ? fmt(Number(form.price)) : ""}
              onChange={(e) => set("price", e.target.value.replace(/[^0-9]/g, ""))}
              className={`${INPUT} text-right`} />
          </div>
          {spec.hasCar && !isRef && (
            <div className="col-span-2">
              <label className={LABEL}>차량</label>
              <input type="text" value={form.car_nm} onChange={(e) => set("car_nm", e.target.value)} placeholder="차량" className={INPUT} />
            </div>
          )}
        </div>
        <div>
          <label className={LABEL}>내용</label>
          <RichEditor value={form.content} onChange={(html) => set("content", html)} minHeight={230}
            uploadImage={uploadImage} />
        </div>
        <div>
          <label className={LABEL}>첨부파일</label>
          {files.length > 0 && <div className="mb-2"><FileList files={files} onDelete={handleFileDelete} /></div>}
          <FileDropZone onFiles={addPending} />
          {pending.length > 0 && (
            <ul className="mt-2 space-y-1">
              {pending.map((f, i) => (
                <li key={i} className="flex items-center gap-2 text-xs text-gray-600">
                  <span className="truncate">{f.name}</span>
                  <button onClick={() => setPending((p) => p.filter((_, j) => j !== i))} className="text-gray-300 hover:text-red-400">✕</button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  )
}

// ── 메인 페이지 ───────────────────────────────────────────────────────────────

export default function RecordBoard({ kind }: { kind: LifeKind }) {
  const spec = LIFE_SPECS[kind]
  const modes = [{ ref: false, label: spec.recordLabel }, { ref: true, label: "참고 자료" }]
  const [options, setOptions] = useState<LifeOptions | null>(null)
  const [cards, setCards] = useState<CardItem[]>([])
  const [list, setList] = useState<LifeRecord[] | null>(null)
  const [isRef, setIsRef] = useState(false)
  const [filter, setFilter] = useState("")
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [mode, setMode] = useState<"view" | "edit" | "add">("view")
  const [loadError, setLoadError] = useState("")

  const loadList = useCallback(() => getLifeList(kind).then(setList), [kind])

  useEffect(() => {
    // 카드 목록이 있어야 결제수단 기본값을 정할 수 있어 추가 화면을 여는 조건(options)과 함께 채운다
    const loadOptions = Promise.all([getLifeOptions(kind), getCardItems()]).then(([o, c]) => {
      setCards(c)
      setOptions(o)
    })
    Promise.all([loadOptions, loadList()])
      .catch(() => setLoadError("기록을 불러오지 못했습니다. 새로고침해 주세요."))
  }, [kind, loadList])

  async function refresh(id: number | null) {
    setSelectedId(id)
    setMode("view")
    await loadList().catch(() => setLoadError("목록을 새로 불러오지 못했습니다. 새로고침해 주세요."))
  }

  const groups = options?.groups ?? []
  const rows = (list ?? []).filter((r) => {
    const group = groupOf(kind, r)
    return isRef ? group === REF_GROUP : group !== REF_GROUP && (!filter || group === filter)
  })
  const selected = list?.find((h) => h.id === selectedId) ?? null

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto">
        <div className="flex items-center gap-1 mb-4 bg-gray-100 rounded-xl p-1 w-fit">
          {modes.map((m) => (
            <button key={m.label} onClick={() => { setIsRef(m.ref); setSelectedId(null); setMode("view") }}
              className={`px-5 py-2 rounded-lg text-sm font-medium transition-colors ${
                isRef === m.ref ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
              }`}>
              {m.label}
            </button>
          ))}
        </div>

        {!isRef && <div className="flex flex-wrap gap-2 mb-4">
          {["", ...groups].map((m) => (
            <button key={m} onClick={() => { setFilter(m); if (mode === "view") setSelectedId(null) }}
              className={`px-4 py-1.5 rounded-full text-sm font-medium transition-colors border ${
                filter === m ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-600 border-gray-200 hover:border-blue-300"
              }`}>
              {m || "전체"}
            </button>
          ))}
        </div>}

        {!isRef && options?.groups.length === 0 && (
          <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-700">
            {spec.groupLabel} 목록이 설정되지 않았습니다. 환경 변수 {spec.groupEnv} 에 쉼표로 구분해 등록하세요.
          </p>
        )}
        {loadError && <p className="mb-4 text-sm text-red-600">{loadError}</p>}

        <div className="flex flex-col md:flex-row gap-4 md:h-[calc(100vh-200px)]">
          <div className="md:w-[27rem] max-h-80 md:max-h-none shrink-0 bg-white rounded-xl border border-gray-200 overflow-hidden flex flex-col">
            <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
              <span className="text-sm font-semibold text-gray-600">{isRef ? "참고 자료" : spec.recordLabel} ({fmt(rows.length)}건)</span>
            </div>
            <div className="flex-1 overflow-y-auto">
              {!list && !loadError && <p className="text-xs text-gray-400 text-center py-8">로딩 중…</p>}
              {list && rows.length === 0 && <p className="text-xs text-gray-400 text-center py-8">항목이 없습니다</p>}
              {rows.map((h) => (
                <button key={h.id} onClick={() => { setSelectedId(h.id); setMode("view") }}
                  className={`w-full text-left px-4 py-3 border-b border-gray-50 hover:bg-blue-50 transition-colors ${
                    mode !== "add" && selectedId === h.id ? "bg-blue-50 border-l-2 border-l-blue-500" : ""
                  }`}>
                  <div className="flex items-center gap-2 mb-0.5">
                    {!isRef && <GroupBadge name={groupOf(kind, h)} groups={groups} />}
                    <span className="text-sm text-gray-400">{dateOf(kind, h) || h.created_at}</span>
                    {h.price != null && <span className="ml-auto text-sm text-gray-500">{fmt(h.price)}원</span>}
                  </div>
                  <p className="text-base text-gray-800 truncate">{h.title}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 min-w-0 bg-white rounded-xl border border-gray-200 p-5 overflow-hidden">
            {options && (mode === "add" || (mode === "edit" && selected)) ? (
              <RecordForm
                kind={kind}
                key={mode === "add" ? "add" : selected?.id}
                isRef={isRef}
                item={mode === "add" ? null : selected}
                defaultGroup={filter || options.default_group}
                options={options}
                cards={cards}
                onSaved={refresh}
                onChanged={() => { loadList().catch(() => {}) }}
                onCancel={() => setMode("view")}
              />
            ) : selected ? (
              <RecordView
                kind={kind}
                key={selected.id}
                item={selected}
                groups={groups}
                onAdd={() => setMode("add")}
                onEdit={() => setMode("edit")}
                onDeleted={() => refresh(null)}
              />
            ) : (
              <div className="flex flex-col items-center justify-center h-full gap-3 py-8">
                <p className="text-sm text-gray-400">목록에서 항목을 선택하거나 새 항목을 추가하세요</p>
                <button onClick={() => setMode("add")} className="px-4 py-2 bg-blue-600 text-white text-sm rounded-lg hover:bg-blue-700">+ 추가</button>
              </div>
            )}
          </div>
        </div>
      </div>
    </AppLayout>
  )
}
