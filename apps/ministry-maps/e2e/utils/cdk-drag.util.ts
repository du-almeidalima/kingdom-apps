import { setTimeout as delay } from 'node:timers/promises';
import { Locator, Page } from '@playwright/test';

/** Intermediate pointer moves per drag — CDK needs several to recognize a real drag gesture. */
const DRAG_STEPS = 5;

/** Default hold before moving on touch, past `/territories`'s 400ms `cdkDragStartDelay`. */
export const TOUCH_DRAG_HOLD_MS = 500;

const touchPoint = (x: number, y: number) => [{ x, y }];

/**
 * Drags `source` onto `target` with the low-level mouse API — `locator.dragTo()` and synthetic
 * HTML5 drag events do **not** drive Angular CDK drag-drop (`cdkDropList`/`cdkDrag`).
 * `source` can be a row or a drag handle; pass a non-interactive element so buttons
 * and inputs do not swallow the press.
 */
export async function dragRowByMouse(page: Page, source: Locator, target: Locator): Promise<void> {
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();

  if (!sourceBox || !targetBox) {
    throw new Error(`dragRowByMouse: ${!sourceBox ? 'source' : 'target'} has no bounding box (not visible?).`);
  }

  const startX = sourceBox.x + sourceBox.width / 2;
  const startY = sourceBox.y + sourceBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const endY = targetBox.y + targetBox.height / 2;

  await source.hover();
  await page.mouse.down();

  for (let step = 1; step <= DRAG_STEPS; step++) {
    await page.mouse.move(
      startX + ((endX - startX) * step) / DRAG_STEPS,
      startY + ((endY - startY) * step) / DRAG_STEPS,
    );
  }

  await page.mouse.up();
}

/**
 * Touches `source` through CDP touch input. After holding `holdMs` it moves to `target` and
 * releases; with `holdMs` shorter than the drag start delay it releases right after moving
 * (a normal swipe). Callers synchronize persistence assertions with `expect.poll`/`toPass`.
 */
export async function touchRow(
  page: Page,
  source: Locator,
  target: Locator,
  holdMs = TOUCH_DRAG_HOLD_MS,
): Promise<void> {
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();

  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();

  if (!sourceBox || !targetBox) {
    throw new Error(`touchRow: ${!sourceBox ? 'source' : 'target'} has no bounding box (not visible?).`);
  }

  const startX = sourceBox.x + sourceBox.width / 2;
  const startY = sourceBox.y + sourceBox.height / 2;
  const endX = targetBox.x + targetBox.width / 2;
  const endY = targetBox.y + targetBox.height / 2;

  const cdp = await page.context().newCDPSession(page);

  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: touchPoint(startX, startY) });
    // CDK's touch start delay compares Date.now(), so holding still requires real wall-clock time.
    await delay(holdMs);

    for (let step = 1; step <= DRAG_STEPS; step++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: touchPoint(
          startX + ((endX - startX) * step) / DRAG_STEPS,
          startY + ((endY - startY) * step) / DRAG_STEPS,
        ),
      });
      await delay(16);
    }

    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}
