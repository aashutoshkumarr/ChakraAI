import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeContainRect,
  formatDuration,
  pickSupportedVideoMimeType,
} from '../public/js/media-recorder-engine.js';

test('formatDuration formats seconds as MM:SS', () => {
  assert.equal(formatDuration(0), '00:00');
  assert.equal(formatDuration(9), '00:09');
  assert.equal(formatDuration(75), '01:15');
  assert.equal(formatDuration(605), '10:05');
});

test('computeContainRect fits widescreen and portrait sources inside 1280x720', () => {
  const sameAspect = computeContainRect(1920, 1080, 1280, 720);
  assert.deepEqual(sameAspect, { x: 0, y: 0, w: 1280, h: 720 });

  const portrait = computeContainRect(720, 1280, 1280, 720);
  assert.equal(portrait.h, 720);
  assert.equal(portrait.w, 405);
  assert.ok(portrait.x > 400);
});

test('pickSupportedVideoMimeType selects highest-priority supported codec', () => {
  const mime = pickSupportedVideoMimeType((type) => type === 'video/webm;codecs=vp8,opus');
  assert.equal(mime, 'video/webm;codecs=vp8,opus');

  const none = pickSupportedVideoMimeType(() => false);
  assert.equal(none, '');
});
