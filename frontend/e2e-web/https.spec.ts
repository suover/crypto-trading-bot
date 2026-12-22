import { expect, test, type Locator, type Page } from '@playwright/test';
import { expectRecordTableLayout } from '../e2e/record-table-layout';
import { orderPageFixture } from './order-page-fixture';

async function verifyPerformanceCashFlows(page: Page) {
  const originalViewport = page.viewportSize()!;
  const table = page.getByRole('table', { name: 'API 성과 이력' });
  const detail = table.getByRole('region', { name: '입출금 반영 내역' });
  const cases = [
    { snapshot: '1002', amounts: ['20,000.0000000001원', '25,000원', '-4,999.9999999999원'] },
    { snapshot: '9007199254740994', amounts: ['0원', '0원', '0원'] },
    { snapshot: '9007199254740993', amounts: ['확인 불가', '확인 불가', '확인 불가'] },
    { snapshot: '1001', amounts: [] },
  ];
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const { snapshot, amounts } of cases) {
      const row = table.getByRole('row').filter({ has: page.getByText(snapshot, { exact: true }) });
      if (snapshot === '1001') {
        await expect(row).toContainText('첫 계좌 평가를 성과 기준점으로 설정했습니다');
        await expect(row.getByRole('cell', { name: /^0%\s*기준점 값$/ })).toBeVisible();
      }
      if (snapshot === '9007199254740993') {
        await expect(row).toContainText('상세 사유 확인 불가');
        await expect(row).not.toContainText('UNPRICED_ASSET');
      }
      const toggle = row.getByRole('button', { name: '입출금 반영 내역' });
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');
      await toggle.press('Enter');
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(detail).toBeVisible();
      if (amounts.length) {
        await expect(detail.locator('.overview-cash-flow-amounts dt')).toHaveText([
          '입금',
          '출금',
          '순유입',
        ]);
        await expect(detail.locator('.overview-cash-flow-amounts dd')).toHaveText(amounts);
      } else {
        await expect(detail.getByText('기준점', { exact: true })).toBeVisible();
        await expect(detail.getByText('수익률을 계산한 기간이 없습니다.')).toBeVisible();
        await expect(detail.getByText('0원', { exact: true })).toHaveCount(0);
      }
      if (snapshot === '1002') {
        await expect(detail.locator('time').first()).toHaveAttribute(
          'datetime',
          '2026-01-01T00:00:00Z',
        );
        await expect(detail.locator('time').last()).toHaveAttribute(
          'datetime',
          '2026-01-04T00:00:00Z',
        );
        await expect(row.getByText('1.12%', { exact: true })).toBeVisible();
        await detail.scrollIntoViewIfNeeded();
        await expect(detail).toBeInViewport({ ratio: 0.99 });
        const amountLineCounts = await detail
          .locator('.overview-cash-flow-amounts dd')
          .evaluateAll((cells) =>
            cells.map((cell) => {
              const text = document.createRange();
              text.selectNodeContents(cell);
              return text.getClientRects().length;
            }),
          );
        expect(amountLineCounts).toEqual([1, 1, 1]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        await detail.screenshot({
          path: test.info().outputPath(`performance-cash-flows-${width}.png`),
        });
      }
      await toggle.click();
      await expect(detail).toHaveCount(0);
    }
  }
  await page.setViewportSize(originalViewport);
}

async function verifyCandidateGateEvidence(page: Page) {
  const originalViewport = page.viewportSize()!;
  await page.goto('/research');
  const snapshotList = page.getByRole('table', { name: 'Replay 스냅샷 목록' });
  const snapshotButton = snapshotList.getByRole('button', { name: '스냅샷 102 상세 보기' });
  await expect(snapshotList.getByRole('columnheader', { name: '유동성 선별' })).toBeVisible();
  await expect(snapshotList.getByRole('columnheader', { name: '저장 시각 · KST' })).toHaveCount(0);
  await expect(snapshotList.getByText('baseline', { exact: true })).toHaveCount(0);
  await snapshotButton.click();
  const snapshot = page.getByRole('dialog', { name: 'Replay 스냅샷 가중치' });
  await expect(snapshot.getByText('정적 후보 선정 · 순위 가중치 미적용')).toBeVisible();
  await expect(snapshot.getByText('저장 시각 · KST', { exact: true })).toBeVisible();
  await expect(snapshot.getByText('baseline', { exact: true })).toBeVisible();
  await snapshot.getByRole('button', { name: '닫기' }).click();
  await expect(snapshotButton).toBeFocused();
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.getByRole('button', { name: 'Momentum B', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: '연구 후보 상세' });
    await expect(dialog.getByText('전략 후보 기준 미달')).toBeVisible();
    const row = dialog.getByRole('row', { name: /등록 후 비용 반영 평균 수익률 차이/ });
    const cells = row.getByRole('cell');
    await expect(cells).toHaveCount(4);
    await expect(cells.nth(0)).toHaveAccessibleName('4시간');
    await expect(row.getByRole('cell', { name: '-(0.01%p 미만)', exact: true })).toBeVisible();
    await expect(cells.nth(2)).toHaveAccessibleName('> 0%p');
    await expect(cells.nth(3)).toHaveText('기준 미충족');
    await expect(dialog.getByText('Shadow 미등록')).toBeVisible();
    await expect(row.getByText('기준 미충족')).toBeInViewport();
    await page.screenshot({
      path: test.info().outputPath(`research-candidate-evidence-${width}.png`),
    });
    const original = row.getByText('-0.00001234%p', { exact: true });
    const toggle = row.getByText('원본 보기', { exact: true });
    await expect(original).toBeHidden();
    await toggle.click();
    await expect(original).toBeVisible();
    await toggle.click();
    await expect(original).toBeHidden();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Momentum A', exact: true }).click();
    await expect(dialog.getByText('Shadow 검토 기준 충족')).toBeVisible();
    await expect(dialog.getByText('Shadow 등록 당시 평가', { exact: false })).toBeVisible();
    await expect(dialog.getByText('fixture-only raw diagnostic')).toHaveCount(0);
    const snapshotLink = dialog.getByRole('button', { name: '기준 스냅샷 101 열기' });
    await snapshotLink.click();
    const replay = page.getByRole('dialog', { name: 'Replay 스냅샷 가중치' });
    await expect(replay.getByText('당시 순위 정책 · HeuristicMarketRankingPolicy')).toBeVisible();
    await expect(
      replay.getByText('35.0000000000000000000000000001%', { exact: true }),
    ).toBeVisible();
    await replay.getByRole('button', { name: '닫기' }).click();
    await expect(snapshotLink).toBeFocused();
    await expect(dialog.getByRole('heading', { name: 'Momentum A', exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Value', exact: true }).click();
    await expect(dialog.getByText('저장된 검증 근거가 없습니다.')).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await page.setViewportSize(originalViewport);
  expect((await page.request.get('/api/v1/research/candidates/204')).status()).toBe(404);
  expect((await page.request.get('/api/v1/research/snapshots/104')).status()).toBe(404);
}

async function verifyAttemptDurations(container: Locator) {
  const table = container.getByRole('table', { name: '분석 단계별 실행 기록' });
  await expect(table.getByRole('columnheader', { name: '소요 시간' })).toBeVisible();
  for (const [attempt, expected] of [
    [1, '13초'],
    [2, '1초 미만'],
    [3, '1분 12초'],
  ] as const) {
    const stage = table.getByRole('row', { name: new RegExp(`AI 추천 생성.*${attempt}차 시도`) });
    await expect(stage.getByRole('cell').last().getByText(expected, { exact: true })).toBeVisible();
  }
  const missing = table.getByRole('row', { name: /시장 후보 선정.*기록 없음/ });
  await expect(missing.getByRole('cell').last().getByText('미기록', { exact: true })).toBeVisible();
}

async function verifyOperationsRecommendationReturn(page: Page) {
  const run = page.locator('details.analysis-run').filter({
    has: page.getByText('older-1', { exact: true }),
  });
  const openAlert = page
    .getByRole('row', { name: /2026\.01\.01 08:59 KST AI 매매 분석 실패/ })
    .first()
    .getByRole('button', { name: '실행 상세 보기' });
  const alertDetail = page.getByRole('dialog', { name: '분석 실행 상세' });
  const recommendation = page.getByRole('dialog', { name: '추천 상세 · 조회 전용' });
  const originalViewport = page.viewportSize()!;
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await run.locator('summary').click();
    await verifyAttemptDurations(run);
    const runLink = run.getByRole('link', { name: /추천 4003 상세 보기/ });
    for (const exit of ['back', 'close'] as const) {
      await runLink.click();
      await expect(recommendation).toContainText('추천 4003 · 분석 실행 14003');
      if (exit === 'back') await page.goBack();
      else await recommendation.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(page).toHaveURL(/\/operations$/);
      await expect(run).toHaveJSProperty('open', true);
      await expect(runLink).toBeVisible();
    }
    await run.screenshot({ path: test.info().outputPath(`operations-return-run-${width}.png`) });
    await run.locator('summary').click();
    await expect(runLink).toBeHidden();

    await openAlert.click();
    await verifyAttemptDurations(alertDetail);
    const alertLink = alertDetail.getByRole('link', { name: /추천 4003 상세 보기/ });
    const originalMessage = alertDetail.getByText('Fixture failure before retry', { exact: true });
    await expect(originalMessage).toBeHidden();
    await alertDetail.getByText('알림 메시지 전체 보기', { exact: true }).click();
    await expect(originalMessage).toBeVisible();
    for (const exit of ['back', 'close'] as const) {
      await alertLink.click();
      await expect(recommendation).toContainText('추천 4003 · 분석 실행 14003');
      if (exit === 'back') await page.goBack();
      else await recommendation.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(page).toHaveURL(/\/operations$/);
      await expect(alertDetail.getByText('older-1', { exact: true })).toBeVisible();
      await expect(alertLink).toBeVisible();
      await expect(originalMessage).toBeVisible();
      await expect(alertDetail.getByText('Fixture earlier failure in the same run')).toHaveCount(0);
    }
    await alertDetail.screenshot({
      path: test.info().outputPath(`operations-return-alert-${width}.png`),
    });
    await alertDetail.getByRole('button', { name: '닫기', exact: true }).click();
    await expect(openAlert).toBeFocused();
    await expect(alertDetail).toBeHidden();
  }
  await page.setViewportSize(originalViewport);
}

async function verifyOlderAnalysisRuns(page: Page) {
  const originalViewport = page.viewportSize()!;
  const runs = page.locator('details.analysis-run');
  const olderRun = runs.filter({ has: page.getByText('older-linked', { exact: true }) });
  const recommendation = page.getByRole('dialog', { name: '추천 상세 · 조회 전용' });
  const navigation = page.getByRole('navigation', { name: '분석 실행 페이지 이동' });
  const olderPage = navigation.getByRole('button', { name: '이전 실행', exact: true });
  const from = page.getByLabel('시작일 · KST', { exact: true });
  const to = page.getByLabel('종료일 · KST', { exact: true });
  const apply = page.getByRole('button', { name: '기간 적용', exact: true });
  await expect(runs).toHaveCount(20);
  await expect(olderRun).toHaveCount(0);
  await olderPage.click();
  await expect(navigation).toContainText('2 페이지');
  await expect(runs).toHaveCount(5);
  await expect(olderRun).toBeVisible();
  await expect(olderPage).toBeDisabled();
  await navigation.getByRole('button', { name: '더 최근 실행', exact: true }).click();
  await expect(runs).toHaveCount(20);
  await expect(olderRun).toHaveCount(0);

  await from.fill('2025-12-12');
  await to.fill('2025-12-11');
  await apply.click();
  await expect(page.getByRole('alert')).toContainText('시작일은 종료일보다 늦을 수 없습니다.');
  await expect(runs).toHaveCount(20);
  await from.fill('2025-12-11');
  await apply.click();
  await expect(runs).toHaveCount(1);
  await expect(olderRun).toBeVisible();
  await olderRun.locator('summary').click();
  await expect(olderRun).toHaveJSProperty('open', true);
  await expect(olderRun.getByRole('row', { name: /AI 추천 생성.*2차 시도/ })).toContainText(
    '2025.12.12',
  );

  await to.fill('2026-01-02');
  await apply.click();
  await expect(runs).toHaveCount(20);
  await olderPage.click();
  await expect(runs).toHaveCount(4);
  await expect(navigation).toContainText('2 페이지');
  await expect(olderRun).toHaveJSProperty('open', true);
  const recommendationLink = olderRun.getByRole('link', { name: /추천 4002 상세 보기/ });
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const exit of ['back', 'close'] as const) {
      await recommendationLink.click();
      await expect(recommendation).toContainText('추천 4002 · 분석 실행 4002');
      if (exit === 'back') await page.goBack();
      else await recommendation.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(page).toHaveURL(/\/operations$/);
      await expect(from).toHaveValue('2025-12-11');
      await expect(to).toHaveValue('2026-01-02');
      await expect(
        page.getByText('조회 기간 2025-12-11 ~ 2026-01-02', { exact: true }),
      ).toBeVisible();
      await expect(navigation).toContainText('2 페이지');
      await expect(olderRun).toHaveJSProperty('open', true);
      await expect(recommendationLink).toBeVisible();
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await from.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`analysis-history-filter-${width}.png`) });
    await olderRun.screenshot({
      path: test.info().outputPath(`analysis-history-retries-${width}.png`),
    });
  }

  await from.fill('2026-01-03');
  await to.fill('');
  await apply.click();
  await expect(
    page.getByText('해당 기간에 기록된 AI 분석 실행이 없습니다', { exact: true }),
  ).toBeVisible();
  await page
    .locator('form', { has: from })
    .getByRole('button', { name: '초기화', exact: true })
    .click();
  await expect(from).toHaveValue('');
  await expect(to).toHaveValue('');
  await expect(runs).toHaveCount(20);
  await page.setViewportSize(originalViewport);
}

async function verifyRecommendationSourceRun(page: Page) {
  const originalViewport = page.viewportSize()!;
  const recommendation = page.getByRole('dialog', { name: '추천 상세 · 조회 전용' });
  const detail = page.getByRole('dialog', { name: '분석 실행 상세' });
  const recommendationUrl = '/ai-analysis?recommendation=4002';
  const missingUrl = '/ai-analysis?recommendation=9007199254741003';
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ai-analysis');
    const market = page.getByLabel('추천 마켓');
    const action = page.getByLabel('추천 판단');
    const end = page.getByLabel('추천 기간 종료 · KST');
    const open = page.getByRole('button', { name: '4002 추천 상세', exact: true });
    await market.fill('KRW-ETH');
    await action.selectOption('SELL');
    await end.fill('2026-01-01T09:00');
    await page.getByRole('button', { name: '조건 적용' }).click();
    for (const exit of ['back', 'close'] as const) {
      await open.click();
      await expect(recommendation.getByText('연결된 분석 실행 기록이 없습니다')).toHaveCount(0);
      await recommendation.getByRole('link', { name: '분석 실행 상세 보기' }).click();
      await expect(page).toHaveURL(/\/operations\?recommendation=4002$/);
      await expect(detail.getByText('older-linked', { exact: true })).toBeVisible();
      const attempts = detail.getByRole('row', { name: /AI 추천 생성/ });
      await expect(attempts).toHaveCount(2);
      await expect(attempts.nth(0)).toContainText('1차 시도');
      await expect(attempts.nth(0)).toContainText('실패');
      await expect(attempts.nth(0)).not.toContainText('이 추천을 만든 시도');
      await expect(attempts.nth(1)).toContainText('2차 시도');
      await expect(attempts.nth(1)).toContainText('이 추천을 만든 시도');
      await expect(attempts.nth(1)).toContainText('추천 4002');
      await expect(attempts.nth(1).getByText('29초', { exact: true })).toBeVisible();
      await expect(attempts.nth(1)).toHaveCSS('display', width === 375 ? 'grid' : 'table-row');
      const records = detail.getByRole('region', { name: '분석 단계 기록' });
      expect(await records.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(detail.getByRole('row', { name: /포트폴리오 평가/ })).toContainText('미기록');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      if (exit === 'back') {
        await page.screenshot({ path: test.info().outputPath(`source-run-${width}.png`) });
        await page.goBack();
      } else {
        await detail.getByRole('button', { name: '닫기', exact: true }).click();
      }
      await expect(page).toHaveURL(recommendationUrl);
      await expect(recommendation).toContainText('추천 4002 · 분석 실행 4002');
      await recommendation.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(page).toHaveURL(/\/ai-analysis$/);
      await expect(market).toHaveValue('KRW-ETH');
      await expect(action).toHaveValue('SELL');
      await expect(end).toHaveValue('2026-01-01T09:00');
      await expect(page.getByRole('navigation', { name: '추천 페이지 이동' })).toContainText(
        '총 1건',
      );
    }
    await page.screenshot({ path: test.info().outputPath(`restored-run-list-${width}.png`) });
    await page.goto(missingUrl);
    await expect(recommendation).toContainText('추천 9007199254741003');
    const missingRun = recommendation.getByText('연결된 분석 실행 기록이 없습니다', {
      exact: true,
    });
    await expect(missingRun).toBeInViewport({ ratio: 1 });
    await expect(recommendation.getByRole('link', { name: '분석 실행 상세 보기' })).toHaveCount(0);
    await expect(detail).toHaveCount(0);
    await recommendation.screenshot({
      path: test.info().outputPath(`missing-source-run-${width}.png`),
    });
  }
  await page.goto('/operations?recommendation=9007199254741003');
  await expect(detail.getByText('연결된 분석 실행 기록이 없습니다')).toBeVisible();
  await expect(detail.getByRole('table')).toHaveCount(0);
  await detail.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(page).toHaveURL(/\/operations$/);
  await page.goto('/operations?recommendation=4006');
  await expect(detail.getByText('추천을 찾을 수 없습니다')).toBeVisible();
  await detail.getByRole('button', { name: '닫기', exact: true }).click();
  await expect(page).toHaveURL(/\/operations$/);
  await page.setViewportSize(originalViewport);
}

async function verifyActivityOrderReturn(page: Page) {
  const viewport = page.viewportSize()!;
  const filter = page.getByLabel('활동 유형');
  const table = page.getByRole('table', { name: '내 계좌 활동' });
  const link = table.getByRole('link', { name: 'KRW-BTC 주문 9701 상세 보기' });
  const pages = page.getByRole('navigation', { name: '계좌 활동 페이지 이동' });
  const detail = page.getByRole('dialog', { name: '주문 9701 체결 상세' });

  await filter.selectOption('ORDER');
  await expect(pages).toContainText('1 / 2');
  await expect(table.getByRole('link')).toHaveCount(0);
  await pages.getByRole('button', { name: '다음 계좌 활동 페이지' }).click();
  await expect(link).toBeVisible();
  await expect(table.getByRole('link')).toHaveCount(1);
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    for (const exit of ['back', 'close'] as const) {
      await link.click();
      const fills = detail.getByRole('table', { name: '개별 체결 내역' });
      await expect(fills.getByRole('cell', { name: '375원', exact: true })).toBeVisible();
      await expect(detail).toContainText('LIVE');
      if (exit === 'back') {
        await detail.screenshot({
          path: test.info().outputPath(`activity-order-detail-${width}.png`),
        });
        await page.goBack();
      } else {
        await detail.getByRole('button', { name: '닫기', exact: true }).click();
      }
      await expect(page).toHaveURL(/\/portfolio\?tab=activities$/);
      await expect(filter).toHaveValue('ORDER');
      await expect(pages).toContainText('2 / 2');
      await expect(link).toBeVisible();
    }
    await link.scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath(`activity-order-return-${width}.png`) });
  }
  await page.setViewportSize(viewport);
}

test('real HTTPS guest → own data → reload → logout → demo', async ({ page, context }) => {
  test.setTimeout(60_000);
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/overview');
  await expect(page.getByText('DEMO', { exact: true })).toBeVisible();
  expect((await page.request.get('/api/v1/research/candidates/202')).status()).toBe(401);
  await page.getByRole('link', { name: '관리자 로그인' }).click();
  await page.getByLabel('관리자 아이디').fill('fixture-admin');
  await page.getByLabel('비밀번호').fill('admin-fixture-only');
  await page.getByLabel('비밀번호').press('Enter');
  await expect(page.getByRole('table', { name: 'API 성과 이력' })).toBeVisible();
  await test.step('show the saved cash flows for each performance period', () =>
    verifyPerformanceCashFlows(page));
  const cookie = (await context.cookies()).find((item) => item.name === 'JSESSIONID');
  expect(cookie).toMatchObject({ secure: true, httpOnly: true, sameSite: 'Strict' });
  await page.reload();
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible();
  await verifyCandidateGateEvidence(page);
  await page.goto('/portfolio?tab=activities');
  const activities = page.getByRole('table', { name: '내 계좌 활동' });
  const syncStates = page.getByRole('table', { name: '유형별 마지막 동기화' });
  await expect(syncStates.getByRole('row')).toHaveCount(4);
  await expect(syncStates.getByRole('row', { name: /종료 주문/ })).toContainText('동기화 성공');
  const deposits = syncStates.getByRole('row', { name: /입금/ });
  await expect(deposits).toContainText('동기화 실패');
  await expect(deposits.getByRole('cell').first()).toContainText('업비트 응답 시간 초과');
  await expect(syncStates).not.toContainText(/ReadTimeout|TIMEOUT|private-provider-fixture/);
  await expect(deposits.locator('time').nth(1)).toHaveAttribute('datetime', '2025-12-31T23:00:00Z');
  const originalViewport = page.viewportSize()!;
  for (const width of [375, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const reason = deposits.getByText('업비트 응답 시간 초과', { exact: true });
    await reason.scrollIntoViewIfNeeded();
    await expect(reason).toBeInViewport({ ratio: 1 });
    await expect(deposits.locator('time').last()).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page
      .getByRole('region', { name: '계좌 활동 동기화 상태' })
      .screenshot({ path: test.info().outputPath(`account-activity-sync-status-${width}.png`) });
  }
  await page.setViewportSize(originalViewport);
  await expect(activities.getByRole('row')).toHaveCount(4);
  await expect(activities).toContainText('봇 주문');
  await expect(activities).toContainText('외부 주문');
  await expect(activities).toContainText('0.0000000001 ETH');
  await activities.screenshot({ path: test.info().outputPath('account-activities.png') });
  const filter = page.getByLabel('활동 유형');
  await filter.selectOption('ORDER');
  await expect(activities.getByRole('row')).toHaveCount(3);
  await expect(activities.getByRole('row').filter({ hasText: '0.125 BTC' })).toContainText(
    '체결 확인 · 미체결 잔량 취소',
  );
  await filter.selectOption('DEPOSIT');
  await expect(activities.getByRole('row')).toHaveCount(2);
  await expect(activities).toContainText('입금 완료');
  await filter.selectOption('WITHDRAWAL');
  await expect(syncStates.getByRole('row')).toHaveCount(2);
  await expect(syncStates.getByRole('row', { name: /출금/ })).toContainText('동기화 기록 없음');
  await expect(page.getByText('저장된 출금 내역이 없습니다')).toBeVisible();
  await page.goto('/ai-analysis?recommendation=4001');
  const outcomes = page.getByRole('table', { name: '추천 이후 시장 변화' });
  await expect(outcomes.getByRole('row', { name: /^1시간 / })).toContainText('추천 방향 일치');
  await expect(outcomes.getByRole('row', { name: /^1시간 / })).toContainText('2%');
  const partialOutcome = outcomes.getByRole('row', { name: /^4시간 / });
  await expect(partialOutcome).toContainText('평가 불가');
  await expect(partialOutcome).toContainText('평가 시점 가격을 확인할 수 없습니다');
  await expect(outcomes.getByRole('row', { name: /^24시간 / })).toContainText('평가 미기록');
  await outcomes.screenshot({ path: test.info().outputPath('recommendation-market-outcomes.png') });
  await page.goto('/ai-analysis?recommendation=4003');
  for (const [hours, price, change] of [
    [1, '102', '2%'],
    [4, '97', '-3%'],
    [24, '100', '0%'],
  ] as const) {
    const row = outcomes.getByRole('row', { name: new RegExp('^' + hours + '시간 ') });
    const cells = row.getByRole('cell');
    const values = ['평가 완료', '100', price, change, '해당 없음'];
    await expect(cells).toHaveCount(values.length);
    for (const [index, value] of values.entries()) {
      await expect(cells.nth(index).getByText(value, { exact: true })).toBeVisible();
    }
  }
  await outcomes.screenshot({ path: test.info().outputPath('completed-market-outcomes.png') });
  for (const path of ['/research', '/ai-analysis', '/portfolio', '/operations']) {
    await page.goto(path);
    await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible();
    await expect(page.getByText('DEMO', { exact: true })).toHaveCount(0);
  }
  const runs = page.locator('details.analysis-run');
  await expect(runs).toHaveCount(20);
  const recent = runs.first();
  await recent.locator('summary').click();
  const stages = recent.getByRole('table', { name: '분석 단계별 실행 기록' });
  await expect(recent.locator('summary')).toContainText('단계 기록 2/4');
  const failedAttempt = stages.getByRole('row', { name: /시장 후보 선정.*1차 시도.*실패/ });
  await expect(failedAttempt).toContainText('2026.01.02 09:02 KST');
  await expect(failedAttempt.getByText('1분', { exact: true })).toBeVisible();
  await expect(failedAttempt).toContainText('선택한 순위 정책 · 기본 정책');
  await expect(failedAttempt.getByRole('button', { name: /가중치 보기/ })).toHaveCount(0);
  const startedAttempt = stages.getByRole('row', { name: /시장 후보 선정.*2차 시도.*시작 기록/ });
  await expect(startedAttempt).toContainText('종료 미확인');
  await expect(startedAttempt.getByText('종료 미기록', { exact: true })).toBeVisible();
  await expect(startedAttempt).toContainText('선택한 순위 정책 · 기본 정책');
  await expect(startedAttempt.getByRole('button', { name: /가중치 보기/ })).toHaveCount(0);
  await expect(stages.getByRole('row', { name: /AI 추천 생성/ })).toContainText('기록 없음');
  await expect(recent.getByRole('region', { name: '실패 사유' })).toHaveText(
    /연결된 실패 알림 기록 없음/,
  );
  await recent.screenshot({ path: test.info().outputPath('analysis-run-history.png') });
  await recent.locator('summary').press('Enter');
  await expect(stages).toBeHidden();
  await runs.nth(1).locator('summary').click();
  await expect(runs.nth(1).getByRole('row', { name: /성공/ })).toHaveCount(4);
  const marketSelection = runs.nth(1).getByRole('row', { name: /시장 후보 선정/ });
  await expect(marketSelection).toContainText('당시 순위 정책 · 기본 정책');
  const policyWeights = marketSelection.getByRole('button', {
    name: '스냅샷 101 순위 가중치 보기',
  });
  await policyWeights.click();
  const policyReplay = page.getByRole('dialog', { name: 'Replay 스냅샷 가중치' });
  await expect(policyReplay.getByText('101', { exact: true })).toBeVisible();
  await expect(policyReplay.getByText('유동성', { exact: true })).toBeVisible();
  await policyReplay.getByRole('button', { name: '닫기' }).click();
  await expect(policyWeights).toBeFocused();
  const retries = runs.filter({ has: page.getByText('older-1', { exact: true }) });
  await retries.locator('summary').click();
  const attempts = retries.getByRole('row', { name: /AI 추천 생성/ });
  await expect(attempts).toHaveCount(3);
  await expect(attempts.nth(0).getByRole('link')).toHaveAttribute(
    'href',
    '/ai-analysis?recommendation=4001',
  );
  await expect(attempts.nth(1)).toContainText('연결된 추천 없음');
  await expect(attempts.nth(1).getByRole('link')).toHaveCount(0);
  await expect(attempts.nth(2).getByRole('link')).toHaveAttribute(
    'href',
    '/ai-analysis?recommendation=4003',
  );
  const reasons = retries.getByRole('region', { name: '실패 사유' }).getByRole('listitem');
  await expect(reasons).toHaveCount(2);
  await expect(reasons.first()).toContainText('Fixture failure before retry');
  await expect(reasons.last()).toContainText('Fixture earlier failure in the same run');
  await retries.screenshot({ path: test.info().outputPath('analysis-recommendation-links.png') });
  await attempts.nth(2).getByRole('link').click();
  await expect(page).toHaveURL(/\/ai-analysis\?recommendation=4003$/);
  await expect(page.getByRole('dialog')).toContainText(
    '추천 4003 · 분석 실행 14003 · KRW-XRP · 관망',
  );
  await page.goto('/operations');
  const alerts = page.getByRole('table', { name: '내 운영 알림' });
  await expect(alerts).toContainText('실패 요약 미기록');
  await expect(alerts).not.toContainText('Fixture analysis failure');
  await expect(alerts).toContainText('전송 실패');
  await expect(alerts).toContainText('Fixture resolved order alert');
  await expect(alerts).toContainText('전송 완료');
  await expect(alerts.getByText('Fixture other account alert')).toHaveCount(0);
  await expect(alerts.getByText('Fixture unassigned alert')).toHaveCount(0);
  await expect(runs.filter({ has: page.getByText('older-19', { exact: true }) })).toHaveCount(0);
  const failedAlert = alerts.getByRole('row', { name: /2026\.01\.01 09:00 KST AI 매매 분석 실패/ });
  // The two 08:59 alerts are sorted by descending ID. The older row has no linked run.
  const missingAlert = alerts
    .getByRole('row', { name: /2026\.01\.01 08:59 KST AI 매매 분석 실패/ })
    .last();
  const openRun = failedAlert.getByRole('button', { name: '실행 상세 보기' });
  await expect(
    alerts.getByRole('row', { name: /Fixture resolved order alert/ }).getByRole('button'),
  ).toHaveCount(0);
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await openRun.click();
    const detail = page.getByRole('dialog', { name: '분석 실행 상세' });
    await expect(detail.getByText('older-19', { exact: true })).toBeVisible();
    const failedStage = detail.getByRole('row', { name: /계좌 잔고 수집 실패/ });
    const cells = failedStage.getByRole('cell');
    const values = ['실패', '2025.12.13 09:00 KST', '2025.12.13 09:00 KST', '0초'];
    await expect(cells).toHaveCount(values.length);
    for (const [index, value] of values.entries()) {
      await expect(cells.nth(index)).toHaveAccessibleName(value);
    }
    await expect(cells.last()).toBeInViewport({ ratio: 1 });
    await expect(detail.getByRole('row', { name: /시장 후보 선정/ })).toContainText('기록 없음');
    await page.screenshot({ path: test.info().outputPath(`alert-analysis-run-${width}.png`) });
    await page.keyboard.press('Escape');
    await expect(openRun).toBeFocused();
    await missingAlert.getByRole('button', { name: '실행 상세 보기' }).click();
    await expect(detail.getByText('연결된 분석 실행 기록이 없습니다')).toBeVisible();
    await expect(detail.getByRole('table')).toHaveCount(0);
    await detail.getByText('알림 메시지 전체 보기', { exact: true }).click();
    await expect(detail.getByText('Fixture failure without a linked run')).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await test.step('return from recommendations to the same run or failed alert', () =>
    verifyOperationsRecommendationReturn(page));
  await test.step('browse older runs and restore the date range, page and expanded run', () =>
    verifyOlderAnalysisRuns(page));
  await test.step('open a recommendation source run and return at both viewport sizes', () =>
    verifyRecommendationSourceRun(page));
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByText('DEMO', { exact: true })).toBeVisible();
  await expect(alerts).toHaveCount(0);
  await expect(runs).toHaveCount(0);
  expect((await context.request.get('/api/v1/auth/me')).status()).toBe(401);
  expect(errors).toEqual([]);
});

async function verifyStaleOrderAlert(page: Page) {
  const ordersApi = '/api/v1/portfolio/orders';
  const orderId = '9702';
  const firstId = 970200;
  const lastId = 970219;
  orderPageFixture(orderId, firstId, lastId, 'insert');
  try {
    const firstPage = await page.request.get(ordersApi + '?page=0&size=20');
    expect(firstPage.status()).toBe(200);
    const { items } = await firstPage.json();
    expect(items).toHaveLength(20);
    expect(items).not.toContainEqual(expect.objectContaining({ id: orderId }));

    await page.goto('/operations');
    const alerts = page.getByRole('table', { name: '내 운영 알림' });
    const openOrder = alerts
      .getByRole('row', { name: /Fixture other account alert/ })
      .getByRole('link', { name: '주문 상세 보기' });
    for (const message of [
      'Fixture alert without an order',
      'Fixture alert with an out-of-scope order',
      'Fixture alert with a mock order',
    ]) {
      const row = alerts.getByRole('row').filter({ hasText: message });
      await expect(row).toContainText('연결된 주문 기록이 없습니다');
      await expect(row.getByRole('link')).toHaveCount(0);
    }
    await expect(alerts.getByText('Fixture resolved order alert')).toHaveCount(0);
    const analysis = alerts.getByRole('row', { name: /AI 매매 분석 실패/ });
    await expect(analysis.getByRole('button', { name: '실행 상세 보기' })).toBeVisible();
    await expect(analysis.getByRole('link')).toHaveCount(0);

    const filters = page.getByRole('search', { name: '운영 알림 검색' });
    const from = filters.getByLabel('발생일 시작 · KST');
    const to = filters.getByLabel('발생일 종료 · KST');
    const type = filters.getByLabel('알림 유형');
    await from.fill('2026-01-01');
    await to.fill('2026-01-01');
    await type.selectOption('STALE_LIVE_ORDER');
    await filters.getByRole('button', { name: '조건 적용' }).click();
    await expect(analysis).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: '운영 알림 페이지 이동' })).toContainText(
      '총 4건',
    );

    for (const width of [1440, 375]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(openOrder).toHaveAttribute('href', '/portfolio?tab=orders&order=9702');
      const lookup = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === ordersApi && url.searchParams.get('orderId') === orderId;
      });
      await openOrder.click();
      expect((await lookup).status()).toBe(200);
      const detail = page.getByRole('dialog', { name: '주문 9702 체결 상세' });
      await expect(detail).toContainText('KRW-BTC · 매도 · 실거래(LIVE)');
      await expect(detail.getByRole('heading', { name: '개별 체결 내역' })).toBeVisible();
      await detail.screenshot({ path: test.info().outputPath(`stale-order-detail-${width}.png`) });
      if (width === 1440) {
        await page.goBack();
      } else {
        await detail.getByRole('button', { name: '닫기', exact: true }).click();
      }
      await expect(page).toHaveURL(/\/operations$/);
      await expect(openOrder).toBeVisible();
      await expect(type).toHaveValue('STALE_LIVE_ORDER');
      await expect(from).toHaveValue('2026-01-01');
      await expect(to).toHaveValue('2026-01-01');
    }
  } finally {
    orderPageFixture(orderId, firstId, lastId, 'remove');
  }
}

test('HTTPS enforces CSRF, session rotation, scoped reads, logout invalidation and no writes', async ({
  page,
}) => {
  const request = page.request;
  expect((await request.get('/api/v1/overview/summary')).status()).toBe(401);
  expect((await request.get('/api/v1/portfolio/orders')).status()).toBe(401);
  expect((await request.get('/api/v1/portfolio/orders/9701/fills')).status()).toBe(401);
  expect((await request.get('/api/v1/portfolio/realized-pnl/9712/fifo-matches')).status()).toBe(
    401,
  );
  expect((await request.get('/api/v1/operations/alerts')).status()).toBe(401);
  expect((await request.get('/api/v1/operations/alerts/9102/analysis-run')).status()).toBe(401);
  const sourceRunApi = '/api/v1/operations/recommendations/4002/analysis-run';
  expect((await request.get(sourceRunApi)).status()).toBe(401);
  expect((await request.get('/api/v1/operations/analysis-runs')).status()).toBe(401);
  expect((await request.post('/api/v1/auth/login')).status()).toBe(403);
  let csrf = await (await request.get('/api/v1/auth/csrf')).json();
  const before = (await request.storageState()).cookies.find((c) => c.name === 'JSESSIONID');
  expect(
    (
      await request.post('/api/v1/auth/login', {
        headers: { [csrf.headerName]: csrf.token },
        form: { username: 'fixture-admin', password: 'admin-fixture-only' },
      })
    ).status(),
  ).toBe(204);
  const after = (await request.storageState()).cookies.find((c) => c.name === 'JSESSIONID');
  expect(after?.value).not.toBe(before?.value);
  expect(after).toMatchObject({ secure: true, httpOnly: true, sameSite: 'Strict' });
  for (const path of [
    '/api/v1/overview/summary',
    '/api/v1/research/summary',
    '/api/v1/ai-trade-analysis/recommendations',
    '/api/v1/portfolio/orders',
    '/api/v1/operations/alerts',
    '/api/v1/operations/alerts/9102/analysis-run',
    sourceRunApi,
  ]) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()['cache-control']).toBe('no-store');
  }
  expect((await request.get('/api/v1/research/candidates/204')).status()).toBe(404);
  expect((await request.get('/api/v1/ai-trade-analysis/recommendations/4004')).status()).toBe(404);
  expect((await request.get('/api/v1/portfolio/orders/9701/fills')).status()).toBe(404);
  expect((await request.get('/api/v1/portfolio/orders?orderId=9701')).status()).toBe(404);
  expect((await request.get('/api/v1/portfolio/orders?orderId=9710')).status()).toBe(404);
  expect((await request.get('/api/v1/portfolio/orders/9710/fills')).status()).toBe(404);
  expect((await request.get('/api/v1/portfolio/realized-pnl?orderId=9712')).status()).toBe(404);
  expect((await request.get('/api/v1/portfolio/realized-pnl/9712/fifo-matches')).status()).toBe(
    404,
  );
  csrf = await (await request.get('/api/v1/auth/csrf')).json();
  for (const path of [
    '/api/v1/orders',
    '/api/v1/portfolio/orders',
    '/api/v1/portfolio/orders/9701/fills',
    '/api/v1/operations/alerts',
    '/api/v1/operations/alerts/9102/analysis-run',
    sourceRunApi,
    '/api/v1/research/candidates',
    '/api/v1/auth/register',
  ]) {
    expect(
      (await request.post(path, { headers: { [csrf.headerName]: csrf.token } })).status(),
    ).toBe(403);
  }
  expect((await request.post('/api/v1/auth/logout')).status()).toBe(403);
  expect(
    (
      await request.post('/api/v1/auth/logout', { headers: { [csrf.headerName]: csrf.token } })
    ).status(),
  ).toBe(204);
  expect(
    (
      await request.get('/api/v1/auth/me', { headers: { Cookie: `JSESSIONID=${after?.value}` } })
    ).status(),
  ).toBe(401);
  await page.goto('/portfolio');
  await page.getByRole('link', { name: '관리자 로그인' }).click();
  await page.getByLabel('관리자 아이디').fill('fixture-other');
  await page.getByLabel('비밀번호').fill('admin-fixture-only');
  await page.getByLabel('비밀번호').press('Enter');
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible();
  await page.goto('/operations');
  expect((await page.request.get('/api/v1/operations/alerts/9102/analysis-run')).status()).toBe(
    404,
  );
  expect((await request.get(sourceRunApi)).status()).toBe(404);
  await page.goto('/operations?recommendation=4002');
  const sourceRun = page.getByRole('dialog', { name: '분석 실행 상세' });
  await expect(sourceRun.getByText('추천을 찾을 수 없습니다')).toBeVisible();
  await expect(sourceRun.getByRole('table')).toHaveCount(0);
  await sourceRun.getByRole('button', { name: '닫기', exact: true }).click();
  const shared = page
    .locator('details.analysis-run')
    .filter({ hasText: '00000000-0000-4000-8000-000000000001' });
  await shared.locator('summary').click();
  await expect(shared.getByRole('row', { name: /계좌 잔고 수집/ })).toContainText('기록 없음');
  await expect(shared.getByRole('row', { name: /AI 추천 생성/ })).toContainText('성공');
  await expect(shared.getByRole('row', { name: /AI 추천 생성/ })).toContainText('연결된 추천 없음');
  await expect(page.locator('details.analysis-run a[href$="recommendation=4003"]')).toHaveCount(0);
  expect((await page.request.get('/api/v1/ai-trade-analysis/recommendations/4003')).status()).toBe(
    404,
  );
  await page.goto('/portfolio');
  await page.getByRole('button', { name: '계좌 활동' }).click();
  const activities = page.getByRole('table', { name: '내 계좌 활동' });
  await expect(activities.getByRole('row')).toHaveCount(21);
  const syncStates = page.getByRole('table', { name: '유형별 마지막 동기화' });
  await expect(syncStates.getByRole('row', { name: /출금/ })).toContainText(
    '업비트 조회 권한 부족',
  );
  await expect(syncStates.getByRole('row', { name: /입금/ })).toContainText('동기화 기록 없음');
  await expect(
    syncStates
      .getByRole('row', { name: /종료 주문/ })
      .getByRole('cell')
      .first(),
  ).toHaveText('동기화 실패');
  await expect(syncStates).not.toContainText(/private-provider-fixture|업비트 응답 시간 초과/);
  await expect(activities).toContainText('0.0000000001 XRP');
  await expect(activities).toContainText('처리 중');
  await test.step('open only the exact LIVE order and restore activity filters and page', () =>
    verifyActivityOrderReturn(page));
  await page.getByRole('button', { name: '주문·체결 이력' }).click();
  const orders = page.getByRole('table', { name: '봇 주문 이력' });
  await orders.getByRole('button', { name: '주문 9701 체결 상세' }).click();
  const fills = page.getByRole('table', { name: '개별 체결 내역' });
  for (const [quantity, funds] of [
    ['0.25', '375원'],
    ['0.75', '1,125원'],
  ]) {
    const row = fills
      .getByRole('row')
      .filter({ has: page.getByRole('cell', { name: quantity, exact: true }) });
    await expect(row.getByRole('cell', { name: funds, exact: true })).toBeVisible();
  }
  expect((await request.get('/api/v1/ai-trade-analysis/recommendations/4001')).status()).toBe(404);
  expect(
    (await request.get('/api/v1/ai-trade-analysis/recommendations/4003/outcomes')).status(),
  ).toBe(404);
  const ownedFills = await request.get('/api/v1/portfolio/orders/9701/fills');
  expect(ownedFills.status()).toBe(200);
  expect(ownedFills.headers()['cache-control']).toBe('no-store');
  expect(await ownedFills.json()).toMatchObject({
    scope: { userId: '20' },
    orderId: '9701',
    items: [
      { id: '9801', quantity: '0.2500000000', fundsKrw: '375.0000000000' },
      { id: '9802', quantity: '0.7500000000', fundsKrw: '1125.0000000000' },
    ],
  });
  expect((await request.get('/api/v1/portfolio/orders/9704/fills')).status()).toBe(404);
  await page.keyboard.press('Escape');
  await page.goto('/ai-analysis?recommendation=4003');
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('조회 범위 밖');
  await expect(page.getByRole('table', { name: '추천 이후 시장 변화' })).toHaveCount(0);
  await page.goto('/portfolio');
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByRole('heading', { name: '자산의 흐름을 읽다' })).toBeVisible();
  await expect(orders).toHaveCount(0);
  await expect(fills).toHaveCount(0);
  expect((await request.get('/api/v1/portfolio/orders/9701/fills')).status()).toBe(401);
});

test('recommendation details show the same owned fills as the portfolio on expansion', async ({
  page,
}) => {
  await page.goto('/login');
  await page.getByLabel('관리자 아이디').fill('fixture-other');
  await page.getByLabel('비밀번호').fill('admin-fixture-only');
  await page.getByLabel('비밀번호').press('Enter');
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible();
  await page.goto('/portfolio');
  await page.getByRole('button', { name: '주문·체결 이력' }).click();
  await page.getByRole('button', { name: '주문 9701 체결 상세' }).click();
  const fills = page.getByRole('table', { name: '개별 체결 내역' });
  await expect(fills.locator('tbody tr')).toHaveCount(2);
  const portfolioRows = await fills.locator('tbody tr').allTextContents();
  const requests: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.endsWith('/fills')) requests.push(new URL(req.url()).pathname);
  });
  const toggle = page.locator('summary').filter({ hasText: '개별 체결 내역 보기' });
  const panel = page.locator('details').filter({ has: toggle });

  await page.goto('/ai-analysis?recommendation=5001');
  await expect(toggle).toBeVisible();
  expect(requests).toEqual([]);
  await toggle.click();
  await expect(fills.locator('tbody tr')).toHaveText(portfolioRows);
  await panel.screenshot({ path: test.info().outputPath('recommendation-fills.png') });
  await toggle.click();
  await expect(fills).toHaveCount(0);

  await page.goto('/ai-analysis?recommendation=5002');
  await expect(toggle).toBeVisible();
  expect(requests).toEqual(['/api/v1/portfolio/orders/9701/fills']);
  await toggle.click();
  await expect(panel.getByText('저장된 개별 체결 기록이 없습니다')).toBeVisible();
  await expect(page.getByText('실거래 결과 미확정', { exact: true })).toBeVisible();
  await expect(page.getByText('최종 체결 결과는 아직 확인되지 않았습니다.')).toBeVisible();
  await panel.screenshot({ path: test.info().outputPath('recommendation-empty-fills.png') });

  await page.goto('/ai-analysis?recommendation=5003');
  await expect(page.getByText('검증된 주문 기록 없음')).toBeVisible();
  await expect(toggle).toHaveCount(0);
  await expect(page.getByRole('link', { name: '주문 상세 보기' })).toHaveCount(0);
  expect(requests).toEqual([
    '/api/v1/portfolio/orders/9701/fills',
    '/api/v1/portfolio/orders/9702/fills',
  ]);
  await page
    .locator('section')
    .filter({ has: page.getByRole('heading', { name: '승인 · 주문 시도 · 체결 기록' }) })
    .screenshot({ path: test.info().outputPath('recommendation-no-order.png') });
});

test('realized PnL opens the owned SELL and fills from the overview link', async ({ page }) => {
  await page.goto('/overview');
  await page.getByRole('link', { name: '관리자 로그인' }).click();
  await page.getByLabel('관리자 아이디').fill('fixture-pnl');
  await page.getByLabel('비밀번호').fill('admin-fixture-only');
  await page.getByLabel('비밀번호').press('Enter');
  await page.getByRole('link', { name: '봇 실현손익 내역' }).click();
  await expect(page).toHaveURL(/\/portfolio\?tab=pnl$/);
  const pnl = page.getByRole('table', { name: '매도별 봇 실현손익' });
  await expect(pnl.getByRole('row', { name: /전체 매칭/ })).toContainText('49원');
  await expect(pnl.getByRole('row', { name: /매칭 불가/ })).toContainText('미확인');
  const partial = pnl.getByRole('row', { name: /부분 매칭/ });
  await expect(partial).toContainText('98원');
  const drawer = page.getByRole('dialog');
  for (const width of [1440, 375]) {
    await page.setViewportSize({ width, height: 900 });
    await partial.getByRole('button', { name: '주문 9712 체결 상세' }).click();
    await expect(drawer).toBeInViewport({ ratio: 1 });
    await expect(drawer.getByRole('region', { name: 'FIFO 매칭분 손익' })).toContainText('101원');
    const matches = drawer.getByRole('table', { name: 'FIFO 매수 주문별 근거' });
    await expect(matches.getByRole('rowheader')).toHaveText([
      /주문 9710.*2026.01.01 09:00 KST/s,
      /주문 9714.*2026.01.01 09:00 KST/s,
    ]);
    await expect(matches.getByRole('row').nth(1)).toContainText('50.5원');
    await expect(matches.getByRole('row').nth(2)).toContainText('49원');
    await expect(drawer.getByText('원가 미확인 수량 · 1')).toBeVisible();
    await expect(drawer.getByRole('table', { name: '개별 체결 내역' })).toContainText('400원');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await page.screenshot({ path: test.info().outputPath(`fifo-buy-matches-${width}.png`) });
    await page.keyboard.press('Escape');
  }
  await pnl
    .getByRole('row', { name: /매칭 불가/ })
    .getByRole('button')
    .click();
  await expect(drawer.getByText('매칭된 매수 기록이 없습니다')).toBeVisible();
  await expect(drawer.getByText('원가 미확인 수량 · 0.25')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: '로그아웃' }).click();
  await expect(page.getByText('DEMO', { exact: true })).toBeVisible();
  await expect(pnl).toHaveCount(0);
  expect((await page.request.get('/api/v1/portfolio/realized-pnl')).status()).toBe(401);
});

test('FIFO buy detail opens outside page one and returns to the same sale', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('관리자 아이디').fill('fixture-pnl');
  await page.getByLabel('비밀번호').fill('admin-fixture-only');
  await page.getByLabel('비밀번호').press('Enter');
  await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible();

  const endpoint = '/api/v1/portfolio/orders';
  orderPageFixture('9710', 971000, 971019, 'insert');
  try {
    const firstPage = await page.request.get(`${endpoint}?page=0&size=20`);
    expect(firstPage.status()).toBe(200);
    const { items } = await firstPage.json();
    expect(items).toHaveLength(20);
    expect(items.map((order: { id: string }) => order.id)).not.toContain('9710');

    await page.goto('/portfolio?tab=pnl');
    const sale = page.getByRole('dialog', { name: '주문 9712 체결 상세' });
    const link = sale.getByRole('link', { name: '매수 주문 9710 체결 상세' });
    const buy = page.getByRole('dialog', { name: '주문 9710 체결 상세' });
    for (const width of [375, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await page.getByRole('button', { name: 'KRW-BTC 주문 9712 체결 상세' }).click();
      await expect(link).toHaveAttribute('href', '/portfolio?tab=orders&order=9710');
      const lookup = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === endpoint && url.searchParams.get('orderId') === '9710';
      });
      await link.click();
      expect((await lookup).status()).toBe(200);
      await expect(buy).toBeInViewport({ ratio: 1 });
      await expect(buy).toContainText('KRW-BTC · 매수 · 실거래(LIVE)');
      await expect(buy.getByRole('table', { name: '개별 체결 내역' })).toContainText('100원');
      await page.screenshot({ path: test.info().outputPath(`fifo-linked-buy-${width}.png`) });

      await buy.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(link).toBeVisible();
      await link.click();
      await expect(buy.getByRole('table', { name: '개별 체결 내역' })).toBeVisible();
      await page.goBack();
      await expect(link).toBeVisible();
      await expect(sale.getByText('원가 미확인 수량 · 1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.screenshot({ path: test.info().outputPath(`fifo-returned-sell-${width}.png`) });
      await sale.getByRole('button', { name: '닫기', exact: true }).click();
      await expect(sale).toHaveCount(0);
    }
  } finally {
    orderPageFixture('9710', 971000, 971019, 'remove');
  }
});

for (const flow of [
  { width: 375, height: 812, tab: 'orders', username: 'fixture-other', order: '9701', rec: '5001' },
  { width: 1440, height: 900, tab: 'pnl', username: 'fixture-pnl', order: '9712', rec: '5402' },
]) {
  test(`Back restores the owned order displaced to page two at ${flow.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: flow.width, height: flow.height });
    await page.goto('/login');
    await page.getByLabel('관리자 아이디').fill(flow.username);
    await page.getByLabel('비밀번호').fill('admin-fixture-only');
    await page.getByLabel('비밀번호').press('Enter');
    await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible();
    const endpoint = '/api/v1/portfolio/' + (flow.tab === 'pnl' ? 'realized-pnl' : 'orders');
    const initial = await page.request.get(endpoint + '?page=0&size=20');
    expect(initial.status()).toBe(200);
    const { size, items } = await initial.json();
    const index = items.findIndex((item: { id: string }) => item.id === flow.order);
    expect(index).toBeGreaterThanOrEqual(0);
    const firstId = Number(flow.order) * 100;
    const nextId = firstId + size - index - 1;
    // Put the selected order in the final slot of the first page.
    orderPageFixture(flow.order, firstId, nextId - 1, 'insert');
    try {
      await page.goto(`/portfolio?tab=${flow.tab}`);
      const title = `KRW-BTC 주문 ${flow.order} 체결 상세`;
      const trigger = page.getByRole('button', { name: title });
      const table = page.getByRole('table', {
        name: flow.tab === 'pnl' ? '매도별 봇 실현손익' : '봇 주문 이력',
      });
      await expect(
        table.locator('tbody tr').last().getByRole('button', { name: title }),
      ).toBeVisible();
      await trigger.scrollIntoViewIfNeeded();
      await trigger.click();
      const order = page.getByRole('dialog', { name: `주문 ${flow.order} 체결 상세` });
      const orderFills = order.getByRole('table', { name: '개별 체결 내역' });
      await expectRecordTableLayout(orderFills, flow.width === 375);
      const initialFills = await orderFills.locator('tbody tr').allTextContents();
      const link = order.getByRole('link', { name: '이 주문의 AI 추천 보기' });
      await expect(link).toHaveAttribute('href', `/ai-analysis?recommendation=${flow.rec}`);
      await link.click();
      const recommendation = page.getByRole('dialog', { name: '추천 상세 · 조회 전용' });
      await expect(recommendation).toContainText(`추천 ${flow.rec} · 분석 실행`);
      await recommendation.locator('summary').filter({ hasText: '개별 체결 내역 보기' }).click();
      const fills = recommendation.getByRole('table', { name: '개별 체결 내역' });
      await expectRecordTableLayout(fills, flow.width === 375);
      await fills.scrollIntoViewIfNeeded();
      const close = recommendation.getByRole('button', { name: '닫기', exact: true });
      await expect(close).toBeInViewport({ ratio: 1 });
      await page.screenshot({ path: test.info().outputPath(`recommendation-${flow.width}.png`) });
      await close.click();
      await expect(link).toBeVisible();
      await link.click();
      await expect(recommendation).toContainText(`추천 ${flow.rec} · 분석 실행`);
      orderPageFixture(flow.order, nextId, nextId, 'insert');
      const lookup = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return url.pathname === endpoint && url.searchParams.get('orderId') === flow.order;
      });
      await page.goBack();
      expect((await lookup).status()).toBe(200);
      await expect(link).toBeVisible();
      await expect(orderFills.locator('tbody tr')).toHaveText(initialFills);
      if (flow.tab === 'pnl')
        await expect(order.getByRole('region', { name: 'FIFO 매칭분 손익' })).toContainText('98원');
      await page.screenshot({ path: test.info().outputPath(`returned-order-${flow.width}.png`) });
      await order.getByRole('button', { name: '닫기' }).click();
      await expect(order).not.toBeVisible();
      await expect(trigger).toHaveCount(0);
      await page
        .getByRole('button', {
          name: flow.tab === 'pnl' ? '다음 실현손익 페이지' : '다음 주문 페이지',
        })
        .click();
      await expect(trigger).toBeVisible();
    } finally {
      orderPageFixture(flow.order, firstId, nextId, 'remove');
    }
    if (flow.tab === 'orders') {
      await test.step('an owned stale-order alert opens the off-page order and returns to operations', () =>
        verifyStaleOrderAlert(page));
    }
  });

  test(`recommendation opens its owned order after pagination shifts at ${flow.width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: flow.width, height: flow.height });
    await page.goto('/login');
    await page.getByLabel('관리자 아이디').fill(flow.username);
    await page.getByLabel('비밀번호').fill('admin-fixture-only');
    await page.getByLabel('비밀번호').press('Enter');
    await expect(page.getByRole('button', { name: '로그아웃' })).toBeVisible();

    const endpoint = '/api/v1/portfolio/orders';
    const firstPage = endpoint + '?page=0&size=20';
    const initial = await page.request.get(firstPage);
    expect(initial.status()).toBe(200);
    const { size, items } = await initial.json();
    const index = items.findIndex((item: { id: string }) => item.id === flow.order);
    expect(index).toBeGreaterThanOrEqual(0);

    const recommendation = page.getByRole('dialog', { name: '추천 상세 · 조회 전용' });
    const orderLink = recommendation.getByRole('link', { name: '주문 상세 보기' });

    const firstId = Number(flow.order) * 100;
    const lastId = firstId + size - 1;
    orderPageFixture(flow.order, firstId, lastId, 'insert');
    try {
      const moved = await (await page.request.get(firstPage)).json();
      expect(moved.items.map((item: { id: string }) => item.id)).not.toContain(flow.order);
      await page.goto('/ai-analysis');
      const market = page.getByLabel('추천 마켓');
      const action = page.getByLabel('추천 판단');
      const start = page.getByLabel('추천 기간 시작 · KST');
      const selectedAction = flow.tab === 'orders' ? 'BUY' : 'SELL';
      await market.fill('KRW-BTC');
      await action.selectOption(selectedAction);
      await start.fill('2025-12-31T09:00');
      await page.getByRole('button', { name: '조건 적용' }).click();
      await page.getByRole('button', { name: '다음 추천 페이지' }).click();
      const previousPage = page.getByRole('button', { name: '이전 추천 페이지' });
      const open = page.getByRole('button', { name: `${flow.rec} 추천 상세`, exact: true });
      const order = page.getByRole('dialog', { name: `주문 ${flow.order} 체결 상세` });
      for (const exit of ['close', 'back'] as const) {
        await open.click();
        await expect(orderLink).toHaveAttribute(
          'href',
          `/portfolio?tab=orders&order=${flow.order}`,
        );
        const lookup = page.waitForResponse((response) => {
          const url = new URL(response.url());
          return url.pathname === endpoint && url.searchParams.get('orderId') === flow.order;
        });
        await orderLink.click();
        expect((await lookup).status()).toBe(200);
        await expect(order).toBeInViewport({ ratio: 1 });
        await expect(order.getByRole('table', { name: '개별 체결 내역' })).toBeVisible();
        if (exit === 'close') {
          await page.screenshot({
            path: testInfo.outputPath(`linked-api-order-${flow.width}.png`),
          });
          await order.getByRole('button', { name: '닫기', exact: true }).click();
        } else await page.goBack();
        await expect(recommendation).toContainText(`추천 ${flow.rec} · 분석 실행`);
        await recommendation.getByRole('button', { name: '닫기', exact: true }).click();
        await expect(page).toHaveURL(/\/ai-analysis$/);
        await expect(market).toHaveValue('KRW-BTC');
        await expect(action).toHaveValue(selectedAction);
        await expect(start).toHaveValue('2025-12-31T09:00');
        await expect(previousPage).toBeEnabled();
        await expect(open).toBeVisible();
      }
      await open.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`restored-order-list-${flow.width}.png`) });
    } finally {
      orderPageFixture(flow.order, firstId, lastId, 'remove');
    }
  });
}

test('API errors never become SPA HTML and missing static files stay 404', async ({ request }) => {
  const denied = await request.get('/api/v1/unlisted', { headers: { Accept: 'text/html' } });
  expect(denied.status()).toBe(401);
  expect(denied.headers()['content-type']).toContain('application/json');
  expect(denied.headers()['cache-control']).toBe('no-store');
  expect((await request.get('/assets/missing.js')).status()).toBe(404);
  const page = await request.get('/research');
  expect(page.status()).toBe(200);
  expect(page.headers()['x-frame-options']).toBe('DENY');
  expect(page.headers()['x-content-type-options']).toBe('nosniff');
  expect(page.headers()['strict-transport-security']).toBe('max-age=31536000');
  expect((await (await request.get('/release.json')).json()).revision).toBe('local-web-test');
});

test('forged forwarded IP headers cannot bypass public login throttling', async ({ request }) => {
  const csrf = await (await request.get('/api/v1/auth/csrf')).json();
  let limited = false;
  for (let i = 1; i <= 15; i++) {
    const response = await request.post('/api/v1/auth/login', {
      headers: {
        [csrf.headerName]: csrf.token,
        'X-Forwarded-For': `198.51.100.${i}`,
        Forwarded: `for=198.51.100.${i}`,
      },
      form: { username: 'missing', password: 'fixture-only' },
    });
    expect([401, 429]).toContain(response.status());
    if (response.status() === 429) {
      expect(response.headers()['retry-after']).toBe('60');
      limited = true;
      break;
    }
  }
  expect(limited).toBe(true);
});
