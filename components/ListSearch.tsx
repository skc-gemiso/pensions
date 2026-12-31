"use client"

/** 목록 위 검색창. 지우기 버튼과 Esc 로 검색어를 비운다 */
export default function ListSearch({
  value,
  onChange,
  placeholder = "제목·내용 검색",
}: {
  value: string
  onChange: (v: string) => void
  placeholder?: string
}) {
  return (
    <div className="relative">
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Escape") onChange("") }}
        placeholder={placeholder}
        aria-label="목록 검색"
        className="w-full rounded-lg border border-gray-300 bg-white py-1.5 pl-8 pr-8 text-sm text-gray-900 placeholder:text-gray-400 focus:border-blue-500 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
      />
      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">⌕</span>
      {value && (
        <button type="button" onClick={() => onChange("")} title="검색어 지우기" aria-label="검색어 지우기"
          className="absolute right-2 top-1/2 -translate-y-1/2 px-1 text-gray-400 hover:text-gray-700">
          ✕
        </button>
      )}
    </div>
  )
}
