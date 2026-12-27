import assert from 'node:assert/strict';
import test from 'node:test';
import { constrainPose, facing, MAX_PITCH, MAX_ZOOM, MIN_ZOOM, nextTurn, pinchPose, projectedBounds } from '../src/lib/vitrine-geometry.ts';

const scene = { width: 340, height: 240, paperWidth: 302, paperHeight: 152 };
const home = { yaw: -14, pitch: 9, zoom: 1, x: 0, y: 0 };
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≠ ${expected}`);

test('3D: tilt and magnification are independently clamped, without roll or changing side', () => {
  for (const yaw of [-720, -180, -95, -4, 0, 89, 93, 182, 880]) {
    const lower = constrainPose({ ...home, yaw, pitch: -600, zoom: 0 }, scene);
    const upper = constrainPose({ ...home, yaw, pitch: 600, zoom: 22 }, scene);
    assert.deepEqual([lower.pitch, lower.zoom, upper.pitch, upper.zoom], [-MAX_PITCH, MIN_ZOOM, MAX_PITCH, MAX_ZOOM]);
    assert.equal(lower.yaw, yaw); assert.equal(upper.yaw, yaw);
    assert.notEqual(facing(yaw), facing(nextTurn(yaw)));
    assert.ok(Math.abs(nextTurn(yaw) - yaw) <= 180);
  }
});

test('3D: panning at maximum zoom can reach each edge, including under perspective', () => {
  const view = { ...home, yaw: 32, pitch: -31, zoom: MAX_ZOOM };
  const box = projectedBounds(view, scene);
  const first = constrainPose({ ...view, x: 5000, y: 5000 }, scene);
  const last = constrainPose({ ...view, x: -5000, y: -5000 }, scene);
  close(box.left + first.x, -scene.width / 2 + 12);
  close(box.top + first.y, -scene.height / 2 + 12);
  close(box.right + last.x, scene.width / 2 - 12);
  close(box.bottom + last.y, scene.height / 2 - 12);
  assert.deepEqual(constrainPose({ ...last, zoom: 1 }, scene), { ...view, zoom: 1 });
});

test('3D: a first-class pinch changes zoom and position, not pitch or side', () => {
  const from = { x: 22, y: 7 }, to = { x: 34, y: 12 };
  const start = { ...home, yaw: 191, zoom: 1.4, x: -16, y: -7 };
  const next = pinchPose(start, from, to, 1.5, scene);
  close(next.zoom, 2.1); close(next.x, -23); close(next.y, -9);
  assert.equal(next.pitch, start.pitch); assert.equal(next.yaw, start.yaw);
  const small = pinchPose(next, to, from, .01, scene);
  assert.deepEqual([small.zoom, small.x, small.y], [MIN_ZOOM, 0, 0]);
});

test('3D: the paper stays centered edge-on or when a new screen size no longer needs panning', () => {
  const pose = constrainPose({ ...home, yaw: 90, zoom: 2, x: 170, y: -150 }, scene);
  assert.equal(pose.x, 0);
  const wide = constrainPose({ ...pose, x: 170, y: -150 }, { ...scene, width: 1200, height: 1200 });
  assert.deepEqual([wide.x, wide.y], [0, 0]);
});
