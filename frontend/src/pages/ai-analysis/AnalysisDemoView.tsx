import { Link } from 'react-router';
import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Eye,
  Minus,
  Search,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  DetailDrawer,
  EmptyState,
  MetricCard,
  MobileRecordLabel,
  Panel,
  SectionHeading,
  StatusBadge,
} from '@/components/common';
import { Button } from '@/components/ui/button';
import { useDashboardData } from '@/hooks/use-dashboard-data';
import { useAnalysisDetailNavigation } from '@/hooks/use-analysis-detail-navigation';
import { linkedOrderPath } from '@/hooks/use-linked-order-navigation';
import { dateTime, krw, quantity, ratio, percent } from '@/lib/format';
import { decimalText, moneyText } from '@/lib/overview-format';
import type { AnalysisRun, ApprovalStatus, DashboardData, TradeAction } from '@/types/dashboard';
import '@/styles/recommendation-list.css';
import { selectAnalyses, type AnalysisFilters } from './analysis-selectors';
import { analysisStatusLabel } from './status-labels';
import './analysis.css';

const PAGE_SIZE = 8;
const initialFilters: AnalysisFilters = {
  search: '',
  action: 'ALL',
  approval: 'ALL',
  days: null,
  sort: 'newest',
};
const initialList = { filters: initialFilters, page: 1 };

function AnalysisDetail({ analysis, data }: { analysis: AnalysisRun; data: DashboardData }) {
  const recommendation = analysis.recommendation;
  const candidate = analysis.candidates.find((item) => item.market === recommendation.market);
  const order = data.portfolio.orders.find((item) => item.id === recommendation.orderId);

  return (
    <div className="stack">
      <div className="drawer-section">
        <div className="section-inline">
          <h3>AI 판단 사유</h3>
          <span className="chip">
            <Sparkles size={13} aria-hidden="true" /> 모델 신뢰도 {ratio(recommendation.confidence)}
          </span>
        </div>
        <p className="reason-text">{recommendation.reason}</p>
        <p className="text-muted small">
          모델 신뢰도는 모델이 보고한 수치이며 검증된 성공 확률이 아닙니다. 정확한 주문 금액·수량은
          애플리케이션이 별도로 계산합니다.
        </p>
      </div>
      <div className="drawer-section">
        <h3>추천 → 승인 → 체결</h3>
        <div className="execution-steps">
          <div>
            <span className="stat-label">01 추천 상태</span>
            <StatusBadge
              status={recommendation.status}
              label={analysisStatusLabel('recommendation', recommendation.status)}
            />
          </div>
          <div>
            <span className="stat-label">02 Telegram 승인</span>
            <StatusBadge
              status={recommendation.approvalStatus}
              label={analysisStatusLabel('approval', recommendation.approvalStatus)}
            />
          </div>
          <div>
            <span className="stat-label">03 주문 처리</span>
            <StatusBadge
              status={recommendation.executionStatus}
              label={analysisStatusLabel('order', recommendation.executionStatus)}
            />
          </div>
        </div>
        {recommendation.action === 'HOLD' && (
          <p className="text-muted">
            HOLD는 정상적인 관망 판단입니다. 승인 요청이나 주문을 생성하지 않습니다.
          </p>
        )}
        {order ? (
          <div className="detail-grid">
            <div>
              <span className="stat-label">주문 ID</span>
              <strong className="stat-value mono">{order.id}</strong>{' '}
              <Link
                className="text-button"
                to={linkedOrderPath(order.id)}
                state={{ orderDetailFromAnalysis: true }}
              >
                주문 상세 보기
              </Link>
            </div>
            <div>
              <span className="stat-label">체결 수량</span>
              <strong className="stat-value">{decimalText(order.executedQuantity)}</strong>
            </div>
            <div>
              <span className="stat-label">평균 체결가</span>
              <strong className="stat-value">{moneyText(order.averagePriceKrw)}</strong>
            </div>
            <div>
              <span className="stat-label">체결 금액 · 수수료 별도</span>
              <strong className="stat-value">{moneyText(order.executedFundsKrw)}</strong>
            </div>
          </div>
        ) : (
          <p className="text-muted small">
            연결된 주문 체결 내역이 없습니다. 추천값을 체결값으로 표시하지 않습니다.
          </p>
        )}
      </div>
      <div className="notice">
        <ShieldCheck size={17} aria-hidden="true" />
        <span>BUY/SELL 추천과 Telegram 승인, 주문 체결은 서로 다른 단계입니다.</span>
      </div>
      <div className="detail-grid">
        <div>
          <span className="stat-label">분석 ID</span>
          <strong className="stat-value mono">{analysis.id}</strong>
        </div>
        <div>
          <span className="stat-label">분석 시각 · KST</span>
          <strong className="stat-value">{dateTime(analysis.startedAt)}</strong>
        </div>
        <div>
          <span className="stat-label">AI 모델</span>
          <strong className="stat-value">{recommendation.model}</strong>
        </div>
        <div>
          <span className="stat-label">Market Universe</span>
          <strong className="stat-value">
            {analysis.universeMode} · {analysis.candidates.length}개 후보
          </strong>
        </div>
        <div>
          <span className="stat-label">선택 마켓 · 행동</span>
          <strong className="stat-value">
            {recommendation.market} <StatusBadge status={recommendation.action} />
          </strong>
        </div>
        <div>
          <span className="stat-label">거래 비율</span>
          <strong className="stat-value">{ratio(recommendation.tradeRatio)}</strong>
        </div>
      </div>
      <div className="drawer-section">
        <h3>Pipeline identity</h3>
        <p className="mono text-muted break-all">{analysis.pipelineRunId}</p>
      </div>
      {candidate ? (
        <details className="analysis-evidence">
          <summary>다중 시간봉 분석</summary>
          <div className="drawer-section">
            <p className="text-muted small">
              {candidate.market} · 현재가 {krw(candidate.currentPriceKrw)}
            </p>
            <div className="table-scroll record-table-scroll">
              <table
                className="data-table compact-table record-table demo-timeframe-table"
                role="table"
              >
                <caption className="sr-only">선택 마켓의 시간봉별 지표와 데이터 품질</caption>
                <thead>
                  <tr>
                    <th>시간봉</th>
                    <th>추세 / 품질</th>
                    <th className="numeric">SMA 5 / 20</th>
                    <th className="numeric">EMA 5 / 20</th>
                    <th className="numeric">RSI 14</th>
                    <th className="numeric">MACD</th>
                    <th className="numeric">ATR 14</th>
                    <th className="numeric">변동성</th>
                    <th className="numeric">거래량 비율</th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {candidate.timeframes.map((timeframe) => (
                    <tr key={timeframe.timeframe} role="row">
                      <td className="mono record-primary" role="cell">
                        <MobileRecordLabel>시간봉</MobileRecordLabel>
                        {timeframe.timeframe}
                      </td>
                      <td className="record-priority" role="cell">
                        <MobileRecordLabel>추세</MobileRecordLabel>
                        <StatusBadge status={timeframe.trend} />
                        <div className="table-subtext">
                          <MobileRecordLabel>데이터 품질</MobileRecordLabel>
                          {timeframe.quality}
                        </div>
                      </td>
                      <td className="numeric" role="cell">
                        <MobileRecordLabel>SMA 5 / 20</MobileRecordLabel>
                        {krw(timeframe.sma5)}
                        <div className="table-subtext">{krw(timeframe.sma20)}</div>
                      </td>
                      <td className="numeric" role="cell">
                        <MobileRecordLabel>EMA 5 / 20</MobileRecordLabel>
                        {krw(timeframe.ema5)}
                        <div className="table-subtext">{krw(timeframe.ema20)}</div>
                      </td>
                      <td className="numeric" role="cell">
                        <MobileRecordLabel>RSI 14</MobileRecordLabel>
                        {quantity(timeframe.rsi14)}
                      </td>
                      <td className="numeric" role="cell">
                        <MobileRecordLabel>MACD</MobileRecordLabel>
                        {quantity(timeframe.macd)}
                      </td>
                      <td className="numeric" role="cell">
                        <MobileRecordLabel>ATR 14</MobileRecordLabel>
                        {krw(timeframe.atr14)}
                      </td>
                      <td className="numeric" role="cell">
                        <MobileRecordLabel>변동성</MobileRecordLabel>
                        {percent(timeframe.volatilityPercent)}
                      </td>
                      <td className="numeric" role="cell">
                        <MobileRecordLabel>거래량 비율</MobileRecordLabel>
                        {timeframe.volumeRatio === null
                          ? '—'
                          : `${quantity(timeframe.volumeRatio)}×`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-muted small">
              24시간 KRW 거래대금 {krw(candidate.quoteTradeValue24hKrw)} · 없는 원본 지표는 —로
              표시합니다.
            </p>
          </div>
        </details>
      ) : (
        <EmptyState
          title="시장 지표가 없습니다"
          description="해당 분석에 저장된 마켓 지표가 없어 추정하지 않습니다."
        />
      )}
      <details className="analysis-evidence">
        <summary>당시 후보 보기</summary>
        <div className="table-scroll record-table-scroll">
          <table className="data-table compact-table record-table" role="table">
            <caption className="sr-only">이번 분석의 후보</caption>
            <thead>
              <tr>
                <th>마켓</th>
                <th>선정 출처</th>
                <th className="numeric">Rank / Score</th>
                <th>BUY 가능</th>
                <th>SELL 가능</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {analysis.candidates.map((item) => (
                <tr key={item.id} role="row">
                  <td className="mono record-primary" role="cell">
                    <MobileRecordLabel>마켓</MobileRecordLabel>
                    {item.market}
                  </td>
                  <td role="cell">
                    <MobileRecordLabel>선정 출처</MobileRecordLabel>
                    <StatusBadge status={item.selectionSource} />
                  </td>
                  <td className="numeric record-primary" role="cell">
                    <MobileRecordLabel>순위 / 점수</MobileRecordLabel>
                    {item.rank ?? '—'} / {quantity(item.score)}
                  </td>
                  <td className="record-priority" role="cell">
                    <MobileRecordLabel>매수</MobileRecordLabel>
                    {item.buyEligible ? '가능' : '불가'}
                  </td>
                  <td className="record-priority" role="cell">
                    <MobileRecordLabel>매도</MobileRecordLabel>
                    {item.sellEligible ? '가능' : '불가'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

export default function AnalysisDemoView() {
  const { data } = useDashboardData();
  const {
    id: selectedId,
    openDetail,
    closeDetail,
    list = initialList,
    updateList,
  } = useAnalysisDetailNavigation<typeof initialList>('analysis');
  const { filters, page } = list;
  if (!data) return null;

  const filtered = selectAnalyses(data.analyses, filters, data.asOf);
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pages);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const selected = data.analyses.find((analysis) => analysis.id === selectedId);
  const counts = (action: TradeAction) =>
    data.analyses.filter((analysis) => analysis.recommendation.action === action).length;

  function updateFilters(next: Partial<AnalysisFilters>) {
    updateList((current = initialList) => ({ filters: { ...current.filters, ...next }, page: 1 }));
  }

  return (
    <div className="page-stack">
      <SectionHeading
        eyebrow="AI DECISION INTELLIGENCE"
        title="판단의 근거를, 한눈에"
        description="시장 분석부터 추천·승인·체결까지. 각 단계의 기록을 분리해 확인하세요."
        action={
          <span className="chip">
            <Sparkles size={14} aria-hidden="true" /> OpenAI · Structured Output
          </span>
        }
      />
      <div className="grid-metrics">
        <MetricCard label="전체 분석 기록" value={`${data.analyses.length}회`} />
        <MetricCard
          label="BUY · 매수 판단"
          value={`${counts('BUY')}회`}
          detail="추천 이후 Telegram 승인 필요"
        />
        <MetricCard
          label="SELL · 매도 판단"
          value={`${counts('SELL')}회`}
          detail="보유 자산 내 매도 검토"
        />
        <MetricCard
          label="HOLD · 관망 판단"
          value={`${counts('HOLD')}회`}
          detail="승인 요청 없이 정상 종료"
        />
      </div>
      <Panel
        className="recommendation-list"
        title="AI 분석 기록"
        description="모델 신뢰도는 모델의 보고값입니다."
        action={<span className="chip">UPBIT · KRW</span>}
      >
        <div className="toolbar">
          <label className="search-field">
            <Search size={16} aria-hidden="true" />
            <input
              className="field"
              aria-label="마켓 검색"
              placeholder="마켓 검색, 예: BTC"
              value={filters.search}
              onChange={(event) => updateFilters({ search: event.target.value })}
            />
          </label>
          <label className="filter-label">
            <span className="sr-only">판단 필터</span>
            <select
              className="field"
              aria-label="판단 필터"
              value={filters.action}
              onChange={(event) =>
                updateFilters({ action: event.target.value as AnalysisFilters['action'] })
              }
            >
              <option value="ALL">모든 판단</option>
              <option value="BUY">BUY · 매수</option>
              <option value="SELL">SELL · 매도</option>
              <option value="HOLD">HOLD · 관망</option>
            </select>
          </label>
          <label className="filter-label">
            <span className="sr-only">승인 상태 필터</span>
            <select
              className="field"
              aria-label="승인 상태 필터"
              value={filters.approval}
              onChange={(event) =>
                updateFilters({ approval: event.target.value as ApprovalStatus | 'ALL' })
              }
            >
              <option value="ALL">모든 승인 상태</option>
              <option value="PENDING">승인 대기</option>
              <option value="APPROVED">승인 완료</option>
              <option value="REJECTED">거절</option>
              <option value="EXPIRED">만료</option>
              <option value="NOT_REQUIRED">승인 불필요</option>
            </select>
          </label>
          <select
            className="field"
            aria-label="분석 기간"
            value={filters.days ?? 'ALL'}
            onChange={(event) =>
              updateFilters({
                days: event.target.value === 'ALL' ? null : Number(event.target.value),
              })
            }
          >
            <option value="ALL">전체 기간</option>
            <option value="7">최근 7일</option>
            <option value="30">최근 30일</option>
            <option value="90">최근 90일</option>
          </select>
          <select
            className="field"
            aria-label="분석 정렬"
            value={filters.sort}
            onChange={(event) =>
              updateFilters({ sort: event.target.value as AnalysisFilters['sort'] })
            }
          >
            <option value="newest">최신순</option>
            <option value="oldest">오래된순</option>
          </select>
        </div>
        {visible.length ? (
          <div className="table-scroll recommendation-list-scroll">
            <table className="data-table analysis-table recommendation-list-table" role="table">
              <caption className="sr-only">
                AI 추천과 별도로 관리되는 승인 및 주문 처리 상태
              </caption>
              <thead>
                <tr>
                  <th>분석 시각 · KST</th>
                  <th>선택 마켓</th>
                  <th>판단</th>
                  <th className="numeric">모델 신뢰도</th>
                  <th className="numeric">거래 비율</th>
                  <th>Telegram 승인</th>
                  <th>주문 상태</th>
                  <th>
                    <span className="sr-only">상세보기</span>
                  </th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {visible.map((analysis) => {
                  const recommendation = analysis.recommendation;
                  const symbol = recommendation.market.replace('KRW-', '');
                  const ActionIcon =
                    recommendation.action === 'BUY'
                      ? ArrowUpRight
                      : recommendation.action === 'SELL'
                        ? ArrowDownLeft
                        : Minus;
                  return (
                    <tr key={analysis.id} role="row">
                      <td role="cell" className="recommendation-list-time">
                        <span className="recommendation-list-label" aria-hidden="true">
                          분석 시각 · KST
                        </span>
                        <span>{dateTime(analysis.startedAt)}</span>
                        <div className="table-subtext mono">{analysis.id}</div>
                      </td>
                      <td role="cell" className="recommendation-list-primary">
                        <div className="asset-cell">
                          <span
                            className={`asset-symbol asset-${symbol.toLowerCase()}`}
                            aria-hidden="true"
                          >
                            {symbol.slice(0, 1)}
                          </span>
                          <div>
                            <button
                              type="button"
                              className="text-button"
                              aria-label={`${recommendation.market} · ${analysis.id} 보기`}
                              onClick={() => openDetail(analysis.id)}
                            >
                              {symbol}
                            </button>
                            <span className="table-subtext">{recommendation.market}</span>
                          </div>
                        </div>
                      </td>
                      <td role="cell" className="recommendation-list-primary">
                        <span className="recommendation-list-label" aria-hidden="true">
                          판단
                        </span>
                        <span
                          className={`action-label action-${recommendation.action.toLowerCase()}`}
                        >
                          <ActionIcon size={14} aria-hidden="true" />
                          {recommendation.action}
                        </span>
                      </td>
                      <td role="cell" className="numeric">
                        <span className="recommendation-list-label" aria-hidden="true">
                          모델 신뢰도
                        </span>
                        <span>{ratio(recommendation.confidence)}</span>
                        <div className="confidence-track" aria-hidden="true">
                          <span style={{ width: `${(recommendation.confidence ?? 0) * 100}%` }} />
                        </div>
                      </td>
                      <td role="cell" className="numeric">
                        <span className="recommendation-list-label" aria-hidden="true">
                          거래 비율
                        </span>
                        {ratio(recommendation.tradeRatio)}
                      </td>
                      <td role="cell" className="recommendation-list-result">
                        <span className="recommendation-list-label" aria-hidden="true">
                          Telegram 승인
                        </span>
                        <StatusBadge
                          status={recommendation.approvalStatus}
                          label={analysisStatusLabel('approval', recommendation.approvalStatus)}
                        />
                      </td>
                      <td role="cell" className="recommendation-list-result">
                        <span className="recommendation-list-label" aria-hidden="true">
                          주문 상태
                        </span>
                        <StatusBadge
                          status={recommendation.executionStatus}
                          label={analysisStatusLabel('order', recommendation.executionStatus)}
                        />
                      </td>
                      <td
                        role="cell"
                        className="recommendation-list-result recommendation-list-detail"
                      >
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`${analysis.id} 분석 상세`}
                          onClick={() => openDetail(analysis.id)}
                        >
                          <Eye size={16} aria-hidden="true" />
                          <span className="recommendation-list-label" aria-hidden="true">
                            상세 보기
                          </span>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="조건에 맞는 분석이 없습니다"
            description="다른 마켓이나 기간으로 검색해 보세요."
          />
        )}
        <div className="pagination analysis-pagination">
          <span className="text-muted small">
            총 {filtered.length}개 · {filtered.length ? (currentPage - 1) * PAGE_SIZE + 1 : 0}–
            {Math.min(currentPage * PAGE_SIZE, filtered.length)} 표시
          </span>
          <div className="pagination-actions">
            <Button variant="ghost" size="sm" onClick={() => updateList(() => initialList)}>
              필터 초기화
            </Button>
            <Button
              variant="outline"
              size="icon"
              aria-label="이전 분석 페이지"
              disabled={currentPage === 1}
              onClick={() =>
                updateList((current = initialList) => ({ ...current, page: currentPage - 1 }))
              }
            >
              <ChevronLeft size={16} />
            </Button>
            <span className="small mono" aria-live="polite">
              {currentPage} / {pages}
            </span>
            <Button
              variant="outline"
              size="icon"
              aria-label="다음 분석 페이지"
              disabled={currentPage === pages}
              onClick={() =>
                updateList((current = initialList) => ({ ...current, page: currentPage + 1 }))
              }
            >
              <ChevronRight size={16} />
            </Button>
          </div>
        </div>
      </Panel>
      <div className="notice">
        <ShieldCheck size={17} aria-hidden="true" />
        <span>
          HOLD는 실패가 아닌 정상적인 판단입니다. 실제 주문은 유효한 Telegram 승인과 모든 실행
          안전장치를 통과한 BUY/SELL만 가능합니다.
        </span>
      </div>
      <DetailDrawer
        open={Boolean(selectedId)}
        onOpenChange={(open) => {
          if (!open) closeDetail();
        }}
        title={selected ? `${selected.recommendation.market} 분석 상세` : '분석을 찾을 수 없습니다'}
        description={
          selected
            ? `${dateTime(selected.startedAt)} KST · ${selected.id}`
            : '해당 분석 기록을 찾을 수 없습니다.'
        }
      >
        {selected ? (
          <AnalysisDetail key={selected.id} analysis={selected} data={data} />
        ) : (
          <EmptyState title="분석 기록 없음" description="목록에서 다른 분석을 선택해 주세요." />
        )}
      </DetailDrawer>
    </div>
  );
}
