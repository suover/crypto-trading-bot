import {
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Coins,
  FlaskConical,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import {
  Change,
  CoinIdentity,
  EmptyState,
  InfoTip,
  MetricCard,
  MobileRecordLabel,
  Panel,
  SectionHeading,
  StatusBadge,
} from '@/components/common';
import { PortfolioChart } from '@/components/charts/PortfolioChart';
import { useDashboardData } from '@/hooks/use-dashboard-data';
import { dateOnly, dateTime, krw, percent, quantity, ratio, toNumber } from '@/lib/format';

const tradeExampleId = 'RUN-1270';
const researchExampleId = 'RPC-104';

export default function OverviewDemoView() {
  const { data } = useDashboardData();
  if (!data) return null;
  const { summary, portfolio, research, analyses, operations } = data;
  const topPositions = portfolio.positions
    .filter((position) => position.asset !== 'KRW')
    .slice()
    .sort((a, b) => (toNumber(b.valueKrw) ?? -Infinity) - (toNumber(a.valueKrw) ?? -Infinity))
    .slice(0, 4);
  const latestGate = research.candidates
    .slice()
    .sort((a, b) => b.gate.evaluatedAt.localeCompare(a.gate.evaluatedAt))[0]?.gate;
  const exampleOrderId = analyses.find((run) => run.id === tradeExampleId)?.recommendation.orderId;
  const hasTradeExample = portfolio.orders.some(
    (order) => order.id === exampleOrderId && order.fills.length > 0,
  );
  const hasResearchExample = research.candidates.some(
    (candidate) => candidate.id === researchExampleId && candidate.gate.status === 'NOT_ELIGIBLE',
  );
  return (
    <div className="page-stack">
      <SectionHeading
        eyebrow="YOUR TRADING WORKSPACE"
        title="시장을 읽고, 흐름을 한눈에."
        description="계좌 성과와 최근 AI 판단, 전략 연구를 한곳에서 확인하세요."
        action={
          <span className="chip">
            <CalendarDays size={13} />
            {dateOnly(data.asOf)} · KST
          </span>
        }
      />
      {(hasTradeExample || hasResearchExample) && (
        <nav aria-label="데모 예시" className="flex flex-wrap gap-2">
          {hasTradeExample && (
            <Button variant="outline" asChild>
              <Link
                to={`/ai-analysis?analysis=${tradeExampleId}`}
                state={{ analysisDetailFromApp: true }}
              >
                AI 추천에서 체결까지 보기 <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </Button>
          )}
          {hasResearchExample && (
            <Button variant="outline" asChild>
              <Link to={`/research?demoCandidate=${researchExampleId}`}>
                전략 후보 탈락 이유 보기 <ArrowRight size={14} aria-hidden="true" />
              </Link>
            </Button>
          )}
        </nav>
      )}
      <div className="grid-metrics">
        <MetricCard
          className="metric-highlight"
          label="총 계좌 평가금액"
          value={krw(summary.totalValueKrw)}
          icon={<Wallet />}
          trend={
            <Change value={toNumber(portfolio.summary.dailyChangeKrw)}>
              {krw(portfolio.summary.dailyChangeKrw, true)}
            </Change>
          }
          detail={
            portfolio.summary.valuationStatus === 'PARTIAL'
              ? '일부 자산 평가 불가'
              : '전일 대비 · 입출금 포함'
          }
        />
        <MetricCard
          label="계좌 수익률"
          value={<span className="positive">{percent(summary.accountReturnPercent, true)}</span>}
          icon={
            <InfoTip label="완료된 외부 현금흐름을 조정한 계좌 성과입니다. 보유 자산의 단순 평가손익 또는 봇 실현손익과 다릅니다." />
          }
          detail="Modified Dietz · 성과 기준점 이후"
        />
        <MetricCard
          label="봇 실현손익"
          value={krw(summary.botRealizedPnlKrw, true)}
          icon={<ArrowUpRight />}
          detail={
            <span>
              {portfolio.botPnl.accountingStatus === 'PARTIAL' && '일부 거래 반영 · '}
              원가를 확인한 체결만 반영
            </span>
          }
        />
        <MetricCard
          label="보유 코인"
          value={
            <>
              {summary.heldAssetCount}
              <span
                style={{ fontSize: 14, fontWeight: 400, color: 'var(--text-muted)', marginLeft: 6 }}
              >
                종
              </span>
            </>
          }
          icon={<Coins />}
          detail={`KRW 현금 · ${krw(portfolio.summary.cashKrw)}`}
        />
      </div>
      <div className="overview-main-grid">
        <PortfolioChart points={portfolio.performance} asOf={data.asOf} />
        <section className="card research-preview">
          <span className="eyebrow">STRATEGY LAB</span>
          <div className="section-inline">
            <h2>데이터로 검증하는 전략</h2>
            <FlaskConical size={20} className="text-primary" />
          </div>
          <p>
            후보 검증에서 Shadow 관찰까지.
            <br />
            현재 실행 정책은 별도의 승인 경계로 보호됩니다.
          </p>
          <div style={{ marginTop: 18 }}>
            <StatusBadge status={research.runtimePolicy.mode} />
            <span className="small text-muted" style={{ marginLeft: 8 }}>
              {summary.activePolicy}
            </span>
          </div>
          <div className="research-counts">
            <div>
              <strong>{summary.registeredCandidateCount}</strong>
              <span>등록 후보</span>
            </div>
            <div>
              <strong>{summary.shadowEnrollmentCount}</strong>
              <span>Shadow 등록</span>
            </div>
            <div>
              <strong>{summary.researchSnapshotCount.toLocaleString('ko-KR')}</strong>
              <span>연구 스냅샷</span>
            </div>
          </div>
          <div className="small text-muted" style={{ marginBottom: 16 }}>
            최근 Gate{' '}
            <span style={{ marginLeft: 8 }}>
              {latestGate ? <StatusBadge status={latestGate.status} /> : '—'}
            </span>
            <div style={{ marginTop: 8 }}>연구 갱신 · {dateTime(summary.latestResearchAt)}</div>
          </div>
          <Button variant="outline" asChild>
            <Link to="/research">
              전략 연구 살펴보기 <ArrowRight size={14} />
            </Link>
          </Button>
        </section>
      </div>
      <div className="overview-main-grid">
        <Panel
          title="최근 AI 판단"
          description="추천과 주문은 별도의 단계입니다"
          action={
            <Link className="text-button" to="/ai-analysis">
              전체 보기 <ArrowUpRight size={14} />
            </Link>
          }
        >
          {analyses.length ? (
            <div className="table-scroll record-table-scroll">
              <table className="data-table record-table demo-recent-analyses" role="table">
                <caption className="sr-only">최근 AI 추천과 승인 상태</caption>
                <thead>
                  <tr>
                    <th>분석 시각 · KST</th>
                    <th>마켓</th>
                    <th>판단</th>
                    <th className="numeric">
                      모델 신뢰도{' '}
                      <InfoTip label="모델이 보고한 신뢰도입니다. 통계적으로 검증된 성공 확률이 아닙니다." />
                    </th>
                    <th className="numeric">거래 비율</th>
                    <th>승인 상태</th>
                    <th>
                      <span className="sr-only">상세</span>
                    </th>
                  </tr>
                </thead>
                <tbody role="rowgroup">
                  {analyses.slice(0, 4).map((run) => (
                    <tr key={run.id} role="row">
                      <td role="cell" className="record-wide">
                        <MobileRecordLabel>분석 시각 · KST</MobileRecordLabel>
                        <Link
                          className="text-button"
                          style={{ color: 'var(--text)' }}
                          to={`/ai-analysis?analysis=${run.id}`}
                          state={{ analysisDetailFromApp: true }}
                        >
                          {dateTime(run.startedAt)}
                        </Link>
                        <span className="table-subtext mono">{run.id}</span>
                      </td>
                      <td role="cell" className="record-primary">
                        <strong>{run.recommendation.market.replace('KRW-', '')}</strong>
                        <span className="table-subtext">UPBIT · KRW</span>
                      </td>
                      <td role="cell" className="record-primary">
                        <MobileRecordLabel>판단</MobileRecordLabel>
                        <StatusBadge status={run.recommendation.action} />
                      </td>
                      <td role="cell" className="numeric">
                        <MobileRecordLabel>모델 신뢰도</MobileRecordLabel>
                        {ratio(run.recommendation.confidence)}
                      </td>
                      <td role="cell" className="numeric">
                        <MobileRecordLabel>거래 비율</MobileRecordLabel>
                        {ratio(run.recommendation.tradeRatio)}
                      </td>
                      <td role="cell" className="record-priority">
                        <MobileRecordLabel>승인 상태</MobileRecordLabel>
                        <StatusBadge status={run.recommendation.approvalStatus} />
                      </td>
                      <td role="cell" className="record-action">
                        <Link
                          aria-label={`${run.id} 분석 상세`}
                          className="text-button demo-recent-analysis-detail"
                          to={`/ai-analysis?analysis=${run.id}`}
                          state={{ analysisDetailFromApp: true }}
                        >
                          <MobileRecordLabel>상세 보기</MobileRecordLabel>
                          <ArrowUpRight size={16} aria-hidden="true" />
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState title="아직 분석 기록이 없습니다" />
          )}
          <div className="quick-facts">
            <div>
              <small>마지막 AI 분석</small>
              <strong>{dateTime(summary.lastAnalysisAt)}</strong>
            </div>
            <div>
              <small>처리 결과</small>
              {analyses[0] ? <StatusBadge status={analyses[0].status} /> : '—'}
            </div>
          </div>
        </Panel>
        <Panel
          title="시스템 상태"
          description="서비스 상태 예시"
          action={
            <Link className="text-button" to="/operations">
              <ArrowUpRight size={15} />
              <span className="sr-only">운영 모니터링 보기</span>
            </Link>
          }
        >
          <div className="worker-list">
            {operations.workers
              .filter((worker) =>
                ['scheduler', 'outcome', 'lifecycle', 'shadow'].includes(worker.id),
              )
              .map((worker) => (
                <div className="worker-list-item" key={worker.id}>
                  <span>{worker.name}</span>
                  <StatusBadge status={worker.status} />
                </div>
              ))}
            {!operations.workers.length && <EmptyState title="표시할 서비스가 없습니다" />}
          </div>
        </Panel>
      </div>
      <Panel
        title="보유 자산"
        description="평가금액 상위 자산 · 현금 제외"
        action={
          <Link className="text-button" to="/portfolio">
            자산 및 거래 보기 <ArrowUpRight size={14} />
          </Link>
        }
      >
        {topPositions.length ? (
          <div className="table-scroll record-table-scroll">
            <table className="data-table record-table" role="table" aria-label="보유 자산">
              <thead>
                <tr>
                  <th>자산</th>
                  <th className="numeric">보유 수량</th>
                  <th className="numeric">평가금액</th>
                  <th className="numeric">평가손익</th>
                  <th className="numeric">계좌 비중</th>
                </tr>
              </thead>
              <tbody role="rowgroup">
                {topPositions.map((position) => (
                  <tr key={position.id} role="row">
                    <td className="record-primary record-wide" role="cell">
                      <CoinIdentity
                        symbol={position.asset}
                        name={position.name}
                        market={position.market}
                      />
                    </td>
                    <td className="numeric" role="cell">
                      <MobileRecordLabel>보유 수량</MobileRecordLabel>
                      {quantity(position.quantity)}{' '}
                      <span className="text-muted small">{position.asset}</span>
                    </td>
                    <td className="numeric record-priority" role="cell">
                      <MobileRecordLabel>평가금액</MobileRecordLabel>
                      {krw(position.valueKrw)}
                    </td>
                    <td className="numeric record-priority" role="cell">
                      <MobileRecordLabel>평가손익</MobileRecordLabel>
                      <Change value={toNumber(position.unrealizedPnlKrw)}>
                        {krw(position.unrealizedPnlKrw, true)}
                      </Change>
                    </td>
                    <td className="numeric" role="cell">
                      <MobileRecordLabel>계좌 비중</MobileRecordLabel>
                      {percent(position.weightPercent)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState title="보유 자산이 없습니다" />
        )}
      </Panel>
      <div className="notice">
        <ShieldCheck />
        <span>
          실제 BUY/SELL 주문은 Telegram 승인과 실행 안전장치를 통과해야 합니다. HOLD는 승인 요청
          없이 종료됩니다.
        </span>
      </div>
    </div>
  );
}
