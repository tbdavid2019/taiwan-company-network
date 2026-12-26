import test from "node:test";
import assert from "node:assert/strict";
import { createImeGuard, isImeKeyEvent } from "../src/lib/ime.js";

test("isImeKeyEvent detects isComposing and keyCode 229 across native and synthetic events", () => {
  assert.equal(isImeKeyEvent({ isComposing: true }), true);
  assert.equal(isImeKeyEvent({ nativeEvent: { isComposing: true } }), true);
  assert.equal(isImeKeyEvent({ keyCode: 229 }), true);
  assert.equal(isImeKeyEvent({ nativeEvent: { keyCode: 229 } }), true);
  assert.equal(isImeKeyEvent({ key: "Enter", isComposing: false, keyCode: 13 }), false);
});

test("createImeGuard blocks Enter and form submit while composing or on keyCode 229", () => {
  let clock = 1000;
  const guard = createImeGuard({ now: () => clock, graceMs: 100 });
  let confirmed = 0;

  guard.onCompositionStart();
  const handledDuringIme = guard.handleEnterKeyDown(
    { key: "Enter", nativeEvent: { isComposing: true, keyCode: 229 }, preventDefault() {} },
    () => { confirmed++; },
  );
  assert.equal(handledDuringIme, false);
  assert.equal(confirmed, 0);
  assert.equal(guard.shouldIgnoreSubmit(), true);
});

test("createImeGuard blocks Safari Enter firing immediately after compositionend", () => {
  let clock = 2000;
  const guard = createImeGuard({ now: () => clock, graceMs: 100 });
  let confirmed = 0;

  guard.onCompositionStart();
  clock += 50;
  guard.onCompositionEnd();

  // Safari dispatches Enter keydown 5ms after compositionend with isComposing === false
  clock += 5;
  const handledSafari = guard.handleEnterKeyDown(
    { key: "Enter", isComposing: false, keyCode: 13, preventDefault() {} },
    () => { confirmed++; },
  );
  assert.equal(handledSafari, false);
  assert.equal(confirmed, 0);
  assert.equal(guard.shouldIgnoreSubmit(), true);

  // Subsequent intentional Enter after grace window triggers search
  clock += 150;
  let prevented = false;
  const handledReal = guard.handleEnterKeyDown(
    { key: "Enter", isComposing: false, keyCode: 13, preventDefault() { prevented = true; } },
    () => { confirmed++; },
  );
  assert.equal(handledReal, true);
  assert.equal(prevented, true);
  assert.equal(confirmed, 1);
  assert.equal(guard.shouldIgnoreSubmit(), false);
});
