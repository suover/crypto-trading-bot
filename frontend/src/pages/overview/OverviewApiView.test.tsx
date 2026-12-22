import { SESSION_EXPIRED } from '@/services/auth-api';
// These view regressions assume an existing server session. Auth flows have separate tests.
vi.mock('@/services/auth-api', async (original) => ({
  ...(await original<typeof import('@/services/auth-api')>()),
  currentAdmin: vi.fn(async () => 'fixture-admin'),
}));
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { DemoScenarioProvider } from '@/hooks/DemoScenarioProvider';
import { createMockRepository } from '@/services/mock-dashboard-repository';
import { TooltipProvider } from '@/components/ui/tooltip';
import {
  overviewFixtureResponse,
  overviewSummary,
  overviewPositions,
  performanceRow,
  overviewBigId,
} from '@/test/overview-api-fixtures';
const requests: string[] = [];
const json = (data: unknown) =>
  new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } });
beforeEach(() => {
  requests.length = 0;
  vi.stubEnv('VITE_ENABLE_OVERVIEW_API', 'true');
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string) => {
      requests.push(input);
      return new Response(overviewFixtureResponse(new URL(input, 'http://local')), {
        headers: { 'content-type': 'application/json' },
      });
    }),
  );
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
function setup(scenario: 'normal' | 'error' | 'loading' = 'normal') {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const ui = render(
    <QueryClientProvider client={client}>
      <DemoScenarioProvider initialScenario={scenario} adapter={createMockRepository(0)}>
        <TooltipProvider>
          <MemoryRouter initialEntries={['/overview']}>
            <App />
          </MemoryRouter>
        </TooltipProvider>
      </DemoScenarioProvider>
    </QueryClientProvider>,
  );
  return { ...ui, client, user: userEvent.setup() };
}

describe('Overview API view', () => {
  it('cancels in-flight API requests when session expiration', async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(
        (_input: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            const signal = init.signal!;
            signals.push(signal);
            signal.addEventListener('abort', () =>
              reject(new DOMException('Aborted', 'AbortError')),
            );
          }),
      ),
    );
    setup();
    await waitFor(() => expect(signals).toHaveLength(3), { timeout: 5000 });
    act(() => window.dispatchEvent(new Event(SESSION_EXPIRED)));
    await waitFor(() => expect(signals.every((s) => s.aborted)).toBe(true));
    expect(
      await screen.findByRole('heading', { name: '시장을 읽고, 흐름을 한눈에.' }),
    ).toBeInTheDocument();
  });
  it('keeps disabled API in DEMO and requires development opt-in', async () => {
    vi.stubEnv('VITE_ENABLE_OVERVIEW_API', '');
    setup();
    await screen.findByRole('heading', { name: '시장을 읽고, 흐름을 한눈에.' }, { timeout: 5000 });
    expect(requests).toEqual([]);
  });
  it('hides the switch without opt-in', async () => {
    vi.stubEnv('VITE_ENABLE_OVERVIEW_API', '');
    setup();
    await screen.findByRole('heading', { name: '시장을 읽고, 흐름을 한눈에.' });
    expect(screen.queryByRole('group', { name: '대시보드 데이터 출처' })).not.toBeInTheDocument();
    expect(requests).toEqual([]);
  });
  it('renders partial values, exact decimals, small quantities and no fabricated cards or detail links', async () => {
    setup();
    await screen.findByRole('table', { name: 'API 보유 자산' });
    expect(screen.getByText('12,345,678,901,234,567,890.123456789원')).toBeInTheDocument();
    expect(screen.getByText('12,345,678,901,234,567,890원')).toBeVisible();
    expect(screen.getByText('-12,346원')).toHaveClass('negative');
    expect(screen.getAllByText('PARTIAL').length).toBeGreaterThan(0);
    expect(screen.getAllByText('0.0000000001')).toHaveLength(3);
    expect(screen.getByText('평가 불가')).toBeInTheDocument();
    expect(screen.getByText('계산 대상 제외')).toBeInTheDocument();
    expect(screen.queryByLabelText('예시 데이터 상태')).not.toBeInTheDocument();
    expect(screen.queryByText('전일 대비 · 입출금 포함')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '운영 기록' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '운영 모니터링 보기' })).toHaveAttribute(
      'href',
      '/operations',
    );
    expect(document.querySelector('a[href*="analysis="]')).toBeNull();
    const recommendations = screen.getByRole('table', { name: 'API 최근 추천' });
    expect(recommendations).toHaveTextContent('승인됨');
    expect(recommendations).toHaveTextContent('추천 생성');
    expect(recommendations).not.toHaveTextContent('APPROVED');
  });
  it.each(['error', 'loading'] as const)('does not depend on global DEMO %s', async (scenario) => {
    setup(scenario);
    expect(await screen.findByRole('table', { name: 'API 보유 자산' })).toBeInTheDocument();
    expect(screen.queryByText('데모 데이터를 불러오지 못했습니다')).not.toBeInTheDocument();
  });
  it('distinguishes no snapshot, empty positions, baseline and actual zero', async () => {
    const summary = {
      ...overviewSummary,
      portfolio: {
        ...overviewSummary.portfolio!,
        valuationStatus: 'COMPLETE',
        totalValueKrw: '0.0000000000',
      },
      performance: { ...performanceRow(1, 'BASELINE'), portfolioSnapshotId: overviewBigId },
      botPnl: null,
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) =>
        input.endsWith('/summary')
          ? json(summary)
          : input.endsWith('/positions')
            ? json({ ...overviewPositions, items: [] })
            : new Response(overviewFixtureResponse(new URL(input, 'http://local')), {
                headers: { 'content-type': 'application/json' },
              }),
      ),
    );
    const { user } = setup();
    expect(
      await screen.findByText('이 snapshot에 저장된 보유 자산이 없습니다'),
    ).toBeInTheDocument();
    const valuation = screen
      .getByText('총 계좌 평가금액', { selector: '.metric-label' })
      .closest('article')!;
    expect(within(valuation).getByText('0원')).toBeVisible();
    expect(screen.getByText(/새 기준점 · 검증된 성과 아님/)).toBeInTheDocument();
    await user.click(screen.getByText('계좌 평가·성과 집계 상세', { exact: true }));
    expect(screen.getByText(/누적 수익률 0% \(기준점 값\)/)).toBeVisible();
    expect(
      screen.getByText(/성과를 계산할 수 없던 구간 이후 새 기준점을 설정했습니다/, {
        selector: 'p',
      }),
    ).toBeVisible();
    expect(screen.getByText('회계 요약 미기록')).toBeInTheDocument();
  });
  it('explains saved performance reasons and keeps baseline zero distinct from measured zero', async () => {
    const unknownReason = 'UNRECOGNIZED_DIAGNOSTIC';
    const partial = performanceRow(1, 'PARTIAL');
    const rows = [
      {
        ...performanceRow(7, 'BASELINE'),
        safeReason: 'REBASELINE_AFTER_VALUATION_POLICY_CHANGE',
      },
      { ...performanceRow(6, 'PARTIAL'), safeReason: 'CASH_FLOW_VALUATION_EVENT_TIME_STALE' },
      { ...performanceRow(5, 'PARTIAL'), safeReason: null },
      { ...performanceRow(4, 'PARTIAL'), safeReason: unknownReason },
      { ...performanceRow(3, 'PARTIAL'), safeReason: 'constructor' },
      {
        ...performanceRow(2),
        periodReturnPercentage: '0.0000000000',
        cumulativeReturnPercentage: '0.0000000000',
      },
      partial,
    ];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        const url = new URL(input, 'http://local');
        if (url.pathname.endsWith('/summary')) {
          return json({
            ...overviewSummary,
            performance: { ...overviewSummary.performance!, safeReason: unknownReason },
          });
        }
        if (url.pathname.endsWith('/performance')) {
          return json({
            ...JSON.parse(overviewFixtureResponse(url)),
            items: rows,
            totalElements: rows.length,
            totalPages: 1,
          });
        }
        return new Response(overviewFixtureResponse(url), {
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    const { user } = setup();
    const table = within(await screen.findByRole('table', { name: 'API 성과 이력' }));
    const cells = (id: string) =>
      within(table.getByText(id, { exact: true }).closest('tr')!).getAllByRole('cell');
    expect(cells('1007')[1]).toHaveTextContent('자산 평가 기준이 바뀌어 새 기준점을 설정했습니다');
    expect(cells('1007')[2]).toHaveTextContent('미기록');
    expect(cells('1007')[3]).toHaveTextContent(/0%\s*기준점 값/);
    expect(within(cells('1002')[2]).getByTitle('0%')).toHaveTextContent(/^0%$/);
    expect(within(cells('1002')[3]).getByTitle('0%')).toHaveTextContent(/^0%$/);
    expect(cells('1001')[1]).toHaveTextContent(
      '계좌 평가 자료가 불완전해 수익률을 계산하지 못했습니다',
    );
    expect(cells('1006')[1]).toHaveTextContent(
      '입출금 완료 시각과 원화 환산 기준 시각이 일치하지 않습니다',
    );
    expect(cells('1005')[1]).toHaveTextContent('사유 미기록');
    expect(cells('1004')[1]).toHaveTextContent('상세 사유 확인 불가');
    expect(cells('1003')[1]).toHaveTextContent('상세 사유 확인 불가');
    await user.click(screen.getByText('계좌 평가·성과 집계 상세', { exact: true }));
    expect(screen.getByText(/상세 사유 확인 불가/, { selector: 'p' })).toBeVisible();
    expect(screen.queryByText(new RegExp(unknownReason))).not.toBeInTheDocument();
  });
  it('leaves a genuinely absent snapshot as unrecorded', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) =>
        input.endsWith('/summary')
          ? json({ ...overviewSummary, portfolio: null, performance: null, botPnl: null })
          : input.endsWith('/positions')
            ? json({ ...overviewPositions, portfolio: null, items: [] })
            : new Response(overviewFixtureResponse(new URL(input, 'http://local')), {
                headers: { 'content-type': 'application/json' },
              }),
      ),
    );
    setup();
    await screen.findByText('계좌 snapshot이 없습니다');
    expect(screen.queryByText('0원')).not.toBeInTheDocument();
    expect(screen.queryByRole('table', { name: 'API 보유 자산' })).not.toBeInTheDocument();
  });
  it.each([401, 403, 500])(
    'shows %i without retry, sensitive body or DEMO fallback',
    async (status) => {
      const fetcher = vi.fn(async () => new Response('private-password', { status }));
      vi.stubGlobal('fetch', fetcher);
      setup();
      if (status === 401) {
        expect(
          await screen.findByRole('heading', { name: '시장을 읽고, 흐름을 한눈에.' }),
        ).toBeInTheDocument();
        expect(screen.queryByRole('table', { name: 'API 보유 자산' })).not.toBeInTheDocument();
        return;
      }
      await waitFor(() => expect(screen.getAllByRole('alert')).toHaveLength(3));
      expect(fetcher).toHaveBeenCalledTimes(3);
      expect(screen.queryByText('private-password')).not.toBeInTheDocument();
      expect(screen.queryByRole('table')).not.toBeInTheDocument();
    },
  );
  it('keeps independent sections on failure and hides stale success after refresh failure', async () => {
    const { user } = setup();
    await screen.findByRole('table', { name: 'API 보유 자산' });
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) =>
        input.endsWith('/summary')
          ? new Response('', { status: 500 })
          : new Response(overviewFixtureResponse(new URL(input, 'http://local')), {
              headers: { 'content-type': 'application/json' },
            }),
      ),
    );
    await user.click(screen.getByRole('button', { name: 'API 새로고침' }));
    await screen.findByRole('alert');
    expect(screen.queryByRole('table', { name: 'API 보유 자산' })).not.toBeInTheDocument();
    expect(screen.queryByText('12,345,678,901,234,567,890.123456789원')).not.toBeInTheDocument();
    expect(await screen.findByRole('table', { name: 'API 최근 추천' })).toBeInTheDocument();
  });
  it('does not display mismatched positions, retries once, and recovers through refresh', async () => {
    let mismatch = true,
      count = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string) => {
        if (input.endsWith('/positions')) {
          count++;
          return json(
            mismatch
              ? {
                  ...overviewPositions,
                  portfolio: { ...overviewPositions.portfolio, snapshotId: '2' },
                  items: [],
                }
              : overviewPositions,
          );
        }
        return new Response(overviewFixtureResponse(new URL(input, 'http://local')), {
          headers: { 'content-type': 'application/json' },
        });
      }),
    );
    const { user } = setup();
    await screen.findByText(/조회 기준이 변경되었습니다/);
    expect(count).toBe(2);
    expect(screen.queryByRole('table', { name: 'API 보유 자산' })).not.toBeInTheDocument();
    mismatch = false;
    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(await screen.findByRole('table', { name: 'API 보유 자산' })).toBeInTheDocument();
  });
  it('uses server paging and explicit KST filters without relabelling row counts as days', async () => {
    const { user } = setup();
    await screen.findByRole('table', { name: 'API 성과 이력' });
    await user.click(screen.getByRole('button', { name: '다음 성과 페이지' }));
    await waitFor(() => expect(requests.some((u) => u.includes('performance?page=1'))).toBe(true));
    await user.type(screen.getByLabelText('성과 기간 시작 · KST'), '2026-01-01T09:00');
    await user.type(screen.getByLabelText('성과 기간 종료 · KST'), '2026-01-03T09:00');
    await user.click(screen.getByRole('button', { name: '기간 적용' }));
    await waitFor(() => expect(requests.at(-1)).toContain('from=2026-01-01T00%3A00%3A00.000Z'));
    expect(requests.at(-1)).toContain('page=0');
    await user.click(screen.getByRole('button', { name: '다음 추천 페이지' }));
    await waitFor(() => expect(requests.at(-1)).toContain('recommendations?page=1'));
    await user.selectOptions(screen.getByLabelText('추천 action'), 'HOLD');
    await waitFor(() => expect(requests.at(-1)).toContain('action=HOLD'));
    expect(requests.at(-1)).toContain('page=0');
    await waitFor(() =>
      expect(
        within(screen.getByRole('table', { name: 'API 최근 추천' })).queryByText('BUY'),
      ).not.toBeInTheDocument(),
    );
  });
  it('clears API queries on session expiration and labels navigation to other DEMO screens', async () => {
    const { user, client } = setup();
    await screen.findByRole('table', { name: 'API 보유 자산' });
    act(() => window.dispatchEvent(new Event(SESSION_EXPIRED)));
    await screen.findByRole('heading', { name: '시장을 읽고, 흐름을 한눈에.' });
    await waitFor(() =>
      expect(client.getQueryCache().findAll({ queryKey: ['overview-local-api'] })).toHaveLength(0),
    );
    await user.click(screen.getByRole('link', { name: '자산 및 거래' }));
    expect(await screen.findByText('DEMO', { exact: true })).toBeInTheDocument();
  });
});
