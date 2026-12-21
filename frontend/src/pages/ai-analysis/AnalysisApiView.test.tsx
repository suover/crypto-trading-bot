import { SESSION_EXPIRED } from '@/services/auth-api';
// These view regressions assume an existing server session. Auth flows have separate tests.
vi.mock('@/services/auth-api', async (original) => ({
  ...(await original<typeof import('@/services/auth-api')>()),
  currentAdmin: vi.fn(async () => 'fixture-admin'),
}));
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { DemoScenarioProvider } from '@/hooks/DemoScenarioProvider';
import { createMockRepository } from '@/services/mock-dashboard-repository';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  analysisFixtureResponse,
  analysisBigId,
  analysisDetail,
  analysisCandidate,
  analysisPage,
  analysisUniverse,
} from '@/test/analysis-api-fixtures';
import { overviewFixtureResponse, overviewScope } from '@/test/overview-api-fixtures';
const requests: string[] = [];
const json = (value: unknown) =>
  new Response(JSON.stringify(value), { headers: { 'content-type': 'application/json' } });
beforeEach(() => {
  requests.length = 0;
  vi.stubEnv('VITE_ENABLE_AI_ANALYSIS_API', 'true');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      requests.push(input);
      const url = new URL(input, 'http://local');
      return new Response(
        url.pathname.startsWith('/api/v1/overview/')
          ? overviewFixtureResponse(url)
          : analysisFixtureResponse(url),
        { headers: { 'content-type': 'application/json' } },
      );
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function setup(path = '/ai-analysis') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  let navigate: NavigateFunction;
  function Navigation() {
    navigate = useNavigate();
    return <App />;
  }
  render(
    <QueryClientProvider client={client}>
      <DemoScenarioProvider adapter={createMockRepository(0)}>
        <TooltipProvider>
          <MemoryRouter initialEntries={[path]}>
            <Navigation />
          </MemoryRouter>
        </TooltipProvider>
      </DemoScenarioProvider>
    </QueryClientProvider>,
  );
  return {
    user: userEvent.setup(),
    navigate: (path: string) =>
      act(() => {
        void navigate(path);
      }),
  };
}

describe('AI Analysis local read view', () => {
  it.each([
    ['SELL', 'WIN', '추천 방향 일치'],
    ['HOLD', 'NOT_APPLICABLE', '해당 없음'],
  ])('shows stored 24-hour market movement for %s', async (action, direction, label) => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input, 'http://local');
        if (url.pathname.endsWith('/outcomes'))
          return json({
            scope: analysisDetail.scope,
            recommendationId: analysisBigId,
            pendingHorizons: [],
            items: [
              {
                horizonMinutes: 1440,
                evaluationStatus: 'COMPLETE',
                referencePrice: '100',
                endPrice: '98',
                marketReturnPercentage: '-2.000000000000',
                directionalResult: direction,
              },
            ],
          });
        if (url.pathname.endsWith('/' + analysisBigId))
          return json({
            ...analysisDetail,
            recommendation: { ...analysisDetail.recommendation, action },
          });
        return new Response(analysisFixtureResponse(url), {
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    setup('/ai-analysis?recommendation=' + analysisBigId);
    const table = await screen.findByRole('table', { name: '추천 이후 시장 변화' });
    const row = within(table).getByRole('row', { name: /24시간/ });
    expect(within(row).getByText('-2%')).toBeInTheDocument();
    expect(within(row).getByText(label)).toBeInTheDocument();
    expect(within(table).getAllByText('평가 미기록')).toHaveLength(2);
  });
  it('reads AI analysis in the production build without a development flag', async () => {
    vi.stubEnv('DEV', false);
    vi.stubEnv('PROD', true);
    vi.stubEnv('VITE_ENABLE_AI_ANALYSIS_API', '');
    setup();
    await screen.findByRole('table', { name: 'API AI 추천' }, { timeout: 5000 });
    expect(requests.some((path) => path.startsWith('/api/v1/ai-trade-analysis/'))).toBe(true);
  });
  it('keeps the order summary and rejects fills returned for a different order', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input, 'http://local');
        if (url.pathname === '/api/v1/portfolio/orders/9701/fills')
          return json({ ...analysisPage([]), orderId: '9702' });
        return new Response(analysisFixtureResponse(url), {
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    const { user } = setup('/ai-analysis?recommendation=' + analysisBigId);
    await user.click(await screen.findByText('개별 체결 내역 보기'));
    expect(
      await screen.findByText('조회 기준이 변경되었습니다. 계좌 데이터를 새로고침하세요.'),
    ).toBeVisible();
    expect(screen.getByText('실거래 체결 확인 (미체결 잔량 취소)')).toBeVisible();
    expect(screen.queryByText('저장된 개별 체결 기록이 없습니다')).not.toBeInTheDocument();
  });
  it('opens authenticated real-ID deep links automatically without DEMO mixing', async () => {
    setup(`/ai-analysis?recommendation=${analysisBigId}`);
    expect(await screen.findByText('Application safety checked reason')).toBeInTheDocument();
    expect(
      within(screen.getByRole('dialog')).queryByText('DETAIL VIEW · DEMO'),
    ).not.toBeInTheDocument();
  });
  it.each([
    ['a missing ID', 'AI_RECOMMENDATION', null],
    ['a blank ID', 'AI_RECOMMENDATION', '  '],
    ['a legacy run type with an ID', 'AI_TRADE_RECOMMENDATION', 'legacy-pipeline'],
  ])('shows no connected analysis run for %s', async (_, runType, pipelineRunId) => {
    vi.stubEnv('VITE_ENABLE_OVERVIEW_API', 'true');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input, 'http://local');
        if (url.pathname.endsWith('/' + analysisBigId))
          return json({
            ...analysisDetail,
            analysis: { ...analysisDetail.analysis, runType, pipelineRunId },
            universe: { status: 'NO_REFERENCE', analysisRunId: null, selectedCandidateId: null },
            selectedCandidate: null,
          });
        return new Response(analysisFixtureResponse(url), {
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    setup(`/ai-analysis?recommendation=${analysisBigId}`);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText('연결된 분석 실행 기록이 없습니다')).toBeVisible();
    expect(
      within(dialog).queryByRole('link', { name: '분석 실행 상세 보기' }),
    ).not.toBeInTheDocument();
  });
  it('shows precise stored values, held candidates and separate execution without write buttons', async () => {
    const { user } = setup();
    await user.click(await screen.findByRole('button', { name: `${analysisBigId} 추천 상세` }));
    const dialog = screen.getByRole('dialog');
    expect(
      await within(dialog).findByText('실거래 체결 확인 (미체결 잔량 취소)'),
    ).toBeInTheDocument();
    await user.click(
      within(dialog).getByText('추천 대상 KRW-BTC 시간봉 지표 보기', { exact: true }),
    );
    await user.click(within(dialog).getByText('당시 후보 보기', { exact: true }));
    expect(await within(dialog).findByRole('table', { name: 'API 당시 후보' })).toBeInTheDocument();
    expect(within(dialog).getAllByTitle('71.1234567890123456789012345678')[0]).toHaveTextContent(
      '71.12',
    );
    expect(within(dialog).getByText('보유 자산으로 포함')).toBeInTheDocument();
    expect(within(dialog).getByText('불가 / 가능')).toBeInTheDocument();
    expect(within(dialog).getByText(/추천 수량 0.0000000001/)).toBeInTheDocument();
    expect(
      within(dialog).queryByRole('button', { name: /주문 실행|승인하기|재시도 실행/ }),
    ).not.toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: `${analysisBigId} 추천 상세` })).toHaveFocus();
  });
  it('uses server pages and filters, with no per-row detail requests', async () => {
    const { user } = setup();
    await screen.findByRole('table', { name: 'API AI 추천' });
    expect(requests).toHaveLength(1);
    await user.click(screen.getByRole('button', { name: '다음 추천 페이지' }));
    await waitFor(() => expect(requests.at(-1)).toContain('page=1'));
    await user.selectOptions(screen.getByLabelText('추천 판단'), 'HOLD');
    await user.type(screen.getByLabelText('추천 마켓'), 'krw-btc');
    await user.click(screen.getByRole('button', { name: '조건 적용' }));
    await waitFor(() =>
      expect(requests.at(-1)).toContain('page=0&size=20&market=KRW-BTC&action=HOLD'),
    );
    expect(screen.queryByLabelText('승인 상태 필터')).not.toBeInTheDocument();
  });
  it.each([401, 403, 404, 500])(
    'shows HTTP %s without fake fallback or raw errors',
    async (status) => {
      vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('private SQL', { status })));
      setup();
      if (status === 401) {
        expect(
          await screen.findByRole('heading', { name: '판단의 근거를, 한눈에' }),
        ).toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'API AI 추천' })).not.toBeInTheDocument();
        return;
      }
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
      expect(screen.queryByText('private SQL')).not.toBeInTheDocument();
    },
  );
  it('does not fetch candidates for HOLD without a verified universe', async () => {
    setup('/ai-analysis?recommendation=2');
    await screen.findByText('관망 판단은 승인 요청이 필요하지 않습니다.');
    expect(screen.getByText(/당시 시장 후보 참조가 미기록/)).toBeInTheDocument();
    expect(requests.some((r) => r.includes('/candidates'))).toBe(false);
  });
  it('renders reason as text, preserves UNKNOWN and rejects malformed data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) =>
        input.includes('?page=')
          ? json({})
          : json({
              ...analysisDetail,
              analysis: {
                ...analysisDetail.analysis,
                pipelineRunId: null,
                runType: 'RECOMMENDATION',
                tradingMode: ' ',
                status: 'FUTURE_ANALYSIS_STATUS',
              },
              finalDecisionReason: '<img src=x onerror=alert(1)>',
              universe: {
                status: 'INVALID_REFERENCE',
                analysisRunId: null,
                selectedCandidateId: null,
              },
              selectedCandidate: null,
              approvals: [{ ...analysisDetail.approvals[0], status: 'FUTURE_APPROVAL_STATUS' }],
              executionAttempts: [
                { ...analysisDetail.executionAttempts[0], status: 'RETRYABLE_FAILED' },
                {
                  ...analysisDetail.executionAttempts[0],
                  id: '9602',
                  orderLogId: null,
                  tradingMode: 'MOCK',
                  attemptNumber: 2,
                  errorCode: 'FIXTURE_SAFE_CODE',
                },
              ],
              order: {
                ...analysisDetail.order,
                status: 'LIVE_UNKNOWN',
                executedFundsKrw: null,
                executedQuantity: null,
              },
            }),
      ),
    );
    setup(`/ai-analysis?recommendation=${analysisBigId}`);
    expect(await screen.findByText('<img src=x onerror=alert(1)>')).toBeInTheDocument();
    expect(screen.getByText('실거래 결과 미확정', { exact: true })).toBeInTheDocument();
    expect(screen.getByText(/실행 실패 · 재시도 가능/)).toBeInTheDocument();
    expect(screen.getByText(/승인 요청 9501 · 알 수 없는 상태/)).toBeInTheDocument();
    expect(
      screen.getByText('파이프라인 ID 미기록 · 규칙 기반 추천 · 미기록 · 알 수 없는 상태'),
    ).toBeInTheDocument();
    expect(screen.getByText(/모의 거래\(MOCK\).*FIXTURE_SAFE_CODE/)).toBeInTheDocument();
    expect(screen.queryByText(/FUTURE_APPROVAL_STATUS/)).not.toBeInTheDocument();
    expect(screen.queryByText(/FUTURE_ANALYSIS_STATUS/)).not.toBeInTheDocument();
    expect(screen.getByText(/당시 시장 후보 연결 검증에 실패/)).toBeInTheDocument();
    expect(document.querySelector('img[src="x"]')).toBeNull();
  });
  it('cancels pending detail on navigation and never mixes earlier responses', async () => {
    let oldSignal: AbortSignal | undefined;
    let finish: ((v: Response) => void) | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string, init: RequestInit) => {
        if (input.endsWith('/' + analysisBigId)) {
          oldSignal = init.signal as AbortSignal;
          return new Promise<Response>((resolve) => {
            finish = resolve;
          });
        }
        return new Response(analysisFixtureResponse(new URL(input, 'http://local')), {
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    const { navigate } = setup(`/ai-analysis?recommendation=${analysisBigId}`);
    await waitFor(() => expect(oldSignal).toBeDefined());
    navigate('/ai-analysis?recommendation=2');
    await screen.findByText('관망 판단은 승인 요청이 필요하지 않습니다.');
    expect(oldSignal?.aborted).toBe(true);
    await act(async () => {
      finish?.(json({ ...analysisDetail, finalDecisionReason: 'OLD PRIVATE REASON' }));
    });
    expect(screen.queryByText('OLD PRIVATE REASON')).not.toBeInTheDocument();
  });
  it('cancels list on session expiration and suppresses mock loading in API mode', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: string, init: RequestInit) => {
        signal = init.signal as AbortSignal;
        return new Promise(() => {});
      }),
    );
    setup();
    await waitFor(() => expect(signal).toBeDefined());
    act(() => window.dispatchEvent(new Event(SESSION_EXPIRED)));
    expect(signal?.aborted).toBe(true);
    await screen.findByRole('heading', { name: '판단의 근거를, 한눈에' });
  });
  it('links Overview recommendations to API detail, never a demo analysis ID', async () => {
    vi.stubEnv('VITE_ENABLE_OVERVIEW_API', 'true');
    const { user } = setup('/overview');
    const link = (
      await screen.findAllByRole('link', { name: /실제 추천 상세/ }, { timeout: 5000 })
    )[0]!;
    expect(link.getAttribute('href')).toContain('?recommendation=');
    await user.click(link);
    // The fixtures deliberately have different scopes: cross-scope data is rejected.
    expect(await within(await screen.findByRole('dialog')).findByRole('alert')).toHaveTextContent(
      '조회 데이터 연결이 일치하지 않습니다',
    );
    expect(screen.queryByText('DETAIL VIEW · DEMO')).not.toBeInTheDocument();
  });
  it('opens the actual recommendation from Overview when scopes match', async () => {
    vi.stubEnv('VITE_ENABLE_OVERVIEW_API', 'true');
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        requests.push(input);
        const url = new URL(input, 'http://local');
        if (url.pathname.startsWith('/api/v1/overview/'))
          return new Response(overviewFixtureResponse(url), {
            headers: { 'content-type': 'application/json' },
          });
        return json({ ...JSON.parse(analysisFixtureResponse(url)), scope: overviewScope });
      }),
    );
    const { user } = setup('/overview');
    const link = (await screen.findAllByRole('link', { name: /실제 추천 상세/ }))[0]!;
    const id = new URL(link.getAttribute('href')!, 'http://local').searchParams.get(
      'recommendation',
    );
    await user.click(link);
    const dialog = within(screen.getByRole('dialog'));
    expect(await dialog.findByText('Application safety checked reason')).toBeInTheDocument();
    expect(dialog.getByText(new RegExp(`추천 ${id} · 분석 실행`))).toBeInTheDocument();
    expect(dialog.queryByRole('alert')).not.toBeInTheDocument();
    expect(dialog.queryByText('DETAIL VIEW · DEMO')).not.toBeInTheDocument();
    expect(requests).toContain(`/api/v1/ai-trade-analysis/recommendations/${id}`);
  });
  it('pages through the same historical universe without fetching details for each candidate', async () => {
    const candidates = Array.from({ length: 21 }, (_, index) => ({
      ...analysisCandidate,
      id: String(8001 + index),
      market: index === 0 ? 'KRW-BTC' : `KRW-TEST${index}`,
      baseAsset: index === 0 ? 'BTC' : `TEST${index}`,
      rank: index + 1,
    }));
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        requests.push(input);
        const url = new URL(input, 'http://local');
        if (url.pathname.endsWith('/candidates'))
          return json({
            ...analysisPage(candidates, Number(url.searchParams.get('page'))),
            universe: analysisUniverse,
          });
        return new Response(analysisFixtureResponse(url), {
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    const { user } = setup(`/ai-analysis?recommendation=${analysisBigId}`);
    await user.click(await screen.findByText('당시 후보 보기', { exact: true }));
    const firstPage = await screen.findByRole('table', { name: 'API 당시 후보' });
    expect(within(firstPage).getAllByRole('row')).toHaveLength(21);
    expect(within(firstPage).getByText('추천 대상', { exact: true })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '다음 후보 페이지' }));
    const lastPage = await screen.findByRole('table', { name: 'API 당시 후보' });
    expect(within(lastPage).getAllByRole('row')).toHaveLength(2);
    expect(within(lastPage).getByText('KRW-TEST20')).toBeInTheDocument();
    expect(within(lastPage).queryByText('추천 대상', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음 후보 페이지' })).toBeDisabled();
    expect(requests.at(-1)).toBe(
      `/api/v1/ai-trade-analysis/recommendations/${analysisBigId}/candidates?page=1&size=20`,
    );
    await user.click(screen.getByRole('button', { name: '이전 후보 페이지' }));
    const previousPage = await screen.findByRole('table', { name: 'API 당시 후보' });
    expect(within(previousPage).getAllByRole('row')).toHaveLength(21);
    expect(requests.filter((r) => r.endsWith(`/${analysisBigId}`))).toHaveLength(1);
  });
  it('hides API switch when the feature flag is disabled', async () => {
    vi.stubEnv('VITE_ENABLE_AI_ANALYSIS_API', '');
    setup(`/ai-analysis?recommendation=${analysisBigId}`);
    await screen.findByText(/로컬 API 연결이 활성화되지/);
    expect(screen.queryByRole('group', { name: 'AI 분석 데이터 출처' })).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });
});
