"use client"

import { Fragment, useEffect, useState, useCallback, useRef, useMemo } from "react"
import AppLayout from "@/components/AppLayout"
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, ReferenceLine, Legend, ScatterChart, Scatter,
} from "recharts"
import { fmt, cc } from "@/lib/fmt"

const won = (n: number | null | undefined) => n == null ? "-" : `${fmt(n)}원`
import {
  getAccounts, getHoldings, getTransactions, addTransaction, updateTransaction, deleteTransaction,
  getDailyPrices, fetchAndSaveNaverPrices, searchStockList, getMarketIndices, getDefaultStockList,
  getAccountInfo, addAccountInfo, getMonthlyDividendByAccount, backfillDividendDeposits, getDividendStockCodes,
  type Account, type StockHolding, type StockTransaction, type DailyPrice, type StockListItem, type MarketIndex, type AccountInfo, type MonthlyAccountDiv,
} from "./actions"
import { getEtfDividendHistory, type EtfDividendRow } from "@/app/sim/actions"
import { DividendForm } from "./DividendForm"
import InvestHistory from "./InvestHistory"
import AccumPanel from "./AccumPanel"

type StockSearchItem = StockListItem

type FormState = {
  account_no: string
  cnt: "1" | "2"
  stock_type: "1" | "2"
  fund_type: "1" | "2"   // 1=현금, 2=분배금
  stock_code: string
  stock_name: string
  s_date: string   // YYYY-MM-DD (input[type=date] 형식)
  qty: string
  s_amt: string
}

const today    = new Date()
const todayISO = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`

const EMPTY_FORM: FormState = {
  account_no: "",
  cnt: "1",
  stock_type: "1",
  fund_type: "1",
  stock_code: "",
  stock_name: "",
  s_date: todayISO,
  qty: "",
  s_amt: "",
}

// 차트 기준 종목 (KODEX 200). 항상 이 종목을 띄우고 보유 종목을 비교 대상으로 겹친다. 보유하지 않아도 차트를 띄운다
const BASE_CHART_CODE = "069500"
// 비교 종목 선 색 — 추가한 순서대로 돌려 쓴다 (기준 종목은 파랑)
const COMPARE_COLORS = ["#ea580c", "#16a34a", "#9333ea", "#db2777", "#0891b2", "#ca8a04"]
// 일자별 주가 목록 열 제목용 약자 (운용사 + 핵심어). 없는 종목은 종목명 그대로
const STOCK_ABBR: Record<string, string> = {
  "069500": "KODEX200",
  "498400": "KODEX 타겟위클리",
  "0094M0": "RISE 밸류업",
  "0183J0": "TIGER 우주",
}

const CHART_PERIODS = [
  { label: "1개월", days: 30 },
  { label: "3개월", days: 90 },
  { label: "6개월", days: 180 },
  { label: "1년",   days: 365 },
  { label: "전체",  days: 9999 },
]

// 종목명 앞 브랜드로 운용사 분배금 공시 페이지를 고른다 (KODEX→삼성, TIGER→미래에셋, RISE·KBSTAR→KB).
// 운용사 페이지는 종목코드로 바로 가는 주소가 없어 전 종목 목록이 열린다
function dividendDisclosureLink(stockName: string): { label: string; url: string } {
  const brand = stockName.trim().split(/\s+/)[0]?.toUpperCase()
  if (brand === "KODEX") return { label: "삼성 분배금 공시", url: "https://www.samsungfund.com/etf/product/distribution.do" }
  if (brand === "TIGER") return { label: "미래에셋 분배금 공시", url: "https://investments.miraeasset.com/tigeretf/ko/distribution/overall/list.do" }
  // KB 는 공지 게시판에 '○월 중순 분배금 지급 안내' 로 올린다. 보유 종목(0094M0)이 월중배당이라 중순 글만 검색해 연다
  if (brand === "RISE" || brand === "KBSTAR") return { label: "KB 분배금 공지", url: `https://kbam.co.kr/support/notice?q=${encodeURIComponent("중순 분배금")}` }
  return { label: "분배금 검색", url: `https://search.naver.com/search.naver?query=${encodeURIComponent(`${stockName} 분배금`)}` }
}

function fmtDate(s: string) {
  // YYYYMMDD → YYYY-MM-DD
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`
}

export default function StockPage() {
  const [accounts, setAccounts]               = useState<Account[]>([])
  const [holdings, setHoldings]               = useState<StockHolding[]>([])
  const [listNames, setListNames]             = useState<Record<string, string>>({})  // 보유하지 않은 종목의 이름 (t_stock_list)
  const [marketIndices, setMarketIndices]     = useState<{ kospi: MarketIndex | null; kosdaq: MarketIndex | null }>({ kospi: null, kosdaq: null })
  const [dailyPrices, setDailyPrices]     = useState<DailyPrice[]>([])
  const [chartLoading, setChartLoading]   = useState(false)
  const [chartDays, setChartDays]         = useState(365)
  // 주가 비교 — 기준 종목(KODEX 200) 차트에 겹쳐 그릴 종목들 (추가한 순서 유지)
  const [compareCodes, setCompareCodes]   = useState<string[]>([])
  const [comparePrices, setComparePrices] = useState<Record<string, DailyPrice[]>>({})
  const [chartMode, setChartMode]         = useState<"price" | "return" | "relative">("return")   // 비교 시 기본은 수익률 — 이중축 주가는 선 간격이 의미 없다
  const [withTR, setWithTR]               = useState(false)   // 분배금 포함 총수익률 점선 (수익률·상대강도 모드)
  const [compareDivs, setCompareDivs]     = useState<Record<string, EtfDividendRow[]>>({})   // 비교·기준 종목 분배금 등록 이력
  const [showScatter, setShowScatter]     = useState(false)   // 일간 등락률 산점도
  const [fetchingNaver, setFetchingNaver] = useState(false)
  const [showDivModal, setShowDivModal]   = useState(false)
  // 분배금 팝업 대상 종목 — 보유 종목 표에서 고른 종목으로 연다
  const [divCode, setDivCode]             = useState<string>("")
  const [divCodes, setDivCodes]           = useState<string[]>([])
  const [divHistory, setDivHistory]       = useState<EtfDividendRow[]>([])
  const [monthlyAcctDiv, setMonthlyAcctDiv] = useState<MonthlyAccountDiv[]>([])
  const [showDivForm, setShowDivForm]     = useState(false)
  const [backfilling, setBackfilling]     = useState(false)
  const [divEditRow, setDivEditRow]       = useState<EtfDividendRow | null>(null)  // 수정 중인 행 (null 이면 추가 모드)
  const [transactions, setTransactions]   = useState<StockTransaction[]>([])
  const [txLoading, setTxLoading]         = useState(false)
  const [tooltip, setTooltip]             = useState<{ code: string; account_no: string; x: number; y: number } | null>(null)
  const [showModal, setShowModal]         = useState(false)
  const [editTxId, setEditTxId]           = useState<number | null>(null)   // null = 추가 모드
  const [form, setForm]                   = useState<FormState>(EMPTY_FORM)
  const [submitting, setSubmitting]       = useState(false)
  const [formError, setFormError]         = useState("")
  const [activeTab, setActiveTab]         = useState<"portfolio" | "history" | "account" | "accum" | "invest">("portfolio")
  const [accountInfo, setAccountInfo]     = useState<AccountInfo[]>([])
  const [acInfoLoading, setAcInfoLoading] = useState(false)
  const [showAcModal, setShowAcModal]     = useState(false)
  const [acForm, setAcForm]               = useState({ account_no: "", trade_date: todayISO, in_out: "I" as "I" | "O", amt: "", memo: "" })
  const [acFormError, setAcFormError]     = useState("")
  const [acSubmitting, setAcSubmitting]   = useState(false)
  // 종목 검색
  const [stockSearch, setStockSearch]     = useState("")
  const [stockResults, setStockResults]   = useState<StockSearchItem[]>([])
  const [showStockDrop, setShowStockDrop] = useState(false)
  const blurTimer   = useRef<ReturnType<typeof setTimeout> | null>(null)
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const tooltipHideTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // 매입 내역 툴팁 — 행에서 벗어나도 잠깐 기다려, 그 사이 툴팁 안으로 들어오면 유지한다 (스크롤용)
  function cancelTooltipHide() {
    if (tooltipHideTimer.current) clearTimeout(tooltipHideTimer.current)
    tooltipHideTimer.current = null
  }
  function scheduleTooltipHide() {
    cancelTooltipHide()
    tooltipHideTimer.current = setTimeout(() => setTooltip(null), 150)
  }

  const loadHoldings = useCallback(async () => {
    const h = await getHoldings()
    setHoldings(h)
    return h
  }, [])

  const loadDailyPrices = useCallback(async (code: string) => {
    setChartLoading(true)
    const prices = await getDailyPrices(code)
    setDailyPrices(prices)
    setChartLoading(false)
  }, [])

  const loadTransactions = useCallback(async () => {
    setTxLoading(true)
    const tx = await getTransactions()
    setTransactions(tx)
    setTxLoading(false)
  }, [])

  const loadMarketIndices = useCallback(async () => {
    const data = await getMarketIndices()
    setMarketIndices(data)
  }, [])

  // 초기 로드
  useEffect(() => {
    loadMarketIndices()
    getAccounts().then(setAccounts)
    getDividendStockCodes().then(setDivCodes)
    loadHoldings()
    loadDailyPrices(BASE_CHART_CODE)
    // 기준 종목을 보유하지 않았을 때 제목에 코드 대신 종목명을 띄우려고 미리 읽어 둔다
    searchStockList(BASE_CHART_CODE).then((rows) => {
      const hit = rows.find((r) => r.code === BASE_CHART_CODE)
      if (hit) setListNames({ [hit.code]: hit.name })
    })
    loadTransactions()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // t_stock_list default_yn='Y' 기준 전체 수집
  // silent: true면 완료 alert 생략
  // 분배금 이력 + 계좌별 환산을 함께 다시 읽는다 (둘 다 t_etf_dividend 기준)
  async function reloadDividend(code = divCode) {
    if (!code) return
    const [data, acctDiv] = await Promise.all([
      getEtfDividendHistory(code),
      getMonthlyDividendByAccount(code),
    ])
    setDivHistory(data)
    setMonthlyAcctDiv(acctDiv)
    // 차트 분배금 포함 점선도 같은 이력을 쓰므로, 이미 읽어 둔 종목이면 함께 갱신
    setCompareDivs(prev => code in prev ? { ...prev, [code]: data } : prev)
  }

  function closeDividendForm() {
    setShowDivForm(false)
    setDivEditRow(null)
  }

  // 지급 이력 행의 값을 폼에 채워 수정 모드로 연다
  function startEditDividend(r: EtfDividendRow) {
    setDivEditRow(r)
    setShowDivForm(true)
  }

  async function handleDividendSaved() {
    await reloadDividend()
    closeDividendForm()
    // 분배금 저장이 계좌 입금 행을 함께 바꾸므로 캐시를 비워 다음 탭 진입 때 다시 읽는다
    setAccountInfo([])
  }

  // 등록된 분배금 전체에 대해 계좌 입금 행을 다시 만든다 (비고 키로 지우고 다시 넣어 중복 없음)
  async function handleBackfillDeposits() {
    if (!confirm("등록된 분배금 전체에 대해 계좌 입금 내역을 다시 만듭니다.\n이 기능으로 만든 기존 행은 지우고 새로 넣습니다. 진행할까요?")) return
    setBackfilling(true)
    try {
      const { dividends, deposits } = await backfillDividendDeposits(divCode)
      setAccountInfo([])
      alert(`분배금 ${dividends}건 → 계좌 입금 ${deposits}건 생성 완료`)
    } catch (e) {
      alert(`오류: ${e instanceof Error ? e.message : "알 수 없는 오류"}`)
    } finally {
      setBackfilling(false)
    }
  }

  async function handleFetchNaver(silent = false) {
    setFetchingNaver(true)
    try {
      const defaultStocks = await getDefaultStockList()
      let total = 0
      for (const s of defaultStocks) {
        try { total += await fetchAndSaveNaverPrices(s.stock_code) }
        catch { /* 개별 실패 무시 */ }
      }
      await loadHoldings()
      await loadDailyPrices(BASE_CHART_CODE)
      const fresh = await Promise.all(compareCodes.map(async (c) => [c, await getDailyPrices(c)] as const))
      setComparePrices(Object.fromEntries(fresh))
      await loadMarketIndices()
      if (!silent) alert(`${defaultStocks.length}개 종목 최신화 완료 (${total}건 저장)`)
    } catch (e) {
      if (!silent) alert(`오류: ${e instanceof Error ? e.message : "알 수 없는 오류"}`)
    } finally {
      setFetchingNaver(false)
    }
  }

  function handleStockSearch(value: string) {
    setStockSearch(value)
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(async () => {
      const data = await searchStockList(value)
      setStockResults(data)
      setShowStockDrop(true)
    }, 200)
  }

  function selectStock(item: StockSearchItem) {
    setForm((f) => ({ ...f, stock_code: item.code, stock_name: item.name, stock_type: String(item.stock_type) as "1" | "2" }))
    setStockSearch("")
    setStockResults([])
    setShowStockDrop(false)
  }

  function clearStock() {
    setForm((f) => ({ ...f, stock_code: "", stock_name: "" }))
    setStockSearch("")
    setStockResults([])
  }

  // 모달을 빈 추가 폼으로 연다 (버튼 진입 / 수정 모드 해제 공용)
  function resetForm() {
    setForm({ ...EMPTY_FORM, account_no: accounts[0]?.account_no ?? "" })
    setEditTxId(null)
    setFormError("")
    setStockSearch("")
    setStockResults([])
  }

  // 거래 행의 값을 폼에 채워 수정 모드로 전환
  function startEditTx(tx: StockTransaction) {
    setForm({
      account_no: tx.account_no,
      cnt:        String(tx.cnt) === "2" ? "2" : "1",
      stock_type: String(tx.stock_type) === "2" ? "2" : "1",
      fund_type:  String(tx.fund_type)  === "2" ? "2" : "1",
      stock_code: tx.stock_code,
      stock_name: holdings.find(h => h.stock_code === tx.stock_code)?.stock_name ?? tx.stock_code,
      s_date:     fmtDate(tx.s_date),
      qty:        String(tx.qty),
      s_amt:      String(tx.s_amt),
    })
    setEditTxId(tx.id)
    setFormError("")
    setStockSearch("")
    setStockResults([])
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setFormError("")
    if (!form.stock_code.trim()) { setFormError("종목을 선택하세요."); return }
    if (!form.s_date) { setFormError("일자를 선택하세요."); return }
    const qty  = Number(form.qty)
    const sAmt = Number(form.s_amt)
    if (!qty || qty === 0)    { setFormError("수량을 입력하세요. (매입: 양수, 매도: 음수)"); return }
    if (!sAmt || sAmt <= 0)   { setFormError("단가를 올바르게 입력하세요."); return }
    const cnt = qty > 0 ? 1 : 2   // qty 부호로 매입/매도 자동 결정

    const payload = {
      account_no: form.account_no || accounts[0]?.account_no || "",
      stock_code: form.stock_code.trim().toUpperCase(),
      s_date: form.s_date.replace(/-/g, ""),   // YYYY-MM-DD → YYYYMMDD
      cnt,
      stock_type: Number(form.stock_type),
      fund_type: qty > 0 ? Number(form.fund_type) : 1,   // 매도 행은 자금 구분 의미 없음
      qty,
      s_amt: sAmt,
    }

    setSubmitting(true)
    try {
      if (editTxId != null) await updateTransaction({ id: editTxId, ...payload })
      else                  await addTransaction(payload)
      // 수정은 빈 폼으로 되돌리고, 추가는 일자·자금 구분·계좌·종목·수량을 유지한 채 단가만 비워 연속 입력을 돕는다
      if (editTxId != null) resetForm()
      else                  setForm((f) => ({ ...f, s_amt: "" }))
      await loadHoldings()
      loadTransactions()
      setAccountInfo([])  // 계좌 내역 캐시 초기화 (다음 탭 진입 시 재조회)
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "저장 실패")
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(id: number) {
    if (!confirm("이 거래 내역을 삭제하시겠습니까?")) return
    await deleteTransaction(id)
    if (editTxId === id) resetForm()
    await loadHoldings()
    loadTransactions()
  }

  // Chart data filtered by period
  const cutoff = new Date()
  cutoff.setDate(cutoff.getDate() - chartDays)
  const chartData = dailyPrices
    .filter((p) => chartDays === 9999 || new Date(p.s_date) >= cutoff)
    .map((p) => ({ date: p.s_date, amt: p.amt, c_amt: p.c_amt, e_rate: p.e_rate, e_trade: p.e_trade }))
  const chartAvg = chartData.length > 0
    ? chartData.reduce((s, r) => s + r.amt, 0) / chartData.length
    : null

  const stockNameOf = (code: string) =>
    holdings.find(h => h.stock_code === code)?.stock_name ?? listNames[code] ?? code

  // 주가 비교 — 날짜는 기준 종목 기준, 비교 종목은 같은 날짜 주가를 붙인다 (없으면 null → 선이 끊긴다)
  const comparing = compareCodes.length > 0
  const toReturn  = (v: number | null | undefined, base: number | null) =>
    v != null && base ? Math.round((v / base - 1) * 10000) / 100 : null
  const compareIdx = compareCodes.map((code, i) => ({
    code,
    name:  stockNameOf(code),
    abbr:  STOCK_ABBR[code] ?? stockNameOf(code),
    color: COMPARE_COLORS[i % COMPARE_COLORS.length],
    idx:   new Map((comparePrices[code] ?? []).map(p => [p.s_date, p])),
  }))
  // 수익률 기준일 — 기준 종목과 모든 비교 종목에 주가가 있는 첫날.
  // 종목마다 첫 값을 0% 로 잡으면 '전체' 기간에서 출발점이 2002년·2024년·2025년으로 갈려 비교가 안 된다
  const returnStart = chartData.find(r => compareIdx.every(s => s.idx.get(r.date)?.amt != null))?.date ?? null
  const mainBase = returnStart ? chartData.find(r => r.date === returnStart)?.amt ?? null : null
  const compareSeries = compareIdx.map(s => ({
    ...s,
    base: returnStart ? s.idx.get(returnStart)?.amt ?? null : null,
  }))
  const compareColorOf = (code: string) => compareSeries.find(s => s.code === code)?.color
  // 분배금 포함 총수익률 — 분배금 팝업에 등록한 이력(t_etf_dividend)만 쓴다. 매월 재투자 기준:
  // 기준일 종가에 1주를 샀다고 보고, 지급기준일이 기준일 이후인 분배금을 지급일(그날 이후 첫 거래일) 종가로
  // 같은 종목을 더 산다. 총수익률 = 보유 주수 × 종가 ÷ 기준일 종가 − 1.
  // 이력이 없는 분배는 반영되지 않는다 (KODEX 200 은 등록된 달만 들어간다).
  // 네이버 등락률(e_rate)은 쓰지 않는다 — NXT 거래 개별 주식은 전일대비가 KRX 종가 기준이 아니라 누적하면 틀어진다
  const divsInRange = (code: string) =>
    returnStart == null ? [] : (compareDivs[code] ?? [])
      .filter(d => d.ref_date > returnStart && d.dist_amt > 0)
      .map(d => ({ ref_date: d.ref_date, pay_date: d.pay_date || d.ref_date, amt: d.dist_amt }))
      .sort((a, b) => a.pay_date.localeCompare(b.pay_date))
  const makeShares = (code: string) => {
    const divs = divsInRange(code)
    let shares = 1, i = 0
    return (date: string, close: number) => {
      while (i < divs.length && divs[i].pay_date <= date) { shares *= 1 + divs[i].amt / close; i++ }
      return shares
    }
  }
  const hasDiv = (code: string) => divsInRange(code).length > 0
  const mainShares = makeShares(BASE_CHART_CODE)
  const seriesShares = Object.fromEntries(compareSeries.map(s => [s.code, makeShares(s.code)]))
  const trOn = Object.fromEntries(compareSeries.map(s => [s.code, hasDiv(s.code)])) as Record<string, boolean>
  const mainTrOn = hasDiv(BASE_CHART_CODE)
  // 상대강도 — (비교 종목 성장) ÷ (KODEX 200 성장) − 1. 내려가면 지수보다 뒤처지는 중
  const relPct = (a: number | null, b: number | null) =>
    a == null || b == null ? null : Math.round(((1 + a / 100) / (1 + b / 100) - 1) * 10000) / 100

  // 차트용 — 비교 종목마다 amt_/ret_/tr_/rel_/reltr_{코드} 키를 붙인다. 기준일 이전 수익률은 비운다
  const compareChartData = chartData.map(r => {
    const inRange = returnStart != null && r.date >= returnStart
    const main_ret = inRange ? toReturn(r.amt, mainBase) : null
    const main_tr  = inRange && mainBase ? toReturn(mainShares(r.date, r.amt) * r.amt, mainBase) : null
    const extra: Record<string, number | null> = {}
    for (const s of compareSeries) {
      const p = s.idx.get(r.date)
      const ret = inRange ? toReturn(p?.amt, s.base) : null
      const tr  = inRange && p && trOn[s.code] ? toReturn(seriesShares[s.code](r.date, p.amt) * p.amt, s.base) : null
      extra[`amt_${s.code}`]   = p?.amt ?? null
      extra[`ret_${s.code}`]   = ret
      extra[`tr_${s.code}`]    = tr
      extra[`rel_${s.code}`]   = relPct(ret, main_ret)
      extra[`reltr_${s.code}`] = relPct(tr, main_tr)
    }
    return Object.assign({ ...r, main_ret, main_tr }, extra)
  })
  const showReturn   = comparing && chartMode === "return"
  const showRelative = comparing && chartMode === "relative"
  const pctMode      = showReturn || showRelative

  // 일간 등락률 산점도 — 가로 KODEX 200, 세로 비교 종목. 기준일 이후, 둘 다 값이 있는 날만
  // 하루 수익률(%) = (종가 + 그날 분배락된 분배금) ÷ 전일 종가 − 1. 분배락일 = 지급기준일 직전 거래일.
  // 분배금은 등록 이력만 쓴다 (e_rate 는 NXT 종목에서 KRX 종가와 어긋나 쓰지 않는다)
  const dailyRets = (code: string, rows: { date: string; amt: number }[]) => {
    const exAmt = new Map<string, number>()
    for (const d of compareDivs[code] ?? []) {
      const ex = rows.filter(x => x.date < d.ref_date).at(-1)?.date
      // 직전 거래일이 열흘 넘게 떨어져 있으면 아직 오지 않은 분배(미래 기준일)거나 구간 밖이다
      const gapDays = ex ? (Date.parse(d.ref_date) - Date.parse(ex)) / 86_400_000 : Infinity
      if (ex && gapDays <= 10) exAmt.set(ex, (exAmt.get(ex) ?? 0) + d.dist_amt)
    }
    const out = new Map<string, number>()
    for (let i = 1; i < rows.length; i++) {
      const prev = rows[i - 1].amt
      if (prev) out.set(rows[i].date, Math.round(((rows[i].amt + (exAmt.get(rows[i].date) ?? 0)) / prev - 1) * 10000) / 100)
    }
    return out
  }
  const mainDaily = dailyRets(BASE_CHART_CODE, chartData.map(r => ({ date: r.date, amt: r.amt })))
  const scatterSeries = compareSeries.map(s => {
    const rows = chartData.flatMap(r => { const p = s.idx.get(r.date); return p ? [{ date: r.date, amt: p.amt }] : [] })
    const ys = dailyRets(s.code, rows)
    const pts: { date: string; x: number; y: number }[] = []
    for (const { date } of rows) {
      const x = mainDaily.get(date), y = ys.get(date)
      if (returnStart != null && date > returnStart && x != null && y != null) pts.push({ date, x, y })
    }
    // 상승일·하락일 베타 (최소제곱 기울기) — 상승일 < 하락일 이면 "상승은 덜, 하락은 그대로"
    const slope = (ps: { x: number; y: number }[]) => {
      if (ps.length < 3) return null
      const mx = ps.reduce((a, p) => a + p.x, 0) / ps.length
      const my = ps.reduce((a, p) => a + p.y, 0) / ps.length
      const sxx = ps.reduce((a, p) => a + (p.x - mx) ** 2, 0)
      return sxx ? ps.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0) / sxx : null
    }
    return { ...s, pts, betaUp: slope(pts.filter(p => p.x > 0)), betaDown: slope(pts.filter(p => p.x < 0)) }
  })
  const scatterMax = Math.ceil(Math.max(1, ...scatterSeries.flatMap(s => s.pts.flatMap(p => [Math.abs(p.x), Math.abs(p.y)]))))

  async function toggleCompare(code: string) {
    if (code === BASE_CHART_CODE) return
    if (compareCodes.includes(code)) {
      const next = compareCodes.filter(c => c !== code)
      setCompareCodes(next)
      setComparePrices(prev => { const rest = { ...prev }; delete rest[code]; return rest })
      if (next.length === 0) setChartMode("return")
      return
    }
    setCompareCodes(prev => [...prev, code])
    // 분배금 포함 점선용 등록 이력 — 기준 종목(KODEX 200)은 처음 비교할 때 한 번 읽는다
    const needBase = !(BASE_CHART_CODE in compareDivs)
    const [prices, divs, baseDivs] = await Promise.all([
      getDailyPrices(code),
      getEtfDividendHistory(code),
      needBase ? getEtfDividendHistory(BASE_CHART_CODE) : Promise.resolve(null),
    ])
    setComparePrices(prev => ({ ...prev, [code]: prices }))
    setCompareDivs(prev => ({ ...prev, [code]: divs, ...(baseDivs ? { [BASE_CHART_CODE]: baseDivs } : {}) }))
  }

  // 분배금 팝업 — 보유 종목 행의 `분배금` 버튼으로 연다
  async function openDividend(code: string) {
    setDivCode(code)
    setDivHistory([]); setMonthlyAcctDiv([])
    await reloadDividend(code)
    setShowDivModal(true)
  }

  // t_stock_amt 최신 저장가 기반 포트폴리오 계산
  const portfolioRows = holdings.map((h) => {
    const curPrice        = h.latest_price
    const evalAmt         = curPrice != null ? Math.round(curPrice * h.net_qty) : null
    const pnl             = evalAmt != null ? evalAmt - h.total_buy_amount : null
    const pnlRate         = (pnl != null && h.total_buy_amount > 0)
      ? (pnl / h.total_buy_amount) * 100 : null
    const priceChange     = (curPrice != null && h.prev_price != null)
      ? curPrice - h.prev_price : null
    const priceChangeRate = (priceChange != null && h.prev_price != null && h.prev_price > 0)
      ? (priceChange / h.prev_price) * 100 : null
    return { ...h, curPrice, evalAmt, pnl, pnlRate, priceChange, priceChangeRate }
  })

  // 계좌별 그룹핑 (계좌 순서 유지, 그룹 내 평가금액 큰 순)
  const portfolioByAccount = useMemo(() => {
    const map = new Map<string, { account_nm: string | null; rows: typeof portfolioRows }>()
    for (const r of portfolioRows) {
      if (!map.has(r.account_no)) map.set(r.account_no, { account_nm: r.account_nm, rows: [] })
      map.get(r.account_no)!.rows.push(r)
    }
    for (const g of map.values()) {
      g.rows.sort((a, b) => (b.evalAmt ?? -1) - (a.evalAmt ?? -1))
    }
    return map
  }, [portfolioRows])

  // 계좌+종목별 매입 내역 맵 (호버 툴팁용, 키: "account_no::stock_code")
  const txMap = useMemo(() => {
    const map: Record<string, StockTransaction[]> = {}
    for (const tx of transactions) {
      if (tx.qty <= 0) continue   // 매입(양수)만
      const key = `${tx.account_no}::${tx.stock_code}`
      if (!map[key]) map[key] = []
      map[key].push(tx)
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => b.s_date.localeCompare(a.s_date))
    }
    return map
  }, [transactions])

  // 모달 하단 목록 — 폼에서 고른 계좌의 거래만 보여준다 (계좌를 바꾸면 목록도 따라 바뀐다)
  const modalTransactions = useMemo(
    () => form.account_no ? transactions.filter(tx => tx.account_no === form.account_no) : transactions,
    [transactions, form.account_no]
  )

  const totalBuy   = portfolioRows.reduce((s, r) => s + r.total_buy_amount, 0)
  const totalEval  = portfolioRows.reduce((s, r) => s + (r.evalAmt ?? 0), 0)
  const totalPnl   = totalEval - totalBuy
  const totalRate  = totalBuy > 0 ? (totalPnl / totalBuy) * 100 : null

  // 현금 기준 — 분배금 재투자분을 원금에서 뺀 값 (내 주머니에서 실제로 나간 돈만)
  const totalBuyCash  = portfolioRows.reduce((s, r) => s + r.total_buy_amount_cash, 0)
  const totalPnlCash  = totalEval - totalBuyCash
  const totalRateCash = totalBuyCash > 0 ? (totalPnlCash / totalBuyCash) * 100 : null

  return (
    <AppLayout>
      <div className="max-w-7xl mx-auto space-y-5">

        {/* 헤더 */}
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-xl font-bold text-gray-900">주식 투자</h1>
            <p className="text-xs text-gray-500 mt-0.5">실시간 평가 현황 및 거래 내역 관리</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => { resetForm(); setShowModal(true) }}
              className="px-4 py-2 bg-blue-600 text-white text-sm font-medium rounded-lg hover:bg-blue-700 transition-colors"
            >
              + 매입/매도 내역 추가
            </button>
            <button
              onClick={() => { setAcForm({ account_no: accounts[0]?.account_no ?? "", trade_date: todayISO, in_out: "I", amt: "", memo: "" }); setAcFormError(""); setShowAcModal(true) }}
              className="px-4 py-2 bg-green-600 text-white text-sm font-medium rounded-lg hover:bg-green-700 transition-colors"
            >
              + 입출금 내역 추가
            </button>
          </div>
        </div>

        {/* 탭 */}
        <div className="flex gap-1 border-b border-gray-200">
          {([
            { key: "portfolio", label: "포트폴리오" },
            { key: "history",   label: "거래 내역" },
            { key: "account",   label: "계좌 내역" },
            { key: "accum",     label: "적립" },
            { key: "invest",    label: "투자 이력" },
          ] as const).map(({ key, label }) => (
            <button
              key={key}
              onClick={async () => {
                setActiveTab(key)
                if (key === "account" && accountInfo.length === 0) {
                  setAcInfoLoading(true)
                  const data = await getAccountInfo()
                  setAccountInfo(data)
                  setAcInfoLoading(false)
                }
              }}
              className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                activeTab === key
                  ? "border-blue-600 text-blue-600"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* ── 포트폴리오 탭 ── */}
        {activeTab === "portfolio" && (
          <>
            {/* 요약 카드 */}
            {portfolioByAccount.size > 0 && (
              <div className="grid grid-cols-5 gap-3">
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-xs font-medium text-gray-600">총 매입금액</p>
                  <p className="text-base font-bold text-gray-900 mt-1">{won(totalBuy)}</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-xs font-medium text-gray-600">총 매입금액(현금)</p>
                  <p className="text-base font-bold text-gray-900 mt-1">{won(totalBuyCash)}</p>
                  <p className="text-[11px] text-gray-400 mt-0.5">분배금 재투자 {won(totalBuy - totalBuyCash)} 제외</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-xs font-medium text-gray-600">총 평가금액</p>
                  <p className={`text-base font-bold mt-1 ${cc(totalEval - totalBuy)}`}>
                    {won(totalEval)}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-xs font-medium text-gray-600">총 평가손익 / 수익률</p>
                  <p className={`text-base font-bold mt-1 ${cc(totalPnl)}`}>
                    {totalPnl > 0 ? "+" : ""}{won(totalPnl)}
                    {totalRate != null && (
                      <span className="text-sm ml-1">
                        ({totalRate > 0 ? "+" : ""}{fmt(totalRate, 2)}%)
                      </span>
                    )}
                  </p>
                </div>
                <div className="bg-white rounded-xl border border-gray-200 p-4">
                  <p className="text-xs font-medium text-gray-600">총 평가손익 / 수익률(현금)</p>
                  <p className={`text-base font-bold mt-1 ${cc(totalPnlCash)}`}>
                    {totalPnlCash > 0 ? "+" : ""}{won(totalPnlCash)}
                    {totalRateCash != null && (
                      <span className="text-sm ml-1">
                        ({totalRateCash > 0 ? "+" : ""}{fmt(totalRateCash, 2)}%)
                      </span>
                    )}
                  </p>
                  <p className="text-[11px] text-gray-400 mt-0.5">분배금 재투자 {won(totalBuy - totalBuyCash)} 제외</p>
                </div>
              </div>
            )}

            {/* 포트폴리오 테이블 */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-3 flex-wrap">
                <div>
                  <h2 className="text-sm font-semibold text-gray-800">
                    보유 종목
                    {(marketIndices.kospi || marketIndices.kosdaq) && (
                      <span className="ml-2 text-xs font-normal text-gray-500">
                        {marketIndices.kospi && (
                          <>
                            코스피 : <span className="text-gray-800 font-medium">{fmt(marketIndices.kospi.price, 2)}</span>
                            <span className={`ml-1 ${cc(marketIndices.kospi.changeRate)}`}>
                              {marketIndices.kospi.changeRate > 0 ? "+" : ""}{fmt(marketIndices.kospi.changeRate, 2)}%
                            </span>
                          </>
                        )}
                        {marketIndices.kospi && marketIndices.kosdaq && <span className="mx-2">·</span>}
                        {marketIndices.kosdaq && (
                          <>
                            코스닥 : <span className="text-gray-800 font-medium">{fmt(marketIndices.kosdaq.price, 2)}</span>
                            <span className={`ml-1 ${cc(marketIndices.kosdaq.changeRate)}`}>
                              {marketIndices.kosdaq.changeRate > 0 ? "+" : ""}{fmt(marketIndices.kosdaq.changeRate, 2)}%
                            </span>
                          </>
                        )}
                      </span>
                    )}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  {divCodes.includes(BASE_CHART_CODE) && (
                    <button
                      onClick={() => openDividend(BASE_CHART_CODE)}
                      className="text-xs px-3 py-1.5 border border-amber-400 text-amber-700 bg-amber-50 rounded-lg hover:bg-amber-100 whitespace-nowrap font-medium"
                    >
                      분배금 수익율 조회
                    </button>
                  )}
                  <button
                    onClick={() => handleFetchNaver()}
                    disabled={fetchingNaver || holdings.length === 0}
                    className="text-xs px-3 py-1.5 border border-blue-400 text-blue-600 rounded-lg hover:bg-blue-50 disabled:opacity-50 whitespace-nowrap"
                  >
                    {fetchingNaver ? "가져오는 중..." : "네이버 주가 가져오기"}
                  </button>
                  <a
                    href={`https://finance.naver.com/item/sise.naver?code=${BASE_CHART_CODE}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs px-3 py-1.5 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 whitespace-nowrap"
                  >
                    네이버 금융 →
                  </a>
                </div>
              </div>
              {portfolioByAccount.size === 0 ? (
                <p className="text-center text-gray-500 py-10 text-sm">보유 종목이 없습니다.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50">
                      <tr>
                        <th className="px-3 py-2.5" />
                        {["종목코드", "종목명", "구분", "잔고", "평균매입가", "현재가", "매입금액", "평가금액", "평가손익", "수익률"].map((h) => (
                          <th
                            key={h}
                            className={`px-3 py-2.5 text-xs font-semibold text-gray-700 whitespace-nowrap ${
                              h === "종목코드" || h === "종목명" || h === "구분" ? "text-left" : "text-right"
                            }`}
                          >
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    {[...portfolioByAccount.entries()].map(([accNo, { account_nm, rows }]) => {
                      const accBuy  = rows.reduce((s, r) => s + r.total_buy_amount, 0)
                      const accEval = rows.reduce((s, r) => s + (r.evalAmt ?? 0), 0)
                      const accPnl  = accEval - accBuy
                      const accRate = accBuy > 0 ? (accPnl / accBuy) * 100 : null
                      // 현금 기준 — 분배금 재투자분을 원금에서 뺀 값 (요약 카드와 같은 기준)
                      const accBuyCash  = rows.reduce((s, r) => s + r.total_buy_amount_cash, 0)
                      const accDivBuy   = accBuy - accBuyCash
                      const accPnlCash  = accEval - accBuyCash
                      const accRateCash = accBuyCash > 0 ? (accPnlCash / accBuyCash) * 100 : null
                      return (
                        <tbody key={accNo}>
                          {/* 계좌 헤더 행 */}
                          <tr className="bg-gray-100 border-t-2 border-gray-300">
                            <td colSpan={11} className="px-3 py-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-gray-700">
                                  {accNo}
                                  {account_nm && <span className="font-normal text-gray-500 ml-1">({account_nm})</span>}
                                  {/* 분배금 재투자 몫과 그것을 뺀 현금 기준 손익 — 요약 카드와 같은 기준 */}
                                  <span className="font-normal text-gray-400 ml-3">
                                    분배금 재투자 {won(accDivBuy)} 제외
                                    <span className="text-gray-500 ml-1">
                                      현금 {won(accBuyCash)} →
                                      <span className={`font-semibold ml-1 ${cc(accPnlCash)}`}>
                                        {accPnlCash > 0 ? "+" : ""}{won(accPnlCash)}
                                        {accRateCash != null && <span className="ml-0.5">({accRateCash > 0 ? "+" : ""}{fmt(accRateCash, 2)}%)</span>}
                                      </span>
                                    </span>
                                  </span>
                                </span>
                                <span className="text-xs text-gray-500 flex items-center gap-3">
                                  <span>매입 {won(accBuy)}</span>
                                  <span>평가 <span className={cc(accPnl)}>{won(accEval)}</span></span>
                                  <span className={`font-semibold ${cc(accPnl)}`}>
                                    {accPnl > 0 ? "+" : ""}{won(accPnl)}
                                    {accRate != null && <span className="ml-1">({accRate > 0 ? "+" : ""}{fmt(accRate, 2)}%)</span>}
                                  </span>
                                </span>
                              </div>
                            </td>
                          </tr>
                          {rows.map((r) => {
                            const isBase   = r.stock_code === BASE_CHART_CODE
                            const cmpColor = compareColorOf(r.stock_code)
                            return (
                            <tr
                              key={`${accNo}-${r.stock_code}`}
                              onClick={() => toggleCompare(r.stock_code)}
                              onMouseEnter={(e) => {
                                cancelTooltipHide()
                                const rect = e.currentTarget.getBoundingClientRect()
                                setTooltip({
                                  code: r.stock_code,
                                  account_no: r.account_no,
                                  x: Math.min(rect.left, window.innerWidth - 580),
                                  // 행에 살짝 겹쳐 띄운다 — 틈이 있으면 툴팁으로 옮겨 가는 사이 아래 행에 호버가 걸린다
                                  y: rect.bottom - 2,
                                })
                              }}
                              onMouseLeave={scheduleTooltipHide}
                              className={`transition-colors border-t border-gray-100 ${
                                isBase ? "bg-blue-50"
                                  : cmpColor ? "cursor-pointer bg-orange-50" : "cursor-pointer hover:bg-gray-50"
                              }`}
                            >
                              <td className="px-3 py-2 whitespace-nowrap">
                                <div className="flex items-center gap-1">
                                  {isBase ? (
                                    <span className="text-xs px-2 py-0.5 rounded border border-blue-300 text-blue-600 bg-white">기준</span>
                                  ) : (
                                    <button
                                      onClick={(e) => { e.stopPropagation(); toggleCompare(r.stock_code) }}
                                      className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded border whitespace-nowrap ${
                                        cmpColor
                                          ? "border-gray-400 bg-white text-gray-800 hover:bg-gray-50"
                                          : "border-orange-300 text-orange-600 bg-white hover:bg-orange-50"
                                      }`}
                                    >
                                      {cmpColor && <span className="inline-block w-2 h-2 rounded-full" style={{ backgroundColor: cmpColor }} />}
                                      {cmpColor ? "비교 해제" : "주가 비교"}
                                    </button>
                                  )}
                                  {divCodes.includes(r.stock_code) && (
                                    <button
                                      onClick={(e) => { e.stopPropagation(); openDividend(r.stock_code) }}
                                      className="text-xs px-2 py-0.5 rounded border border-amber-400 text-amber-700 bg-amber-50 hover:bg-amber-100 whitespace-nowrap"
                                    >
                                      분배금
                                    </button>
                                  )}
                                </div>
                              </td>
                              <td className="px-3 py-2 font-mono text-xs text-gray-700">{r.stock_code}</td>
                              <td className="px-3 py-2 text-gray-900 font-medium whitespace-nowrap">
                                {r.stock_name ?? r.stock_code}
                              </td>
                              <td className="px-3 py-2 text-gray-500 text-xs whitespace-nowrap">
                                {r.stock_type === 2 ? "ETF" : "주식"}
                              </td>
                              <td className="px-3 py-2 text-right text-gray-900">{fmt(r.net_qty)}주</td>
                              <td className="px-3 py-2 text-right text-gray-700">{fmt(r.avg_buy_price)}원</td>
                              <td className="px-3 py-2 text-right font-medium text-gray-900">
                                {r.curPrice != null ? `${fmt(r.curPrice)}원` : "-"}
                                {r.priceChange != null && (
                                  <div className={`text-xs ${cc(r.priceChange)}`}>
                                    {r.priceChange > 0 ? "+" : ""}{fmt(r.priceChange)}원
                                    {r.priceChangeRate != null && (
                                      <span className="ml-1">({r.priceChangeRate > 0 ? "+" : ""}{fmt(r.priceChangeRate, 2)}%)</span>
                                    )}
                                  </div>
                                )}
                              </td>
                              <td className="px-3 py-2 text-right text-gray-700">{won(r.total_buy_amount)}</td>
                              <td className={`px-3 py-2 text-right font-medium ${cc(r.pnl)}`}>
                                {r.evalAmt != null ? won(r.evalAmt) : "-"}
                              </td>
                              <td className={`px-3 py-2 text-right font-medium ${cc(r.pnl)}`}>
                                {r.pnl != null ? `${r.pnl > 0 ? "+" : ""}${won(r.pnl)}` : "-"}
                              </td>
                              <td className={`px-3 py-2 text-right font-medium whitespace-nowrap ${cc(r.pnlRate)}`}>
                                {r.pnlRate != null ? `${r.pnlRate > 0 ? "+" : ""}${fmt(r.pnlRate, 2)}%` : "-"}
                              </td>
                            </tr>
                            )
                          })}
                        </tbody>
                      )
                    })}
                  </table>
                </div>
              )}
            </div>

            {/* 차트 패널 */}
            {(
              <div className="bg-white rounded-xl border border-gray-200 p-4 space-y-4">
                <h2 className="text-sm font-semibold text-gray-800">
                  <span className="text-blue-600">{stockNameOf(BASE_CHART_CODE)}</span>
                  {compareSeries.map((s, i) => (
                    <span key={s.code} style={{ color: s.color }}>{i === 0 ? " vs " : " · "}{s.name}</span>
                  ))} 일별 주가
                  {!comparing && <span className="ml-2 text-xs font-normal text-gray-400">보유 종목 행을 누르면 비교 종목으로 겹쳐 볼 수 있습니다</span>}
                </h2>

                {/* 기간 선택 + 비교 표시 방식 */}
                <div className="flex items-center gap-1 flex-wrap">
                  {CHART_PERIODS.map((p) => (
                    <button
                      key={p.label}
                      onClick={() => setChartDays(p.days)}
                      className={`px-3 py-1.5 text-xs rounded-lg border font-medium transition-colors ${
                        chartDays === p.days
                          ? "bg-blue-600 text-white border-blue-600"
                          : "border-gray-300 text-gray-700 bg-white hover:bg-gray-50"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  {comparing && (
                    <div className="ml-3 inline-flex rounded-lg border border-gray-300 overflow-hidden">
                      {([["price", "주가"], ["return", "수익률"], ["relative", "상대강도"]] as const).map(([mode, label]) => (
                        <button
                          key={mode}
                          onClick={() => setChartMode(mode)}
                          className={`px-3 py-1.5 text-xs font-medium transition-colors ${
                            chartMode === mode ? "bg-orange-500 text-white" : "bg-white text-gray-700 hover:bg-gray-50"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  )}
                  {comparing && (
                    <div className="ml-3 flex items-center gap-3 text-xs text-gray-700">
                      {pctMode && (
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input type="checkbox" checked={withTR} onChange={(e) => setWithTR(e.target.checked)} />
                          분배금 포함(점선)
                        </label>
                      )}
                      <label className="inline-flex items-center gap-1 cursor-pointer">
                        <input type="checkbox" checked={showScatter} onChange={(e) => setShowScatter(e.target.checked)} />
                        일간 등락률 산점도
                      </label>
                    </div>
                  )}
                  {pctMode && returnStart && (
                    <span className="ml-2 text-xs text-gray-500">
                      기준일 {returnStart} = 0%{showRelative && " · 0% 선 = KODEX 200"}
                    </span>
                  )}
                </div>

                {chartLoading &&<p className="text-center text-gray-400 py-8 text-sm">로딩 중...</p>}

                {!chartLoading && chartData.length === 0 && (
                  <p className="text-center text-gray-500 py-8 text-sm">
                    저장된 주가 데이터가 없습니다. 위 "네이버 주가 가져오기" 버튼을 눌러 데이터를 불러오세요.
                  </p>
                )}

                {!chartLoading && chartData.length > 0 && (
                  <>
                    <ResponsiveContainer width="100%" height={240}>
                      <LineChart data={compareChartData} margin={{ top: 5, right: 14, left: 0, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                        <XAxis
                          dataKey="date"
                          tick={{ fontSize: 10, fill: "#374151" }}
                          tickFormatter={(v) => String(v).slice(0, 7)}
                          interval="preserveStartEnd"
                        />
                        <YAxis
                          yAxisId="left"
                          tick={{ fontSize: 10, fill: "#374151" }}
                          tickFormatter={(v) => pctMode ? `${fmt(Number(v), 1)}%` : fmt(Number(v))}
                          domain={["auto", "auto"]}
                          width={72}
                        />
                        {/* 주가 모드 비교 — 가격대가 달라 비교 종목은 오른쪽 축 */}
                        {comparing && !pctMode && (
                          <YAxis
                            yAxisId="right"
                            orientation="right"
                            tick={{ fontSize: 10, fill: "#6b7280" }}
                            tickFormatter={(v) => fmt(Number(v))}
                            domain={["auto", "auto"]}
                            width={72}
                          />
                        )}
                        <Tooltip
                          formatter={(v: unknown, name: unknown) => [
                            v == null ? "-" : pctMode
                              ? `${Number(v) > 0 ? "+" : ""}${fmt(Number(v), 1)}%`
                              : `${fmt(Number(v))} 원`,
                            String(name),
                          ]}
                          labelFormatter={(l) => String(l)}
                          contentStyle={{ fontSize: 12, padding: "5px 10px", border: "1px solid #e5e7eb", borderRadius: 6 }}
                          labelStyle={{ fontSize: 11, fontWeight: 600, color: "#374151", marginBottom: 2 }}
                          itemStyle={{ fontSize: 12, padding: "1px 0" }}
                        />
                        {comparing && <Legend wrapperStyle={{ fontSize: 11 }} />}
                        {pctMode ? (
                          <ReferenceLine yAxisId="left" y={0} stroke={showRelative ? "#2563eb" : "#9ca3af"} strokeDasharray="4 2" />
                        ) : chartAvg != null && (
                          <ReferenceLine
                            yAxisId="left"
                            y={chartAvg}
                            stroke="#9ca3af"
                            strokeDasharray="4 2"
                            label={{ value: `평균 ${fmt(chartAvg)}`, position: "insideTopRight", fontSize: 9, fill: "#9ca3af" }}
                          />
                        )}
                        {/* 상대강도 모드에서는 기준 종목이 0% 선 자체라 따로 그리지 않는다 */}
                        {!showRelative && (
                          <Line
                            yAxisId="left"
                            type="monotone"
                            dataKey={showReturn ? "main_ret" : "amt"}
                            stroke="#2563eb"
                            dot={false}
                            strokeWidth={2}
                            name={comparing ? stockNameOf(BASE_CHART_CODE) : "종가"}
                          />
                        )}
                        {showReturn && withTR && mainTrOn && (
                          <Line
                            yAxisId="left"
                            type="monotone"
                            dataKey="main_tr"
                            stroke="#2563eb"
                            strokeDasharray="5 3"
                            dot={false}
                            strokeWidth={1.5}
                            name={`${stockNameOf(BASE_CHART_CODE)} (분배금 포함)`}
                          />
                        )}
                        {compareSeries.map((s) => (
                          <Line
                            key={s.code}
                            yAxisId={pctMode ? "left" : "right"}
                            type="monotone"
                            dataKey={showRelative ? `rel_${s.code}` : showReturn ? `ret_${s.code}` : `amt_${s.code}`}
                            stroke={s.color}
                            dot={false}
                            strokeWidth={2}
                            name={s.name}
                          />
                        ))}
                        {pctMode && withTR && compareSeries.filter(s => trOn[s.code]).map((s) => (
                          <Line
                            key={`tr_${s.code}`}
                            yAxisId="left"
                            type="monotone"
                            dataKey={showRelative ? `reltr_${s.code}` : `tr_${s.code}`}
                            stroke={s.color}
                            strokeDasharray="5 3"
                            dot={false}
                            strokeWidth={1.5}
                            name={`${s.name} (분배금 포함)`}
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                    {pctMode && withTR && (
                      <p className="text-[11px] text-gray-400 -mt-1 mb-2">
                        점선 = 분배금 팝업에 등록한 분배금을 매월 지급일 종가로 재투자했다고 본 총수익률 (세금 미반영).
                        등록 이력이 없는 종목은 점선을 그리지 않고, 등록되지 않은 달의 분배금은 빠집니다
                      </p>
                    )}

                    {/* 일간 등락률 산점도 — 오른쪽 위(상승일)가 y=x 아래로 눌리면 상승을 덜 따라간다 */}
                    {comparing && showScatter && (
                      <div className="mb-3">
                        <div className="flex items-center gap-4 flex-wrap text-xs text-gray-600 mb-1">
                          <span className="font-semibold text-gray-700">일간 등락률 (가로 KODEX 200 · 세로 비교 종목, 점선 y=x)</span>
                          {scatterSeries.map(s => (
                            <span key={s.code} style={{ color: s.color }}>
                              {s.abbr} 베타 상승일 {s.betaUp == null ? "-" : fmt(s.betaUp, 2)} · 하락일 {s.betaDown == null ? "-" : fmt(s.betaDown, 2)}
                            </span>
                          ))}
                        </div>
                        <ResponsiveContainer width="100%" height={280}>
                          <ScatterChart margin={{ top: 5, right: 14, left: 0, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#f0f0f0" />
                            <XAxis
                              type="number" dataKey="x" name="KODEX 200"
                              domain={[-scatterMax, scatterMax]}
                              tick={{ fontSize: 10, fill: "#374151" }}
                              tickFormatter={(v) => `${fmt(Number(v), 0)}%`}
                            />
                            <YAxis
                              type="number" dataKey="y" name="비교 종목"
                              domain={[-scatterMax, scatterMax]}
                              tick={{ fontSize: 10, fill: "#374151" }}
                              tickFormatter={(v) => `${fmt(Number(v), 0)}%`}
                              width={72}
                            />
                            <ReferenceLine
                              segment={[{ x: -scatterMax, y: -scatterMax }, { x: scatterMax, y: scatterMax }]}
                              stroke="#9ca3af" strokeDasharray="4 2"
                            />
                            <ReferenceLine x={0} stroke="#e5e7eb" />
                            <ReferenceLine y={0} stroke="#e5e7eb" />
                            <Tooltip
                              cursor={{ strokeDasharray: "3 3" }}
                              formatter={(v: unknown, name: unknown) => [`${Number(v) > 0 ? "+" : ""}${fmt(Number(v), 2)}%`, String(name)]}
                              labelFormatter={() => ""}
                              contentStyle={{ fontSize: 12, padding: "5px 10px", border: "1px solid #e5e7eb", borderRadius: 6 }}
                              labelStyle={{ fontSize: 11, fontWeight: 600, color: "#374151", marginBottom: 2 }}
                              itemStyle={{ fontSize: 12, padding: "1px 0" }}
                            />
                            <Legend wrapperStyle={{ fontSize: 11 }} />
                            {scatterSeries.map(s => (
                              <Scatter key={s.code} name={s.name} data={s.pts} fill={s.color} fillOpacity={0.6} shape="circle" />
                            ))}
                          </ScatterChart>
                        </ResponsiveContainer>
                      </div>
                    )}

                    {/* 일자별 주가 테이블 */}
                    <div className="border border-gray-100 rounded-lg overflow-hidden">
                      <div className="overflow-x-auto max-h-[480px] overflow-y-auto">
                        <table className="w-full text-sm">
                          <thead className="bg-gray-50 sticky top-0">
                            <tr>
                              {["날짜", "종가", "전일 대비", "등락률", "거래량"].map((h, i) => (
                                <th
                                  key={h}
                                  className={`px-3 py-2 text-xs font-semibold whitespace-nowrap text-gray-700 ${i === 0 ? "text-left" : "text-right"}`}
                                >
                                  {h}
                                </th>
                              ))}
                              {compareSeries.flatMap((s) => [`${s.abbr} 종가`, `${s.abbr} 등락률`].map((h) => (
                                <th
                                  key={`${s.code}-${h}`}
                                  title={s.name}
                                  className="px-3 py-2 text-xs font-semibold whitespace-nowrap text-right bg-orange-50"
                                  style={{ color: s.color }}
                                >
                                  {h}
                                </th>
                              )))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {[...compareChartData].reverse().map((row, i, arr) => {
                              // 저장된 값 우선, 없으면 연속행 계산
                              const change     = row.c_amt   ?? (arr[i + 1] ? row.amt - arr[i + 1].amt : null)
                              const changeRate = row.e_rate  ?? ((change != null && arr[i + 1]) ? (change / arr[i + 1].amt) * 100 : null)
                              const volume     = row.e_trade ?? null
                              return (
                                <tr key={row.date} className="hover:bg-gray-50">
                                  <td className="px-3 py-1.5 text-gray-700 whitespace-nowrap">{row.date}</td>
                                  <td className="px-3 py-1.5 text-right font-medium text-gray-900">{fmt(row.amt)}원</td>
                                  <td className={`px-3 py-1.5 text-right font-medium ${cc(change)}`}>
                                    {change != null ? `${change > 0 ? "+" : ""}${fmt(change)}` : "-"}
                                  </td>
                                  <td className={`px-3 py-1.5 text-right font-medium ${cc(changeRate)}`}>
                                    {changeRate != null ? `${changeRate > 0 ? "+" : ""}${fmt(changeRate, 2)}%` : "-"}
                                  </td>
                                  <td className="px-3 py-1.5 text-right text-gray-600">
                                    {volume != null ? fmt(volume) : "-"}
                                  </td>
                                  {compareSeries.map((s) => {
                                    const cmp     = s.idx.get(row.date)
                                    const cmpRate = cmp?.e_rate ?? null
                                    return (
                                      <Fragment key={s.code}>
                                        <td className="px-3 py-1.5 text-right font-medium text-gray-900 bg-orange-50/40">
                                          {cmp?.amt != null ? `${fmt(cmp.amt)}원` : "-"}
                                        </td>
                                        <td className={`px-3 py-1.5 text-right font-medium bg-orange-50/40 ${cc(cmpRate)}`}>
                                          {cmpRate != null ? `${cmpRate > 0 ? "+" : ""}${fmt(cmpRate, 2)}%` : "-"}
                                        </td>
                                      </Fragment>
                                    )
                                  })}
                                </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </>
                )}
              </div>
            )}
          </>
        )}

        {/* ── 거래 내역 탭 ── */}
        {activeTab === "history" && (
          <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100">
              <h2 className="text-sm font-semibold text-gray-800">전체 거래 내역</h2>
            </div>
            {txLoading ? (
              <p className="text-center text-gray-400 py-8 text-sm">로딩 중...</p>
            ) : transactions.length === 0 ? (
              <p className="text-center text-gray-500 py-8 text-sm">거래 내역이 없습니다.</p>
            ) : (
              <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 sticky top-0">
                    <tr>
                      {["일자", "종목코드", "종목명", "구분", "자금", "수량", "단가", "금액", ""].map((h, i) => (
                        <th
                          key={i}
                          className={`px-3 py-2.5 text-xs font-semibold text-gray-700 whitespace-nowrap ${
                            i < 3 ? "text-left" : "text-right"
                          } ${i === 8 ? "text-center" : ""}`}
                        >
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {transactions.map((tx) => (
                      <tr key={tx.id} className="hover:bg-gray-50">
                        <td className="px-3 py-2 text-gray-700 whitespace-nowrap">{fmtDate(tx.s_date)}</td>
                        <td className="px-3 py-2 font-mono text-xs text-gray-700">{tx.stock_code}</td>
                        <td className="px-3 py-2 text-gray-900 whitespace-nowrap">
                          {holdings.find(h => h.stock_code === tx.stock_code)?.stock_name ?? tx.stock_code}
                        </td>
                        <td className={`px-3 py-2 text-right font-medium ${tx.qty > 0 ? "text-red-600" : "text-blue-600"}`}>
                          {tx.qty > 0 ? "매입" : "매도"}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-600">
                          {tx.qty > 0 ? (tx.fund_type === 2 ? "분배금" : "현금") : "-"}
                        </td>
                        <td className="px-3 py-2 text-right text-gray-900">{fmt(tx.qty)}주</td>
                        <td className="px-3 py-2 text-right text-gray-700">{fmt(tx.s_amt)}원</td>
                        <td className="px-3 py-2 text-right text-gray-700">{won(tx.qty * tx.s_amt)}</td>
                        <td className="px-3 py-2 text-center">
                          <button
                            onClick={() => handleDelete(tx.id)}
                            className="text-xs text-gray-500 hover:text-red-500 transition-colors px-2 py-1"
                          >
                            삭제
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* ── 계좌 내역 탭 ── */}
        {activeTab === "account" && (() => {
          // 계좌별 그룹핑
          const acByAccount = new Map<string, { account_nm: string | null; rows: AccountInfo[] }>()
          for (const r of accountInfo) {
            if (!acByAccount.has(r.account_no)) acByAccount.set(r.account_no, { account_nm: r.account_nm, rows: [] })
            acByAccount.get(r.account_no)!.rows.push(r)
          }
          return (
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-gray-800">계좌 입출금 내역</h2>
                {accountInfo.length > 0 && (
                  <div className="flex items-center gap-4 text-xs text-gray-500">
                    <span>입금 합계 <span className="font-semibold text-red-600">{won(accountInfo.filter(r => r.in_out === "I").reduce((s, r) => s + r.amt, 0))}</span></span>
                    <span>출금 합계 <span className="font-semibold text-blue-600">{won(accountInfo.filter(r => r.in_out === "O").reduce((s, r) => s + r.amt, 0))}</span></span>
                  </div>
                )}
              </div>
              {acInfoLoading ? (
                <p className="text-center text-gray-400 py-8 text-sm">로딩 중...</p>
              ) : accountInfo.length === 0 ? (
                <p className="text-center text-gray-500 py-8 text-sm">내역이 없습니다.</p>
              ) : (
                <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-gray-50 sticky top-0 z-10">
                      <tr>
                        {["거래일", "구분", "금액", "비고"].map((h, i) => (
                          <th key={i} className={`px-3 py-2.5 text-xs font-semibold text-gray-700 whitespace-nowrap ${i === 0 || i === 3 ? "text-left" : i === 2 ? "text-right" : "text-center"}`}>
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    {[...acByAccount.entries()].map(([accNo, { account_nm, rows }]) => {
                      const inSum  = rows.filter(r => r.in_out === "I").reduce((s, r) => s + r.amt, 0)
                      const outSum = rows.filter(r => r.in_out === "O").reduce((s, r) => s + r.amt, 0)
                      return (
                        <tbody key={accNo}>
                          <tr className="bg-gray-100 border-t-2 border-gray-300">
                            <td colSpan={4} className="px-3 py-2">
                              <div className="flex items-center justify-between">
                                <span className="text-xs font-bold text-gray-700">
                                  {accNo}
                                  {account_nm && <span className="font-normal text-gray-500 ml-1">({account_nm})</span>}
                                </span>
                                <span className="text-xs text-gray-500 flex items-center gap-3">
                                  <span>입금 <span className="font-semibold text-red-600">{won(inSum)}</span></span>
                                  <span>출금 <span className="font-semibold text-blue-600">{won(outSum)}</span></span>
                                  <span className={`font-semibold ${(inSum - outSum) >= 0 ? "text-red-600" : "text-blue-600"}`}>
                                    잔액 {won(inSum - outSum)}
                                  </span>
                                </span>
                              </div>
                            </td>
                          </tr>
                          {rows.map((r) => (
                            <tr key={r.id} className="hover:bg-gray-50 border-t border-gray-100">
                              <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                                {`${r.trade_date.slice(0,4)}-${r.trade_date.slice(4,6)}-${r.trade_date.slice(6,8)}`}
                              </td>
                              <td className={`px-3 py-2 text-center font-medium ${r.in_out === "I" ? "text-red-600" : "text-blue-600"}`}>
                                {r.in_out === "I" ? "입금" : "출금"}
                              </td>
                              <td className={`px-3 py-2 text-right font-medium ${r.in_out === "I" ? "text-red-600" : "text-blue-600"}`}>
                                {r.in_out === "O" ? "-" : ""}{won(r.amt)}
                              </td>
                              <td className="px-3 py-2 text-left text-gray-500 text-xs">{r.memo ?? ""}</td>
                            </tr>
                          ))}
                        </tbody>
                      )
                    })}
                  </table>
                </div>
              )}
            </div>
          )
        })()}

        {/* ── 적립 탭 ── */}
        {activeTab === "accum" && <AccumPanel accounts={accounts} />}

        {/* ── 투자 이력 탭 ── */}
        {activeTab === "invest" && <InvestHistory />}

        {/* ── 보유 종목 호버 툴팁 ── */}
        {tooltip && (() => {
          const holding  = holdings.find(h => h.stock_code === tooltip.code && h.account_no === tooltip.account_no)
          const accGroup = portfolioByAccount.get(tooltip.account_no)
          const curPrice = holding?.latest_price ?? null
          const buyTxs   = txMap[`${tooltip.account_no}::${tooltip.code}`] ?? []
          return (
            <div
              className="fixed z-40 bg-white border border-gray-200 rounded-xl shadow-2xl p-4 w-[560px]"
              style={{ top: tooltip.y, left: tooltip.x }}
              onMouseEnter={cancelTooltipHide}
              onMouseLeave={() => setTooltip(null)}
            >
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-gray-700">
                  {holding?.stock_name ?? tooltip.code} 매입 내역
                </p>
                <p className="text-xs text-gray-500">
                  {tooltip.account_no}
                  {accGroup?.account_nm && <span className="ml-1">({accGroup.account_nm})</span>}
                </p>
              </div>
              {buyTxs.length === 0 ? (
                <p className="text-xs text-gray-500">매입 내역 없음</p>
              ) : (
                // 10건 정도 높이로 자르고 넘치면 스크롤 (툴팁 안으로 마우스를 옮겨 휠로 내린다)
                <div className="max-h-[272px] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="sticky top-0 bg-white">
                    <tr className="text-gray-500 border-b border-gray-100">
                      <th className="text-left pb-1">매입일</th>
                      <th className="text-right pb-1">수량</th>
                      <th className="text-right pb-1">매입가</th>
                      <th className="text-right pb-1">매입금액</th>
                      <th className="text-right pb-1">현재가</th>
                      <th className="text-right pb-1">수익금액</th>
                      <th className="text-right pb-1">수익률</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {buyTxs.map(tx => {
                      const buyAmt  = tx.qty * tx.s_amt
                      const pnlAmt  = curPrice != null ? Math.round((curPrice - tx.s_amt) * tx.qty) : null
                      const rate    = (curPrice != null && tx.s_amt > 0)
                        ? (curPrice - tx.s_amt) / tx.s_amt * 100 : null
                      return (
                        <tr key={tx.id} className="leading-6">
                          <td className="text-gray-700 pr-2">{`${tx.s_date.slice(0,4)}-${tx.s_date.slice(4,6)}-${tx.s_date.slice(6,8)}`}</td>
                          <td className="text-right text-gray-700">{fmt(tx.qty)}주</td>
                          <td className="text-right text-gray-700">{fmt(tx.s_amt)}원</td>
                          <td className="text-right text-gray-700">{fmt(buyAmt)}원</td>
                          <td className="text-right text-gray-700">{curPrice != null ? `${fmt(curPrice)}원` : "-"}</td>
                          <td className={`text-right font-semibold ${cc(pnlAmt)}`}>
                            {pnlAmt != null ? `${pnlAmt > 0 ? "+" : ""}${fmt(pnlAmt)}원` : "-"}
                          </td>
                          <td className={`text-right font-semibold ${cc(rate)}`}>
                            {rate != null ? `${rate > 0 ? "+" : ""}${fmt(rate, 2)}%` : "-"}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          )
        })()}

        {/* ── 분배금 수익율 팝업 ── */}
        {showDivModal && (() => {
          // 월평균 분배율 — 최근 12개월 (분배는 월 1회라 최근 12건이 12개월)
          const avgWindow  = divHistory.slice(0, 12)
          const avgRate    = avgWindow.length > 0 ? avgWindow.reduce((s,r)=>s+r.dist_rate,0)/avgWindow.length : 0
          const annualRate = avgRate * 12
          const latest     = divHistory[0]
          // 계좌별 월별 분배금 — 13일 기산 (지급 이력 테이블 전용)
          const acctList = Array.from(new Set(monthlyAcctDiv.map(r => r.account_no))).map(no => ({
            no,
            nm: monthlyAcctDiv.find(r => r.account_no === no)?.account_nm ?? no,
          }))
          const acctDivIdx = new Map(monthlyAcctDiv.map(r => [`${r.ref_date}|${r.account_no}`, r]))
          // 이번 달 지급 이력이 있으면 그 실적치로 고정하고, 없을 때만 추정한다
          const thisMonth = todayISO.slice(0, 7)                                  // YYYY-MM
          const fixedDiv  = divHistory.find(r => r.ref_date.slice(0, 7) === thisMonth) ?? null
          const fixedRows = fixedDiv ? monthlyAcctDiv.filter(r => r.ref_date === fixedDiv.ref_date) : []
          const isFixed   = fixedDiv != null && fixedRows.length > 0

          const curHoldings  = holdings.filter(h => h.stock_code === divCode && h.net_qty > 0)
          const curPrice     = curHoldings.find(h => h.latest_price != null)?.latest_price ?? null
          const curPriceDate = curHoldings.find(h => h.latest_date  != null)?.latest_date  ?? null
          const perShareTax  = latest?.tax_base_amt ?? 0

          // 두 경우 모두 같은 5열을 쓴다. 3열(unit)만 뜻이 다르다 — 확정은 주당 분배금, 추정은 당일 종가
          const curRows = isFixed
            // 확정: 13일 기산 수량 × 주당 분배금 (지급 이력 테이블과 같은 숫자)
            ? fixedRows.map(r => ({
                account_no: r.account_no,
                account_nm: r.account_nm,
                qty:  r.qty_13th,
                unit: fixedDiv!.dist_amt,
                div:  r.dist_total,
                tax:  r.tax_total,
              }))
            // 추정: 지금 시점의 보유 잔고 × 당일 종가 × 월평균 분배율
            : curHoldings.map(h => ({
                account_no: h.account_no,
                account_nm: h.account_nm,
                qty:  h.net_qty,
                unit: h.latest_price ?? 0,
                div:  Math.round(h.net_qty * (h.latest_price ?? 0) * avgRate / 100),
                tax:  Math.round(h.net_qty * perShareTax),
              }))
          const totalQty  = curRows.reduce((s, r) => s + r.qty, 0)
          const totalDiv  = curRows.reduce((s, r) => s + r.div, 0)
          const totalTax  = curRows.reduce((s, r) => s + r.tax, 0)
          const totalUnit = isFixed ? (fixedDiv!.dist_amt) : curPrice
          const divName   = holdings.find(h => h.stock_code === divCode)?.stock_name ?? divCode
          const divLink   = dividendDisclosureLink(divName)
          return (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
              <div className="bg-white rounded-2xl shadow-2xl w-full max-w-[1224px] max-h-[90vh] flex flex-col overflow-hidden">
                {/* 헤더 */}
                <div className="bg-gradient-to-r from-amber-500 to-orange-500 px-6 py-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="bg-white/20 text-white text-xs font-bold px-2 py-0.5 rounded">ETF</span>
                        <span className="text-white/80 text-xs font-mono">{divCode}</span>
                        <a
                          href={divLink.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-white text-xs underline underline-offset-2 hover:text-amber-100 ml-1"
                        >
                          {divLink.label} ↗
                        </a>
                      </div>
                      <h2 className="text-white font-bold text-base leading-tight">
                        {divName}
                      </h2>
                      <p className="text-amber-100 text-xs mt-0.5">분배금 지급 이력 · 지급기준일 기준 최신순</p>
                    </div>
                    <button onClick={() => setShowDivModal(false)} className="text-white/70 hover:text-white text-2xl leading-none mt-0.5">×</button>
                  </div>
                </div>
                {/* 요약 카드 */}
                {divHistory.length > 0 && (
                  <div className="px-5 py-4 bg-amber-50 border-b border-amber-100 space-y-3">
                    <div className="grid grid-cols-3 gap-3">
                      <div className="bg-white rounded-xl p-3 border border-amber-200 text-center">
                        <p className="text-xs text-gray-500 mb-0.5">최근 분배율</p>
                        <p className="text-xl font-bold text-amber-600">{latest?.dist_rate.toFixed(2)}%</p>
                        <p className="text-xs text-gray-500">{latest?.ref_date}</p>
                      </div>
                      <div className="bg-white rounded-xl p-3 border border-amber-200 text-center">
                        <p className="text-xs text-gray-500 mb-0.5">월평균 분배율</p>
                        <p className="text-xl font-bold text-orange-600">{avgRate.toFixed(2)}%</p>
                        <p className="text-xs text-gray-500">최근 {avgWindow.length}개월 평균</p>
                      </div>
                      <div className="bg-white rounded-xl p-3 border border-amber-200 text-center">
                        <p className="text-xs text-gray-500 mb-0.5">연환산 수익률</p>
                        <p className="text-xl font-bold text-red-600">{annualRate.toFixed(2)}%</p>
                        <p className="text-xs text-gray-500">월평균 × 12</p>
                      </div>
                    </div>
                    {/* 잔고 기반 분배금 카드 */}
                    {totalQty > 0 && (
                      <div className="bg-white rounded-xl border border-orange-300 overflow-hidden">
                        <div className="flex items-center justify-between px-3 py-2 border-b border-orange-100">
                          <p className="text-xs font-semibold text-orange-700 flex items-center gap-1.5">
                            {isFixed ? `${thisMonth.replace("-", ".")} 분배금` : "내 잔고 기준 이번 달 예상 분배금"}
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                              isFixed ? "bg-orange-600 text-white" : "bg-gray-200 text-gray-600"
                            }`}>
                              {isFixed ? "확정" : "추정"}
                            </span>
                          </p>
                          <span className="text-xs text-gray-500">
                            {isFixed ? "13일 기산 수량 × 주당 분배금" : "현재 잔고 × 당일 종가 × 월평균 분배율"}
                          </span>
                        </div>
                        {/* 컬럼 헤더 */}
                        <div className="grid grid-cols-5 gap-2 px-3 py-1.5 bg-orange-50 border-b border-orange-100 text-xs font-semibold text-gray-500">
                          <div>계좌</div>
                          <div className="text-right">보유 잔고</div>
                          <div className="text-right">
                            {isFixed
                              ? "주당 분배금"
                              : curPriceDate ? `${curPriceDate.replace(/-/g, ".")} 종가 기준` : "종가 기준"}
                          </div>
                          <div className="text-right">{isFixed ? "분배금" : "예상 분배금"}</div>
                          <div className="text-right">과세표준액</div>
                        </div>
                        {/* 합계 행 */}
                        <div className="grid grid-cols-5 gap-2 px-3 py-2.5 bg-orange-50/50 border-b border-orange-200">
                          <div className="text-xs font-bold text-orange-700">합계</div>
                          <div className="text-right text-sm font-bold text-gray-800">{fmt(totalQty)}주</div>
                          <div className="text-right text-sm font-bold text-gray-700">{fmt(totalUnit)}원</div>
                          <div className="text-right text-sm font-bold text-orange-600">{fmt(totalDiv)}원</div>
                          <div className="text-right text-sm font-bold text-gray-700">{fmt(totalTax)}원</div>
                        </div>
                        {/* 계좌별 행 */}
                        {curRows.map(r => (
                          <div key={r.account_no} className="grid grid-cols-5 gap-2 px-3 py-2 border-b border-gray-100 last:border-0 text-xs">
                            <div className="text-gray-600 truncate">{r.account_nm ?? r.account_no}</div>
                            <div className="text-right text-gray-800">{fmt(r.qty)}주</div>
                            <div className="text-right text-gray-600">{fmt(r.unit)}원</div>
                            <div className="text-right text-orange-500">{fmt(r.div)}원</div>
                            <div className="text-right text-gray-600">{fmt(r.tax)}원</div>
                          </div>
                        ))}
                        {/* 계산 기준 */}
                        <div className="px-3 py-1.5 bg-gray-50 border-t border-gray-100 text-xs text-gray-400">
                          {isFixed
                            ? `지급기준일 ${fixedDiv!.ref_date} · 실지급일 ${fixedDiv!.pay_date || "미정"} · 분배율 ${fixedDiv!.dist_rate.toFixed(2)}% · 주당 과세표준 ${fmt(fixedDiv!.tax_base_amt)}원`
                            : `월평균 분배율 ${avgRate.toFixed(2)}% · 주당 과세표준 ${fmt(perShareTax)}원`}
                        </div>
                      </div>
                    )}
                  </div>
                )}
                {/* 분배금 추가 */}
                <div className="px-5 py-2 border-b border-gray-200 bg-white">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-gray-600">분배금 지급 이력</span>
                    <div className="flex items-center gap-2">
                      {/* 이 기능 이전에 등록한 분배금에도 계좌 입금 행을 만든다 (여러 번 눌러도 중복 없음) */}
                      <button
                        onClick={handleBackfillDeposits}
                        disabled={backfilling}
                        className="text-xs px-3 py-1 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 disabled:opacity-50 whitespace-nowrap"
                      >
                        {backfilling ? "생성 중..." : "계좌 입금 내역 재생성"}
                      </button>
                      <button
                        onClick={() => {
                          // 추가 폼이 열려 있으면 닫고, 닫혀 있거나 수정 중이면 빈 추가 폼으로 연다
                          if (showDivForm && !divEditRow) { closeDividendForm(); return }
                          closeDividendForm()
                          setShowDivForm(true)
                        }}
                        className="text-xs px-3 py-1 border border-amber-400 text-amber-700 bg-amber-50 rounded-lg hover:bg-amber-100 font-medium"
                      >
                        {showDivForm && !divEditRow ? "닫기" : "+ 분배금 추가"}
                      </button>
                    </div>
                  </div>

                  {showDivForm && (
                    <DividendForm
                      key={divEditRow?.ref_date ?? "new"}
                      stockCode={divCode}
                      editRow={divEditRow}
                      onSaved={handleDividendSaved}
                      onCancel={closeDividendForm}
                    />
                  )}
                </div>

                {/* 테이블 */}
                <div className="overflow-y-auto flex-1">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-max text-sm">
                      <thead className="bg-gray-50 sticky top-0 border-b border-gray-200">
                        <tr>
                          <th className="pl-4 pr-1 py-2.5 text-xs font-semibold text-gray-600 text-left whitespace-nowrap">수정</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-gray-600 text-left whitespace-nowrap">지급기준일</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-gray-600 text-left whitespace-nowrap">실지급일</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-gray-600 text-right whitespace-nowrap">기준일 종가</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-amber-700 text-right whitespace-nowrap">분배율</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-gray-600 text-right whitespace-nowrap">분배금액</th>
                          <th className="px-4 py-2.5 text-xs font-semibold text-gray-600 text-right whitespace-nowrap">과세표준액</th>
                          {acctList.map(a => (
                            <th key={a.no} className="px-3 py-2.5 text-xs font-semibold text-orange-700 text-right whitespace-nowrap border-l border-orange-100">
                              {a.nm}
                            </th>
                          ))}
                          {acctList.length > 0 && (
                            <>
                              <th className="px-3 py-2.5 text-xs font-semibold text-gray-600 text-right whitespace-nowrap border-l border-orange-300 bg-orange-50/50">
                                보유 잔고
                              </th>
                              <th className="px-3 py-2.5 text-xs font-semibold text-orange-900 text-right whitespace-nowrap bg-orange-50/50">
                                합계
                              </th>
                            </>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {divHistory.map((r, i) => (
                          <tr key={r.ref_date} className={`hover:bg-amber-50 transition-colors ${r.ref_date === divEditRow?.ref_date ? "bg-amber-100" : i === 0 ? "bg-amber-50/50" : ""}`}>
                            <td className="pl-4 pr-1 py-2 whitespace-nowrap">
                              <button
                                onClick={() => startEditDividend(r)}
                                className="text-xs px-2 py-0.5 border border-gray-300 text-gray-600 bg-white rounded hover:bg-gray-50"
                              >수정</button>
                            </td>
                            <td className="px-4 py-2 text-gray-800 font-medium whitespace-nowrap">{r.ref_date}</td>
                            <td className="px-4 py-2 text-gray-500 whitespace-nowrap">{r.pay_date}</td>
                            <td className="px-4 py-2 text-right text-gray-700 whitespace-nowrap">
                              {r.close_price == null ? (
                                <span className="text-gray-300">-</span>
                              ) : (
                                <>
                                  {fmt(r.close_price)}원
                                  {r.close_date && r.close_date !== r.ref_date && (
                                    <span className="block text-[10px] text-gray-400">{r.close_date}</span>
                                  )}
                                </>
                              )}
                            </td>
                            <td className="px-4 py-2 text-right font-bold text-amber-700 whitespace-nowrap">{r.dist_rate.toFixed(2)}%</td>
                            <td className="px-4 py-2 text-right font-semibold text-gray-900 whitespace-nowrap">{r.dist_amt.toLocaleString()}원</td>
                            <td className="px-4 py-2 text-right text-gray-700 text-xs whitespace-nowrap">{r.tax_base_amt.toLocaleString()}원</td>
                            {acctList.map(a => {
                              const d = acctDivIdx.get(`${r.ref_date}|${a.no}`)
                              return (
                                <td key={a.no} className="px-3 py-2 text-right text-xs whitespace-nowrap border-l border-orange-100">
                                  {d ? (
                                    <>
                                      <div className="text-gray-400 text-[11px]">{fmt(d.qty_13th)}주</div>
                                      <div className="text-orange-600 font-semibold">{fmt(d.dist_total)}원</div>
                                    </>
                                  ) : <span className="text-gray-300">-</span>}
                                </td>
                              )
                            })}
                            {acctList.length > 0 && (() => {
                              const rowQty = acctList.reduce((sum, a) => {
                                const d = acctDivIdx.get(`${r.ref_date}|${a.no}`)
                                return sum + (d?.qty_13th ?? 0)
                              }, 0)
                              const rowTotal = acctList.reduce((sum, a) => {
                                const d = acctDivIdx.get(`${r.ref_date}|${a.no}`)
                                return sum + (d?.dist_total ?? 0)
                              }, 0)
                              return (
                                <>
                                  <td className="px-3 py-2 text-right text-xs whitespace-nowrap border-l border-orange-300 bg-orange-50/30 font-semibold text-gray-700">
                                    {rowQty > 0 ? `${fmt(rowQty)}주` : <span className="text-gray-300">-</span>}
                                  </td>
                                  <td className="px-3 py-2 text-right text-xs whitespace-nowrap bg-orange-50/30 font-bold text-orange-700">
                                    {rowTotal > 0 ? `${fmt(rowTotal)}원` : <span className="text-gray-300">-</span>}
                                  </td>
                                </>
                              )
                            })()}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
                {/* 푸터 */}
                <div className="px-5 py-3 bg-gray-50 border-t border-gray-200 flex items-center justify-between">
                  <p className="text-xs text-gray-500">※ 분배금은 운용 성과에 따라 변동될 수 있습니다.</p>
                  <button onClick={() => setShowDivModal(false)} className="text-xs px-4 py-1.5 bg-amber-500 hover:bg-amber-600 text-white font-medium rounded-lg transition-colors">닫기</button>
                </div>
              </div>
            </div>
          )
        })()}

        {/* ── 매입/매도 모달 (입력 폼 + 기존 거래 내역 조회·수정) ── */}
        {showModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-[883px] max-h-[90vh] flex flex-col">
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                <h2 className="text-base font-semibold text-gray-900">
                  {editTxId != null ? "매입/매도 내역 수정" : "매입/매도 내역 추가"}
                </h2>
                <div className="flex items-center gap-3">
                  {editTxId != null && (
                    <button
                      onClick={resetForm}
                      className="text-xs px-3 py-1.5 border border-gray-300 text-gray-600 rounded-lg hover:bg-gray-50 whitespace-nowrap"
                    >
                      새로 추가
                    </button>
                  )}
                  <button onClick={() => setShowModal(false)} className="text-gray-500 hover:text-gray-700 text-xl leading-none">×</button>
                </div>
              </div>
              <div className="overflow-y-auto">
              <form onSubmit={handleSubmit} className="px-6 py-5 space-y-4">

                {/* 일자 / 자금 구분 / 계좌 */}
                <div className="grid grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">일자</label>
                    <input
                      type="date"
                      value={form.s_date}
                      onChange={(e) => setForm((f) => ({ ...f, s_date: e.target.value }))}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  {/* 자금 구분 — 매도 행에는 의미가 없어 자리만 지키고 안내를 띄운다 (칸이 사라지면 옆 칸이 밀린다) */}
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">자금 구분</label>
                    {Number(form.qty) < 0 ? (
                      <p className="h-[38px] flex items-center text-xs text-gray-400">매도 — 해당 없음</p>
                    ) : (
                      <div className="h-[38px] flex items-center gap-4">
                        {([
                          { v: "1", label: "현금" },
                          { v: "2", label: "분배금" },
                        ] as const).map(({ v, label }) => (
                          <label key={v} className="flex items-center gap-1.5 text-sm text-gray-700 cursor-pointer">
                            <input
                              type="radio"
                              name="fund_type"
                              checked={form.fund_type === v}
                              onChange={() => setForm((f) => ({ ...f, fund_type: v }))}
                              className="accent-blue-600"
                            />
                            {label}
                          </label>
                        ))}
                      </div>
                    )}
                  </div>
                  {accounts.length > 0 && (
                    <div className="col-span-2">
                      <label className="block text-xs font-medium text-gray-700 mb-1.5">계좌</label>
                      <select
                        value={form.account_no}
                        onChange={(e) => setForm((f) => ({ ...f, account_no: e.target.value }))}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        {accounts.map((acc) => (
                          <option key={acc.account_no} value={acc.account_no}>
                            {acc.account_no} ({acc.account_nm})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                </div>

                {/* 종목 / 단가 / 수량 */}
                <div className="grid grid-cols-4 gap-3">
                  <div className="col-span-2">
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">종목</label>

                  {/* 선택된 종목 칩 */}
                  {form.stock_code ? (
                    <div className="flex items-center gap-2 px-3 py-2 border border-blue-300 bg-blue-50 rounded-lg">
                      <span className="font-mono text-xs text-blue-700 font-semibold">{form.stock_code}</span>
                      <span className="text-sm text-gray-800 flex-1">{form.stock_name}</span>
                      <button
                        type="button"
                        onClick={clearStock}
                        className="text-gray-500 hover:text-red-500 text-lg leading-none"
                      >×</button>
                    </div>
                  ) : (
                    <div className="relative">
                      <input
                        type="text"
                        value={stockSearch}
                        onChange={(e) => handleStockSearch(e.target.value)}
                        onFocus={async () => {
                          if (blurTimer.current) clearTimeout(blurTimer.current)
                          if (stockResults.length === 0) {
                            const data = await searchStockList("")
                            setStockResults(data)
                          }
                          setShowStockDrop(true)
                        }}
                        onBlur={() => { blurTimer.current = setTimeout(() => setShowStockDrop(false), 150) }}
                        placeholder="종목명 또는 코드 검색..."
                        className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                      />
                      {showStockDrop && stockResults.length > 0 && (
                        <div className="absolute top-full mt-1 z-20 bg-white border border-gray-200 rounded-lg shadow-lg max-h-52 overflow-y-auto w-full">
                          {stockResults.map((item) => (
                            <button
                              key={item.code}
                              type="button"
                              onMouseDown={() => selectStock(item)}
                              className="w-full flex items-center gap-3 px-3 py-2 text-left hover:bg-gray-50 transition-colors"
                            >
                              <span className="font-mono text-xs text-blue-600 font-semibold w-16 shrink-0">{item.code}</span>
                              <span className="text-sm text-gray-900 flex-1 truncate">{item.name}</span>
                              <span className="text-xs text-gray-500 shrink-0">{item.market}</span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">단가 (원)</label>
                    <input
                      type="number"
                      min={1}
                      placeholder="0"
                      value={form.s_amt}
                      onChange={(e) => setForm((f) => ({ ...f, s_amt: e.target.value }))}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">수량 (주, 매도 시 음수)</label>
                    <input
                      type="number"
                      placeholder="10 또는 -10"
                      value={form.qty}
                      onChange={(e) => setForm((f) => ({ ...f, qty: e.target.value }))}
                      className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                    />
                  </div>
                </div>

                {/* 금액 미리보기 */}
                {form.qty && form.s_amt && (
                  <p className="text-xs text-gray-500">
                    총 금액: <span className="font-semibold text-gray-800">{won(Number(form.qty) * Number(form.s_amt))}</span>
                  </p>
                )}

                {formError && <p className="text-xs text-red-500">{formError}</p>}

                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowModal(false)}
                    className="flex-1 py-2.5 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-medium"
                  >
                    닫기
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="flex-1 py-2.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium disabled:opacity-50"
                  >
                    {submitting ? "저장 중..." : editTxId != null ? "수정" : "저장"}
                  </button>
                </div>
              </form>

              {/* ── 기존 거래 내역 조회·수정 ── */}
              <div className="px-6 pb-6">
                <div className="border-t border-gray-100 pt-4">
                  <h3 className="text-sm font-semibold text-gray-800 mb-2">
                    기존 거래 내역
                    <span className="ml-2 text-xs font-normal text-gray-400">
                      {form.account_no ? `${form.account_no} · ` : ""}{modalTransactions.length}건 · 행의 [수정]을 누르면 위 폼에 채워집니다
                    </span>
                  </h3>
                  {modalTransactions.length === 0 ? (
                    <p className="text-center text-gray-500 py-6 text-sm">
                      {form.account_no ? "이 계좌의 거래 내역이 없습니다." : "거래 내역이 없습니다."}
                    </p>
                  ) : (
                    <div className="border border-gray-200 rounded-lg overflow-hidden">
                      <div className="max-h-72 overflow-y-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-gray-50 sticky top-0 z-10">
                            <tr>
                              {["일자", "계좌", "종목", "구분", "자금", "수량", "단가", "금액", ""].map((h, i) => (
                                <th
                                  key={i}
                                  className={`px-2 py-2 text-xs font-semibold text-gray-700 whitespace-nowrap border-b border-gray-200 ${
                                    i < 3 ? "text-left" : i === 8 ? "text-center" : "text-right"
                                  }`}
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-100">
                            {modalTransactions.map((tx) => {
                              const account_nm = accounts.find(a => a.account_no === tx.account_no)?.account_nm
                              return (
                              <tr
                                key={tx.id}
                                className={editTxId === tx.id ? "bg-blue-50" : "hover:bg-gray-50"}
                              >
                                <td className="px-2 py-1.5 text-gray-700 whitespace-nowrap">{fmtDate(tx.s_date)}</td>
                                <td className="px-2 py-1.5 text-gray-500 whitespace-nowrap">
                                  <span className="font-mono">{tx.account_no}</span>
                                  {account_nm && (
                                    <span className="block text-[11px] text-gray-400">{account_nm}</span>
                                  )}
                                </td>
                                <td className="px-2 py-1.5 text-gray-900 whitespace-nowrap">
                                  {holdings.find(h => h.stock_code === tx.stock_code)?.stock_name ?? tx.stock_code}
                                </td>
                                <td className={`px-2 py-1.5 text-right font-medium ${tx.qty > 0 ? "text-red-600" : "text-blue-600"}`}>
                                  {tx.qty > 0 ? "매입" : "매도"}
                                </td>
                                <td className="px-2 py-1.5 text-right text-gray-600">
                                  {tx.qty > 0 ? (tx.fund_type === 2 ? "분배금" : "현금") : "-"}
                                </td>
                                <td className="px-2 py-1.5 text-right text-gray-900">{fmt(tx.qty)}주</td>
                                <td className="px-2 py-1.5 text-right text-gray-700">{fmt(tx.s_amt)}원</td>
                                <td className="px-2 py-1.5 text-right text-gray-700">{won(tx.qty * tx.s_amt)}</td>
                                <td className="px-2 py-1.5 text-center whitespace-nowrap">
                                  <button
                                    type="button"
                                    onClick={() => startEditTx(tx)}
                                    className="text-xs text-blue-600 hover:text-blue-800 px-1.5 py-1"
                                  >
                                    수정
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDelete(tx.id)}
                                    className="text-xs text-gray-500 hover:text-red-500 px-1.5 py-1"
                                  >
                                    삭제
                                  </button>
                                </td>
                              </tr>
                              )
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                  <p className="text-[11px] text-gray-400 mt-2">
                    거래를 수정·삭제해도 저장 때 자동 생성된 계좌 입출금 행은 따라 바뀌지 않습니다. 「계좌 내역」 탭에서 따로 맞추세요.
                  </p>
                </div>
              </div>
              </div>
            </div>
          </div>
        )}

        {/* ── 입출금 내역 추가 모달 ── */}
        {showAcModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
            <div className="bg-white rounded-2xl shadow-xl w-full max-w-md">
              <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
                <h2 className="text-base font-semibold text-gray-900">입출금 내역 추가</h2>
                <button onClick={() => setShowAcModal(false)} className="text-gray-500 hover:text-gray-700 text-xl leading-none">×</button>
              </div>
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  setAcFormError("")
                  const amt = Number(acForm.amt)
                  if (!acForm.account_no)    { setAcFormError("계좌를 선택하세요."); return }
                  if (!acForm.trade_date)    { setAcFormError("거래일을 선택하세요."); return }
                  if (!amt || amt <= 0)      { setAcFormError("금액을 올바르게 입력하세요."); return }
                  setAcSubmitting(true)
                  try {
                    await addAccountInfo({
                      account_no: acForm.account_no,
                      trade_date: acForm.trade_date.replace(/-/g, ""),
                      in_out:     acForm.in_out,
                      amt,
                      memo:       acForm.memo,
                    })
                    setShowAcModal(false)
                    setAccountInfo([])  // 재조회 트리거
                    if (activeTab === "account") {
                      setAcInfoLoading(true)
                      const data = await getAccountInfo()
                      setAccountInfo(data)
                      setAcInfoLoading(false)
                    }
                  } catch (err) {
                    setAcFormError(err instanceof Error ? err.message : "저장 실패")
                  } finally {
                    setAcSubmitting(false)
                  }
                }}
                className="px-6 py-5 space-y-4"
              >
                {/* 계좌 */}
                {accounts.length > 0 && (
                  <div>
                    <label className="block text-xs font-medium text-gray-700 mb-1.5">계좌</label>
                    <select
                      value={acForm.account_no}
                      onChange={(e) => setAcForm((f) => ({ ...f, account_no: e.target.value }))}
                      className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-500"
                    >
                      {accounts.map((acc) => (
                        <option key={acc.account_no} value={acc.account_no}>
                          {acc.account_no} ({acc.account_nm})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                {/* 거래일 */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">거래일</label>
                  <input
                    type="date"
                    value={acForm.trade_date}
                    onChange={(e) => setAcForm((f) => ({ ...f, trade_date: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
                {/* 구분 */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">구분</label>
                  <div className="flex gap-2">
                    {(["I", "O"] as const).map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setAcForm((f) => ({ ...f, in_out: v }))}
                        className={`flex-1 py-2 text-sm font-medium rounded-lg border transition-colors ${
                          acForm.in_out === v
                            ? v === "I" ? "bg-red-500 text-white border-red-500" : "bg-blue-600 text-white border-blue-600"
                            : "border-gray-300 text-gray-700 hover:bg-gray-50"
                        }`}
                      >
                        {v === "I" ? "입금" : "출금"}
                      </button>
                    ))}
                  </div>
                </div>
                {/* 금액 */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">금액 (원)</label>
                  <input
                    type="number"
                    min={1}
                    placeholder="0"
                    value={acForm.amt}
                    onChange={(e) => setAcForm((f) => ({ ...f, amt: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
                {/* 비고 */}
                <div>
                  <label className="block text-xs font-medium text-gray-700 mb-1.5">비고</label>
                  <input
                    type="text"
                    placeholder="메모 (선택)"
                    value={acForm.memo}
                    onChange={(e) => setAcForm((f) => ({ ...f, memo: e.target.value }))}
                    className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-green-500"
                  />
                </div>
                {acFormError && <p className="text-xs text-red-500">{acFormError}</p>}
                <div className="flex gap-2 pt-1">
                  <button type="button" onClick={() => setShowAcModal(false)} className="flex-1 py-2.5 text-sm border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 font-medium">취소</button>
                  <button type="submit" disabled={acSubmitting} className="flex-1 py-2.5 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 font-medium disabled:opacity-50">
                    {acSubmitting ? "저장 중..." : "저장"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppLayout>
  )
}
