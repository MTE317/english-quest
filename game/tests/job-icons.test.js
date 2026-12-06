import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { readCsv } from './helpers.js';
import { jobIcon, jobSpriteUrl } from '../js/ui/job-icons.js';

const jobs = ['jobs.csv', 'jobs_mid.csv', 'jobs_advanced.csv'].flatMap(name => readCsv(name).rows);

test('全50職にID一致の48px背景透過PNGがあり、余分な職を混ぜない', () => {
  assert.equal(jobs.length, 50);
  const dir = new URL('../assets/jobs/', import.meta.url);
  assert.deepEqual(readdirSync(dir).filter(name => name.endsWith('.png')).sort(),
    jobs.map(job => `${job.id}.png`).sort());
  for (const job of jobs) {
    const png = readFileSync(new URL(jobSpriteUrl(job.id)));
    assert.equal(png.subarray(1, 4).toString(), 'PNG', job.id);
    assert.equal(png.readUInt32BE(16), 48, job.id);
    assert.equal(png.readUInt32BE(20), 48, job.id);
    assert.equal(png[25], 6, `${job.id}: RGBA`);
  }
  assert.equal(jobSpriteUrl('unknown'), undefined);
  assert.equal(jobSpriteUrl('../warrior'), undefined);
});

test('画像は装飾扱いにし、読み込み失敗と未登録職は武器へ戻す', t => {
  const before = { document: globalThis.document, Node: globalThis.Node };
  class Element {
    constructor(tag) { this.tag = tag; this.attrs = {}; this.events = {}; }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(k, v) { this.events[k] = v; }
    append() {}
    replaceWith(node) { this.replacement = node; }
  }
  globalThis.Node = Element;
  globalThis.document = { createElement: tag => new Element(tag) };
  t.after(() => {
    for (const [key, value] of Object.entries(before)) {
      if (value === undefined) delete globalThis[key]; else globalThis[key] = value;
    }
  });
  const icon = jobIcon({ id: 'warrior', startWeapon: 'sword' });
  assert.equal(icon.attrs.alt, '');
  assert.equal(icon.attrs['aria-hidden'], 'true');
  assert.equal(icon.attrs.width, 48);
  icon.events.error();
  assert.equal(icon.replacement.attrs['data-item-icon'], 'sword');
  assert.equal(icon.replacement.attrs['aria-hidden'], 'true');
  assert.equal(jobIcon({ id: 'unknown', startWeapon: 'staff' }).attrs['data-item-icon'], 'staff');
});
