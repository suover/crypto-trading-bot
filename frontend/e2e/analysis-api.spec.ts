import { expect, test, type Locator } from '@playwright/test';
import {
  analysisFixtureResponse,
  analysisBigId,
  analysisDetail,
  analysisCandidate,
  analysisRecommendation,
  analysisUniverse,
  analysisPage,
} from '../src/test/analysis-api-fixtures';
import { overviewFixtureResponse, overviewScope } from '../src/test/overview-api-fixtures';
import { expectRecordTableLayout } from './record-table-layout';

async function expectRecommendationListLayout({
  table,
  row,
  market,
  action,
  status,
  detail,
  narrow,
}: {
  table: Locator;
  row: Locator;
  market: string;
  action: string;
  status: string;
  detail: Locator;
  narrow: boolean;
}) {
  await expect(row).toHaveCSS('display', narrow ? 'grid' : 'table-row');
  await row.scrollIntoViewIfNeeded();
  const fields = [
    row.getByText(market, { exact: true }),
    row.getByText(action, { exact: true }),
    row.getByText(status, { exact: true }),
    detail,
  ];
  for (const field of fields) await expect(field).toBeInViewport({ ratio: 0.95 });
  expect(
    await table.evaluate((element) => {
      const scroll = element.parentElement!;
      return scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0;
    }),
  ).toBe(true);
  if (narrow) {
    const time = await row.locator('time').boundingBox();
    for (const field of fields) expect((await field.boundingBox())!.y).toBeLessThan(time!.y);
  } else {
    const header = table.getByRole('columnheader', { name: '추천 상태', exact: true });
    await expect(header).toBeVisible();
    expect((await header.boundingBox())!.width).toBeGreaterThan(1);
  }
}

async function narrowRecommendationPanel(table: Locator) {
  await table.evaluate((element) => {
    element.closest<HTMLElement>('.recommendation-list')!.style.maxWidth = '480px';
  });
}

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== test.info().project.use.baseURL) {
      await route.abort();
      throw new Error('Unexpected external origin');
    }
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: { username: 'fixture-admin' } });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      expect(route.request().method()).toBe('GET');
      expect(url.pathname).toMatch(
        /^\/api\/v1\/(ai-trade-analysis\/recommendations(?:\/[1-9]\d*(?:\/(?:candidates|outcomes))?)?|overview\/(summary|positions|performance|recommendations))$/,
      );
      await route.fulfill({
        contentType: 'application/json',
        body: url.pathname.startsWith('/api/v1/overview/')
          ? overviewFixtureResponse(url)
          : analysisFixtureResponse(url),
      });
    } else await route.continue();
  });
});
test('authenticated API, server filters/pages and historical detail with no demo mixing', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && !r.url().includes('/auth/')) requests.push(r.url());
  });
  await page.goto('/ai-analysis');
  await expect(page.getByRole('table', { name: 'API AI 추천' })).toBeVisible();
  // Development StrictMode can cancel/remount the first list request; no row-level details are fetched.
  expect(requests.length).toBeGreaterThan(0);
  expect(requests.every((url) => new URL(url).pathname.endsWith('/recommendations'))).toBe(true);
  await page.getByRole('button', { name: `${analysisBigId} 추천 상세` }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('실거래 체결 확인 (미체결 잔량 취소)')).toBeVisible();
  const timeframePanel = dialog.locator('details').filter({
    has: page.getByText('추천 대상 KRW-BTC 시간봉 지표 보기', { exact: true }),
  });
  await timeframePanel.locator('summary').click();
  await dialog.getByText('당시 후보 보기', { exact: true }).click();
  await expect(dialog.getByRole('table', { name: 'API 당시 후보' })).toBeVisible();
  await expect(
    timeframePanel.getByText('데이터 품질 일부 구간만 충분 · 읽기 상태 저장 지표 읽기 정상'),
  ).toBeVisible();
  await expect(
    dialog.getByTitle('71.1234567890123456789012345678', { exact: true }).first(),
  ).toHaveText('71.12');
  await expect(dialog.getByText('보유 자산으로 포함', { exact: true })).toBeVisible();
  await expect(dialog.getByText('DETAIL VIEW · DEMO')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: `${analysisBigId} 추천 상세` })).toBeFocused();
  await page.getByRole('button', { name: '다음 추천 페이지' }).click();
  await expect.poll(() => requests.at(-1)).toContain('page=1');
  await page.getByLabel('추천 판단').selectOption('HOLD');
  await page.getByLabel('추천 마켓').fill('KRW-BTC');
  await page.getByRole('button', { name: '조건 적용' }).click();
  await expect.poll(() => requests.at(-1)).toContain('page=0&size=20&market=KRW-BTC&action=HOLD');
  await expect(page.getByRole('table', { name: 'API AI 추천' }).getByText('BUY')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('table', { name: 'API AI 추천' })).toBeVisible();
});
for (const status of [401, 403, 404, 500]) {
  test(`HTTP ${status} is explicit and does not expose raw failure`, async ({ page }) => {
    await page.route('**/api/v1/ai-trade-analysis/**', (route) =>
      route.fulfill({ status, body: 'private SQL error' }),
    );
    await page.goto('/ai-analysis');
    if (status === 401) {
      await expect(page.getByRole('heading', { name: '판단의 근거를, 한눈에' })).toBeVisible();
      await expect(page.getByRole('table', { name: 'API AI 추천' })).toHaveCount(0);
      return;
    }
    await expect(page.getByRole('alert')).toBeVisible();
    await expect(page.getByRole('table')).toHaveCount(0);
    await expect(page.getByText('private SQL error')).toHaveCount(0);
  });
}
test('candidate scope mismatch is blocked without hiding independent execution summary', async ({
  page,
}) => {
  await page.route('**/candidates?*', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        ...analysisPage([analysisCandidate]),
        universe: analysisUniverse,
        scope: { ...analysisDetail.scope, userId: '999' },
      }),
    }),
  );
  await page.goto(`/ai-analysis?recommendation=${analysisBigId}`);
  const dialog = page.getByRole('dialog');
  await dialog.getByText('당시 후보 보기', { exact: true }).click();
  await expect(dialog.getByRole('alert')).toContainText('조회 데이터 연결이 일치하지 않습니다');
  await expect(page.getByRole('table', { name: 'API 당시 후보' })).toHaveCount(0);
  await expect(page.getByText('실거래 체결 확인 (미체결 잔량 취소)')).toBeVisible();
});
test('outcome failure leaves the recommendation and execution visible', async ({ page }) => {
  await page.route('**/outcomes', (route) => route.fulfill({ status: 503 }));
  await page.goto(`/ai-analysis?recommendation=${analysisBigId}`);
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'API 데이터를 조회하지 못했습니다',
  );
  await expect(page.getByText('실거래 체결 확인 (미체결 잔량 취소)')).toBeVisible();
});
test('closing a directly entered recommendation replaces the URL with its list', async ({
  page,
}) => {
  await page.goto('/overview');
  await page.goto(`/ai-analysis?recommendation=${analysisBigId}`);
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page).toHaveURL(/\/ai-analysis$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/overview$/);
});
test('Overview actual link enters API mode with expected scope', async ({ page }) => {
  await page.goto('/overview');
  await page
    .getByRole('link', { name: /실제 추천 상세/ })
    .first()
    .click();
  await expect(page).toHaveURL(/ai-analysis\?recommendation=/);
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    '조회 데이터 연결이 일치하지 않습니다',
  );
  await expect(page.getByText('DETAIL VIEW · DEMO')).toHaveCount(0);
});
for (const width of [375, 1440]) {
  test(`restores the Overview recommendation list from detail at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const recommendations = Array.from({ length: 22 }, (_, index) => ({
      ...analysisRecommendation,
      id: String(100 + index),
      action: index === 0 ? 'SELL' : 'BUY',
      status: index === 20 ? 'UNRECOGNIZED' : 'APPROVAL_EXPIRED',
    }));
    const last = recommendations[21];

    await page.route('**/api/v1/overview/recommendations?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      const action = params.get('action');
      const rows = recommendations.filter((row) => !action || row.action === action);
      return route.fulfill({
        json: {
          ...analysisPage(rows, Number(params.get('page')), Number(params.get('size'))),
          scope: overviewScope,
        },
      });
    });
    await page.route(`**/api/v1/ai-trade-analysis/recommendations/${last.id}`, (route) =>
      route.fulfill({
        json: {
          ...analysisDetail,
          scope: overviewScope,
          recommendation: last,
          universe: { status: 'NO_REFERENCE', analysisRunId: null, selectedCandidateId: null },
          selectedCandidate: null,
          approvals: [],
          executionAttempts: [],
          order: null,
        },
      }),
    );
    await page.route(`**/api/v1/ai-trade-analysis/recommendations/${last.id}/outcomes`, (route) =>
      route.fulfill({
        json: { scope: overviewScope, recommendationId: last.id, items: [], pendingHorizons: [] },
      }),
    );

    await page.goto('/overview');
    const action = page.getByLabel('추천 action');
    const size = page.getByLabel('추천 페이지 크기');
    const table = page.getByRole('table', { name: 'API 최근 추천' });
    const pager = page.getByRole('navigation', { name: '추천 페이지 이동' });
    const recommendationLink = page.getByRole('link', { name: `${last.id} 실제 추천 상세` });
    const targetRow = table.getByRole('row').filter({ has: recommendationLink });
    const dialog = page.getByRole('dialog');

    await expect(table).toBeVisible();
    // Dispatch both changes before React Router can render the first history update.
    await action.evaluate((actionSelect) => {
      const sizeSelect = document.querySelector<HTMLSelectElement>(
        'select[aria-label="추천 페이지 크기"]',
      )!;
      (actionSelect as HTMLSelectElement).value = 'BUY';
      actionSelect.dispatchEvent(new Event('change', { bubbles: true }));
      sizeSelect.value = '20';
      sizeSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(action).toHaveValue('BUY');
    await expect(size).toHaveValue('20');
    await expect(pager.getByText('총 21건 · 1 / 2 페이지')).toBeVisible();
    await expect(table.getByText('알 수 없는 상태', { exact: true })).toBeVisible();
    await expect(table.getByText('UNRECOGNIZED', { exact: true })).toHaveCount(0);
    await pager.getByRole('button', { name: '다음 추천 페이지' }).click();

    const layout = {
      table,
      row: targetRow,
      market: last.market,
      action: 'BUY',
      status: '승인 만료',
      detail: recommendationLink,
    };
    await expectRecommendationListLayout({ ...layout, narrow: width === 375 });
    await page.screenshot({ path: testInfo.outputPath('overview-recommendation-list.png') });

    for (const close of [
      () => page.goBack(),
      () => dialog.getByRole('button', { name: '닫기' }).click(),
    ]) {
      await expect(targetRow.getByText('승인 만료', { exact: true })).toBeVisible();
      await recommendationLink.click();
      await expect(dialog.getByText('추천 상태: 승인 만료', { exact: true })).toBeVisible();
      await close();
      await expect(page).toHaveURL(/\/overview$/);
      await expect(action).toHaveValue('BUY');
      await expect(size).toHaveValue('20');
      await expect(pager.getByText('총 21건 · 2 / 2 페이지')).toBeVisible();
      await expect(recommendationLink).toBeVisible();
    }
    if (width === 1440) {
      await narrowRecommendationPanel(table);
      await expectRecommendationListLayout({ ...layout, narrow: true });
    }
  });

  test(`keeps the filtered AI analysis recommendation list at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const recommendations = Array.from({ length: 22 }, (_, index) => ({
      ...analysisRecommendation,
      id: String(200 + index),
      action: index === 0 ? 'BUY' : 'HOLD',
      status: index === 0 ? 'CREATED' : 'HOLD',
    }));
    const target = recommendations[21];
    const listQueries: string[] = [];
    await page.route('**/api/v1/ai-trade-analysis/recommendations?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      listQueries.push(params.toString());
      const rows = recommendations.filter(
        (row) =>
          (!params.get('action') || row.action === params.get('action')) &&
          (!params.get('market') || row.market === params.get('market')),
      );
      return route.fulfill({
        json: analysisPage(rows, Number(params.get('page')), Number(params.get('size'))),
      });
    });
    await page.goto('/ai-analysis');
    const table = page.getByRole('table', { name: 'API AI 추천' });
    const actionFilter = page.getByLabel('추천 판단');
    const marketFilter = page.getByLabel('추천 마켓');
    const periodStart = page.getByLabel('추천 기간 시작 · KST');
    const pager = page.getByRole('navigation', { name: '추천 페이지 이동' });
    const detail = page.getByRole('button', { name: `${target.id} 추천 상세`, exact: true });
    const row = table.getByRole('row').filter({ has: detail });
    const dialog = page.getByRole('dialog');
    const from = '2025-12-01T09:00';

    await actionFilter.selectOption('HOLD');
    await marketFilter.fill(target.market);
    await periodStart.fill(from);
    await page.getByRole('button', { name: '조건 적용', exact: true }).click();
    await expect(pager).toContainText('총 21건 · 1 / 2 페이지');
    await pager.getByRole('button', { name: '다음 추천 페이지', exact: true }).click();
    await expect(pager).toContainText('총 21건 · 2 / 2 페이지');
    const expectedQuery = {
      page: '1',
      size: '20',
      action: 'HOLD',
      market: target.market,
      from: '2025-12-01T00:00:00.000Z',
    };
    expect(Object.fromEntries(new URLSearchParams(listQueries.at(-1)))).toMatchObject(
      expectedQuery,
    );

    const layout = { table, row, market: target.market, action: 'HOLD', status: '관망', detail };
    await expectRecommendationListLayout({ ...layout, narrow: width === 375 });
    await page.screenshot({ path: testInfo.outputPath('analysis-recommendation-list.png') });
    for (const close of [
      () => page.goBack(),
      () => dialog.getByRole('button', { name: '닫기', exact: true }).click(),
    ]) {
      await detail.click();
      await expect(dialog.getByText('추천 상태: 관망', { exact: true })).toBeVisible();
      await close();
      await expect(dialog).toHaveCount(0);
      await expect(page).toHaveURL(/\/ai-analysis$/);
      await expect(actionFilter).toHaveValue('HOLD');
      await expect(marketFilter).toHaveValue(target.market);
      await expect(periodStart).toHaveValue(from);
      await expect(pager).toContainText('총 21건 · 2 / 2 페이지');
      await expect(detail).toBeVisible();
      expect(Object.fromEntries(new URLSearchParams(listQueries.at(-1)))).toMatchObject(
        expectedQuery,
      );
    }
    if (width === 1440) {
      await narrowRecommendationPanel(table);
      await expectRecommendationListLayout({ ...layout, narrow: true });
    }
  });

  test(`distinguishes recommendation, approval, attempt and order states at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const recommendation = { ...analysisDetail.recommendation, status: 'LIVE_EXECUTED' };
    const unknown = { ...recommendation, id: '42', status: 'LIVE_EXECUTION_UNKNOWN' };
    const expired = { ...recommendation, id: '43', status: 'APPROVAL_EXPIRED' };
    await page.route('**/recommendations?*', (route) =>
      route.fulfill({ json: analysisPage([recommendation, unknown, expired]) }),
    );
    await page.route(`**/recommendations/${analysisBigId}`, (route) =>
      route.fulfill({ json: { ...analysisDetail, recommendation } }),
    );
    await page.route('**/recommendations/42', (route) =>
      route.fulfill({
        json: {
          ...analysisDetail,
          recommendation: unknown,
          executionAttempts: [],
          order: {
            ...analysisDetail.order,
            recommendationId: unknown.id,
            status: 'LIVE_UNKNOWN',
            executedQuantity: null,
            executedFundsKrw: null,
            averageExecutionPrice: null,
            paidFee: null,
            remainingQuantity: null,
            tradesCount: null,
            executionSyncedAt: null,
          },
        },
      }),
    );
    await page.route('**/recommendations/43', (route) =>
      route.fulfill({
        json: {
          ...analysisDetail,
          recommendation: expired,
          approvals: [{ ...analysisDetail.approvals[0], status: 'EXPIRED', approvedAt: null }],
          executionAttempts: [],
          order: null,
        },
      }),
    );

    await page.goto('/ai-analysis');
    const list = page.getByRole('table', { name: 'API AI 추천' });
    for (const label of ['실거래 체결', '실거래 결과 미확정', '승인 만료']) {
      await expect(list.getByRole('cell', { name: label, exact: true })).toBeVisible();
    }

    const dialog = page.getByRole('dialog');
    const execution = dialog.locator('section').filter({
      has: page.getByRole('heading', { name: '승인 · 주문 시도 · 체결 기록' }),
    });
    await list.getByRole('button', { name: `${analysisBigId} 추천 상세` }).click();
    await expect(execution).toContainText('추천 상태: 실거래 체결');
    await expect(execution).toContainText('승인 요청 9501 · 승인됨');
    await expect(execution).toContainText('실행 성공');
    const cancelledRemainder = execution.getByText('실거래 체결 확인 (미체결 잔량 취소)', {
      exact: true,
    });
    await expect(cancelledRemainder).toBeVisible();
    await expect(execution).not.toContainText('LIVE_EXECUTED_CANCELLED');
    await cancelledRemainder.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`잔량-취소-${width}.png`) });
    await page.keyboard.press('Escape');

    await list.getByRole('button', { name: '42 추천 상세' }).click();
    const unconfirmed = execution.getByText('실거래 결과 미확정', { exact: true });
    await expect(unconfirmed).toBeVisible();
    await expect(execution).toContainText('최종 체결 결과는 아직 확인되지 않았습니다.');
    await expect(execution).not.toContainText('검증된 주문 기록 없음');
    await unconfirmed.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`결과-미확정-${width}.png`) });
    await page.keyboard.press('Escape');

    await list.getByRole('button', { name: '43 추천 상세' }).click();
    await expect(execution).toContainText('추천 상태: 승인 만료');
    await expect(execution).toContainText('승인 요청 9501 · 승인 만료');
    await expect(execution.getByText('검증된 실행 시도 없음')).toBeVisible();
    const missing = execution.getByText('검증된 주문 기록 없음');
    await expect(missing).toBeVisible();
    await expect(execution).not.toContainText('실거래 결과 미확정');
    await missing.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath(`기록-없음-${width}.png`) });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  });

  test(`shows evaluation timing, stored reasons and completed outcomes at ${width}px`, async ({
    page,
  }, info) => {
    await page.setViewportSize({ width, height: 900 });
    let beforeTarget = true;
    await page.route(`**/recommendations/${analysisBigId}/outcomes`, (route) => {
      expect(route.request().method()).toBe('GET');
      return route.fulfill({
        json: {
          scope: analysisDetail.scope,
          recommendationId: analysisBigId,
          items: [
            {
              horizonMinutes: 60,
              evaluationStatus: 'COMPLETE',
              referencePrice: '100',
              endPrice: beforeTarget ? '102' : '100',
              marketReturnPercentage: beforeTarget ? '2.000000000000' : '0.000000000000',
              directionalResult: beforeTarget ? 'WIN' : 'FLAT',
              reasonCode: null,
            },
            {
              horizonMinutes: 240,
              evaluationStatus: 'PARTIAL',
              referencePrice: null,
              endPrice: null,
              marketReturnPercentage: null,
              directionalResult: null,
              reasonCode: beforeTarget ? 'EXACT_CANDIDATE_UNAVAILABLE' : 'private diagnostic',
            },
          ],
          pendingHorizons: beforeTarget
            ? [{ horizonMinutes: 1440, targetAt: '2026-01-02T00:00:00Z' }]
            : [],
        },
      });
    });
    await page.goto(`/ai-analysis?recommendation=${analysisBigId}`);
    const table = page.getByRole('table', { name: '추천 이후 시장 변화' });
    const complete = table.getByRole('row', { name: /^1시간 / });
    const partial = table.getByRole('row', { name: /^4시간 / });
    const last = table.getByRole('row', { name: /^24시간 / });
    await expect(complete).toContainText('평가 완료');
    await expect(complete.getByText('2%', { exact: true })).toBeVisible();
    await expect(complete).toContainText('추천 방향 일치');
    await expect(partial).toContainText('평가 불가');
    await expect(partial.getByText('추천 당시 후보 기록을 확인할 수 없습니다')).toBeVisible();
    await expect(last).toContainText('평가 기준 시각 전');
    await expect(last.locator('time')).toHaveText(/2026\.01\.02 09:00\s+KST/);
    await expect(last.getByText('평가 미기록')).toHaveCount(0);
    await expect(complete).toHaveCSS('display', width === 375 ? 'grid' : 'table-row');
    const region = page.getByRole('region', { name: '시장 변화 표' });
    const checkNarrowLayout = async () => {
      await expect(complete).toHaveCSS('display', 'grid');
      const fitsWithoutScrolling = await region.evaluate(
        (scroll) => scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0,
      );
      expect(fitsWithoutScrolling).toBe(true);
      const change = complete.getByText('2%', { exact: true });
      const status = complete.getByText('평가 완료', { exact: true });
      const price = complete.getByText('102', { exact: true });
      const direction = complete.getByText('추천 방향 일치', { exact: true });
      await complete.scrollIntoViewIfNeeded();
      await expect(change).toBeInViewport({ ratio: 1 });
      await expect(status).toBeInViewport({ ratio: 1 });
      for (const value of [change, status]) {
        expect((await value.boundingBox())!.y).toBeLessThan((await price.boundingBox())!.y);
        expect((await value.boundingBox())!.y).toBeLessThan((await direction.boundingBox())!.y);
      }
      const reason = partial.getByText('추천 당시 후보 기록을 확인할 수 없습니다');
      const evaluation = partial.getByText('평가 불가', { exact: true });
      expect((await reason.boundingBox())!.y).toBeGreaterThan((await evaluation.boundingBox())!.y);
    };
    if (width === 375) {
      await checkNarrowLayout();
    } else {
      await expect(table.getByRole('columnheader')).toHaveText([
        '추천 후',
        '평가 상태',
        '추천 기준 가격 (KRW)',
        '평가 시점 가격 (KRW)',
        '시장 변화율',
        '추천 방향',
      ]);
    }
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await region.screenshot({ path: info.outputPath(`outcome-statuses-${width}.png`) });
    if (width === 1440) {
      const section = region.locator('..');
      await section.evaluate((element) => ((element as HTMLElement).style.maxWidth = '420px'));
      await checkNarrowLayout();
      await section.evaluate((element) =>
        (element as HTMLElement).style.removeProperty('max-width'),
      );
    }

    beforeTarget = false;
    await page.getByRole('button', { name: '상세 새로고침' }).click();
    await expect(complete.getByText('0%', { exact: true })).toBeVisible();
    await expect(complete).toContainText('가격 변동 없음');
    await expect(last).toContainText('평가 미기록');
    await expect(last.getByText('평가 기준 시각 전')).toHaveCount(0);
    await expect(last.getByText('0%', { exact: true })).toHaveCount(0);
    await expect(partial.getByText('0%', { exact: true })).toHaveCount(0);
    await expect(partial).toContainText('사유 미기록');
    await expect(partial.getByText('private diagnostic')).toHaveCount(0);
    await region.screenshot({ path: info.outputPath(`outcome-unrecorded-${width}.png`) });
  });
}

for (const width of [375, 800, 1440]) {
  test(`API ${width}px dark/light, keyboard and no page overflow`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route(`**/recommendations/${analysisBigId}`, (route) =>
      route.fulfill({
        json: {
          ...analysisDetail,
          analysis: { ...analysisDetail.analysis, runType: 'AI_RECOMMENDATION' },
          selectedCandidate: {
            ...analysisCandidate,
            features: {
              ...analysisCandidate.features,
              projectionStatus: 'PARTIAL',
              timeframes: analysisCandidate.features.timeframes.map((frame) =>
                frame.timeframe === '1d'
                  ? { ...frame, dataQuality: null, invalidFields: ['data_quality'] }
                  : frame,
              ),
            },
          },
        },
      }),
    );
    await page.setViewportSize({ width, height: 1000 });
    await page.goto('/ai-analysis');
    await expect(page.getByRole('table', { name: 'API AI 추천' })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({ path: info.outputPath('analysis-api-dark.png'), fullPage: true });
    await page.getByRole('button', { name: '라이트 모드로 전환' }).click();
    await expect(page.locator('html')).toHaveClass('light');
    const market = page.getByRole('button', { name: `KRW-BTC · 추천 ${analysisBigId} 보기` });
    await market.click();
    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByText(`추천 ${analysisBigId} · 분석 실행 6001 · KRW-BTC · 매수`),
    ).toBeVisible();
    await expect(
      dialog.getByText('파이프라인 ID pipeline-5001 · AI 추천 분석 · 사람 승인 모드 · 분석 성공'),
    ).toBeVisible();
    await expect(dialog.getByText(/주문 9701 · 실거래\(LIVE\) · 매수 · 시장가/)).toBeVisible();
    await expect(dialog.getByText(/모델 fixture-model/)).toBeVisible();
    const mainHeadings = dialog.getByRole('heading', { level: 3 }).filter({
      hasText: /^(최종 판단 사유|승인 · 주문 시도 · 체결 기록|추천 이후 시장 변화)/,
    });
    await expect(mainHeadings).toHaveText([
      '최종 판단 사유 · 애플리케이션 안전 규칙 반영',
      '승인 · 주문 시도 · 체결 기록',
      '추천 이후 시장 변화',
    ]);
    const frameToggle = dialog.getByText('추천 대상 KRW-BTC 시간봉 지표 보기', { exact: true });
    const candidatesToggle = dialog.getByText('당시 후보 보기', { exact: true });
    const timeframePanel = dialog.locator('details').filter({
      has: page.getByText('추천 대상 KRW-BTC 시간봉 지표 보기', { exact: true }),
    });
    const frame = timeframePanel.getByRole('heading', { name: 'KRW-BTC · 저장된 다중 시간봉' });
    const candidates = dialog.getByRole('table', { name: 'API 당시 후보' });
    await expect(frameToggle).toBeVisible();
    await expect(candidatesToggle).toBeVisible();
    await expect(frame).toBeHidden();
    await expect(candidates).toBeHidden();
    await page.screenshot({ path: info.outputPath('analysis-detail-light.png') });
    await candidatesToggle.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('analysis-evidence-collapsed.png') });

    await frameToggle.press('Enter');
    await expect(frame).toBeVisible();
    await expect(
      timeframePanel.getByText('데이터 품질 일부 구간만 충분 · 읽기 상태 일부 항목 읽기 불가'),
    ).toBeVisible();
    await expect(timeframePanel.getByRole('heading', { name: '15m · 상승 우위' })).toBeVisible();
    await expect(timeframePanel.getByText('데이터 품질 충분 · 봉 수 50')).toBeVisible();
    await expect(timeframePanel.getByText('데이터 품질 미기록 · 봉 수 3')).toBeVisible();
    await frame.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('analysis-timeframes-expanded.png') });
    await frameToggle.press('Enter');
    await expect(frame).toBeHidden();

    await candidatesToggle.click();
    await expect(candidates).toBeVisible();
    await expect(candidates.getByRole('columnheader', { name: '매수 / 매도' })).toBeVisible();
    await expect(candidates.getByText('순위로 선정', { exact: true })).toBeVisible();
    await expect(candidates.getByText('보유 자산으로 포함', { exact: true })).toBeVisible();
    const selected = candidates
      .getByRole('row')
      .filter({ has: page.getByText('추천 대상', { exact: true }) });
    const featuresToggle = selected.getByRole('button', { name: /^KRW-BTC 지표 (보기|닫기)$/ });
    const features = candidates.getByRole('heading', { name: 'KRW-BTC · 저장된 다중 시간봉' });
    const expectCandidatesToFit = async () => {
      expect(
        await candidates.evaluate((element) => {
          const scroll = element.parentElement!;
          return scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0;
        }),
      ).toBe(true);
    };
    await expect(candidates.getByRole('columnheader')).toHaveCount(6);
    await expectRecordTableLayout(candidates, width === 375);
    await selected.scrollIntoViewIfNeeded();
    await expect(selected.getByText('추천 대상', { exact: true })).toBeInViewport();
    await expect(featuresToggle).toBeInViewport({ ratio: 1 });
    await expect(featuresToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(features).toBeHidden();
    await expectCandidatesToFit();
    if (width === 375) {
      const cells = selected.getByRole('cell');
      expect((await cells.nth(2).boundingBox())!.y).toBeLessThan(
        (await cells.nth(1).boundingBox())!.y,
      );
      expect((await featuresToggle.boundingBox())!.y).toBeLessThan(
        (await cells.nth(1).boundingBox())!.y,
      );
    }
    await expect(candidates.getByText('추천 대상', { exact: true })).toHaveCount(1);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await candidates.scrollIntoViewIfNeeded();
    await page.screenshot({
      path: info.outputPath('analysis-candidates-indicators-collapsed.png'),
    });
    await featuresToggle.press('Enter');
    await expect(featuresToggle).toHaveAttribute('aria-expanded', 'true');
    await expect(features).toBeVisible();
    await expectRecordTableLayout(candidates, width === 375);
    const detailsRow = candidates.getByRole('row').filter({
      has: page.getByRole('heading', { name: 'KRW-BTC · 저장된 다중 시간봉' }),
    });
    const detailCell = detailsRow.getByRole('cell');
    await expect(detailCell).toHaveAttribute('colspan', '6');
    expect(
      await detailsRow.evaluate((row) =>
        row.previousElementSibling?.textContent?.includes('추천 대상'),
      ),
    ).toBe(true);
    const rowBox = (await detailsRow.boundingBox())!;
    const cellBox = (await detailCell.boundingBox())!;
    const tableBox = (await candidates.boundingBox())!;
    expect(rowBox.width).toBeCloseTo(tableBox.width, 0);
    expect(cellBox.width).toBeGreaterThan(tableBox.width - 25);
    await expectCandidatesToFit();
    await features.scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath('analysis-candidates-indicators-expanded.png') });
    await featuresToggle.press('Space');
    await expect(features).toBeHidden();
    await expect(featuresToggle).toHaveAttribute('aria-expanded', 'false');
    await expect(featuresToggle).toBeFocused();
    await expectCandidatesToFit();
    await candidatesToggle.click();
    await expect(candidates).toBeHidden();
    await page.keyboard.press('Escape');
    await expect(market).toBeFocused();
    expect(await market.evaluate((el) => el.closest('.table-scroll')?.scrollLeft)).toBe(0);
    expect(errors).toEqual([]);
  });
}
test('Vite denies writes, approval/order paths, malformed IDs and extra segments', async ({
  request,
}) => {
  const root = '/api/v1/ai-trade-analysis/recommendations';
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
    expect((await request.fetch(root, { method })).status()).toBe(403);
  for (const path of [
    '/1/approve',
    '/1/orders',
    '/1/reconcile',
    '/1/candidates/2',
    '/01',
    '/0',
    '/-1',
  ])
    expect((await request.get(root + path)).status()).toBe(403);
});
