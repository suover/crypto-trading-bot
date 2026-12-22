import { expect, test } from '@playwright/test';
import { analysisDetail, analysisPage } from '../src/test/analysis-api-fixtures';
import { observedAt, overviewPositions, overviewScope } from '../src/test/overview-api-fixtures';

test('portfolio switches from demo to scoped holdings and fills and back on logout', async ({
  page,
}, testInfo) => {
  let signedIn = false;
  const reads: string[] = [];
  const order = {
    ...analysisDetail.order,
    executedFundsKrw: '1500.123456789',
    paidFee: '0.00030504',
  };
  const mockOrder = { ...order, id: '9700', tradingMode: 'MOCK', status: 'MOCK_FILLED' };
  const cancelledOrder = {
    ...order,
    id: '9699',
    side: 'SELL',
    status: 'LIVE_CANCELLED',
    executedQuantity: '0',
    executedFundsKrw: '0',
    paidFee: '0',
    tradesCount: 0,
  };
  const unknownOrder = {
    ...cancelledOrder,
    id: '9698',
    status: 'LIVE_UNKNOWN',
    executedQuantity: null,
    executedFundsKrw: null,
    paidFee: null,
    tradesCount: null,
  };
  const cases = [
    { order, mode: '실거래(LIVE)', side: '매수', status: '실거래 체결 확인 (미체결 잔량 취소)' },
    { order: mockOrder, mode: '모의 거래(MOCK)', side: '매수', status: '모의 주문 체결' },
    { order: cancelledOrder, mode: '실거래(LIVE)', side: '매도', status: '실거래 미체결 취소' },
    { order: unknownOrder, mode: '실거래(LIVE)', side: '매도', status: '실거래 결과 미확정' },
  ];
  const earlierPage = Array.from({ length: 20 }, (_, index) => ({
    ...order,
    id: String(20_000 - index),
  }));
  const orders = [...earlierPage, ...cases.map(({ order: item }) => item)];
  const ordersUrl = '/api/v1/portfolio/orders';
  const fillsUrl = `${ordersUrl}/${order.id}/fills`;
  await page.setViewportSize({ width: 375, height: 900 });
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    expect(url.origin).toBe(test.info().project.use.baseURL);
    switch (url.pathname) {
      case '/api/v1/auth/me':
        return route.fulfill({
          status: signedIn ? 200 : 401,
          json: signedIn ? { username: 'fixture-admin' } : {},
        });
      case '/api/v1/auth/csrf':
        return route.fulfill({ json: { headerName: 'X-CSRF-TOKEN', token: 'fixture' } });
      case '/api/v1/auth/login':
      case '/api/v1/auth/logout':
        expect(request.method()).toBe('POST');
        expect(request.headers()['x-csrf-token']).toBe('fixture');
        signedIn = url.pathname.endsWith('/login');
        return route.fulfill({ status: 204 });
    }
    expect(signedIn).toBe(true);
    expect(request.method()).toBe('GET');
    reads.push(url.pathname);
    if (url.pathname === '/api/v1/overview/positions')
      return route.fulfill({ json: overviewPositions });
    const envelope = { scope: overviewScope };
    if (url.pathname === ordersUrl)
      return route.fulfill({
        json: { ...analysisPage(orders, Number(url.searchParams.get('page'))), ...envelope },
      });
    const item = cases.find(({ order: item }) => url.pathname === `${ordersUrl}/${item.id}/fills`);
    if (!item) throw new Error('Unexpected portfolio read ' + url.pathname);
    const fill = {
      id: '9007199254740993',
      quantity: '1',
      price: '1500',
      fundsKrw: '1500.123456789',
      recordedAt: observedAt,
    };
    const fills = item.order.id === order.id ? [fill] : [];
    return route.fulfill({ json: { ...analysisPage(fills), ...envelope, orderId: item.order.id } });
  });
  await page.goto('/portfolio');
  await expect(page.getByRole('heading', { name: '자산의 흐름을 읽다' })).toBeVisible();
  expect(reads).toEqual([]);
  await page.getByRole('link', { name: '관리자 로그인' }).click();
  await page.getByLabel('관리자 아이디').fill('fixture-admin');
  await page.getByLabel('비밀번호').fill('fixture-only-password');
  await page.getByLabel('비밀번호').press('Enter');
  await expect(page).toHaveURL(/\/portfolio$/);
  await expect(page.getByRole('table', { name: 'API 보유 자산' })).toContainText('0.0000000001');
  await expect(page.getByText('예시 상태 살펴보기', { exact: true })).toHaveCount(0);
  expect(reads).not.toContain(ordersUrl);
  await page.getByRole('button', { name: '주문·체결 이력' }).click();
  const orderTable = page.getByRole('table', { name: '봇 주문 이력' });
  const pagination = page.getByRole('navigation', { name: '주문 페이지 이동' });
  await expect(pagination).toContainText('1 / 2 페이지');
  await pagination.getByRole('button', { name: '다음 주문 페이지' }).click();
  await expect(pagination).toContainText('2 / 2 페이지');
  const liveRow = orderTable
    .getByRole('row')
    .filter({ has: page.getByRole('button', { name: `주문 ${order.id} 체결 상세` }) });
  await expect(liveRow.getByTitle('1,500.123456789원')).toHaveText('1,500원');
  expect(reads).not.toContain(fillsUrl);
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(liveRow).toHaveCSS('display', width === 375 ? 'grid' : 'table-row');
    if (width === 1440)
      await expect(orderTable.getByRole('columnheader', { name: '체결 금액' })).toBeVisible();
    for (const { order: item, mode, side, status } of cases) {
      const title = `주문 ${item.id} 체결 상세`;
      const open = page.getByRole('button', { name: title });
      const row = orderTable.getByRole('row').filter({ has: open });
      const statusCell = row.getByRole('cell', { name: status, exact: true });
      const amount = row.getByTitle(/원$|^미기록$/);
      await expect(row.getByText(mode, { exact: true })).toBeVisible();
      await expect(row.getByRole('cell', { name: side, exact: true })).toBeVisible();
      await row.scrollIntoViewIfNeeded();
      await expect(statusCell).toBeInViewport({ ratio: 0.95 });
      await expect(amount).toBeInViewport({ ratio: 0.95 });
      expect(
        await orderTable.evaluate((table) => {
          const scroll = table.parentElement!;
          return scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0;
        }),
      ).toBe(true);
      await open.click();
      const drawer = page.getByRole('dialog', { name: title });
      const close = drawer.getByRole('button', { name: '닫기' });
      await expect(drawer).toContainText(`${item.market} · ${side} · ${mode} · ${status}`);
      await expect(drawer.getByRole('heading', { name: title })).toBeInViewport({ ratio: 1 });
      await expect(close).toBeInViewport({ ratio: 1 });
      if (item.id === order.id) {
        const fillTable = drawer.getByRole('table', { name: '개별 체결 내역' });
        await expect(fillTable).toContainText('1,500.123456789원');
        await expect(
          fillTable.getByRole('columnheader', { name: '원장 기록 시각 · KST' }),
        ).toBeVisible();
        await expect(drawer.getByText('0.00030504', { exact: true })).toBeVisible();
        await expect(drawer.getByText('1,500.123456789원', { exact: true })).toHaveCount(2);
      } else {
        await expect(
          drawer.getByRole('heading', { name: '저장된 개별 체결 기록이 없습니다' }),
        ).toBeVisible();
      }
      await page.screenshot({
        path: testInfo.outputPath(`portfolio-order-${item.id}-${width}.png`),
      });
      if (width === 375 && item.id !== order.id) await close.press('Escape');
      else await close.click();
      await expect(drawer).toHaveCount(0);
      await expect(pagination).toContainText('2 / 2 페이지');
      await expect(row).toBeVisible();
    }
    await liveRow.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath(`portfolio-order-list-${width}.png`) });
  }
  const orderList = page.locator('.portfolio-order-history');
  await orderList.evaluate((list) => {
    list.style.maxWidth = '480px';
  });
  await expect(liveRow).toHaveCSS('display', 'grid');
  await expect(liveRow.getByText('주문 상태', { exact: true })).toBeVisible();
  await expect(liveRow.getByText('체결 금액', { exact: true })).toBeVisible();
  expect(await orderList.evaluate((list) => list.scrollWidth === list.clientWidth)).toBe(true);
  await orderList.evaluate((list) => list.style.removeProperty('max-width'));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByRole('heading', { name: '자산의 흐름을 읽다' })).toBeVisible();
  await expect(page.getByRole('table', { name: '봇 주문 이력' })).toHaveCount(0);
  await expect(page.getByText('예시 상태 살펴보기', { exact: true })).toBeVisible();
  await expect(page.getByLabel('예시 데이터 상태')).toBeHidden();
});

test('portfolio gateway blocks writes and unlisted paths', async ({ request }) => {
  const orders = '/api/v1/portfolio/orders';
  const pnl = '/api/v1/portfolio/realized-pnl';
  for (const path of [orders, orders + '/1/fills', pnl, pnl + '/1/fifo-matches']) {
    for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect((await request.fetch(path, { method })).status()).toBe(403);
    }
  }
  expect((await request.get(pnl + '/1')).status()).toBe(403);
  expect((await request.get(pnl + '/01/fifo-matches')).status()).toBe(403);
  expect((await request.get(pnl + '/1/fifo-matches/raw')).status()).toBe(403);
  for (const suffix of ['/1', '/01/fills', '/1/cancel', '/1/fills/raw', '/1/fills/']) {
    const response = await request.get(orders + suffix);
    expect(response.status()).toBe(403);
    expect(response.headers()['cache-control']).toBe('no-store');
  }
});
