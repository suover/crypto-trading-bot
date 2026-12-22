import { expect, test } from '@playwright/test';
import {
  analysisBigId,
  analysisFixtureResponse,
  analysisScope,
} from '../src/test/analysis-api-fixtures';
import {
  observedAt,
  overviewFixtureResponse,
  overviewPositions,
  overviewScope,
  overviewSummary,
  performanceRow,
} from '../src/test/overview-api-fixtures';
import { referenceId, snapshotWeightsBody } from '../src/test/research-api-fixtures';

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
        /^\/api\/v1\/overview\/(summary|positions|performance|recommendations)$/,
      );
      await route.fulfill({ contentType: 'application/json', body: overviewFixtureResponse(url) });
    } else await route.continue();
  });
});

test('session-selected API, exact values, server filters/pages and reload', async ({ page }) => {
  const urls: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/') && !r.url().includes('/auth/')) urls.push(r.url());
  });
  await page.goto('/overview');
  const positions = page.getByRole('table', { name: 'API 보유 자산' });
  await expect(positions.getByRole('columnheader', { name: '평가 기준 가격' })).toBeVisible();
  const valuation = page.getByRole('article').filter({ hasText: '총 계좌 평가금액' });
  await expect(valuation).toContainText('평가 기준 시각 · 2026.01.04 09:00 KST');
  await expect(valuation.locator('time')).toHaveAttribute('datetime', observedAt);
  await expect(page.getByText('12,345,678,901,234,567,890원', { exact: true })).toBeVisible();
  await page.getByText('계좌 평가·성과 집계 상세', { exact: true }).click();
  await expect(
    page.getByText('12,345,678,901,234,567,890.123456789원', { exact: true }),
  ).toBeVisible();
  await page.getByText('계좌 평가·성과 집계 상세', { exact: true }).click();
  await expect(
    page
      .getByRole('table', { name: 'API 보유 자산' })
      .getByRole('cell')
      .filter({ hasText: '0.0000000001' }),
  ).toHaveCount(3);
  await expect(page.getByText('계산 대상 제외')).toBeVisible();
  await expect(page.locator('a[href*="analysis="]')).toHaveCount(0);
  await page.getByRole('button', { name: '다음 성과 페이지' }).click();
  await expect.poll(() => urls.at(-1)).toContain('performance?page=1');
  await page.getByLabel('성과 기간 시작 · KST').fill('2026-01-01T09:00');
  await page.getByLabel('성과 기간 종료 · KST').fill('2026-01-03T09:00');
  await page.getByRole('button', { name: '기간 적용' }).click();
  await expect.poll(() => urls.at(-1)).toContain('from=2026-01-01T00%3A00%3A00.000Z');
  expect(urls.at(-1)).toContain('page=0');
  await page.getByRole('button', { name: '다음 추천 페이지' }).click();
  await expect.poll(() => urls.at(-1)).toContain('recommendations?page=1');
  await page.getByLabel('추천 action').selectOption('HOLD');
  await expect.poll(() => urls.at(-1)).toContain('action=HOLD');
  await expect(page.getByRole('table', { name: 'API 최근 추천' }).getByText('BUY')).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole('table', { name: 'API 보유 자산' })).toBeVisible();
});

for (const width of [375, 1440]) {
  test.describe(`stored holdings at ${width}px`, () => {
    test.use({ hasTouch: width === 375, viewport: { width, height: 900 } });
    test('shows price sources and exact values on both screens', async ({ page }, testInfo) => {
      const [priced, unpriced, excluded] = overviewPositions.items;
      const cases = [
        {
          position: { ...priced, avgBuyPrice: '100.1234567891' },
          label: '저장된 시장 가격',
        },
        { position: unpriced, label: '가격 확인 불가' },
        {
          position: { ...excluded, markPrice: '0.0325123456', marketValueKrw: '0.0000000001' },
          label: '정책상 평가 제외',
        },
        {
          position: {
            ...priced,
            id: '3004',
            currency: 'ETH',
            market: 'KRW-ETH',
            priceSource: 'COINGECKO',
          },
          label: 'CoinGecko 가격',
        },
        {
          position: {
            ...priced,
            id: '3005',
            currency: 'XRP',
            market: 'KRW-XRP',
            priceSource: null,
          },
          label: '출처 미기록',
        },
        {
          position: {
            ...priced,
            id: '3006',
            currency: 'TRX',
            market: 'KRW-TRX',
            priceSource: 'NEW_SOURCE',
          },
          label: '알 수 없는 가격 출처',
        },
      ];
      await page.route('**/api/v1/overview/positions*', (route) => {
        expect(route.request().method()).toBe('GET');
        return route.fulfill({
          json: { ...overviewPositions, items: cases.map(({ position }) => position) },
        });
      });
      for (const path of ['/overview', '/portfolio']) {
        await page.goto(path);
        const holdings = page.getByRole('table', { name: 'API 보유 자산' });
        const savedAt = page.getByText('마지막 저장 평가 ·', { exact: false });
        await expect(savedAt).toHaveText('마지막 저장 평가 · 2026.01.04 09:00 KST');
        await expect(savedAt.locator('time')).toHaveAttribute('datetime', observedAt);
        const assetRow = (currency: string) =>
          holdings.getByRole('row').filter({
            has: page.getByRole('cell', { name: new RegExp(`^${currency}\\b`) }),
          });
        for (const { position, label } of cases) {
          const source = assetRow(position.currency).getByText(label, { exact: true });
          await source.scrollIntoViewIfNeeded();
          await expect(source).toBeInViewport({ ratio: 0.95 });
        }
        await expect(assetRow('APENFT')).toContainText('평가 불가');
        await expect(assetRow('QI')).toContainText('계산 대상 제외');
        const qi = assetRow('QI');
        const markPrice = qi.getByTitle('0.0325123456원');
        const marketValue = qi.getByTitle('0.0000000001원');
        await expect(markPrice).toHaveText('0.0325원');
        await expect(marketValue).toHaveText('1원 미만');
        const outside = await holdings.evaluate((table) => {
          const scroll = table.parentElement!;
          return scroll.scrollWidth > scroll.clientWidth;
        });
        expect(outside).toBe(false);
        if (width === 375) {
          await markPrice.scrollIntoViewIfNeeded();
          await expect(markPrice).toBeInViewport({ ratio: 0.99 });
          await expect(marketValue).toBeInViewport({ ratio: 0.99 });
          await expect(qi.getByText('평가 기준 가격')).toBeVisible();
          await expect(qi.getByText('평가금액')).toBeVisible();
        } else {
          await expect(holdings.getByRole('columnheader', { name: '추정 원가' })).toBeVisible();
        }
        await expect(assetRow('XRP').getByTitle('1,000원')).toHaveText('1,000원');
        await expect(holdings).not.toContainText(
          /MARKET_SNAPSHOT|COINGECKO|UNAVAILABLE|POLICY_EXCLUDED|NEW_SOURCE/,
        );
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        const qiToggle = qi.getByRole('button', { name: 'QI 자산 상세 보기' });
        const qiDetails = holdings.locator(
          `[id="${await qiToggle.getAttribute('aria-controls')}"]`,
        );
        await expect(qiDetails).toBeHidden();
        if (width === 375) await qiToggle.tap();
        else {
          await qiToggle.focus();
          await qiToggle.press('Enter');
        }
        await expect(qiDetails.getByText('0.0325123456원', { exact: true })).toBeVisible();
        await expect(qiDetails.getByText('0.0000000001원', { exact: true })).toBeVisible();
        await expect(qiDetails.getByText('평균 매수가').locator('..')).toHaveText(
          '평균 매수가미기록',
        );
        await qi.getByRole('button', { name: 'QI 자산 상세 닫기' }).click();
        await expect(qiDetails).toBeHidden();

        const btcToggle = assetRow('BTC').getByRole('button', { name: 'BTC 자산 상세 보기' });
        const btcDetails = holdings.locator(
          `[id="${await btcToggle.getAttribute('aria-controls')}"]`,
        );
        await btcToggle.click();
        await expect(btcDetails.getByText('평균 매수가').locator('..')).toHaveText(
          '평균 매수가100.1234567891원',
        );
        await expect(btcDetails.getByText('추정 원가').locator('..')).toHaveText(
          '추정 원가10,000원',
        );
        await btcDetails.scrollIntoViewIfNeeded();
        await page.screenshot({
          path: testInfo.outputPath(`holdings-details-${path.slice(1)}-${width}.png`),
        });
      }
    });
  });
}

for (const status of [401, 403, 500]) {
  test(`HTTP ${status} without fake fallback`, async ({ page }) => {
    await page.route('**/api/v1/overview/**', (route) =>
      route.fulfill({ status, body: 'private exception' }),
    );
    await page.goto('/overview');
    if (status === 401) {
      await expect(
        page.getByRole('heading', { name: '시장을 읽고, 흐름을 한눈에.' }),
      ).toBeVisible();
      await expect(page.getByRole('table', { name: 'API 보유 자산' })).toHaveCount(0);
      return;
    }
    await expect(page.getByRole('alert')).toHaveCount(3);
    await expect(page.getByText('private exception')).toHaveCount(0);
    await expect(page.getByRole('table')).toHaveCount(0);
  });
}
test('snapshot mismatch is bounded, never shown as empty holdings, and can recover', async ({
  page,
}) => {
  let calls = 0,
    mismatch = true;
  await page.route('**/api/v1/overview/positions', (route) => {
    calls++;
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(
        mismatch
          ? {
              ...overviewPositions,
              portfolio: { ...overviewPositions.portfolio, snapshotId: '2' },
              items: [],
            }
          : overviewPositions,
      ),
    });
  });
  await page.goto('/overview');
  await expect(page.getByRole('alert')).toContainText('조회 기준이 변경되었습니다');
  expect(calls).toBe(2);
  await expect(page.getByRole('table', { name: 'API 보유 자산' })).toHaveCount(0);
  mismatch = false;
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByRole('table', { name: 'API 보유 자산' })).toBeVisible();
});
test('partial endpoint failure preserves independent panels; invalid schema is explicit', async ({
  page,
}) => {
  await page.route('**/api/v1/overview/positions', (route) =>
    route.fulfill({ contentType: 'application/json', body: '{}' }),
  );
  await page.goto('/overview');
  await expect(page.getByRole('alert')).toContainText('잘못된 API 데이터');
  await expect(page.getByRole('table', { name: 'API 최근 추천' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '계좌 평가와 성과' })).toBeVisible();
});
test('no portfolio is distinct from a zero valued portfolio', async ({ page }) => {
  await page.route('**/api/v1/overview/summary', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        ...overviewSummary,
        portfolio: null,
        performance: null,
        botPnl: null,
      }),
    }),
  );
  await page.route('**/api/v1/overview/positions', (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ ...overviewPositions, portfolio: null, items: [] }),
    }),
  );
  await page.goto('/overview');
  await expect(page.getByRole('heading', { name: '계좌 snapshot이 없습니다' })).toBeVisible();
  await expect(page.getByText('0원', { exact: true })).toHaveCount(0);
  await expect(page.getByText('평가 기준 시각', { exact: false })).toHaveCount(0);
  await expect(page.getByText('마지막 저장 평가', { exact: false })).toHaveCount(0);
});
for (const width of [375, 1440]) {
  test(`shows Korean performance reasons and baseline zero at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/v1/overview/summary', (route) =>
      route.fulfill({
        json: {
          ...overviewSummary,
          performance: {
            ...performanceRow(93, 'BASELINE'),
            portfolioSnapshotId: overviewSummary.portfolio!.snapshotId,
            periodEndAt: observedAt,
            safeReason: 'REBASELINE_AFTER_VALUATION_POLICY_CHANGE',
          },
        },
      }),
    );
    await page.goto('/overview');
    await page.getByText('계좌 평가·성과 집계 상세', { exact: true }).click();
    const summaryReason = page.getByText(/자산 평가 기준이 바뀌어 새 기준점을 설정했습니다/);
    await expect(summaryReason).toContainText('누적 수익률 0% (기준점 값)');
    await summaryReason.scrollIntoViewIfNeeded();
    await expect(summaryReason).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath(`performance-reason-summary-${width}.png`) });

    const table = page.getByRole('table', { name: 'API 성과 이력' });
    const partial = table.getByRole('row').filter({ has: page.getByText('1092', { exact: true }) });
    const partialReason = partial.getByText(
      '계좌 평가 자료가 불완전해 수익률을 계산하지 못했습니다',
      {
        exact: true,
      },
    );
    await partialReason.scrollIntoViewIfNeeded();
    await expect(partialReason).toBeInViewport({ ratio: 1 });
    const baseline = table
      .getByRole('row')
      .filter({ has: page.getByText('1093', { exact: true }) });
    await expect(baseline).toContainText(
      '성과를 계산할 수 없던 구간 이후 새 기준점을 설정했습니다',
    );
    const cumulative = baseline.getByRole('cell', { name: /^0%\s*기준점 값$/ });
    await cumulative.scrollIntoViewIfNeeded();
    await expect(cumulative).toBeInViewport({ ratio: 1 });
    await expect(page.locator('body')).not.toContainText(
      /NAV_INCOMPLETE|REBASELINE_AFTER_PARTIAL_GAP|REBASELINE_AFTER_VALUATION_POLICY_CHANGE/,
    );
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: testInfo.outputPath(`performance-reason-history-${width}.png`) });
  });

  test(`performance rates and inline cash flows fit at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.route('**/api/v1/overview/performance*', (route) => {
      const data = JSON.parse(overviewFixtureResponse(new URL(route.request().url())));
      const items = data.items.map((entry: ReturnType<typeof performanceRow>) =>
        entry.portfolioSnapshotId === '1094'
          ? {
              ...entry,
              externalInflowKrw: '20000.0000000001',
              externalOutflowKrw: '25000',
              netExternalFlowKrw: '-4999.9999999999',
            }
          : entry,
      );
      return route.fulfill({ json: { ...data, items } });
    });
    await page.goto('/overview');
    const table = page.getByRole('table', { name: 'API 성과 이력' });
    const row = (id: string) =>
      table.getByRole('row').filter({ has: page.getByText(id, { exact: true }) });
    const complete = row('1094');
    await expect(complete).toHaveCSS('display', width === 375 ? 'grid' : 'table-row');
    if (width === 375) {
      await expect(complete.getByText('기간 수익률', { exact: true })).toBeVisible();
      await expect(complete.getByText('누적 수익률', { exact: true })).toBeVisible();
    } else {
      await expect(table.getByRole('columnheader', { name: 'Index', exact: true })).toBeVisible();
    }
    await complete.scrollIntoViewIfNeeded();
    const returns = complete.getByTitle('1.123456789%', { exact: true });
    await expect(returns).toHaveCount(2);
    for (const value of await returns.all()) {
      await expect(value).toHaveText('1.12%');
      await expect(value).toBeInViewport({ ratio: 0.99 });
    }
    expect(
      await table.evaluate((table) => {
        const scroll = table.parentElement!;
        return scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0;
      }),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`performance-history-${width}.png`) });

    const detail = table.getByRole('region', { name: '입출금 반영 내역' });
    for (const [id, values] of [
      ['1094', ['20,000.0000000001원', '25,000원', '-4,999.9999999999원']],
      ['1091', ['0원', '0원', '0원']],
      ['1092', ['확인 불가', '확인 불가', '확인 불가']],
      ['1093', []],
    ] as const) {
      const toggle = row(id).getByRole('button', { name: '입출금 반영 내역', exact: true });
      await toggle.press('Enter');
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(detail).toBeVisible();
      const detailId = await toggle.getAttribute('aria-controls');
      expect(await row(id).evaluate((tr) => tr.nextElementSibling?.id)).toBe(detailId);
      await expect(detail.locator('.overview-cash-flow-amounts dd')).toHaveText([...values]);
      if (id === '1093') {
        await expect(detail.getByText('수익률을 계산한 기간이 없습니다.')).toBeVisible();
        await expect(row(id).getByRole('cell', { name: /^0%\s*기준점 값$/ })).toBeVisible();
      }
      if (id === '1094') {
        const index = table.locator(`[id="${detailId}"]`).getByText('성과 지수', { exact: true });
        if (width === 375) await expect(index).toBeVisible();
        else await expect(index).toBeHidden();
        await detail.scrollIntoViewIfNeeded();
        await expect(detail).toBeInViewport({ ratio: 0.99 });
        await page.screenshot({
          path: testInfo.outputPath(`performance-history-flows-${width}.png`),
        });
      }
      await toggle.click();
      await expect(detail).toHaveCount(0);
    }
  });

  test(`API ${width}px dark/light and keyboard with no page overflow`, async ({
    page,
  }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 1000 });
    const portfolio = {
      ...overviewSummary.portfolio!,
      valuationStatus: 'COMPLETE',
      totalValueKrw: '94156.70032481',
      cashTotalKrw: '53152.37914832',
    };
    await page.route('**/api/v1/overview/summary', (route) =>
      route.fulfill({
        json: {
          ...overviewSummary,
          portfolio,
          performance: {
            ...overviewSummary.performance!,
            performanceStatus: 'COMPLETE',
            cumulativeReturnPercentage: '-17.3294430393',
            performanceIndex: '82.6705569607',
            safeReason: null,
          },
          botPnl: { ...overviewSummary.botPnl!, recognizedRealizedPnlKrw: '737.6118760488' },
        },
      }),
    );
    await page.route('**/api/v1/overview/positions', (route) =>
      route.fulfill({
        json: {
          ...overviewPositions,
          portfolio,
          items: [{ ...overviewPositions.items[0], marketValueKrw: '0.00030504' }],
        },
      }),
    );
    await page.goto('/overview');
    await expect(page.getByRole('table', { name: 'API 성과 이력' })).toBeVisible();
    await expect(page.getByText('94,157원', { exact: true })).toBeVisible();
    await expect(page.getByText('-17.33%', { exact: true })).toBeVisible();
    await expect(page.getByText('+738원', { exact: true })).toBeVisible();
    await expect(page.getByTitle('0.00030504원')).toHaveText('1원 미만');
    await expect(page.getByText('평가가 가능한 자산과 현금의 합계', { exact: true })).toHaveCount(
      0,
    );
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await page.screenshot({ path: testInfo.outputPath('overview-api-dark.png') });
    await page.getByRole('button', { name: '라이트 모드로 전환' }).click();
    await expect(page.locator('html')).toHaveClass('light');
    await page.screenshot({ path: testInfo.outputPath('overview-api-light.png'), fullPage: true });
    await page.getByLabel('추천 action').focus();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    const operationsGuide = page.locator('section').filter({
      has: page.getByRole('heading', { name: '운영 기록', exact: true }),
    });
    await expect(operationsGuide).toContainText('저장된 AI 분석 실행 이력과 운영 알림');
    await operationsGuide.screenshot({ path: testInfo.outputPath('operations-guide.png') });
    const empty = { scope: overviewScope, items: [], generatedAt: observedAt };
    await page.route('**/api/v1/operations/analysis-runs', (route) =>
      route.fulfill({ json: { ...empty, nextCursor: null } }),
    );
    await page.route('**/api/v1/operations/alerts?*', (route) =>
      route.fulfill({ json: { ...empty, page: 0, size: 20, totalPages: 0, totalElements: 0 } }),
    );
    await operationsGuide.getByRole('link', { name: '운영 모니터링 보기' }).click();
    await expect(page).toHaveURL(/\/operations$/);
    await expect(
      page.getByRole('heading', { name: 'AI 분석 실행 이력', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('heading', { name: '운영 알림', exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test(`shows ranking policy per market selection attempt at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const attempt = {
      stage: 'MARKET_UNIVERSE',
      status: 'SUCCESS',
      startedAt: observedAt,
      finishedAt: '2026-01-04T00:00:02Z',
      recommendations: [],
    };
    const pipelineRunId = 'fixture-policy-retries';
    const empty = { scope: overviewScope, generatedAt: observedAt, items: [] };
    await page.route(/\/api\/v1\/operations\/analysis-runs(?:\?.*)?$/, (route) =>
      route.fulfill({
        json: {
          ...empty,
          nextCursor: null,
          items: [
            {
              pipelineRunId,
              firstStartedAt: observedAt,
              records: [
                { ...attempt, id: '1', status: 'FAILED', rankingPolicy: { mode: 'FULL_LIVE' } },
                {
                  ...attempt,
                  id: '2',
                  status: 'STARTED',
                  finishedAt: null,
                  rankingPolicy: { mode: 'BASELINE' },
                },
                {
                  ...attempt,
                  id: '3',
                  rankingPolicy: {
                    mode: 'BASELINE',
                    universeMode: 'DYNAMIC',
                    replaySnapshotId: referenceId,
                  },
                },
                { ...attempt, id: '4', rankingPolicy: { universeMode: 'STATIC' } },
                { ...attempt, id: '5' },
              ],
            },
          ],
        },
      }),
    );
    await page.route('**/api/v1/operations/alerts?*', (route) =>
      route.fulfill({ json: { ...empty, page: 0, size: 20, totalPages: 0, totalElements: 0 } }),
    );
    await page.route(`**/api/v1/research/snapshots/${referenceId}`, (route) => {
      expect(route.request().method()).toBe('GET');
      return route.fulfill({ contentType: 'application/json', body: snapshotWeightsBody() });
    });
    await page.goto('/operations');
    const run = page.locator('.analysis-run').filter({
      has: page.getByText(pipelineRunId, { exact: true }),
    });
    await run.locator('summary').click();
    const rows = run.getByRole('row', { name: /시장 후보 선정/ });
    await expect(rows).toHaveCount(5);
    await expect(rows.nth(0)).toContainText('실패');
    await expect(rows.nth(0)).toContainText('선택한 순위 정책 · 승격 정책');
    await expect(rows.nth(1)).toContainText('시작 기록 · 종료 미확인');
    await expect(rows.nth(1)).toContainText('선택한 순위 정책 · 기본 정책');
    await expect(rows.nth(2)).toContainText('당시 순위 정책 · 기본 정책');
    await expect(rows.nth(3)).toContainText('정적 후보 선정 · 순위 가중치 미적용');
    await expect(rows.nth(4)).toContainText('순위 정책 미기록');
    await expect(run.getByRole('button', { name: /가중치 보기/ })).toHaveCount(1);
    await expect(rows.nth(2)).toHaveCSS('display', width === 375 ? 'grid' : 'table-row');
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await run.screenshot({ path: testInfo.outputPath(`ranking-policy-${width}.png`) });
    const trigger = rows.nth(2).getByRole('button', {
      name: `스냅샷 ${referenceId} 순위 가중치 보기`,
    });
    await trigger.click();
    const replay = page.getByRole('dialog', { name: 'Replay 스냅샷 가중치' });
    await expect(replay.getByText(referenceId, { exact: true })).toBeVisible();
    await expect(replay.getByText('35.0000000000000000000000001%', { exact: true })).toBeVisible();
    await replay.screenshot({ path: testInfo.outputPath(`ranking-weights-${width}.png`) });
    await replay.getByRole('button', { name: '닫기' }).click();
    await expect(replay).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(run).toHaveAttribute('open', '');
  });

  test(`shows analysis failure reasons under the stages at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 1000 });
    const stage = {
      id: '1',
      stage: 'ACCOUNT_SNAPSHOT',
      status: 'FAILED',
      startedAt: observedAt,
      finishedAt: '2026-01-04T00:00:02Z',
      recommendations: [],
      errorMessage: 'private fixture exception',
    };
    const alert = {
      id: '10',
      message: '계좌 잔고 수집 실패\n원인: Upbit API 네트워크 요청에 실패했습니다.',
      createdAt: stage.finishedAt,
      deliveryStatus: 'FAILED',
    };
    await page.route(/\/api\/v1\/operations\/analysis-runs(?:\?.*)?$/, (route) =>
      route.fulfill({
        json: {
          scope: overviewScope,
          generatedAt: observedAt,
          nextCursor: null,
          items: [
            {
              pipelineRunId: 'fixture-linked',
              firstStartedAt: observedAt,
              records: [stage, { ...stage, id: '2', status: 'SUCCESS' }],
              failureAlerts: [
                alert,
                { ...alert, id: '11', message: '이전 실패 알림', createdAt: observedAt },
              ],
            },
            {
              pipelineRunId: 'fixture-no-alert',
              firstStartedAt: '2026-01-03T00:00:00Z',
              records: [{ ...stage, id: '3' }],
              failureAlerts: [],
            },
            {
              pipelineRunId: 'fixture-success',
              firstStartedAt: '2026-01-02T00:00:00Z',
              records: [{ ...stage, id: '4', status: 'SUCCESS' }],
              failureAlerts: [],
            },
          ],
        },
      }),
    );
    await page.route('**/api/v1/operations/alerts?*', (route) =>
      route.fulfill({
        json: {
          scope: overviewScope,
          generatedAt: observedAt,
          items: [],
          page: 0,
          size: 20,
          totalPages: 0,
          totalElements: 0,
        },
      }),
    );
    await page.goto('/operations');
    const linked = page.locator('.analysis-run').filter({
      has: page.getByText('fixture-linked', { exact: true }),
    });
    const reasons = linked.getByRole('region', { name: '실패 사유' });
    await expect(linked.locator('summary')).toBeVisible();
    await expect(reasons).toBeHidden();
    await linked.locator('summary').click();
    await expect(linked.getByRole('rowheader', { name: '계좌 잔고 수집 1차 시도' })).toBeVisible();
    await expect(linked.getByRole('rowheader', { name: '계좌 잔고 수집 2차 시도' })).toBeVisible();
    await expect(reasons.getByRole('listitem').first()).toContainText('Upbit API 네트워크 요청');
    await expect(reasons.getByRole('listitem').last()).toContainText('이전 실패 알림');
    await expect(linked.getByText('private fixture exception')).toHaveCount(0);
    await expect(reasons.getByText('전송 실패')).toHaveCount(0);
    const missing = page.locator('.analysis-run').filter({
      has: page.getByText('fixture-no-alert', { exact: true }),
    });
    await missing.locator('summary').click();
    await expect(missing.getByText('연결된 실패 알림 기록 없음')).toBeVisible();
    const success = page.locator('.analysis-run').filter({
      has: page.getByText('fixture-success', { exact: true }),
    });
    await success.locator('summary').click();
    await expect(success.getByRole('region', { name: '실패 사유' })).toHaveCount(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await linked.screenshot({ path: testInfo.outputPath(`analysis-failure-reasons-${width}.png`) });
  });

  test(`summarizes failure alerts and preserves the selected full message at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const reason = 'Upbit API 네트워크 요청에 실패했습니다.';
    const diagnosis = '실행 모듈: scripts.collect_account_snapshots';
    const message = [
      '[AI 매매 분석 실패]',
      'Pipeline ID: fixture-linked',
      '실패 단계: 계좌 잔고 스냅샷 수집',
      diagnosis,
      '오류 분류: UPBIT_NETWORK',
      `원인: ${reason}`,
      'HTTP 상태: 503',
    ].join('\r\n');
    const legacy = '예전 형식의 알림\n원인: 상세에서만 표시할 기록';
    const missingRunMessage = '실패 단계: 시장 후보 선정\n원인: 시장 데이터 요청 실패';
    const alert = {
      alertType: 'PIPELINE_FAILURE',
      severity: 'CRITICAL',
      deliveryStatus: 'FAILED',
      sentAt: null,
      resolvedAt: null,
      createdAt: observedAt,
      linkedOrderId: null,
    };
    const history = { scope: overviewScope, generatedAt: observedAt, items: [] };
    await page.route(/\/api\/v1\/operations\/analysis-runs(?:\?.*)?$/, (route) =>
      route.fulfill({ json: { ...history, nextCursor: null } }),
    );
    await page.route('**/api/v1/operations/alerts?*', (route) =>
      route.fulfill({
        json: {
          ...history,
          page: 0,
          size: 20,
          totalPages: 1,
          totalElements: 3,
          items: [
            { ...alert, id: '10', message },
            { ...alert, id: '11', message: legacy },
            { ...alert, id: '12', message: missingRunMessage },
          ],
        },
      }),
    );
    const detailMessages = new Map([
      ['10', message],
      ['11', legacy],
      ['12', missingRunMessage],
    ]);
    const run = {
      pipelineRunId: 'fixture-linked',
      firstStartedAt: observedAt,
      records: [
        {
          id: '1',
          stage: 'ACCOUNT_SNAPSHOT',
          status: 'FAILED',
          startedAt: observedAt,
          finishedAt: '2026-01-04T00:00:00.25Z',
          recommendations: [],
        },
      ],
      failureAlerts: [{ id: '10', message, createdAt: observedAt }],
    };
    await page.route(/\/operations\/alerts\/(10|11|12)\/analysis-run$/, (route) => {
      const id = new URL(route.request().url()).pathname.split('/').at(-2)!;
      return route.fulfill({
        json: {
          ...history,
          alert: { id, message: detailMessages.get(id), createdAt: observedAt },
          items: id === '12' ? [] : [run],
        },
      });
    });
    await page.goto('/operations');
    const list = page.getByRole('table', { name: '내 운영 알림' });
    const formatted = list.getByRole('row', {
      name: new RegExp(`계좌 잔고 스냅샷 수집 실패 · ${reason}`),
    });
    const old = list.getByRole('row', { name: /실패 요약 미기록/ });
    const missing = list.getByRole('row', { name: /시장 후보 선정 실패 · 시장 데이터 요청 실패/ });
    const region = page.getByRole('region', { name: '운영 알림 목록' });
    const summary = formatted.getByText(`계좌 잔고 스냅샷 수집 실패 · ${reason}`, { exact: true });
    await expect(formatted).toContainText('전송 실패');
    await expect(old).toBeVisible();
    await expect(list).not.toContainText(/실행 모듈|Pipeline ID|HTTP 상태|예전 형식/);
    if (width === 1440) {
      await expect(formatted).toHaveCSS('display', 'table-row');
      await expect(list.getByRole('columnheader', { name: '알림 내용' })).toBeVisible();
      await region.screenshot({ path: testInfo.outputPath('alert-list-wide.png') });
      // Constrain the list itself while keeping the desktop viewport unchanged.
      await page.addStyleTag({ content: '.operations-alert-list { max-inline-size: 46rem; }' });
      expect(await page.evaluate(() => innerWidth)).toBe(1440);
    }
    await expect(formatted).toHaveCSS('display', 'grid');
    await expect(formatted.getByText('Telegram 전송', { exact: true })).toBeVisible();
    await expect(formatted.getByText('해소 시각 · KST', { exact: true })).toBeVisible();
    expect(await region.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    const bounds = (await region.boundingBox())!;
    // Check each wrapped line against the scrollport, including the end of the summary.
    const lineRects = await summary.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return Array.from(range.getClientRects(), ({ left, right }) => ({ left, right }));
    });
    expect(lineRects.length).toBeGreaterThan(0);
    expect(
      lineRects.every(({ left, right }) => left >= bounds.x && right <= bounds.x + bounds.width),
    ).toBe(true);
    const open = formatted.getByRole('button', { name: '실행 상세 보기' });
    await open.scrollIntoViewIfNeeded();
    await region.screenshot({
      path: testInfo.outputPath(`alert-summary-${width}.png`),
    });
    const dialog = page.getByRole('dialog', { name: '분석 실행 상세' });
    const showMessage = dialog.getByText('알림 메시지 전체 보기', { exact: true });
    await open.click();
    const stages = dialog.getByRole('table', { name: '분석 단계별 실행 기록' });
    const stageRegion = dialog.getByRole('region', { name: '분석 단계 기록' });
    const failedStage = stages.getByRole('row', { name: /계좌 잔고 수집 실패/ });
    if (width === 1440) {
      await expect(failedStage).toHaveCSS('display', 'table-row');
      await expect(failedStage.getByText('소요 시간', { exact: true })).toBeHidden();
      await stageRegion.screenshot({ path: testInfo.outputPath('analysis-stages-wide.png') });
      await page.addStyleTag({
        content: '.detail-drawer.alert-analysis-run-drawer { width: 450px; }',
      });
      expect(await page.evaluate(() => innerWidth)).toBe(1440);
    }
    await expect(failedStage).toHaveCSS('display', 'grid');
    await expect(failedStage.getByText('시작 · KST', { exact: true })).toBeVisible();
    await expect(failedStage.getByText('종료 · KST', { exact: true })).toBeVisible();
    await expect(failedStage.getByText('소요 시간', { exact: true })).toBeVisible();
    await expect(failedStage.locator('time')).toHaveCount(2);
    await expect(failedStage.getByText('1초 미만', { exact: true })).toBeVisible();
    const missingStage = stages.getByRole('row', { name: /포트폴리오 평가 기록 없음/ });
    await expect(missingStage.getByRole('cell', { name: '—', exact: true })).toHaveCount(2);
    const duration = missingStage.getByText('미기록', { exact: true });
    await expect(duration).toBeVisible();
    expect(
      await duration.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length;
      }),
    ).toBe(1);
    expect(await stageRegion.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    await stageRegion.screenshot({
      path: testInfo.outputPath(`analysis-stages-narrow-${width}.png`),
    });
    await expect(dialog.getByText(reason, { exact: true })).toBeVisible();
    await expect(dialog.getByText(diagnosis, { exact: false })).toBeHidden();
    await showMessage.click();
    await expect(dialog.getByText(diagnosis, { exact: false })).toBeVisible();
    await expect(dialog.getByText('HTTP 상태: 503', { exact: false })).toBeVisible();
    await dialog.screenshot({ path: testInfo.outputPath(`alert-message-${width}.png`) });
    await page.keyboard.press('Escape');
    await expect(open).toBeFocused();

    await old.getByRole('button', { name: '실행 상세 보기' }).click();
    await expect(dialog.getByRole('table')).toBeVisible();
    await expect(dialog.getByText('실패 요약 미기록', { exact: true })).toBeVisible();
    await showMessage.click();
    await expect(dialog.getByText(legacy)).toBeVisible();
    await expect(dialog.getByText(diagnosis, { exact: false })).toHaveCount(0);
    await page.keyboard.press('Escape');

    await missing.getByRole('button', { name: '실행 상세 보기' }).click();
    await expect(dialog.getByText('연결된 분석 실행 기록이 없습니다')).toBeVisible();
    await expect(dialog.getByText('시장 데이터 요청 실패', { exact: true })).toBeVisible();
    await showMessage.click();
    await expect(dialog.getByText(missingRunMessage)).toBeVisible();
    await expect(dialog.getByText('실패 요약 미기록')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  });

  test(`restores the exact expanded alert message after new alerts move its row at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const reason = '원래 분석의 네트워크 요청에 실패했습니다.';
    const diagnostic = '실행 모듈: scripts.run_original_analysis';
    const target = {
      id: '10',
      alertType: 'PIPELINE_FAILURE',
      severity: 'CRITICAL',
      deliveryStatus: 'FAILED',
      sentAt: null,
      resolvedAt: null,
      createdAt: observedAt,
      message: `실패 단계: AI 추천 생성\n원인: ${reason}\n${diagnostic}`,
    };
    const sibling = {
      id: '11',
      message: '실패 단계: AI 추천 생성\n원인: 같은 실행의 다른 실패 알림입니다.',
      createdAt: observedAt,
    };
    const stored = [
      ...Array.from({ length: 39 }, (_, index) => ({
        ...target,
        id: String(100 - index),
        message: `실패 단계: 계좌 잔고 수집\n원인: 다른 알림 ${index + 1}`,
      })),
      target,
    ];
    const history = { scope: analysisScope, generatedAt: observedAt, items: [] };
    await page.route('**/api/v1/operations/analysis-runs', (route) =>
      route.fulfill({ json: { ...history, nextCursor: null } }),
    );
    await page.route('**/api/v1/operations/alerts/10/analysis-run', (route) =>
      route.fulfill({
        json: {
          ...history,
          alert: { id: target.id, message: target.message, createdAt: target.createdAt },
          items: [
            {
              pipelineRunId: 'fixture-retried',
              firstStartedAt: observedAt,
              records: [
                {
                  id: '6000',
                  stage: 'AI_RECOMMENDATION',
                  status: 'FAILED',
                  startedAt: observedAt,
                  finishedAt: observedAt,
                  recommendations: [],
                },
                {
                  id: '6001',
                  stage: 'AI_RECOMMENDATION',
                  status: 'SUCCESS',
                  startedAt: observedAt,
                  finishedAt: observedAt,
                  recommendations: [{ id: analysisBigId, market: 'KRW-BTC', action: 'BUY' }],
                },
              ],
              failureAlerts: [
                sibling,
                { id: target.id, message: target.message, createdAt: target.createdAt },
              ],
            },
          ],
        },
      }),
    );
    const requests: Record<string, string>[] = [];
    await page.route('**/api/v1/operations/alerts?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      requests.push(Object.fromEntries(params));
      const page = Number(params.get('page'));
      const size = Number(params.get('size'));
      return route.fulfill({
        json: {
          ...history,
          items: stored.slice(page * size, (page + 1) * size),
          page,
          size,
          totalPages: Math.ceil(stored.length / size),
          totalElements: stored.length,
        },
      });
    });
    await page.route('**/api/v1/ai-trade-analysis/**', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: analysisFixtureResponse(new URL(route.request().url())),
      }),
    );

    await page.goto('/operations');
    const form = page.getByRole('search', { name: '운영 알림 검색' });
    await form.getByLabel('발생일 시작 · KST').fill('2026-01-04');
    await form.getByLabel('발생일 종료 · KST').fill('2026-01-04');
    await form.getByLabel('알림 유형').selectOption('PIPELINE_FAILURE');
    await form.getByRole('button', { name: '조건 적용' }).click();
    await page.getByRole('button', { name: '다음 운영 알림 페이지' }).click();
    const initialRequest = {
      page: '1',
      size: '20',
      from: '2026-01-04',
      to: '2026-01-04',
      type: 'PIPELINE_FAILURE',
    };
    await expect.poll(() => requests.at(-1)).toEqual(initialRequest);
    const alertList = page.getByRole('table', { name: '내 운영 알림', includeHidden: true });
    const originalRow = alertList.getByText(`AI 추천 생성 실패 · ${reason}`, { exact: true });
    const openAlert = page
      .getByRole('row', { name: new RegExp(reason) })
      .getByRole('button', { name: '실행 상세 보기' });
    await expect(originalRow).toBeVisible();
    await openAlert.click();
    const alertDetail = page.getByRole('dialog', { name: '분석 실행 상세' });
    const recommendation = page.getByRole('dialog', { name: '추천 상세 · 조회 전용' });
    const messageToggle = alertDetail.getByText('알림 메시지 전체 보기', { exact: true });
    const fullMessage = alertDetail.getByText(diagnostic, { exact: false });
    const link = alertDetail.getByRole('link', {
      name: new RegExp(`추천 ${analysisBigId} 상세 보기`),
    });
    await expect(fullMessage).toBeHidden();
    await messageToggle.press('Enter');
    await expect(fullMessage).toBeVisible();
    for (const exit of ['back', 'close'] as const) {
      await link.click();
      await expect(recommendation).toContainText(`추천 ${analysisBigId} · 분석 실행 6001`);
      if (exit === 'back') {
        stored.unshift({
          ...target,
          id: '101',
          message: '실패 단계: 신규 분석\n원인: 새 실패 알림',
        });
        await page.goBack();
      } else {
        await recommendation.getByRole('button', { name: '닫기', exact: true }).click();
      }
      await expect(page).toHaveURL(/\/operations$/);
      await expect(alertDetail.getByText('fixture-retried', { exact: true })).toBeVisible();
      await expect(alertDetail.getByText(reason, { exact: true })).toBeVisible();
      await expect(fullMessage).toBeVisible();
      await expect(
        alertDetail.getByText('같은 실행의 다른 실패 알림입니다.', { exact: false }),
      ).toHaveCount(0);
      await expect(originalRow).toHaveCount(0);
      await expect.poll(() => requests.at(-1)).toEqual(initialRequest);
      await expect(page.getByText('총 41건 · 2 / 3 페이지', { exact: true })).toHaveCount(1);
      await fullMessage.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`alert-restored-${exit}.png`) });
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await messageToggle.click();
    await expect(fullMessage).toBeHidden();
    await alertDetail.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(form.getByLabel('발생일 시작 · KST')).toHaveValue('2026-01-04');
    await expect(form.getByLabel('발생일 종료 · KST')).toHaveValue('2026-01-04');
    await expect(form.getByLabel('알림 유형')).toHaveValue('PIPELINE_FAILURE');
    await page.getByRole('button', { name: '다음 운영 알림 페이지' }).click();
    await expect(originalRow).toBeVisible();
  });

  test(`filters older alerts by date and type on the server at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const history = { scope: overviewScope, generatedAt: observedAt, items: [] };
    const common = {
      severity: 'CRITICAL',
      deliveryStatus: 'FAILED',
      sentAt: null,
      linkedOrderId: null,
    };
    const older = {
      ...common,
      id: '10',
      alertType: 'PIPELINE_FAILURE',
      createdAt: '2025-12-08T00:00:03Z',
      resolvedAt: null,
      message: '실패 단계: 계좌 잔고 스냅샷 수집\n원인: Upbit API 네트워크 요청에 실패했습니다.',
    };
    const saved = [
      ...Array.from({ length: 21 }, (_, index) => ({
        ...common,
        id: String(100 - index),
        alertType: 'STALE_LIVE_ORDER',
        createdAt: observedAt,
        resolvedAt: index === 0 ? '2026-01-04T00:10:00Z' : null,
        message: `저장된 주문 알림 ${index + 1}`,
      })),
      older,
    ];
    await page.route('**/api/v1/operations/analysis-runs', (route) =>
      route.fulfill({ json: { ...history, nextCursor: null } }),
    );
    await page.route('**/api/v1/operations/alerts/10/analysis-run', (route) =>
      route.fulfill({
        json: {
          ...history,
          alert: { id: older.id, message: older.message, createdAt: older.createdAt },
        },
      }),
    );
    const requests: URLSearchParams[] = [];
    await page.route('**/api/v1/operations/alerts?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      requests.push(params);
      const from = params.get('from');
      const to = params.get('to');
      const type = params.get('type');
      const page = Number(params.get('page'));
      const size = Number(params.get('size'));
      const filtered = saved.filter((alert) => {
        const day = alert.createdAt.slice(0, 10);
        return (!from || day >= from) && (!to || day <= to) && (!type || type === alert.alertType);
      });
      return route.fulfill({
        json: {
          ...history,
          items: filtered.slice(page * size, (page + 1) * size),
          page,
          size,
          totalPages: Math.ceil(filtered.length / size),
          totalElements: filtered.length,
        },
      });
    });

    await page.goto('/operations');
    const form = page.getByRole('search', { name: '운영 알림 검색' });
    const from = form.getByLabel('발생일 시작 · KST');
    const to = form.getByLabel('발생일 종료 · KST');
    const type = form.getByLabel('알림 유형');
    const apply = form.getByRole('button', { name: '조건 적용' });
    const list = page.getByRole('table', { name: '내 운영 알림' });
    const pages = page.getByRole('navigation', { name: '운영 알림 페이지 이동' });
    const failure = list.getByRole('row', { name: /계좌 잔고 스냅샷 수집 실패/ });
    await expect(failure).toHaveCount(0);
    await expect(list.getByText('2026.01.04 09:10 KST', { exact: true })).toBeVisible();
    await expect(list.getByRole('cell', { name: '미기록', exact: true }).first()).toBeVisible();
    await expect(pages).toContainText('총 22건 · 1 / 2');
    await pages.getByRole('button', { name: '다음 운영 알림 페이지' }).click();
    await expect(pages).toContainText('총 22건 · 2 / 2');

    await from.fill('2025-12-09');
    await to.fill('2025-12-08');
    await type.selectOption('PIPELINE_FAILURE');
    const requestCount = requests.length;
    await apply.click();
    await expect(form.getByRole('alert')).toContainText('시작일은 종료일보다 늦을 수 없습니다.');
    expect(requests).toHaveLength(requestCount);

    await from.fill('2025-12-08');
    await apply.click();
    await expect(pages).toContainText('총 1건 · 1 / 1');
    expect(Object.fromEntries(requests.at(-1)!)).toEqual({
      page: '0',
      size: '20',
      from: '2025-12-08',
      to: '2025-12-08',
      type: 'PIPELINE_FAILURE',
    });
    await expect(
      failure.getByRole('cell', { name: '해소 추적 대상 아님', exact: true }),
    ).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await form.screenshot({ path: testInfo.outputPath(`alert-filter-${width}.png`) });
    await list.screenshot({ path: testInfo.outputPath(`filtered-alert-${width}.png`) });

    const detail = failure.getByRole('button', { name: '실행 상세 보기' });
    await detail.click();
    const dialog = page.getByRole('dialog', { name: '분석 실행 상세' });
    await expect(dialog.getByText('연결된 분석 실행 기록이 없습니다')).toBeVisible();
    await expect(
      dialog.getByText('Upbit API 네트워크 요청에 실패했습니다.', { exact: true }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(detail).toBeFocused();
    await expect(from).toHaveValue('2025-12-08');
    await expect(to).toHaveValue('2025-12-08');
    await expect(type).toHaveValue('PIPELINE_FAILURE');
    await expect(pages).toContainText('총 1건 · 1 / 1');

    await type.selectOption('STALE_LIVE_ORDER');
    await apply.click();
    await expect(page.getByText('조건에 맞는 운영 알림이 없습니다')).toBeVisible();
    await form.getByRole('button', { name: '초기화', exact: true }).click();
    await expect(from).toHaveValue('');
    await expect(to).toHaveValue('');
    await expect(type).toHaveValue('');
    await expect(pages).toContainText('총 22건 · 1 / 2');
  });
}
test('Vite permits only exact opt-in GET routes', async ({ request }) => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
    expect((await request.fetch('/api/v1/overview/summary', { method })).status()).toBe(403);
  for (const path of ['/api/v1/overview/orders', '/api/v1/overview/summary/1', '/api/v1/orders'])
    expect((await request.get(path)).status()).toBe(403);
});
