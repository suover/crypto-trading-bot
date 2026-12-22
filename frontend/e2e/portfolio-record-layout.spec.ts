import { expect, test, type Locator } from '@playwright/test';
import { analysisDetail, analysisPage } from '../src/test/analysis-api-fixtures';
import { observedAt, overviewPositions, overviewScope } from '../src/test/overview-api-fixtures';
import { expectRecordTableLayout } from './record-table-layout';

const order = {
  ...analysisDetail.order,
  side: 'SELL',
  status: 'LIVE_DONE',
  executedFundsKrw: '1500.123456789',
  paidFee: '0.00030504',
};
const partial = {
  id: order.id,
  order,
  status: 'PARTIALLY_MATCHED',
  soldQuantity: '2',
  matchedQuantity: '1',
  unmatchedQuantity: '1',
  recognizedNetProceedsKrw: '750.0615758745',
  recognizedSellFeeKrw: '0.00015252',
  recognizedCostBasisKrw: '750.0614058745',
  recognizedRealizedPnlKrw: '0.00017',
};
const full = {
  ...partial,
  id: '9700',
  order: { ...order, id: '9700' },
  status: 'FULLY_MATCHED',
  matchedQuantity: '2',
  unmatchedQuantity: '0',
  recognizedRealizedPnlKrw: '0',
};
const unmatched = {
  ...partial,
  id: '9699',
  order: { ...order, id: '9699' },
  status: 'UNMATCHED',
  matchedQuantity: '0',
  unmatchedQuantity: '2',
  recognizedNetProceedsKrw: null,
  recognizedSellFeeKrw: null,
  recognizedCostBasisKrw: null,
  recognizedRealizedPnlKrw: null,
};
const precedingSells = Array.from({ length: 20 }, (_, index) => {
  const id = String(20_000 - index);
  return { ...full, id, order: { ...order, id } };
});
const orderActivity = {
  id: '9000',
  activityType: 'ORDER',
  state: 'cancel',
  occurredAt: observedAt,
  completedAt: null,
  market: order.market,
  side: 'SELL',
  origin: 'BOT',
  linkedOrderId: order.id,
  executedQuantity: '0.0000000001',
  executedFundsKrw: order.executedFundsKrw,
};
const precedingActivities = Array.from({ length: 20 }, (_, index) => ({
  ...orderActivity,
  id: String(9100 - index),
  state: 'done',
  origin: 'EXTERNAL',
  linkedOrderId: null,
}));
const deposit = {
  id: '9500',
  activityType: 'DEPOSIT',
  state: 'ACCEPTED',
  occurredAt: observedAt,
  completedAt: observedAt,
  currency: 'KRW',
  transferAmount: '0.123456789',
};
const withdrawal = {
  ...deposit,
  id: '9501',
  activityType: 'WITHDRAWAL',
  state: 'DONE',
  currency: 'ETH',
  transferAmount: '0.000000000123456789',
};
const activities = [deposit, withdrawal, ...precedingActivities, orderActivity];

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', (route) => {
    const request = route.request();
    const url = new URL(request.url());
    expect(request.method()).toBe('GET');
    const pageNumber = Number(url.searchParams.get('page') ?? 0);
    const scopedPage = <T>(items: T[], size = 20) => ({
      ...analysisPage(items, pageNumber, size),
      scope: overviewScope,
    });
    switch (url.pathname) {
      case '/api/v1/auth/me':
        return route.fulfill({ json: { username: 'fixture-admin' } });
      case '/api/v1/overview/positions':
        return route.fulfill({ json: overviewPositions });
      case '/api/v1/portfolio/realized-pnl':
        return route.fulfill({ json: scopedPage([...precedingSells, partial, full, unmatched]) });
      case `/api/v1/portfolio/realized-pnl/${order.id}/fifo-matches`:
        return route.fulfill({
          json: {
            ...scopedPage([
              {
                id: '9681',
                buyRecordedAt: observedAt,
                matchedQuantity: partial.matchedQuantity,
                buyCostBasisKrw: partial.recognizedCostBasisKrw,
                sellNetProceedsKrw: partial.recognizedNetProceedsKrw,
                sellFeeKrw: partial.recognizedSellFeeKrw,
                realizedPnlKrw: partial.recognizedRealizedPnlKrw,
              },
            ]),
            sell: partial,
          },
        });
      case '/api/v1/portfolio/activities': {
        const type = url.searchParams.get('type');
        return route.fulfill({
          json: scopedPage(activities.filter((row) => !type || row.activityType === type)),
        });
      }
      case '/api/v1/portfolio/activities/sync-status':
        return route.fulfill({
          json: { scope: overviewScope, items: [], generatedAt: observedAt },
        });
      case '/api/v1/portfolio/orders':
        return route.fulfill({
          json: url.searchParams.has('orderId') ? scopedPage([order], 1) : scopedPage([]),
        });
      case `/api/v1/portfolio/orders/${order.id}/fills`:
        return route.fulfill({
          json: {
            ...scopedPage([
              {
                id: '9007199254740993',
                price: '1500.123456789',
                quantity: '1',
                fundsKrw: order.executedFundsKrw,
                recordedAt: observedAt,
              },
            ]),
            orderId: order.id,
          },
        });
      default:
        throw new Error('Unexpected portfolio read ' + url.pathname);
    }
  });
});

async function expectVisibleFields(row: Locator, ...fields: Locator[]) {
  await row.scrollIntoViewIfNeeded();
  for (const field of fields) await expect(field).toBeInViewport({ ratio: 0.95 });
}

async function expectNoHorizontalScroll(table: Locator) {
  expect(
    await table.evaluate((element) => {
      const scroll = element.parentElement!;
      return scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0;
    }),
  ).toBe(true);
}

for (const width of [375, 1440]) {
  const narrow = width === 375;

  test(`realized PnL stays readable and restores the sell page at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/portfolio?tab=pnl');
    const pages = page.getByRole('navigation', { name: '실현손익 페이지 이동' });
    await pages.getByRole('button', { name: '다음 실현손익 페이지' }).click();
    await expect(pages).toContainText('2 / 2 페이지');

    const table = page.getByRole('table', { name: '매도별 봇 실현손익' });
    const open = page.getByRole('button', { name: `KRW-BTC 주문 ${order.id} 체결 상세` });
    const row = table.getByRole('row').filter({ has: open });
    const amount = row.getByTitle('0.00017원');
    const fifo = row.getByText('부분 매칭', { exact: true });
    await expect(row).toHaveCSS('display', narrow ? 'grid' : 'table-row');
    await expect(amount).toContainText('+(1원 미만)');
    await expect(table.getByRole('row', { name: /전체 매칭/ }).getByTitle('0원')).toHaveText(
      /0원$/,
    );
    await expect(table.getByRole('row', { name: /매칭 불가/ })).toContainText('미확인');
    await expectVisibleFields(row, amount, fifo);
    await expectNoHorizontalScroll(table);
    if (narrow) {
      expect(
        await table.evaluate((element) => {
          const scroll = element.parentElement!;
          return scroll.scrollHeight <= scroll.clientHeight;
        }),
      ).toBe(true);
    }
    await page.screenshot({ path: testInfo.outputPath('realized-pnl-list.png') });

    await open.click();
    const drawer = page.getByRole('dialog', { name: `주문 ${order.id} 체결 상세` });
    const matches = drawer.getByRole('table', { name: 'FIFO 매수 주문별 근거' });
    const fills = drawer.getByRole('table', { name: '개별 체결 내역' });
    await expectRecordTableLayout(matches, narrow);
    await expectRecordTableLayout(fills, narrow);
    await expect(matches.getByRole('columnheader')).toHaveText([
      '매수 주문 · 기록 시각',
      '매칭 수량',
      '배분 매수 원가',
      '배분 매도 순액',
      '실현손익',
    ]);
    await expect(fills.getByRole('columnheader')).toHaveText([
      '원장 기록 시각 · KST',
      '체결 수량',
      '체결가 · KRW',
      '체결 금액',
    ]);
    const matchRow = matches.locator('tbody tr').first();
    const fillRow = fills.locator('tbody tr').first();
    const matchingPnl = matchRow.getByText('0.00017원', { exact: true });
    const fillAmount = fillRow.getByText('1,500.123456789원', { exact: true });
    const fillPrice = fillRow.getByRole('cell').nth(2);
    await expectVisibleFields(matchRow, matchingPnl, matchRow.getByRole('cell').nth(1));
    await matches.screenshot({ path: testInfo.outputPath('fifo-match-detail.png') });
    await expectVisibleFields(fillRow, fillPrice, fillAmount);
    if (narrow) {
      expect((await fillPrice.boundingBox())!.y).toBeLessThan(
        (await fillRow.locator('time').boundingBox())!.y,
      );
    }
    await fills.screenshot({ path: testInfo.outputPath('order-fill-detail.png') });
    await expect(drawer.getByText('0.00030504', { exact: true })).toBeVisible();
    await drawer.getByRole('button', { name: '닫기' }).click();
    await expect(drawer).toHaveCount(0);
    await expect(pages).toContainText('2 / 2 페이지');
    await expect(open).toBeVisible();
  });

  test(`activity shows amounts and restores filter and page at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/portfolio?tab=activities');
    const table = page.getByRole('table', { name: '내 계좌 활동' });
    const filter = page.getByLabel('활동 유형');
    await filter.selectOption('DEPOSIT');
    const depositRow = table.getByRole('row', { name: /입금 완료/ });
    await expect(depositRow.getByTitle('0.123456789원')).toHaveText('1원 미만');
    await expectVisibleFields(depositRow, depositRow.getByTitle('0.123456789원'));
    await filter.selectOption('WITHDRAWAL');
    const withdrawalRow = table.getByRole('row', { name: /출금 ETH/ });
    await expect(withdrawalRow).toContainText('0.000000000123456789 ETH');
    await expectVisibleFields(
      withdrawalRow,
      withdrawalRow.getByRole('cell', { name: '완료', exact: true }),
    );

    await filter.selectOption('ORDER');
    const pages = page.getByRole('navigation', { name: '계좌 활동 페이지 이동' });
    await expect(table.getByRole('link', { name: /주문 .* 상세 보기/ })).toHaveCount(0);
    await pages.getByRole('button', { name: '다음 계좌 활동 페이지' }).click();
    const open = page.getByRole('link', { name: `KRW-BTC 주문 ${order.id} 상세 보기` });
    const row = table.getByRole('row').filter({ has: open });
    const amount = row.getByTitle('1,500.123456789원');
    const quantity = row.getByText('0.0000000001 BTC', { exact: true });
    const status = row.getByRole('cell', { name: '체결 확인 · 미체결 잔량 취소' });
    await expect(row).toHaveCSS('display', narrow ? 'grid' : 'table-row');
    await expect(amount).toHaveText('1,500원');
    await expectVisibleFields(row, amount, status);
    expect((await amount.boundingBox())!.y < (await quantity.boundingBox())!.y).toBe(narrow);
    await expectNoHorizontalScroll(table);
    await page.screenshot({ path: testInfo.outputPath('account-activity-list.png') });

    for (const returnAction of ['back', 'close']) {
      await open.click();
      const drawer = page.getByRole('dialog', { name: `주문 ${order.id} 체결 상세` });
      await expect(drawer.getByRole('table', { name: '개별 체결 내역' })).toContainText(
        '1,500.123456789원',
      );
      await expect(drawer.getByText('0.00030504', { exact: true })).toBeVisible();
      if (returnAction === 'back') await page.goBack();
      else await drawer.getByRole('button', { name: '닫기' }).click();
      await expect(drawer).toHaveCount(0);
      await expect(filter).toHaveValue('ORDER');
      await expect(pages).toContainText('2 / 2 페이지');
      await expect(open).toBeVisible();
    }
  });
}

test('both portfolio lists switch to rows when only their desktop panel is narrow', async ({
  page,
}) => {
  await page.goto('/portfolio?tab=pnl');
  for (const [tab, caption] of [
    ['봇 실현손익', '매도별 봇 실현손익'],
    ['계좌 활동', '내 계좌 활동'],
  ]) {
    await page.getByRole('button', { name: tab, exact: true }).click();
    const table = page.getByRole('table', { name: caption });
    const row = table.locator('tbody tr').first();
    await expect(row).toHaveCSS('display', 'table-row');
    await table.evaluate((element) => {
      element.closest<HTMLElement>('.portfolio-record-history')!.style.maxWidth = '480px';
    });
    await expect(row).toHaveCSS('display', 'grid');
    await expectNoHorizontalScroll(table);
  }
});
