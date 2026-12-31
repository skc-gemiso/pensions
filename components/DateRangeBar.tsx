"use client"

/** 기간. 빈 문자열은 그쪽 끝을 제한하지 않는다는 뜻 */
export type DateRange = { from: string; to: string }

const PRESETS: [string, number][] = [["1개월", 1], ["3개월", 3], ["1년", 12], ["3년", 36], ["전체", 0]]

/**
 * 한국 날짜 기준 오늘에서 months 개월 전 (YYYY-MM-DD).
 * 서버(UTC)와 브라우저가 같은 값을 내도록 시간대를 고정한다
 */
export function monthsAgo(months: number): string {
  const [y, m, d] = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(new Date()).split("-").map(Number)
  return new Date(Date.UTC(y, m - 1 - months, d)).toISOString().slice(0, 10)
}

/**
 * 기본 기간: 최근 1년. 끝은 비워 둔다 — 상단 고정용으로 먼 미래 일자를 넣은 기록도 보이게
 */
export const defaultRange = (): DateRange => ({ from: monthsAgo(12), to: "" })

const DATE_INPUT = "border border-gray-300 rounded-lg px-2 py-1 text-sm text-gray-900 bg-white focus:outline-none focus:border-blue-500"

/** 목록 상단 기간 선택 — 빠른 선택 버튼 + 시작·종료일 */
export default function DateRangeBar({ value, onChange }: { value: DateRange; onChange: (v: DateRange) => void }) {
  const isPreset = (months: number) => value.to === "" && value.from === (months ? monthsAgo(months) : "")
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex gap-0.5 rounded-lg bg-gray-100 p-0.5">
        {PRESETS.map(([label, months]) => (
          <button key={label} type="button" onClick={() => onChange({ from: months ? monthsAgo(months) : "", to: "" })}
            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
              isPreset(months) ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"
            }`}>
            {label}
          </button>
        ))}
      </div>
      <input type="date" aria-label="시작일" value={value.from} max={value.to || undefined}
        onChange={(e) => onChange({ ...value, from: e.target.value })} className={DATE_INPUT} />
      <span className="text-gray-400">~</span>
      <input type="date" aria-label="종료일" value={value.to} min={value.from || undefined}
        onChange={(e) => onChange({ ...value, to: e.target.value })} className={DATE_INPUT} />
    </div>
  )
}
