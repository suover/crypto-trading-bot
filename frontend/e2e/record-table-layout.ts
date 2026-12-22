import { expect, type Locator } from '@playwright/test';

export async function expectRecordTableLayout(table: Locator, narrow: boolean) {
  const row = table.locator('tbody tr').first();
  await expect(row).toHaveCSS('display', narrow ? 'grid' : 'table-row');
  if (narrow) {
    await expect
      .poll(() =>
        table.evaluate((element) => {
          const scroll = element.parentElement!;
          return scroll.scrollWidth <= scroll.clientWidth && scroll.scrollLeft === 0;
        }),
      )
      .toBe(true);
  }
}
