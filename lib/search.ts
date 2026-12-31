/**
 * 목록 검색 공용 도움 함수. 화면(클라이언트)과 서버가 함께 쓴다.
 * 띄어쓰기로 나눈 단어를 모두 포함해야 걸린다 (대소문자 무시).
 */

/** YYYY-MM-DD 형식이면 그대로, 아니면 null — 서버에서 기간 값을 SQL 에 넘기기 전에 쓴다 */
export function ymdOrNull(v: string | null | undefined): string | null {
  return v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null
}

/** 본문 HTML 에서 태그를 빼고 글자만 남긴다 */
export function htmlToText(html: string | null | undefined): string {
  return (html ?? "")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
}

/** 검색어를 단어로 나눈다. 너무 길면 앞부분만 쓴다 */
export function searchTerms(q: string | null | undefined): string[] {
  return (q ?? "").trim().toLowerCase().split(/\s+/).filter(Boolean).slice(0, 5)
}

/** fields 를 이어 붙인 글에 모든 단어가 들어 있으면 true. 검색어가 없으면 항상 true */
export function matchesSearch(terms: string[], fields: (string | number | null | undefined)[]): boolean {
  if (terms.length === 0) return true
  const text = fields.filter((f) => f != null && f !== "").join(" ").toLowerCase()
  return terms.every((t) => text.includes(t))
}
