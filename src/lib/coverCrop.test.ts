import { test } from "node:test";
import assert from "node:assert/strict";
import { clampView, coverScale, containScale, drawRect, initialView, sliderToScale, scaleToSlider, zoomAt, MAX_ZOOM } from "./coverCrop.ts";

const F = 300, W = 1200, H = 800;

test("starts filling the frame, centered", () => {
  const v = initialView(F, W, H);
  assert.equal(v.scale, coverScale(F, W, H));
  const r = drawRect(v, F, W, H, 1080);
  assert.equal(Math.round(r.dh), 1080);
  assert.equal(Math.round(r.dx + r.dw / 2), 540);
});

test("zoom out stops at the whole picture, zoom in at 4x", () => {
  assert.equal(clampView({ scale: 0.001, x: 0, y: 0 }, F, W, H).scale, containScale(F, W, H));
  assert.equal(clampView({ scale: 99, x: 0, y: 0 }, F, W, H).scale, coverScale(F, W, H) * MAX_ZOOM);
});

test("panning cannot leave a gap when zoomed in", () => {
  const v = clampView({ scale: coverScale(F, W, H), x: 9999, y: 9999 }, F, W, H);
  const r = drawRect(v, F, W, H, F);
  assert.equal(r.dx, 0);
  assert.equal(r.dy, 0);
});

test("zooming around a point keeps that point fixed", () => {
  const v0 = initialView(F, W, H);
  const v1 = zoomAt(v0, v0.scale * 2, 50, 0, F, W, H);
  // image point under (50,0): (50 - x) / scale must match
  assert.ok(Math.abs((50 - v0.x) / v0.scale - (50 - v1.x) / v1.scale) < 1e-9);
});

test("slider maps both ends and round-trips", () => {
  assert.equal(sliderToScale(0, F, W, H), containScale(F, W, H));
  assert.ok(Math.abs(sliderToScale(1, F, W, H) - coverScale(F, W, H) * MAX_ZOOM) < 1e-9);
  const s = coverScale(F, W, H);
  assert.ok(Math.abs(sliderToScale(scaleToSlider(s, F, W, H), F, W, H) - s) < 1e-9);
});
