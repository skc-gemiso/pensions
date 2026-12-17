"use client"

import { useRef } from "react"
import type { AttachedFile } from "@/lib/attach"

export function FileList({ files, onDelete }: { files: AttachedFile[]; onDelete?: (file: AttachedFile) => void }) {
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

export function FileDropZone({ onFiles }: { onFiles: (files: File[]) => void }) {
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
