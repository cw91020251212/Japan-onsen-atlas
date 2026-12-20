import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPARISON_FIELDS, flattenCatalog, filterAreas, toggleComparison, displayFact, comparisonValue, hasPublishedRanking } from '../src/catalog.js';

const catalog = [
  {
    prefecture_code: '10', prefecture_zh_hant: '羣馬縣', prefecture_ja: '羣馬県',
    onsen_areas: [
      { name_zh_hant: '草津溫泉', name_ja: '草津温泉', summary_zh_hant: '歷史悠久的溫泉街', highlights: ['湯畑'], characteristics: { source_temp_c: '約 55°C' }, ranking_claims: [{ ranking_name: '人氣溫泉地', year: '2025', category: '再訪意願', rank_or_score: '第 1 位' }] }
    ]
  },
  {
    prefecture_code: '14', prefecture_zh_hant: '神奈川縣', prefecture_ja: '神奈川県',
    onsen_areas: [
      { name_zh_hant: '箱根溫泉', name_ja: '箱根温泉', summary_zh_hant: '山與火山地形中的溫泉區', highlights: ['多種泉質'], characteristics: { water_quality: '多種泉質' }, ranking_claims: [] }
    ]
  }
];

test('flattenCatalog attaches prefecture identity to every onsen area', () => {
  const areas = flattenCatalog(catalog);
  assert.equal(areas.length, 2);
  assert.equal(areas[0].prefecture_zh_hant, '羣馬縣');
  assert.equal(areas[0].id, '10:草津温泉');
});

test('all researched prefectures have meaningful regions carried to their areas', async () => {
  const { readFile } = await import('node:fs/promises');
  const data = JSON.parse(await readFile(new URL('../data/onsen.json', import.meta.url), 'utf8'));
  assert.equal(new Set(data.map((pref) => pref.region_zh_hant)).size, 8);
  assert.ok(data.every((pref) => pref.region_zh_hant && pref.region_zh_hant !== '其他地區'));
  assert.equal(flattenCatalog(data).find((area) => area.prefecture_code === '44').region_zh_hant, '九州・沖繩');
});

test('filterAreas searches Chinese and Japanese place names', () => {
  const areas = flattenCatalog(catalog);
  assert.deepEqual(filterAreas(areas, { query: '箱根' }).map((item) => item.name_zh_hant), ['箱根溫泉']);
  assert.deepEqual(filterAreas(areas, { query: '草津温泉' }).map((item) => item.name_zh_hant), ['草津溫泉']);
  assert.deepEqual(filterAreas(areas, { query: '草津溫泉' }).map((item) => item.name_zh_hant), ['草津溫泉']);
  assert.deepEqual(filterAreas(areas, { query: '群馬縣' }).map((item) => item.name_zh_hant), ['草津溫泉']);
});

test('filterAreas can narrow by prefecture and by published ranking', () => {
  const areas = flattenCatalog(catalog);
  assert.deepEqual(filterAreas(areas, { prefecture: '14' }).map((item) => item.name_zh_hant), ['箱根溫泉']);
  assert.deepEqual(filterAreas(areas, { rankedOnly: true }).map((item) => item.name_zh_hant), ['草津溫泉']);
});

test('ranked-only excludes survey entries without a published rank', async () => {
  const { readFile } = await import('node:fs/promises');
  const data = JSON.parse(await readFile(new URL('../data/onsen.json', import.meta.url), 'utf8'));
  const names = filterAreas(flattenCatalog(data), { rankedOnly: true }).map((area) => area.name_zh_hant);
  assert.ok(names.includes('別府溫泉'));
  assert.ok(names.includes('登別溫泉'));
  assert.ok(names.includes('定山溪溫泉'));
  assert.ok(names.includes('湯田溫泉'));
  assert.ok(names.includes('霧島神宮溫泉鄉'));
  assert.ok(!names.includes('飯坂溫泉'));
  assert.ok(!names.includes('瀨長島溫泉（龍神之湯）'));
});

test('published ranking detection accepts Hong Kong traditional hot-spring spelling', () => {
  assert.equal(hasPublishedRanking({ rank_or_score: '草津溫泉第 1 位' }), true);
});

test('toggleComparison adds unique entries and respects the maximum', () => {
  const selected = ['a', 'b'];
  assert.deepEqual(toggleComparison(selected, 'a', 3), ['b']);
  assert.deepEqual(toggleComparison(selected, 'c', 3), ['a', 'b', 'c']);
  assert.deepEqual(toggleComparison(['a', 'b', 'c'], 'd', 3), ['a', 'b', 'c']);
});

test('one shared comparison matrix covers history, water, travel and day-use cost', () => {
  const expected = ['history_zh_hant','source_temp_c','water_quality','key_components','ph','water_supply_character','bathing_experience','landscape_setting','access','local_culture','day_use_facilities','admission_fee','passes'];
  assert.deepEqual(COMPARISON_FIELDS.map((field) => field.key), expected);
});

test('displayFact clearly marks absent, blank and empty data without inventing values', () => {
  assert.equal(displayFact(''), '未找到可靠公開資料');
  assert.equal(displayFact(null), '未找到可靠公開資料');
  assert.equal(displayFact([]), '未找到可靠公開資料');
  assert.equal(displayFact('未找到可靠公开资料'), '未找到可靠公開資料');
  assert.equal(displayFact('未找到可靠公開資料'), '未找到可靠公開資料');
  assert.equal(displayFact('約 55°C'), '約 55°C');
  assert.equal(displayFact(['露天風呂', '共同浴場']), '露天風呂、共同浴場');
  assert.equal(displayFact([{ name: '入湯手形', price: '2,000日圓', source_url: 'https://example.jp/pass' }]), '入湯手形；2,000日圓');
});

test('every day-use fee and multi-bath pass record has a source and verification date', async () => {
  const { readFile } = await import('node:fs/promises');
  const data = JSON.parse(await readFile(new URL('../data/onsen.json', import.meta.url), 'utf8'));
  for (const prefecture of data) for (const area of prefecture.onsen_areas) {
    for (const facility of area.day_use_facilities ?? []) {
      assert.ok(facility.source_url?.startsWith('https://'), `${area.name_ja}/${facility.facility_name_ja}: fee/facility source`);
      assert.equal(facility.verified_on, '2026-12-21', `${area.name_ja}/${facility.facility_name_ja}: verification date`);
    }
    for (const pass of area.passes ?? []) {
      assert.ok(pass.source_url?.startsWith('https://'), `${area.name_ja}/${pass.pass_name || pass.name}: pass source`);
      assert.equal(pass.verified_on, '2026-12-21', `${area.name_ja}/${pass.pass_name || pass.name}: verification date`);
    }
  }
});

test('comparison values show yen units, facility-specific fees, pass limits, and missing prices plainly', () => {
  const area = {
    day_use_facilities: [{ facility_name_ja: '湯宿', day_use_available: true, adult_fee_jpy: '1200', hours_and_conditions_zh_hant: '09:00–17:00', verified_on: '2026-12-21' }],
    passes: [{ pass_name: '湯巡帖', price_jpy: '2500', number_of_facilities: '7家旅館各一次', validity: '1年', purchase_method: '僅限住宿客', verified_on: '2026-12-21' }]
  };
  assert.match(displayFact(comparisonValue(area, 'admission_fee')), /成人票價：1200日圓/);
  assert.match(comparisonValue(area, 'passes')[0], /價格：2500日圓/);
  assert.match(comparisonValue(area, 'passes')[0], /有效期與限制：1年/);
  assert.match(displayFact(comparisonValue({ day_use_facilities: [{ facility_name_ja: '浴場', adult_fee_jpy: null }] }, 'admission_fee')), /成人票價：未找到可靠公開資料/);
});
