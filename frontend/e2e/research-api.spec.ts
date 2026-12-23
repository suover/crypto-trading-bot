import { expect, test } from '@playwright/test';
import {
  fixtureResponse,
  bigId,
  detailBody,
  at,
  referenceId,
  snapshotSignature,
  snapshotStoredAt,
} from '../src/test/research-api-fixtures';
import { expectRecordTableLayout } from './record-table-layout';

test.beforeEach(async ({ page }) => {
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== test.info().project.use.baseURL) {
      await route.abort();
      throw new Error('Unexpected external request: ' + url.origin);
    }
    if (url.pathname === '/api/v1/auth/me') {
      await route.fulfill({ json: { username: 'fixture-admin' } });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      expect(route.request().method()).toBe('GET');
      expect(url.pathname).toMatch(
        /^\/api\/v1\/research\/(summary|candidates(?:\/\d+)?|snapshots(?:\/\d+)?|automation-status)$/,
      );
      await route.fulfill({ contentType: 'application/json', body: fixtureResponse(url) });
    } else await route.continue();
  });
});

for (const width of [375, 1440]) {
  test(`shows saved automation results and opens the result's replay weights at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    const scope = { userId: 1, exchange: 'UPBIT', quoteAsset: 'KRW' };
    const state = {
      scope,
      datasetSchemaVersion: 'dataset-v1',
      baselinePolicySignature: 'baseline-a',
      effectiveTopN: 7,
      lastObservedSnapshotId: 212,
      reviewedSnapshotId: 194,
      reviewStatus: 'NO_PASS_CANDIDATES',
      lastStatus: 'NO_PASS_CANDIDATES',
      lastAttemptAt: '2026-01-04T15:37:00Z',
      lastReferenceSnapshotId: 195,
      lastRegistrationStatus: null,
      lastRegisteredSnapshotId: null,
      lastRegisteredAt: null,
    };
    await page.route('**/api/v1/research/automation-status', (route) => {
      expect(route.request().method()).toBe('GET');
      return route.fulfill({
        json: {
          scope,
          observed: true,
          states: [
            state,
            {
              ...state,
              effectiveTopN: 5,
              baselinePolicySignature: 'baseline-b',
              reviewStatus: 'REGISTERED',
              lastStatus: 'constructor',
              lastAttemptAt: null,
              lastReferenceSnapshotId: null,
              lastRegistrationStatus: 'REGISTERED',
              lastRegisteredSnapshotId: 184,
              lastRegisteredAt: at,
            },
          ],
          generatedAt: '2026-01-05T10:00:00Z',
        },
      });
    });
    const replayRequests = new Set<string>();
    page.on('request', (request) => {
      const path = new URL(request.url()).pathname;
      if (/\/research\/snapshots\/\d+$/.test(path)) replayRequests.add(path);
    });
    await page.goto('/research');
    const panel = page.locator('section').filter({
      has: page.getByRole('heading', { name: '연구 자동화 상태', exact: true }),
    });
    const checkpoint = panel.getByRole('article').filter({
      has: page.getByRole('heading', { name: '상위 7개 후보 기준', exact: true }),
    });
    const other = panel.getByRole('article').filter({
      has: page.getByRole('heading', { name: '상위 5개 후보 기준', exact: true }),
    });
    await expect(checkpoint.getByText('통과한 후보 없음', { exact: true }).first()).toBeVisible();
    await expect(checkpoint.getByText('2026.01.05 00:37 KST', { exact: true })).toBeVisible();
    await expect(checkpoint.getByText('미기록', { exact: true }).first()).toBeVisible();
    await expect(other.getByText('상태 미확인', { exact: true })).toBeVisible();
    await expect(other.getByText('후보 등록 완료', { exact: true }).first()).toBeVisible();
    await expect(panel.getByText('constructor', { exact: true })).toHaveCount(0);
    await expect(
      panel.getByText('2026.01.05 19:00 KST', { exact: true }).filter({ visible: true }),
    ).toHaveCount(0);
    const candidateHeading = page.getByRole('heading', { name: 'Research Candidate Registry' });
    expect((await panel.boundingBox())!.y).toBeLessThan((await candidateHeading.boundingBox())!.y);
    await panel.screenshot({ path: testInfo.outputPath(`automation-summary-${width}.png`) });

    const details = checkpoint.getByText('상세 보기', { exact: true });
    const replayOpener = checkpoint.getByRole('button', { name: '스냅샷 195 순위 가중치 보기' });
    await expect(checkpoint.getByText('baseline-a', { exact: true })).toBeHidden();
    await expect(replayOpener).toBeHidden();
    await details.press('Enter');
    await expect(checkpoint.getByText('baseline-a', { exact: true })).toBeVisible();
    await expect(checkpoint.getByText('212', { exact: true })).toBeVisible();
    await expect(checkpoint.getByText('2026.01.05 19:00 KST', { exact: true })).toBeVisible();
    await expect(other.getByText('baseline-b', { exact: true })).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    await checkpoint.screenshot({ path: testInfo.outputPath(`automation-details-${width}.png`) });

    await expect(replayOpener.locator('..')).toHaveText(/^195\s*가중치 보기$/);
    expect(replayRequests.size).toBe(0);
    await replayOpener.click();
    const replay = page.getByRole('dialog', { name: 'Replay 스냅샷 가중치' });
    await expect(replay.getByText('195', { exact: true })).toBeVisible();
    await expect(replay.getByText('당시 순위 정책 · HeuristicMarketRankingPolicy')).toBeVisible();
    await expect(replay.getByText('5%', { exact: true })).toBeVisible();
    expect([...replayRequests]).toEqual(['/api/v1/research/snapshots/195']);
    await replay.screenshot({
      path: testInfo.outputPath(`automation-replay-weights-${width}.png`),
    });
    await replay.getByRole('button', { name: '닫기' }).click();
    await expect(replay).toHaveCount(0);
    await expect(replayOpener).toBeFocused();
    await expect(checkpoint.getByText('baseline-a', { exact: true })).toBeVisible();
    await expect(other.getByText('baseline-b', { exact: true })).toBeHidden();
    await details.press('Enter');
    await expect(checkpoint.getByText('baseline-a', { exact: true })).toBeHidden();

    await other.getByText('상세 보기', { exact: true }).press('Enter');
    const unrecordedReference = other.getByText('최근 결과의 기준 스냅샷 ID', { exact: true });
    await expect(unrecordedReference.locator('..').locator('dd')).toHaveText('미기록');
    await expect(other.getByRole('button', { name: /순위 가중치 보기/ })).toHaveCount(0);
    expect([...replayRequests]).toEqual(['/api/v1/research/snapshots/195']);
  });

  test(`opens stored replay weights and returns to the same candidate at ${width}px`, async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/research');
    const table = page.getByRole('table', { name: 'Replay 스냅샷 목록' });
    const openerName = `스냅샷 ${referenceId} 상세 보기`;
    const rowButton = table.getByRole('button', { name: openerName, exact: true });
    await expect(table.getByRole('columnheader')).toHaveText([
      '스냅샷 ID',
      '관측 시각 · KST',
      '전체 후보',
      '유동성 선별',
      '순위 산정',
      '최종 선정',
    ]);
    const row = table
      .getByRole('row')
      .filter({ has: page.getByRole('button', { name: openerName }) });
    await expect(row.getByRole('cell')).toHaveCount(5);
    for (const [index, value] of ['2026.01.01 09:00 KST', '20', '10', '7', '8'].entries()) {
      await expect(row.getByRole('cell').nth(index)).toHaveAccessibleName(value);
    }
    await expectRecordTableLayout(table, width === 375);
    await expect(table).not.toContainText(snapshotSignature);
    await expect(row.locator('time')).toHaveAttribute('datetime', at);
    const finalCount = row.getByRole('cell', { name: '8', exact: true });
    await row.scrollIntoViewIfNeeded();
    await expect(finalCount).toBeInViewport({ ratio: 0.95 });
    await expect(rowButton).toBeInViewport({ ratio: 0.95 });
    if (width === 375) {
      expect((await finalCount.boundingBox())!.y).toBeLessThan(
        (await row.locator('time').boundingBox())!.y,
      );
    }
    await page.screenshot({ path: testInfo.outputPath(`replay-snapshot-list-${width}.png`) });
    await rowButton.click();
    const replay = page.getByRole('dialog', { name: 'Replay 스냅샷 가중치' });
    await expect(replay.getByText('당시 순위 정책 · HeuristicMarketRankingPolicy')).toBeVisible();
    await expect(replay.getByText('35.0000000000000000000000001%', { exact: true })).toBeVisible();
    await expect(replay.getByText('5%', { exact: true })).toBeVisible();
    const storedTime = replay
      .getByText('저장 시각 · KST', { exact: true })
      .locator('..')
      .locator('time');
    await expect(storedTime).toHaveText('2026.01.01 09:02 KST');
    await expect(storedTime).toHaveAttribute('datetime', snapshotStoredAt);
    const signature = replay.getByText(snapshotSignature, { exact: true });
    await signature.scrollIntoViewIfNeeded();
    await expect(signature).toBeInViewport({ ratio: 0.99 });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await replay.screenshot({ path: testInfo.outputPath(`replay-snapshot-detail-${width}.png`) });
    await replay.getByRole('button', { name: '닫기' }).click();
    await expect(rowButton).toBeFocused();

    await page.getByRole('button', { name: '다음 스냅샷 페이지' }).click();
    await expect(rowButton).toHaveCount(0);
    const candidateOpener = page.getByRole('button', {
      name: 'API Policy API 상세보기',
      exact: true,
    });
    await candidateOpener.click();
    const candidate = page.getByRole('dialog', { name: '연구 후보 상세' });
    const reference = candidate.getByRole('button', { name: `기준 스냅샷 ${referenceId} 열기` });
    await reference.click();
    await expect(replay.getByText(referenceId, { exact: true })).toBeVisible();
    await expect(replay.getByText('35.0000000000000000000000001%', { exact: true })).toBeVisible();
    await expect(replay.getByText('정책 서명 원문', { exact: true })).toHaveCount(0);
    await expect(replay.getByText('5%', { exact: true })).toBeInViewport();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
    await replay.screenshot({ path: testInfo.outputPath(`replay-weights-${width}.png`) });
    await replay.getByRole('button', { name: '닫기' }).click();
    await expect(replay).toHaveCount(0);
    await expect(candidate.getByRole('heading', { name: 'API Policy', exact: true })).toBeVisible();
    await expect(reference).toBeFocused();

    await reference.press('Enter');
    await expect(replay.getByText(referenceId, { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(reference).toBeFocused();
    await candidate.getByRole('button', { name: '닫기' }).click();
    await expect(candidateOpener).toBeFocused();
    await expect(rowButton).toHaveCount(0);
  });
}

test('session-selected API, server filters and pages, exact detail and session restoration', async ({
  page,
}) => {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.url().includes('/api/') && !request.url().includes('/auth/'))
      urls.push(request.url());
  });
  await page.goto('/research');
  await expect(page.getByRole('table', { name: 'API 연구 후보 목록' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '연구 자동화 상태' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '상위 7개 후보 기준' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '상위 5개 후보 기준' })).toBeVisible();
  await expect(page.getByText(/후보 상세에서 저장된 검증 근거/)).toBeVisible();
  const secondPageId = String(BigInt(bigId) + 20n);
  await page.route('**/api/v1/research/candidates/' + secondPageId, (route) =>
    route.fulfill({
      contentType: 'application/json',
      body: detailBody.replace(bigId, secondPageId),
    }),
  );
  await page.getByLabel('후보 정렬').selectOption('id,asc');
  await page.getByRole('button', { name: '다음 후보 페이지' }).click();
  const secondPageOpener = page.getByRole('button', { name: 'API Policy 20 API 상세보기' });
  await secondPageOpener.click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('0.123456789123456789', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: '닫기' }).click();
  await expect(secondPageOpener).toBeFocused();
  await expect(page.getByRole('navigation', { name: '후보 페이지 이동' })).toContainText('2 / 2');
  await expect(page.getByLabel('후보 정렬')).toHaveValue('id,asc');
  await page.getByLabel('정책명 검색').fill('test & policy');
  await page.getByLabel('등록 시작 · KST').fill('2026-01-01T09:00');
  await page.getByLabel('등록 종료 · KST').fill('2026-01-02T09:00');
  await page.getByRole('button', { name: '검색 적용' }).click();
  await expect.poll(() => urls.at(-1)).toContain('keyword=test+%26+policy');
  expect(urls.at(-1)).toContain('registeredFrom=2026-01-01T00%3A00%3A00.000Z');
  expect(urls.at(-1)).toContain('page=0');
  await page.getByLabel('Shadow 등록 여부').selectOption('true');
  await expect.poll(() => urls.at(-1)).toContain('shadowEnrolled=true');
  await page.getByLabel('후보 정렬').selectOption('id,asc');
  await expect.poll(() => urls.at(-1)).toContain('sort=id%2Casc');
  const opener = page.getByRole('button', { name: 'API Policy API 상세보기', exact: true });
  await opener.click();
  await expect(dialog.getByText('0.123456789123456789', { exact: true })).toBeVisible();
  await expect(dialog.getByText('저장된 당시 Gate Status')).toBeVisible();
  expect(urls.some((url) => url.endsWith('/candidates/' + bigId))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await page.getByRole('button', { name: '다음 스냅샷 페이지' }).click();
  await expect.poll(() => urls.at(-1)).toContain('snapshots?page=1');
  await page.reload();
  await expect(page.getByRole('table', { name: 'API 연구 후보 목록' })).toBeVisible();
});

for (const [status, message] of [
  [401, '관리자 인증이 필요합니다'],
  [403, '접근이 거부되었습니다.'],
  [500, '서버 오류로 데이터를 조회하지 못했습니다'],
] as const) {
  test('HTTP ' + status + ' without Mock fallback', async ({ page }) => {
    await page.route('**/api/v1/research/**', (route) =>
      route.fulfill({ status, body: 'private exception' }),
    );
    await page.goto('/research');
    if (status === 401) {
      await expect(
        page.getByRole('heading', { name: '증거를 쌓고, 정책을 검증합니다.' }),
      ).toBeVisible();
      await expect(page.getByRole('table', { name: 'API 연구 후보 목록' })).toHaveCount(0);
      return;
    }
    await expect(page.getByRole('alert')).toHaveCount(4);
    await expect(page.getByRole('alert').first()).toContainText(message);
    await expect(page.getByText('private exception')).toHaveCount(0);
    await expect(page.getByRole('region', { name: '현재 Runtime Ranking 정책' })).toHaveCount(0);
  });
}
test('invalid schema and detail not found are explicit', async ({ page }) => {
  await page.route('**/api/v1/research/summary', (route) =>
    route.fulfill({ contentType: 'application/json', body: '{}' }),
  );
  await page.route('**/api/v1/research/candidates/' + bigId, (route) =>
    route.fulfill({ status: 404 }),
  );
  await page.goto('/research');
  await expect(page.getByRole('alert')).toContainText('잘못된 API 데이터');
  await page.getByRole('button', { name: 'API Policy API 상세보기', exact: true }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    '후보를 찾을 수 없습니다',
  );
});

for (const width of [375, 1440]) {
  test(
    'unenrolled candidate shows issues first and expands passed checks at ' + width + 'px',
    async ({ page }, testInfo) => {
      const id = String(BigInt(bigId) + 1n);
      const latest = {
        source: 'LATEST_EVALUATION',
        status: 'NOT_ELIGIBLE',
        evaluatedAt: at,
        policyVersion: 'gate-v1',
        forwardSnapshotIdCeiling: 20,
        checks: [
          {
            checkId: 'FORWARD_COST_COVERAGE',
            status: 'PASS',
            horizonMinutes: 240,
            observedValue: '0.92',
            comparator: '>=',
            thresholdValue: '0.8',
          },
          {
            checkId: 'FORWARD_COST_MEAN_DELTA',
            status: 'FAIL',
            horizonMinutes: 240,
            observedValue: '-0.00001234',
            comparator: '>',
            thresholdValue: '0.002',
          },
          {
            checkId: 'FORWARD_COST_WIN_RATE',
            status: 'FAIL',
            horizonMinutes: 1440,
            observedValue: '0.3411764705882352941176470588',
            comparator: '>=',
            thresholdValue: '0.55',
          },
          {
            checkId: 'FORWARD_COST_WIN_RATE',
            status: 'FAIL',
            horizonMinutes: 60,
            observedValue: '0.54999999999',
            comparator: '>=',
            thresholdValue: '0.55',
          },
        ],
      };
      const unregistered = (candidateId: string, evidence: typeof latest | null) =>
        detailBody
          .replace(bigId, candidateId)
          .replace('"shadowEnrolled":true', '"shadowEnrolled":false')
          .replace(
            /"enrollment":\{[^}]*\}/,
            '"enrollment":null,"gateEvidence":' + JSON.stringify(evidence),
          );
      await page.route('**/api/v1/research/candidates/' + id, (route) =>
        route.fulfill({ contentType: 'application/json', body: unregistered(id, latest) }),
      );
      const emptyId = String(BigInt(bigId) + 2n);
      await page.route('**/api/v1/research/candidates/' + emptyId, (route) =>
        route.fulfill({ contentType: 'application/json', body: unregistered(emptyId, null) }),
      );
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/research');
      const candidates = page.getByRole('table', { name: 'API 연구 후보 목록' });
      const candidateRow = (name: string) =>
        candidates
          .getByRole('row')
          .filter({ has: page.getByRole('button', { name, exact: true }) });
      await expect(candidates.getByRole('columnheader', { name: '검증 결과' })).toBeVisible();
      const enrolled = candidateRow('API Policy');
      await expect(enrolled).toContainText('Shadow 검토 기준 충족');
      await expect(enrolled).toContainText('Shadow 등록 당시');
      await expect(enrolled).toContainText('2026.01.01 09:00 KST');
      const evaluated = candidateRow('API Policy 1');
      await expect(evaluated).toContainText('전략 후보 기준 미달');
      await expect(evaluated).toContainText('미등록');
      await expect(evaluated).toContainText('2026.01.01 09:00 KST');
      const unrecorded = candidateRow('API Policy 2');
      await expect(unrecorded).toContainText('미등록');
      await expect(unrecorded).toContainText('평가 기록 없음');
      await expectRecordTableLayout(candidates, width === 375);
      const openEvaluated = evaluated.getByRole('button', { name: 'API Policy 1 API 상세보기' });
      await evaluated.scrollIntoViewIfNeeded();
      await expect(evaluated.getByText('전략 후보 기준 미달', { exact: true })).toBeInViewport();
      await expect(openEvaluated).toBeInViewport();
      if (width === 375) {
        const status = evaluated.getByRole('cell').filter({ hasText: '전략 후보 기준 미달' });
        expect((await status.boundingBox())!.y).toBeLessThan(
          (await evaluated.getByText(id, { exact: true }).boundingBox())!.y,
        );
      }
      await page.screenshot({ path: testInfo.outputPath('research-candidate-list.png') });
      await openEvaluated.click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByText('전략 후보 기준 미달')).toBeVisible();
      await expect(dialog.getByText('마지막 저장 평가', { exact: false })).toBeVisible();
      await expect(dialog.getByText('기준 미충족 3개 · 충족 1개', { exact: true })).toBeVisible();
      const issues = dialog.getByRole('table', { name: '확인이 필요한 검증 항목' });
      const rows = issues.getByRole('row');
      await expect(rows).toHaveCount(4);
      const tiny = rows.nth(1);
      const measureLayout = () =>
        issues.evaluate((element) => {
          const table = element as HTMLTableElement;
          const scroll = table.parentElement!;
          const [name, horizon, observed, threshold, verdict] = Array.from(
            table.tBodies[0].rows[0].cells,
            (cell) => cell.getBoundingClientRect(),
          );
          return {
            nameBeforeValues: name.bottom <= observed.top,
            verdictBeforeValues: verdict.bottom <= observed.top,
            valuesSideBySide: observed.right <= threshold.left && observed.top === threshold.top,
            allOnSameLine: [horizon, observed, threshold, verdict].every(
              (cell) => cell.top === name.top,
            ),
            noHorizontalScroll: scroll.scrollWidth <= scroll.clientWidth,
          };
        });
      const checkLayout = async (stacked: boolean) => {
        await expect.poll(measureLayout).toEqual({
          nameBeforeValues: stacked,
          verdictBeforeValues: stacked,
          valuesSideBySide: true,
          allOnSameLine: !stacked,
          noHorizontalScroll: true,
        });
        for (const label of ['관측값', '통과 기준']) {
          const heading = tiny.getByText(label, { exact: true });
          if (stacked) await expect(heading).toBeVisible();
          else await expect(heading).toBeHidden();
        }
      };
      await checkLayout(width === 375);
      if (width === 1440) {
        await expect(issues.getByRole('columnheader')).toHaveText([
          '검증 항목',
          '구간',
          '관측값',
          '통과 기준',
          '결과',
        ]);
        await dialog.evaluate((element) => {
          element.style.width = '420px';
        });
        await checkLayout(true);
        await dialog.evaluate((element) => {
          element.style.removeProperty('width');
        });
        await checkLayout(false);
      }
      await expect(tiny).toContainText('4시간');
      await expect(tiny.getByRole('cell', { name: '-(0.01%p 미만)', exact: true })).toBeVisible();
      await expect(tiny.getByText('-0.00001234%p', { exact: true })).toBeHidden();
      await expect(tiny).toContainText('> 0.002%p');
      await expect(tiny).toContainText('기준 미충족');
      const rounded = rows.nth(2);
      await expect(rounded).toContainText('기준 미충족');
      await expect(rounded).toContainText('24시간');
      await expect(rounded.getByRole('cell', { name: '약 34.12%', exact: true })).toBeVisible();
      await expect(
        rounded.getByText('34.11764705882352941176470588%', { exact: true }),
      ).toBeHidden();
      const nearThreshold = rows.nth(3);
      await expect(nearThreshold.getByText('54.999999999%', { exact: true })).toBeVisible();
      await expect(nearThreshold.getByText('≥ 55%', { exact: true })).toBeVisible();
      await expect(nearThreshold).toContainText('기준 미충족');
      await expect(nearThreshold.getByText('원본 보기', { exact: true })).toHaveCount(0);
      await expect(dialog.getByText('Shadow 미등록')).toBeVisible();
      const passedTable = dialog.getByRole('table', { name: '충족 검증 항목' });
      const passedToggle = dialog.getByText('충족 항목 1개 보기', { exact: true });
      await expect(passedTable).toBeHidden();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
      await issues.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('candidate-evidence.png') });
      const tinyToggle = tiny.getByText('원본 보기', { exact: true });
      const roundedToggle = rounded.getByText('원본 보기', { exact: true });
      await tinyToggle.press('Enter');
      await expect(tiny.getByText('-0.00001234%p', { exact: true })).toBeVisible();
      await roundedToggle.click();
      await expect(
        rounded.getByText('34.11764705882352941176470588%', { exact: true }),
      ).toBeVisible();
      await expect
        .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
        .toBe(true);
      await page.screenshot({ path: testInfo.outputPath('candidate-evidence-original.png') });
      await tinyToggle.press('Enter');
      await roundedToggle.click();
      await expect(tiny.getByText('-0.00001234%p', { exact: true })).toBeHidden();
      await expect(
        rounded.getByText('34.11764705882352941176470588%', { exact: true }),
      ).toBeHidden();
      await passedToggle.press('Enter');
      for (const value of ['4시간', '92%', '≥ 80%', '충족']) {
        await expect(passedTable.getByRole('cell', { name: value, exact: true })).toBeVisible();
      }
      await expect(rows).toHaveCount(4);
      await passedTable.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath('candidate-evidence-expanded.png') });
      await passedToggle.click();
      await expect(passedTable).toBeHidden();
      await page.keyboard.press('Escape');
      await expect(openEvaluated).toBeFocused();
      await page.getByRole('button', { name: 'API Policy 2', exact: true }).click();
      await expect(dialog.getByText('저장된 검증 근거가 없습니다.')).toBeVisible();
      await expect(dialog.getByText('전략 후보 기준 미달')).toHaveCount(0);
    },
  );
}

for (const width of [375, 830, 1024, 1280, 1440]) {
  test(`candidate result and detail stay in view with a long policy at ${width}px`, async ({
    page,
  }, testInfo) => {
    const policyName = 'auto_v1_trend_alignment_to_liquidity_volume_confirmation_adjustment_p0.05';
    await page.route('**/api/v1/research/candidates?*', (route) =>
      route.fulfill({
        contentType: 'application/json',
        body: fixtureResponse(new URL(route.request().url())).replace(
          '"API Policy"',
          JSON.stringify(policyName),
        ),
      }),
    );
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/research');

    const candidates = page.getByRole('table', { name: 'API 연구 후보 목록' });
    const policy = candidates.getByRole('button', { name: policyName, exact: true });
    const row = candidates.getByRole('row').filter({
      has: page.getByRole('button', { name: policyName, exact: true }),
    });
    const verdict = row.getByText('Shadow 검토 기준 충족', { exact: true });
    const gateTime = row.getByRole('cell').filter({ hasText: 'Shadow 등록 당시' }).locator('time');
    const detail = row.getByRole('button', { name: policyName + ' API 상세보기', exact: true });
    await expect(gateTime).toHaveText('2026.01.01 09:00 KST');
    await expect(row).toHaveCSS('display', width === 375 ? 'grid' : 'table-row');
    await expect
      .poll(() =>
        row.evaluate((element) => {
          const scroll = element.closest('.table-scroll')!;
          const area = scroll.getBoundingClientRect();
          const fits = (target: Element) => {
            const bounds = target.getBoundingClientRect();
            return bounds.left >= area.left && bounds.right <= area.right;
          };
          const [, detailButton] = element.querySelectorAll('button');
          return (
            scroll.scrollWidth <= scroll.clientWidth &&
            scroll.scrollLeft === 0 &&
            fits(detailButton)
          );
        }),
      )
      .toBe(true);
    if (width === 830 || width === 1024) {
      const policyLines = await policy.evaluate((element) => {
        const text = document.createRange();
        text.selectNodeContents(element);
        return text.getClientRects().length;
      });
      expect(policyLines).toBeGreaterThan(1);
      await expect(gateTime).toHaveCSS('white-space', 'normal');
    }
    await row.scrollIntoViewIfNeeded();
    await expect(verdict).toBeInViewport({ ratio: 1 });
    await expect(detail).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath('candidate-list.png') });

    await detail.click();
    const dialog = page.getByRole('dialog', { name: '연구 후보 상세' });
    await expect(dialog.getByText('0.123456789123456789', { exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(detail).toBeFocused();
    expect(await detail.evaluate((element) => element.closest('.table-scroll')?.scrollLeft)).toBe(
      0,
    );
  });
}

for (const width of [375, 1440]) {
  test('API ' + width + 'px themes, no overflow or runtime errors', async ({ page }, testInfo) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/research');
    await expect(page.getByRole('table', { name: 'API 연구 후보 목록' })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.screenshot({ path: testInfo.outputPath('api-dark.png'), fullPage: true });
    await page.getByRole('button', { name: '라이트 모드로 전환' }).click();
    await expect(page.locator('html')).toHaveClass('light');
    await page.screenshot({ path: testInfo.outputPath('api-light.png'), fullPage: true });
    const policy = page.getByRole('button', { name: 'API Policy', exact: true });
    await policy.click();
    await expect(
      page.getByRole('dialog').getByText('0.123456789123456789', { exact: true }),
    ).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(policy).toBeFocused();
    expect(await policy.evaluate((el) => el.closest('.table-scroll')?.scrollLeft)).toBe(0);
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    expect(errors).toEqual([]);
  });
}

test('Vite rejects write methods and non-Research endpoints before proxying', async ({
  request,
}) => {
  expect((await request.post('/api/v1/research/summary')).status()).toBe(403);
  expect((await request.get('/api/v1/orders')).status()).toBe(403);
});
