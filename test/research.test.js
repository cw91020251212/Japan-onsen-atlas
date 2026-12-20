import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { validateCatalog, validatePublicBaths, flattenCatalog } from '../src/catalog.js';

const catalog = JSON.parse(readFileSync(new URL('../data/onsen.json', import.meta.url), 'utf8'));
const baths = JSON.parse(readFileSync(new URL('../data/public-baths.json', import.meta.url), 'utf8'));

test('public website and representative data are in Hong Kong traditional Chinese', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(html, /<html lang="zh-Hant-HK">/);
  assert.match(html, /日本溫泉圖鑑/);
  assert.match(html, /免費足湯/);
  assert.match(html, /47 個都道府縣/);
  assert.match(html, /開始探索/);
  assert.doesNotMatch(html, /温泉|户外|来自|试着|都道府県/);
  assert.match(html, /かけ湯/);
  assert.match(html, /湯けむりの旅/);
  assert.equal(catalog.find((pref) => pref.prefecture_code === '44').prefecture_zh_hant, '大分縣');
  assert.equal(catalog.find((pref) => pref.prefecture_code === '03').prefecture_zh_hant, '岩手縣');
  assert.match(catalog.find((pref) => pref.prefecture_code === '03').onsen_areas[0].name_zh_hant, /^花卷/);
  assert.equal(baths.free_spots.find((bath) => bath.id === 'yufuin-hinoshin-footbath').name_zh_hans, '日乃新足湯');
});

test('Chinese display copy in the onsen and footbath data uses Hong Kong forms', () => {
  const visibleCopy = catalog.flatMap((pref) => pref.onsen_areas.flatMap((area) => [
    pref.coverage_note_zh_hant, area.name_zh_hant, area.town_or_area, area.summary_zh_hant,
    area.history_zh_hant, area.travel_recommendation_zh_hant, area.highlights,
    Object.values(area.characteristics ?? {}),
    (area.ranking_claims ?? []).map(({ category, rank_or_score, sample_size_or_context }) => [category, rank_or_score, sample_size_or_context]),
    (area.day_use_facilities ?? []).map(({ hours_and_conditions_zh_hant, hours_or_conditions, hours_and_conditions, purchase_method }) => [hours_and_conditions_zh_hant, hours_or_conditions, hours_and_conditions, purchase_method]),
    (area.passes ?? []).map(({ validity_and_limitations, validity_and_purchase, purchase_and_conditions, purchase_method }) => [validity_and_limitations, validity_and_purchase, purchase_and_conditions, purchase_method])
  ]).flat(Infinity).filter(Boolean)).join(' ');
  const bathCopy = baths.free_spots.flatMap(({ name_zh_hans, onsen_zh_hans, hours_zh_hans, notes_zh_hans }) => [name_zh_hans, onsen_zh_hans, hours_zh_hans, notes_zh_hans]).join(' ');
  assert.doesNotMatch(visibleCopy, /温泉|户外|来自|试着|全国|调查/);
  assert.doesNotMatch(bathCopy, /温泉|户外|来自|试着|全国|调查/);
});

test('research data covers all 47 prefectures and 79 distinct representative onsen areas', () => {
  assert.deepEqual(validateCatalog(catalog), []);
  assert.equal(catalog.length, 47);
  assert.equal(flattenCatalog(catalog).length, 79);
});

test('every area has comparable facts, a cited source, and verified direct YouTube videos', () => {
  for (const prefecture of catalog) {
    for (const area of prefecture.onsen_areas) {
      assert.ok(area.source_url?.startsWith('https://'), `${area.name_ja}: missing HTTPS source`);
      for (const field of ['source_temp_c', 'water_quality', 'key_components', 'ph', 'water_supply_character', 'bathing_experience', 'landscape_setting', 'access', 'local_culture']) {
        assert.ok(Object.hasOwn(area.characteristics ?? {}, field), `${area.name_ja}: missing ${field} marker`);
      }
      for (const video of area.youtube_videos ?? []) {
        assert.equal(video.verified_specific_video, true, `${area.name_ja}: unverified video`);
        assert.ok(/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(video.url), `${area.name_ja}: invalid video URL`);
      }
      for (const ranking of area.ranking_claims ?? []) {
        assert.ok(ranking.source_url?.startsWith('https://'), `${area.name_ja}: ranking claim has no source`);
      }
    }
  }
});

test('only specifically sourced free public footbaths or handbaths appear in the free list', () => {
  assert.deepEqual(validatePublicBaths(baths), []);
  assert.ok(baths.free_spots.length >= 10);
  for (const bath of baths.free_spots) {
    assert.equal(bath.free_confirmed, true, `${bath.name_ja}: free-use claim lacks confirmation`);
    assert.ok(bath.name_ja && bath.name_zh_hans, 'each free spot has a named listing');
    assert.ok(bath.source_url?.startsWith('https://'), `${bath.name_ja}: missing official source`);
    assert.equal(bath.verified_on, '2026-12-21');
  }
});

test('Yufuin station platform bath is closed, while nearby Hinoshin confirms its own free-use hours', () => {
  const station = baths.not_currently_available.find((bath) => bath.id === 'yufuin-station-platform');
  const hinoshin = baths.free_spots.find((bath) => bath.id === 'yufuin-hinoshin-footbath');
  assert.ok(station);
  assert.equal(station.status, 'closed-for-maintenance');
  assert.equal(station.free_confirmed, false);
  assert.match(station.notes_zh_hans, /2026-03-14/);
  assert.ok(hinoshin);
  assert.equal(hinoshin.free_confirmed, true);
  assert.match(hinoshin.hours_zh_hans, /09:00–17:00/);
  assert.match(hinoshin.hours_zh_hans, /元旦/);
});
