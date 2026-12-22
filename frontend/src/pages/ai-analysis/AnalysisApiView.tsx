import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { DetailDrawer, EmptyState, Panel, SectionHeading } from '@/components/common';
import { useAnalysisRecommendations } from '@/hooks/use-analysis-api';
import { useAnalysisDetailNavigation } from '@/hooks/use-analysis-detail-navigation';
import { Source, Time, Pages } from '@/pages/overview/api-components';
import { ratioSummary, ratioText, kstInstant } from '@/lib/overview-format';
import type { Search } from '@/types/analysis-api';
import { AnalysisQuery } from './api-components';
import AnalysisApiDetail from './AnalysisApiDetail';
import { analysisStatusLabel } from './status-labels';
import '@/styles/recommendation-list.css';
const initial: Search = { from: '', to: '', market: '', action: '', page: 0, size: 20 };
const initialList = { filter: initial, dates: { from: '', to: '' } };
export default function AnalysisApiView() {
  const {
    id,
    reference: linked,
    openDetail: openRecommendation,
    closeDetail,
    list = initialList,
    updateList,
  } = useAnalysisDetailNavigation<typeof initialList>('recommendation');
  const { filter, dates } = list;
  const [draft, setDraft] = useState({ ...dates, market: filter.market, action: filter.action });
  const [inputError, setInputError] = useState(false);
  const query = useAnalysisRecommendations(filter);
  const reference = id !== null ? (linked?.id === id ? linked : { id }) : null;
  return (
    <div className="page-stack">
      <SectionHeading
        eyebrow="API · READ ONLY"
        title="AI 추천과 처리 기록"
        description="저장된 추천·당시 후보·승인·체결을 분리하여 조회합니다. 주문이나 승인은 실행하지 않습니다."
      />
      <Panel
        title="추천 목록"
        description="추천 생성 시각 최신순 · 서버 조건에 맞는 추천 수 · 전체 분석 실행 건수와 다릅니다"
        className="recommendation-list"
      >
        <form
          className="overview-controls"
          onSubmit={(e) => {
            e.preventDefault();
            try {
              const from = kstInstant(draft.from),
                to = kstInstant(draft.to);
              if (from && to && from > to) throw new Error();
              const market = draft.market.trim().toUpperCase();
              if (market && (market.length > 30 || !/^[A-Z0-9]+-[A-Z0-9]+$/.test(market)))
                throw new Error();
              updateList(() => ({
                filter: { ...initial, action: draft.action, market, from, to },
                dates: { from: draft.from, to: draft.to },
              }));
              setInputError(false);
            } catch {
              setInputError(true);
            }
          }}
        >
          <label>
            시작 · KST
            <input
              className="field"
              type="datetime-local"
              aria-label="추천 기간 시작 · KST"
              value={draft.from}
              onChange={(e) => setDraft({ ...draft, from: e.target.value })}
            />
          </label>
          <label>
            종료 · KST
            <input
              className="field"
              type="datetime-local"
              aria-label="추천 기간 종료 · KST"
              value={draft.to}
              onChange={(e) => setDraft({ ...draft, to: e.target.value })}
            />
          </label>
          <label>
            마켓
            <input
              className="field"
              aria-label="추천 마켓"
              placeholder="KRW-BTC · 정확 일치"
              value={draft.market}
              onChange={(e) => setDraft({ ...draft, market: e.target.value })}
            />
          </label>
          <label>
            판단
            <select
              className="field"
              aria-label="추천 판단"
              value={draft.action}
              onChange={(e) => setDraft({ ...draft, action: e.target.value as Search['action'] })}
            >
              <option value="">전체</option>
              {['BUY', 'SELL', 'HOLD'].map((a) => (
                <option key={a}>{a}</option>
              ))}
            </select>
          </label>
          <Button type="submit">조건 적용</Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              void query.refetch();
            }}
          >
            목록 새로고침
          </Button>
        </form>
        {inputError && (
          <p role="alert">기간 또는 마켓 형식을 확인하세요. 기존 적용 조건을 유지합니다.</p>
        )}
        <AnalysisQuery query={query}>
          {(data) => (
            <>
              <Source data={data} />
              {data.items.length ? (
                <div className="table-scroll recommendation-list-scroll">
                  <table
                    className="data-table recommendation-list-table"
                    role="table"
                    aria-label="API AI 추천"
                  >
                    <thead>
                      <tr>
                        <th>추천 시각 / ID</th>
                        <th>마켓</th>
                        <th>판단</th>
                        <th>거래 비율</th>
                        <th>모델 신뢰도</th>
                        <th>추천 상태</th>
                        <th>상세</th>
                      </tr>
                    </thead>
                    <tbody role="rowgroup">
                      {data.items.map((r) => (
                        <tr key={r.id} role="row">
                          <td role="cell" className="recommendation-list-time">
                            <span className="recommendation-list-label" aria-hidden="true">
                              추천 시각 · KST / ID
                            </span>
                            <Time value={r.createdAt} />
                            <div className="small mono">{r.id}</div>
                          </td>
                          <td role="cell" className="recommendation-list-primary">
                            <button
                              type="button"
                              className="text-button"
                              aria-label={`${r.market} · 추천 ${r.id} 보기`}
                              onClick={() => openRecommendation(r.id, data.scope)}
                            >
                              {r.market}
                            </button>
                          </td>
                          <td role="cell" className="recommendation-list-primary">
                            <span className="recommendation-list-label" aria-hidden="true">
                              판단
                            </span>
                            <span>{r.action}</span>
                          </td>
                          <td role="cell" title={ratioText(r.tradeRatio)}>
                            <span className="recommendation-list-label" aria-hidden="true">
                              거래 비율
                            </span>
                            {ratioSummary(r.tradeRatio)}
                          </td>
                          <td role="cell" title={ratioText(r.confidence)}>
                            <span className="recommendation-list-label" aria-hidden="true">
                              모델 신뢰도
                            </span>
                            {ratioSummary(r.confidence)}
                          </td>
                          <td role="cell" className="recommendation-list-result">
                            <span className="recommendation-list-label" aria-hidden="true">
                              추천 상태
                            </span>
                            <span>{analysisStatusLabel('recommendation', r.status)}</span>
                          </td>
                          <td
                            role="cell"
                            className="recommendation-list-result recommendation-list-detail"
                          >
                            <Button
                              variant="ghost"
                              aria-label={`${r.id} 추천 상세`}
                              onClick={() => openRecommendation(r.id, data.scope)}
                            >
                              상세
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <EmptyState
                  title="조건에 맞는 추천이 없습니다"
                  description="추천 기록 부재이며 분석 실패나 0 체결을 뜻하지 않습니다."
                />
              )}
              <Pages
                data={data}
                label="추천"
                change={(page) =>
                  updateList((current = initialList) => ({
                    ...current,
                    filter: { ...current.filter, page },
                  }))
                }
              />
            </>
          )}
        </AnalysisQuery>
        <p className="small text-muted">
          승인·실행 기록은 상세에서 조회합니다. 승인 필터·임의 정렬·전체 행동별 통계는 현재 API에서
          제공하지 않습니다.
        </p>
      </Panel>
      <DetailDrawer
        sourceLabel="DETAIL VIEW · API · READ ONLY"
        open={id !== null}
        onOpenChange={(open) => {
          if (!open) closeDetail();
        }}
        title="추천 상세 · 조회 전용"
        description="저장된 판단과 검증된 관련 기록"
      >
        {reference && <AnalysisApiDetail key={id} reference={reference} />}
      </DetailDrawer>
    </div>
  );
}
