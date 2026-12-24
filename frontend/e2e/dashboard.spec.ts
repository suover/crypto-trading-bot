import { expect, test } from '@playwright/test';
import { expectRecordTableLayout } from './record-table-layout';

test.beforeEach(async ({ page }) => {
  // Any accidental API or CDN access is blocked, recorded and fails this test.
  await page.route('**/*', (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== '127.0.0.1' && url.hostname !== 'localhost') {
      throw new Error(`Unexpected external request: ${url.origin}`);
    }
    if (url.pathname === '/api/v1/auth/me') return route.fulfill({ status: 401, json: {} });
    if (url.pathname.startsWith('/api/')) throw new Error('Guest made a protected API request');
    return route.continue();
  });
});

const routes = [
  ['/overview', '시장을 읽고, 흐름을 한눈에.'],
  ['/ai-analysis', '판단의 근거를, 한눈에'],
  ['/portfolio', '자산의 흐름을 읽다'],
  ['/research', '증거를 쌓고, 정책을 검증합니다.'],
  ['/operations', '운영 모니터링'],
] as const;

for (const width of [375, 768, 1024, 1440]) {
  for (const [route, title] of routes) {
    test(`${width}px ${route}: readable, no page overflow, no runtime errors`, async ({
      page,
    }, testInfo) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.setViewportSize({ width, height: 900 });
      await page.goto(route);
      await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
      await expect(page.getByRole('banner').getByText('DEMO', { exact: true })).toBeVisible();
      await expect(page.getByText('DEMO', { exact: true })).toHaveCount(1);
      await expect(page.getByRole('main')).not.toContainText(/데모|\bDemo\b|\bMock 데이터/i);
      await expect(page.getByText('예시 상태 살펴보기', { exact: true })).toBeVisible();
      await expect(page.getByLabel('예시 데이터 상태')).toBeHidden();
      await expect
        .poll(() =>
          page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
        )
        .toBe(true);
      await page.screenshot({ path: testInfo.outputPath('screen.png'), fullPage: false });
      expect(errors).toEqual([]);
    });
  }
}

test('redirect, sidebar, theme, mobile navigation and 404', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/overview$/);
  await page.getByRole('button', { name: '사이드바 접기' }).click();
  await expect(page.getByRole('button', { name: '사이드바 펼치기' })).toBeVisible();
  await page.getByRole('button', { name: '라이트 모드로 전환' }).click();
  await expect(page.locator('html')).toHaveClass('light');
  await page.reload();
  await expect(page.locator('html')).toHaveClass('light');
  await page.setViewportSize({ width: 375, height: 812 });
  await page.getByRole('button', { name: '메뉴 열기' }).click();
  const dialog = page.getByRole('dialog', { name: '주요 메뉴' });
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await expect(dialog).not.toContainText('DEMO');
  await dialog.getByRole('link', { name: 'AI 매매 분석', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(
    page.getByRole('heading', { name: '판단의 근거를, 한눈에', level: 1 }),
  ).toBeVisible();
  await page.getByRole('button', { name: '메뉴 열기' }).click();
  await dialog.getByRole('link', { name: 'Crypto Trading Bot 대시보드', exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(page).toHaveURL(/\/overview$/);
  await page.goto('/does-not-exist');
  await expect(page.getByRole('heading', { name: '페이지를 찾을 수 없습니다' })).toBeVisible();
  await page.getByRole('link', { name: '대시보드로 돌아가기' }).click();
  await expect(page).toHaveURL(/\/overview$/);
});

test('chart range changes actual point count and Demo scenario switching', async ({ page }) => {
  await page.goto('/overview');
  await expect(page.locator('.worker-list')).toContainText('Recommendation Outcome');
  await expect(page.getByRole('img', { name: /계좌 가치 추이, 30개 시점/ })).toBeVisible();
  await page.getByRole('button', { name: '7일', exact: true }).click();
  await expect(page.getByRole('img', { name: /계좌 가치 추이, 7개 시점/ })).toBeVisible();
  await page.getByRole('button', { name: '90일', exact: true }).click();
  await expect(page.getByRole('img', { name: /계좌 가치 추이, 90개 시점/ })).toBeVisible();
  const disclosure = page.getByText('예시 상태 살펴보기', { exact: true });
  const scenario = page.getByLabel('예시 데이터 상태');
  await expect(scenario).toBeHidden();
  await disclosure.press('Enter');
  await expect(scenario).toBeVisible();
  await scenario.selectOption('loading');
  await expect(page.getByRole('status', { name: '데이터 불러오는 중' })).toBeVisible();
  await scenario.selectOption('error');
  await expect(page.getByRole('alert')).toContainText('데모 데이터를 불러오지 못했습니다');
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await scenario.selectOption('empty');
  await expect(page.getByText('선택한 기간의 자산 데이터가 없습니다')).toBeVisible();
  await expect(page.getByRole('navigation', { name: '데모 예시' })).toHaveCount(0);
  await scenario.selectOption('partial');
  await expect(page.locator('.metric-highlight .metric-value')).toHaveText('—');
  await disclosure.click();
  await expect(scenario).toBeHidden();
  await expect(page.locator('.metric-highlight .metric-value')).toHaveText('—');
  await disclosure.click();
  await expect(scenario).toHaveValue('partial');
  await scenario.selectOption('normal');
  await expect(page.locator('.metric-highlight .metric-value')).toHaveText('₩24,851,600');
});

for (const width of [375, 1440]) {
  test(`public home opens the trade and research examples at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 812 });
    await page.goto('/');
    const examples = page.getByRole('navigation', { name: '데모 예시' });
    const tradeLink = examples.getByRole('link', { name: 'AI 추천에서 체결까지 보기' });
    const researchLink = examples.getByRole('link', { name: '전략 후보 탈락 이유 보기' });
    await expect(tradeLink).toBeInViewport({ ratio: 1 });
    await expect(researchLink).toBeInViewport({ ratio: 1 });

    await tradeLink.click();
    const recommendation = page.getByRole('dialog');
    const orderLink = recommendation.getByRole('link', { name: '주문 상세 보기', exact: true });
    const timeframes = recommendation.getByRole('table', {
      name: '선택 마켓의 시간봉별 지표와 데이터 품질',
    });
    const candidates = recommendation.getByRole('table', { name: '이번 분석의 후보' });
    await expect(recommendation).toContainText('RUN-1270');
    expect((await recommendation.innerText()).match(/데모|\b(?:DEMO|Mock)\b(?!-)/gi)).toEqual([
      'DEMO',
    ]);
    for (const label of ['AI 판단 사유', '추천 → 승인 → 체결']) {
      await expect(recommendation.getByRole('heading', { name: label })).toBeInViewport({
        ratio: 1,
      });
    }
    await expect(recommendation.getByText('승인됨', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(recommendation.getByText('실거래 체결 완료', { exact: true })).toBeInViewport({
      ratio: 1,
    });
    await expect(orderLink).toBeInViewport({ ratio: 1 });
    await expect(timeframes).toBeHidden();
    await expect(candidates).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath('demo-recommendation-priority.png') });
    const timeframesToggle = recommendation.getByText('다중 시간봉 분석', { exact: true });
    const candidatesToggle = recommendation.getByText('당시 후보 보기', { exact: true });
    await timeframesToggle.press('Enter');
    await expect(timeframes).toBeVisible();
    await expect(candidates).toBeHidden();
    await timeframesToggle.press('Enter');
    await expect(timeframes).toBeHidden();
    await candidatesToggle.click();
    await expect(candidates).toBeVisible();
    await expect(timeframes).toBeHidden();
    await candidatesToggle.click();
    await expect(candidates).toBeHidden();
    await orderLink.click();
    const order = page.getByRole('dialog', { name: 'KRW-BTC 체결 기록' });
    await expect(order).toContainText('ORDER-270');
    expect((await order.innerText()).match(/데모|\b(?:DEMO|Mock)\b(?!-)/gi)).toEqual(['DEMO']);
    await expect(order.getByRole('heading', { name: '개별 체결 · 1건' })).toBeVisible();
    await page.goBack();
    await expect(recommendation).toContainText('RUN-1270');
    await expect(orderLink).toBeInViewport({ ratio: 1 });
    await orderLink.click();
    await expect(order).toContainText('ORDER-270');
    await order.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(recommendation).toContainText('RUN-1270');
    await expect(timeframes).toBeHidden();
    await expect(candidates).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(/\/overview$/);

    await researchLink.click();
    const candidate = page.getByRole('dialog', { name: 'Momentum Balanced' });
    await expect(candidate).toContainText(
      '1시간 비용 차감 승률과 평균 초과수익이 기준에 미달합니다.',
    );
    expect((await candidate.innerText()).match(/데모|\b(?:DEMO|Mock)\b(?!-)/gi)).toEqual(['DEMO']);
    await expect(candidate.getByRole('tab', { name: 'Forward' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    const checks = candidate.getByRole('region', { name: 'Promotion Gate 검증 항목' });
    await expect(
      checks.getByText('관측값 35.96% / 기준 >= 55.00%', { exact: true }),
    ).toBeInViewport({ ratio: 1 });
    await expect(checks.getByText('관측값 -0.08% / 기준 > 0.00%', { exact: true })).toBeInViewport({
      ratio: 1,
    });
    const passedToggle = checks.getByText('충족 항목 2개 보기', { exact: true });
    const passedCheck = checks.getByText('FORWARD_GROSS_SAMPLE_COUNT', { exact: true });
    await expect(passedCheck).toBeHidden();
    await page.screenshot({ path: testInfo.outputPath('demo-candidate-gate-priority.png') });
    await passedToggle.press('Enter');
    await expect(passedCheck).toBeVisible();
    await expect(checks.getByText('관측값 89개 / 기준 >= 21개', { exact: true })).toBeVisible();
    await passedToggle.press('Enter');
    await expect(passedCheck).toBeHidden();
    await expect(candidate.getByRole('heading', { name: 'Ranking 가중치' })).toBeVisible();
    await expect(candidate.getByRole('table', { name: '기간별 Forward 연구 성과' })).toBeVisible();
    await page.reload();
    await expect(candidate).toBeVisible();
    await expect(passedCheck).toBeHidden();
    await candidate.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(candidate).not.toBeVisible();
    await expect(page).toHaveURL(/\/research$/);
    await page.goBack();
    await expect(researchLink).toBeVisible();
  });
}

for (const width of [375, 1024, 1440]) {
  test(`demo recommendation lists keep statuses and detail in view at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/overview');
    const home = page.getByRole('table', { name: '최근 AI 추천과 승인 상태', exact: true });
    const homeDetail = home.getByRole('link', { name: 'RUN-1280 분석 상세', exact: true });
    const homeRow = home.getByRole('row').filter({
      has: page.getByRole('link', { name: 'RUN-1280 분석 상세', exact: true }),
    });
    await expect(home.getByRole('columnheader')).toHaveCount(7);
    await expect(homeRow).toHaveCSS('display', width < 1440 ? 'grid' : 'table-row');
    await homeRow.scrollIntoViewIfNeeded();
    for (const field of [
      homeRow.getByText('BTC', { exact: true }),
      homeRow.getByText('HOLD', { exact: true }),
      homeRow.getByText('승인 불필요', { exact: true }),
      homeDetail,
    ]) {
      await expect(field).toBeInViewport({ ratio: 1 });
      if (width < 1440) {
        expect((await field.boundingBox())!.y).toBeLessThan(
          (await homeRow.getByRole('cell').first().boundingBox())!.y,
        );
      }
    }
    expect(
      await home.evaluate((element) => {
        const scroll = element.parentElement!;
        return scroll.scrollLeft === 0 && scroll.scrollWidth <= scroll.clientWidth;
      }),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('demo-home-recommendations.png') });
    await homeDetail.click();
    const dialog = page.getByRole('dialog', { name: 'KRW-BTC 분석 상세' });
    await expect(dialog).toContainText('RUN-1280');
    await dialog.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(page).toHaveURL(/\/overview$/);
    await expect(dialog).toBeHidden();

    await page.getByRole('link', { name: '전체 보기', exact: true }).click();
    const analysis = page.getByRole('table', {
      name: 'AI 추천과 별도로 관리되는 승인 및 주문 처리 상태',
    });
    const detail = analysis.getByRole('button', { name: 'RUN-1277 분석 상세', exact: true });
    const row = analysis.getByRole('row').filter({
      has: page.getByRole('button', { name: 'RUN-1277 분석 상세', exact: true }),
    });
    await expect(analysis.getByRole('columnheader')).toHaveCount(8);
    await expect(row).toHaveCSS('display', width === 375 ? 'grid' : 'table-row');
    await row.scrollIntoViewIfNeeded();
    for (const field of [
      row.getByText('KRW-SOL', { exact: true }),
      row.getByText('BUY', { exact: true }),
      row.getByText('승인됨', { exact: true }),
      row.getByText('실거래 체결 확인 (미체결 잔량 취소)', { exact: true }),
      detail,
    ]) {
      await expect(field).toBeInViewport({ ratio: 1 });
      if (width === 375) {
        expect((await field.boundingBox())!.y).toBeLessThan(
          (await row.getByRole('cell').first().boundingBox())!.y,
        );
      }
    }
    expect(
      await analysis.evaluate((element) => {
        const scroll = element.parentElement!;
        return scroll.scrollLeft === 0 && scroll.scrollWidth <= scroll.clientWidth;
      }),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('demo-analysis-recommendations.png') });
  });
}

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`demo recommendation evidence stays readable at ${width}px`, async ({ page }, testInfo) => {
    const narrow = width <= 375;
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ai-analysis?analysis=RUN-1270');

    const detail = page.getByRole('dialog');
    const timeframes = detail.getByRole('table', {
      name: '선택 마켓의 시간봉별 지표와 데이터 품질',
    });
    const timeframesToggle = detail.getByText('다중 시간봉 분석', { exact: true });
    const candidates = detail.getByRole('table', { name: '이번 분석의 후보' });
    const candidatesToggle = detail.getByText('당시 후보 보기', { exact: true });
    await expect(timeframes).toBeHidden();
    await expect(candidates).toBeHidden();

    await timeframesToggle.press('Enter');
    await expectRecordTableLayout(timeframes, narrow);
    await expect(timeframes.getByRole('columnheader')).toHaveCount(9);
    const firstFrame = timeframes.getByRole('row').filter({ hasText: '15m' });
    const frameCells = firstFrame.getByRole('cell');
    await expect(frameCells.nth(1)).toContainText('중립');
    await expect(frameCells.nth(1)).toContainText('SUFFICIENT');
    await expect(frameCells.nth(2)).toContainText('₩114,653,850');
    await expect(frameCells.nth(7)).toContainText('1.20%');
    await expect(frameCells.nth(8)).toContainText('1.18×');
    if (narrow) {
      const timeframe = await frameCells.nth(0).boundingBox();
      const trend = await frameCells.nth(1).boundingBox();
      const sma = await frameCells.nth(2).boundingBox();
      expect(timeframe!.y).toBe(trend!.y);
      expect(trend!.y).toBeLessThan(sma!.y);
    } else {
      await expect(timeframes.getByRole('columnheader', { name: '거래량 비율' })).toHaveCSS(
        'white-space',
        'normal',
      );
      await expect(frameCells.nth(8)).toHaveCSS('white-space', 'nowrap');
      const widths = await timeframes.evaluate((element) => {
        const scroll = element.parentElement!;
        return [scroll.scrollWidth, scroll.clientWidth];
      });
      expect(widths[0]).toBe(widths[1]);
    }
    if (width === 375 || width === 1440) {
      await (narrow ? firstFrame : timeframes).screenshot({
        path: testInfo.outputPath('demo-timeframes.png'),
      });
    }
    await timeframesToggle.press('Enter');
    await expect(timeframes).toBeHidden();

    await candidatesToggle.click();
    await expectRecordTableLayout(candidates, narrow);
    await expect(candidates.getByRole('columnheader')).toHaveCount(5);
    const ranked = candidates.getByRole('row').filter({ hasText: 'KRW-BTC' });
    await expect(ranked.getByRole('cell').nth(2)).toContainText('1 / 0.82');
    const held = candidates.getByRole('row').filter({ hasText: 'KRW-XRP' });
    const candidateCells = held.getByRole('cell');
    await expect(candidateCells.nth(2)).toContainText('— / —');
    await expect(candidateCells.nth(3)).toContainText('불가');
    await expect(candidateCells.nth(4)).toContainText('가능');
    if (narrow) {
      const market = await candidateCells.nth(0).boundingBox();
      const rank = await candidateCells.nth(2).boundingBox();
      const buy = await candidateCells.nth(3).boundingBox();
      const sell = await candidateCells.nth(4).boundingBox();
      const source = await candidateCells.nth(1).boundingBox();
      expect(market!.y).toBe(rank!.y);
      expect(buy!.y).toBe(sell!.y);
      expect(rank!.y).toBeLessThan(buy!.y);
      expect(sell!.y).toBeLessThan(source!.y);
    }
    if (width === 375 || width === 1440) {
      await candidates.screenshot({ path: testInfo.outputPath('demo-candidates.png') });
    }
    await candidatesToggle.click();
    await expect(candidates).toBeHidden();
  });
}

test('analysis filters, pages, detail drawer keyboard and mobile bounds', async ({
  page,
}, testInfo) => {
  await page.goto('/overview');
  await page.goto('/ai-analysis');
  await page.getByLabel('마켓 검색').fill('BTC');
  await page.getByLabel('판단 필터').selectOption('HOLD');
  const table = page.locator('tbody');
  await expect(table).toContainText('KRW-BTC');
  await expect(table).not.toContainText('SELL');
  await page.getByLabel('마켓 검색').fill('');
  await page.getByLabel('판단 필터').selectOption('ALL');
  await page.getByRole('button', { name: '다음 분석 페이지' }).click();
  await page.getByRole('button', { name: '이전 분석 페이지' }).click();
  await page.getByLabel('분석 정렬').selectOption('oldest');
  await page.getByLabel('분석 정렬').selectOption('newest');
  await page.setViewportSize({ width: 375, height: 812 });
  const market = page.getByRole('button', { name: /RUN-1280 보기$/ });
  await market.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  const box = await dialog.boundingBox();
  expect(box?.x).toBeGreaterThanOrEqual(0);
  expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(376);
  await expect(dialog).toContainText('15m');
  await expect(dialog).toContainText('HOLD');
  await page.screenshot({ path: testInfo.outputPath('analysis-mobile-detail.png') });
  const body = dialog.locator('.drawer-body');
  await body.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  expect(await body.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  const close = dialog.getByRole('button', { name: '닫기' });
  await expect(close).toBeInViewport({ ratio: 1 });
  const target = await close.boundingBox();
  expect(target?.width).toBeGreaterThanOrEqual(44);
  expect(target?.height).toBeGreaterThanOrEqual(44);
  await close.click();
  await expect(dialog).not.toBeVisible();
  await expect(market).toBeFocused();
  expect(await market.evaluate((el) => el.closest('.table-scroll')?.scrollLeft)).toBe(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/overview$/);
});

test('portfolio tabs, holdings pagination, execution provenance and partial NAV', async ({
  page,
}) => {
  await page.goto('/portfolio');
  await page.getByRole('button', { name: '다음 페이지', exact: true }).click();
  await page.getByLabel('보유 자산 검색').fill('BTC');
  await expect(page.locator('#portfolio-holdings tbody tr')).toHaveCount(1);
  await page.getByLabel('보유 자산 정렬').selectOption('value-asc');
  await page.getByRole('button', { name: /주문 · 체결/ }).click();
  await page.setViewportSize({ width: 375, height: 812 });
  const direction = page.getByLabel('체결 방향 필터');
  await expect(direction.getByRole('option', { name: '매수' })).toHaveAttribute('value', 'BUY');
  await expect(direction.getByRole('option', { name: '매도' })).toHaveAttribute('value', 'SELL');
  await page
    .getByRole('button', { name: /ORDER-.* 보기$/ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toContainText('추천 ID');
  await expect(page.getByRole('dialog').getByText(/^(매수|매도)$/)).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Bot Trading PnL/ }).click();
  await page.getByLabel('FIFO 매칭 상태').selectOption('UNMATCHED');
  await expect(page.locator('#portfolio-pnl tbody')).toContainText('매칭 불가');
  await page.getByText('예시 상태 살펴보기', { exact: true }).click();
  await page.getByLabel('예시 데이터 상태').selectOption('partial');
  await expect(page.getByText(/일부 자산의 평가 정보가 부족합니다/)).toBeVisible();
  await expect(page.locator('.donut-center strong')).toHaveText('4 / 5 coins');
});

for (const width of [320, 375, 1024, 1440]) {
  test(`demo holdings and FIFO amounts stay readable at ${width}px`, async ({ page }, testInfo) => {
    const narrow = width <= 375;
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/overview');
    const homeHoldings = page.getByRole('table', { name: '보유 자산' });
    await expectRecordTableLayout(homeHoldings, narrow);
    await expect(homeHoldings.getByRole('columnheader')).toHaveCount(5);
    const homeBitcoin = homeHoldings.getByRole('row').filter({ hasText: 'KRW-BTC' });
    await expect(homeBitcoin.getByRole('cell').nth(2)).toContainText('₩9,200,000');
    await expect(homeBitcoin.getByRole('cell').nth(3)).toContainText('+₩600,000');
    if (width === 375 || width === 1440) {
      await homeHoldings.screenshot({ path: testInfo.outputPath('demo-home-holdings.png') });
    }

    await page.goto('/portfolio');
    const holdings = page.locator('#portfolio-holdings').getByRole('table');
    await expectRecordTableLayout(holdings, narrow);
    await expect(holdings.getByRole('columnheader')).toHaveCount(8);
    await page.getByLabel('보유 자산 검색').fill('BTC');
    await page.getByLabel('보유 자산 정렬').selectOption('value-asc');
    const position = holdings.locator('tbody tr');
    await expect(position).toHaveCount(1);
    await expect(position.getByRole('cell').nth(4)).toContainText('₩9,200,000');
    await expect(position.getByRole('cell').nth(5)).toContainText('+₩600,000');
    if (narrow) {
      const cells = position.getByRole('cell');
      const quantity = await cells.nth(1).boundingBox();
      const valuation = await cells.nth(4).boundingBox();
      const profit = await cells.nth(5).boundingBox();
      expect(valuation!.y).toBe(profit!.y);
      expect(valuation!.y).toBeLessThan(quantity!.y);
    }
    if (width === 375 || width === 1440) {
      await holdings.screenshot({ path: testInfo.outputPath('demo-portfolio-holdings.png') });
    }

    await page.getByRole('button', { name: /Bot Trading PnL/ }).click();
    const pnl = page.locator('#portfolio-pnl').getByRole('table');
    await expectRecordTableLayout(pnl, narrow);
    await expect(pnl.getByRole('columnheader')).toHaveCount(6);
    const matchingStatus = page.getByLabel('FIFO 매칭 상태');
    await matchingStatus.selectOption('PARTIALLY_MATCHED');
    const partial = pnl.getByRole('row').filter({ hasText: 'ORDER-272' });
    const cells = partial.getByRole('cell');
    await expect(cells.nth(1)).toContainText('부분 매칭');
    await expect(cells.nth(2)).toContainText('매칭 0.3');
    await expect(cells.nth(5)).toContainText('+₩28,785');
    if (narrow) {
      const status = await cells.nth(1).boundingBox();
      const quantity = await cells.nth(2).boundingBox();
      const profit = await cells.nth(5).boundingBox();
      expect(profit!.y).toBe(status!.y);
      expect(profit!.y).toBeLessThan(quantity!.y);
    }
    if (width === 375 || width === 1440) {
      await pnl.screenshot({ path: testInfo.outputPath('demo-realized-pnl.png') });
    }

    await matchingStatus.selectOption('UNMATCHED');
    const unmatched = pnl.getByRole('row').filter({ hasText: 'ORDER-275' });
    await expect(unmatched.getByRole('cell').nth(1)).toContainText('매칭 불가');
    await expect(unmatched.getByRole('cell').nth(5)).toContainText('—');
    await expect(unmatched.getByRole('cell').nth(5)).toContainText('원가 미입증');
  });
}

for (const width of [375, 900, 1024, 1440]) {
  test(`demo orders and individual fills keep amounts and fees in view at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/portfolio');
    await page.getByRole('button', { name: /주문 · 체결/ }).click();
    const orders = page.getByRole('table', { name: '주문·체결 이력' });
    const detail = page.getByRole('button', { name: 'ORDER-277 체결 상세', exact: true });
    const row = orders.getByRole('row').filter({ has: detail });
    const status = row.getByText('실거래 체결 확인 (미체결 잔량 취소)', { exact: true });
    const amount = row.getByRole('cell', { name: '₩143,600', exact: true });
    const fee = row.getByRole('cell', { name: '₩72', exact: true });
    const narrow = width === 375;
    await expect(orders.getByRole('columnheader')).toHaveCount(9);
    await expect(row).toHaveCSS('display', narrow ? 'grid' : 'table-row');
    await row.scrollIntoViewIfNeeded();
    for (const field of [status, amount, fee, detail]) {
      await expect(field).toBeInViewport({ ratio: 1 });
    }
    const pending = orders.getByRole('row').filter({
      has: page.getByRole('button', { name: 'ORDER-279 체결 상세', exact: true }),
    });
    await expect(pending.getByText('실거래 결과 미확정', { exact: true })).toBeVisible();
    await expect(pending.getByRole('cell', { name: '—', exact: true })).toHaveCount(4);
    if (narrow) {
      await expect(detail).toContainText('상세 보기');
      expect((await status.boundingBox())!.y).toBeLessThan((await amount.boundingBox())!.y);
      expect((await amount.boundingBox())!.y).toBeLessThan((await fee.boundingBox())!.y);
    }
    function hasNoHorizontalScroll(table: Element) {
      const scroll = table.parentElement!;
      return scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0;
    }
    expect(await orders.evaluate(hasNoHorizontalScroll)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('demo-order-history.png') });

    const search = page.getByRole('textbox', { name: '체결 마켓 검색' });
    const direction = page.getByRole('combobox', { name: '체결 방향 필터' });
    const sort = page.getByRole('combobox', { name: '체결 정렬' });
    await search.fill('KRW-SOL');
    await direction.selectOption('BUY');
    await sort.selectOption('oldest');
    await detail.click();
    const drawer = page.getByRole('dialog', { name: 'KRW-SOL 체결 기록' });
    const fills = drawer.getByRole('table', { name: '개별 체결 내역' });
    const fill = fills.getByRole('row').filter({ hasText: 'FILL-277' });
    await expect(fills.getByRole('columnheader')).toHaveCount(5);
    await expect(fill).toHaveCSS('display', narrow ? 'grid' : 'table-row');
    await fill.scrollIntoViewIfNeeded();
    for (const value of ['143,600원', '71.8원', '0.8', '179,500원']) {
      await expect(fill.getByRole('cell', { name: value, exact: true })).toBeInViewport({
        ratio: 1,
      });
    }
    expect(await fills.evaluate(hasNoHorizontalScroll)).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('demo-order-fills.png') });
    await drawer.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(drawer).toBeHidden();
    await expect(search).toHaveValue('KRW-SOL');
    await expect(direction).toHaveValue('BUY');
    await expect(sort).toHaveValue('oldest');
    await expect(detail).toBeVisible();
  });
}

for (const width of [320, 375, 1440]) {
  test(`demo order status leaves quantity and average price readable at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/portfolio?tab=orders&order=ORDER-277');
    const drawer = page.getByRole('dialog', { name: 'KRW-SOL 체결 기록' });
    const grid = drawer.locator('.detail-grid');
    const status = grid.getByText('처리 상태', { exact: true }).locator('..');
    const badge = status.getByText('실거래 체결 확인 (미체결 잔량 취소)', { exact: true });
    const quantity = grid.getByText('총 체결 수량', { exact: true }).locator('..');
    const average = grid.getByText('평균 체결가', { exact: true }).locator('..');
    await expect(badge).toBeInViewport({ ratio: 1 });
    await expect(quantity.getByText('0.8', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(average.getByText('179,500원', { exact: true })).toBeInViewport({ ratio: 1 });

    const gridBox = (await grid.boundingBox())!;
    const statusBox = (await status.boundingBox())!;
    const badgeBox = (await badge.boundingBox())!;
    const quantityBox = (await quantity.boundingBox())!;
    const averageBox = (await average.boundingBox())!;
    expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(statusBox.x + statusBox.width + 1);
    if (width < 400) {
      expect(statusBox.width).toBeCloseTo(gridBox.width);
      expect(quantityBox.y).toBeGreaterThan(badgeBox.y + badgeBox.height);
      expect(averageBox.y).toBeCloseTo(quantityBox.y);
      expect(averageBox.x).toBeGreaterThanOrEqual(quantityBox.x + quantityBox.width);
    } else {
      expect(statusBox.width).toBeLessThan(gridBox.width);
      expect(quantityBox.y).toBeCloseTo(statusBox.y);
      expect(quantityBox.x).toBeGreaterThanOrEqual(statusBox.x + statusBox.width);
    }
    await page.screenshot({ path: testInfo.outputPath('demo-order-summary.png') });
  });
}

test('light theme remains readable across all routes', async ({ page }, testInfo) => {
  await page.goto('/overview');
  await page.getByRole('button', { name: '라이트 모드로 전환' }).click();
  for (const [route, title] of routes) {
    await page.goto(route);
    await expect(page.locator('html')).toHaveClass('light');
    await expect(page.getByRole('heading', { level: 1, name: title, exact: true })).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      )
      .toBe(true);
    await page.screenshot({ path: testInfo.outputPath(`${route.slice(1)}-light.png`) });
  }
});

test('Back from a demo AI decision restores its order, tab, filters and page', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/portfolio');
  await page.getByRole('button', { name: /주문 · 체결/ }).click();
  await page.getByLabel('체결 마켓 검색').pressSequentially('KRW');
  await expect(page.getByLabel('체결 마켓 검색')).toHaveValue('KRW');
  await page.getByLabel('체결 정렬').selectOption('oldest');
  await page.getByRole('button', { name: '다음 페이지', exact: true }).click();
  await expect(page.getByRole('button', { name: '이전 페이지', exact: true })).toBeEnabled();
  const firstRow = page.locator('#portfolio-orders tbody tr').first();
  const market = firstRow.getByRole('button', { name: /ORDER-.* 보기$/ });
  const orderId = await firstRow.locator('td').first().locator('.mono').innerText();
  await market.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('link', { name: '연결된 AI 분석 보기' }).click();
  await expect(page).toHaveURL(/\/ai-analysis\?analysis=RUN-/);
  await page.goBack();
  await expect(dialog).toContainText(orderId);
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(page.getByLabel('체결 마켓 검색')).toHaveValue('KRW');
  await expect(page.getByLabel('체결 정렬')).toHaveValue('oldest');
  await expect(firstRow).toContainText(orderId);
  await expect(page.getByRole('button', { name: '이전 페이지', exact: true })).toBeEnabled();
});

for (const width of [375, 1440]) {
  test(`demo recommendation opens its order from page two and returns at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ai-analysis?analysis=RUN-1280');
    const recommendation = page.getByRole('dialog');
    const orderLink = recommendation.getByRole('link', { name: '주문 상세 보기' });
    await expect(recommendation).toContainText('HOLD');
    await expect(recommendation.getByText('승인 불필요', { exact: true })).toBeVisible();
    await expect(recommendation.getByText('주문 기록 없음', { exact: true })).toBeVisible();
    await expect(orderLink).toHaveCount(0);

    await page.goto('/ai-analysis?analysis=RUN-1277');
    await expect(
      recommendation.getByText('실거래 체결 확인 (미체결 잔량 취소)', { exact: true }),
    ).toBeVisible();

    const recommendationUrl = '/ai-analysis?analysis=RUN-1270';
    const orderUrl = '/portfolio?tab=orders&order=ORDER-270';
    await page.goto(recommendationUrl);
    await expect(orderLink).toHaveAttribute('href', orderUrl);
    await orderLink.click();
    await expect(page).toHaveURL(/\/portfolio\?tab=orders&order=ORDER-270$/);
    const order = page.getByRole('dialog', { name: 'KRW-BTC 체결 기록' });
    await expect(order).toBeInViewport({ ratio: 1 });
    await expect(order).toContainText('ORDER-270');
    await expect(page.locator('#portfolio-orders tbody')).not.toContainText('ORDER-270');
    await page.screenshot({ path: testInfo.outputPath(`linked-demo-order-${width}.png`) });
    await order.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(recommendation).toContainText('RUN-1270');
    await expect(page).toHaveURL(/\/ai-analysis\?analysis=RUN-1270$/);
    await orderLink.click();
    await expect(order).toBeVisible();
    await page.goBack();
    await expect(recommendation).toContainText('RUN-1270');
  });

  test(`demo recommendation restores the filtered list at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ai-analysis');
    const action = page.getByRole('combobox', { name: '판단 필터' });
    const period = page.getByRole('combobox', { name: '분석 기간' });
    const previous = page.getByRole('button', { name: '이전 분석 페이지' });
    const open = page.getByRole('button', { name: 'RUN-1262 분석 상세', exact: true });
    const recommendation = page.getByRole('dialog', { name: 'KRW-ETH 분석 상세' });
    const order = page.getByRole('dialog', { name: 'KRW-ETH 체결 기록' });
    await action.selectOption('BUY');
    await period.selectOption('90');
    await expect(action).toHaveValue('BUY');
    await expect(period).toHaveValue('90');
    await page.getByRole('button', { name: '다음 분석 페이지' }).click();
    for (const exit of ['back', 'close'] as const) {
      await open.click();
      await recommendation.getByRole('link', { name: '주문 상세 보기', exact: true }).click();
      await expect(order).toBeInViewport({ ratio: 1 });
      if (exit === 'back') await page.goBack();
      else await order.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(recommendation).toContainText('RUN-1262');
      await recommendation.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(page).toHaveURL(/\/ai-analysis$/);
      await expect(action).toHaveValue('BUY');
      await expect(period).toHaveValue('90');
      await expect(previous).toBeEnabled();
      await expect(open).toBeVisible();
    }
    await open.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`restored-demo-list-${width}.png`) });
  });
}

for (const width of [375, 900, 1024, 1440]) {
  test(`demo research candidates keep their Gate result and detail visible at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/research');
    const table = page.getByRole('table', {
      name: '등록된 Ranking 정책과 Gate, Shadow, 활성화 상태',
    });
    const name = page.getByRole('button', { name: 'Momentum Balanced', exact: true });
    const row = table.getByRole('row').filter({ has: name });
    const result = row.getByText('기준 미충족', { exact: true });
    const forward = row.getByText('정상 완료', { exact: true });
    const detail = row.getByRole('button', { name: 'Momentum Balanced 상세보기', exact: true });
    const narrow = width <= 900;
    await expect(table.getByRole('columnheader')).toHaveCount(8);
    await expect(row).toHaveCSS('display', narrow ? 'grid' : 'table-row');
    await row.scrollIntoViewIfNeeded();
    for (const field of [name, result, forward, detail]) {
      await expect(field).toBeInViewport({ ratio: 1 });
    }
    if (narrow) {
      await expect(row.getByText('검증 결과', { exact: true })).toBeVisible();
      await expect(row.getByText('Forward', { exact: true })).toBeVisible();
      await expect(detail).toContainText('상세 보기');
      expect((await name.boundingBox())!.y).toBeLessThan((await result.boundingBox())!.y);
      expect((await result.boundingBox())!.y).toBeLessThan((await forward.boundingBox())!.y);
      expect((await detail.boundingBox())!.y).toBeLessThan((await forward.boundingBox())!.y);
    }
    expect(
      await table.evaluate((element) => {
        const scroll = element.parentElement!;
        return scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0;
      }),
    ).toBe(true);
    await page.screenshot({ path: testInfo.outputPath('demo-research-candidates.png') });

    const search = page.getByRole('textbox', { name: '연구 후보 검색' });
    const gate = page.getByRole('combobox', { name: 'Promotion Gate 상태 필터' });
    const sort = page.getByRole('combobox', { name: '연구 후보 정렬' });
    await sort.selectOption('oldest');
    await expect(table.getByRole('rowheader').first()).toContainText('Liquidity Defensive');
    await search.fill('Momentum');
    await gate.selectOption('NOT_ELIGIBLE');
    await expect(table.getByRole('rowheader')).toHaveCount(1);
    await detail.click();
    const dialog = page.getByRole('dialog', { name: 'Momentum Balanced' });
    await expect(dialog.getByRole('tab', { name: 'Forward' })).toBeVisible();
    await dialog.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(dialog).toBeHidden();
    await expect(search).toHaveValue('Momentum');
    await expect(gate).toHaveValue('NOT_ELIGIBLE');
    await expect(sort).toHaveValue('oldest');
    await expect(table.getByRole('rowheader')).toHaveCount(1);
    await expect(detail).toBeVisible();
  });
}

test('research Gate evidence and operations filters remain read only', async ({
  page,
}, testInfo) => {
  await page.goto('/research');
  await expect(
    page.getByText('Telegram에서 검토 후 운영자 승인 필요', { exact: true }),
  ).toBeVisible();
  await page.getByLabel('Promotion Gate 상태 필터').selectOption('NOT_ELIGIBLE');
  await page
    .getByRole('button', { name: /상세보기/ })
    .first()
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('tab', { name: 'Forward' }).click();
  await expect(page.getByRole('dialog')).toContainText('FORWARD_COST_WIN_RATE');
  await page.getByRole('tab', { name: 'Shadow' }).click();
  await expect(page.getByRole('dialog')).toContainText('승인');
  await expect(page.getByRole('dialog').getByText('FORWARD_COST_WIN_RATE')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('research-detail.png') });
  await page.keyboard.press('Escape');
  await page.getByRole('link', { name: '운영 모니터링', exact: true }).click();
  await expect(page.getByText(/이 화면의 서비스 상태는 예시입니다/)).toHaveCount(1);
  await expect(page.getByText('설정 보기', { exact: true })).toHaveCount(12);
  await page.getByLabel('서비스 상태 필터').selectOption('ERROR');
  await expect(page.locator('.worker-grid .worker-card')).toHaveCount(1);
  await page.getByLabel('활동 유형 필터').selectOption('SHADOW');
  await expect(page.locator('.event-list')).not.toContainText('분석 시작');
  await page.getByLabel('경고 심각도 필터').selectOption('ERROR');
  await expect(page.getByText('주문 조회 응답 지연', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('button', { name: /승인|활성화|주문 생성|워커 시작|해결 처리/ }),
  ).toHaveCount(0);
});

for (const width of [320, 375, 900, 1024, 1440]) {
  test(`demo schedule and alerts precede the service list at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/operations');
    const main = page.getByRole('main');
    await expect(main.getByRole('heading', { level: 2 })).toHaveText([
      '정기 AI 분석',
      '운영 경고',
      '서비스 현황',
      'Research Lifecycle',
      '최근 활동',
    ]);

    const panel = (name: string) =>
      main.locator('section').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const schedule = panel('정기 AI 분석');
    const alerts = panel('운영 경고');
    const services = panel('서비스 현황');
    const scheduleBox = (await schedule.boundingBox())!;
    const alertsBox = (await alerts.boundingBox())!;
    const servicesBox = (await services.boundingBox())!;
    expect(servicesBox.y).toBeGreaterThan(alertsBox.y + alertsBox.height);
    if (width <= 900) {
      expect(alertsBox.x).toBe(scheduleBox.x);
      expect(alertsBox.y).toBeGreaterThan(scheduleBox.y + scheduleBox.height);
    } else {
      expect(alertsBox.y).toBe(scheduleBox.y);
      expect(alertsBox.x).toBeGreaterThan(scheduleBox.x + scheduleBox.width);
    }
    expect(await main.evaluate(() => document.documentElement.scrollWidth)).toBe(width);

    await expect(schedule.getByRole('link', { name: /RUN-1280/ })).toHaveAttribute(
      'href',
      '/ai-analysis?analysis=RUN-1280',
    );
    await expect(alerts.getByRole('article')).toHaveCount(3);
    await expect(services.getByRole('article')).toHaveCount(12);
    if (width === 375 || width === 1440) {
      await schedule.locator('..').screenshot({ path: testInfo.outputPath('demo-operations.png') });
    }
    await alerts.getByLabel('경고 심각도 필터').selectOption('ERROR');
    await expect(alerts.getByRole('article')).toHaveCount(1);
    await expect(alerts.getByRole('heading', { name: '주문 조회 응답 지연' })).toBeVisible();
    await services.getByLabel('서비스 상태 필터').selectOption('ERROR');
    await expect(services.getByRole('article')).toHaveCount(1);
  });
}

test('mobile Forward keeps weights in view and missing performance distinct from zero', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/research');
  await page.getByRole('button', { name: 'Trend Confirmation', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('tab', { name: 'Forward' })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  for (const width of [375, 320]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    const values = dialog.locator('.research-weight-values');
    await expect(values.first()).toBeVisible();
    const rightEdge = await values.evaluateAll((els) =>
      Math.max(...els.map((el) => el.getBoundingClientRect().right)),
    );
    expect(rightEdge).toBeLessThanOrEqual(width);
    const evidence = dialog.getByRole('table', { name: '기간별 Forward 연구 성과' });
    await expectRecordTableLayout(evidence, true);
    const first = evidence.getByRole('row').filter({ hasText: '1시간' });
    const cells = first.getByRole('cell');
    for (const index of [0, 1, 2, 3, 4]) await expect(cells.nth(index)).toHaveText(/—$/);
    await expect(cells.nth(5)).toContainText('8');
    await expect(cells.nth(6)).toContainText('부족');
  }
});

for (const width of [320, 375, 768, 1024, 1440]) {
  test(`demo Forward evidence prioritizes the verdict in both panels at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/research?demoCandidate=RPC-104');
    const dialog = page.getByRole('dialog', { name: 'Momentum Balanced' });
    await dialog.getByRole('tab', { name: 'Forward', exact: true }).click();

    for (const area of ['detail', 'main'] as const) {
      const scope = area === 'detail' ? dialog : page.getByRole('main');
      const table = scope.getByRole('table', { name: '기간별 Forward 연구 성과' });
      const narrow = width < 768 || (area === 'main' && width === 768);
      await expectRecordTableLayout(table, narrow);
      await expect(table.getByRole('columnheader')).toHaveCount(8);
      if (!narrow) {
        expect(await table.evaluate((el) => el.parentElement!.scrollWidth)).toBe(
          await table.evaluate((el) => el.parentElement!.clientWidth),
        );
      }

      const expectedRows = [
        ['1시간', '0.48%', '0.42%', '-0.08%', '89', 'FAIL'],
        ['4시간', '0.61%', '0.73%', '+0.06%', '89', 'PASS'],
        ['24시간', '0.82%', '0.94%', '+0.03%', '76', 'FAIL'],
      ];
      for (const [horizon, baseline, candidate, difference, samples, verdict] of expectedRows) {
        const row = table.getByRole('row').filter({
          has: page.getByRole('rowheader', { name: horizon, exact: true }),
        });
        const cells = row.getByRole('cell');
        await expect(cells.nth(0)).toContainText(baseline);
        await expect(cells.nth(1)).toContainText(candidate);
        await expect(cells.nth(3)).toContainText(difference);
        await expect(cells.nth(5)).toContainText(samples);
        await expect(cells.nth(6)).toContainText(verdict);
        if (narrow) {
          const positions = await row.evaluate((el) =>
            Array.from((el as HTMLTableRowElement).cells, (cell) => cell.getBoundingClientRect().y),
          );
          expect(positions[0]).toBe(positions[7]);
          expect(positions[4]).toBe(positions[6]);
          expect(positions[0]).toBeLessThan(positions[4]);
          expect(positions[4]).toBeLessThan(positions[1]);
        }
      }
      if (width === 375 || width === 1440) {
        await table.screenshot({ path: testInfo.outputPath(`demo-forward-${area}.png`) });
      }
      if (area === 'detail')
        await dialog.getByRole('button', { name: '닫기', exact: true }).click();
    }
  });
}
