export const MISSING_FACT = '未找到可靠公開資料';
const LEGACY_MISSING_FACT = '未找到可靠公开资料';

export const COMPARISON_FIELDS = [
  { key: 'history_zh_hant', label: '歷史沿革' },
  { key: 'source_temp_c', label: '泉源溫度' },
  { key: 'water_quality', label: '泉質' },
  { key: 'key_components', label: '主要成分' },
  { key: 'ph', label: 'pH' },
  { key: 'water_supply_character', label: '泉水使用方式' },
  { key: 'bathing_experience', label: '入浴體驗' },
  { key: 'landscape_setting', label: '環境景觀' },
  { key: 'access', label: '交通可達性' },
  { key: 'local_culture', label: '溫泉街與文化' },
  { key: 'day_use_facilities', label: '日歸入浴' },
  { key: 'admission_fee', label: '入浴費用' },
  { key: 'passes', label: '多處入浴套票' }
];

const requiredCharacteristics = COMPARISON_FIELDS.slice(1, 10).map((field) => field.key);
const isHttps = (value) => {
  try { return new URL(value).protocol === 'https:'; } catch { return false; }
};

export function validateCatalog(prefectures, expectedCount = 47) {
  const issues = [];
  if (!Array.isArray(prefectures) || prefectures.length !== expectedCount) {
    return [`應有${expectedCount}個都道府縣，實際為${Array.isArray(prefectures) ? prefectures.length : '無效數據'}`];
  }
  const codes = new Set();
  for (const prefecture of prefectures) {
    const code = prefecture.prefecture_code;
    if (!/^\d{2}$/.test(code ?? '') || codes.has(code)) issues.push(`都道府縣代碼缺失或重複：${code ?? '空值'}`);
    codes.add(code);
    if (!Array.isArray(prefecture.onsen_areas) || prefecture.onsen_areas.length === 0) {
      issues.push(`${prefecture.prefecture_zh_hant || code}沒有代表溫泉地`);
      continue;
    }
    for (const area of prefecture.onsen_areas) {
      const name = area.name_ja || area.name_zh_hant || code;
      if (!area.name_ja || !area.name_zh_hant) issues.push(`${name}缺少中日名稱`);
      if (!isHttps(area.source_url)) issues.push(`${name}缺少HTTPS主來源`);
      for (const key of requiredCharacteristics) {
        if (!Object.hasOwn(area.characteristics ?? {}, key)) issues.push(`${name}缺少${key}資料或缺項標記`);
      }
      for (const video of area.youtube_videos ?? []) {
        if (video.verified_specific_video !== true || !/^https:\/\/(www\.)?(youtube\.com|youtu\.be)\//.test(video.url ?? '')) {
          issues.push(`${name}含未核實或非YouTube影片鏈接`);
        }
      }
      for (const ranking of area.ranking_claims ?? []) {
        if (!isHttps(ranking.source_url)) issues.push(`${name}的排行榜記錄缺少HTTPS來源`);
      }
      for (const facility of area.day_use_facilities ?? []) {
        const fee = facility.adult_fee_jpy ?? facility.adult_price_jpy;
        if (fee && !isHttps(facility.source_url)) issues.push(`${name}的日歸設施費用缺少HTTPS來源`);
      }
    }
  }
  return issues;
}

export function validatePublicBaths(data) {
  const issues = [];
  if (!Array.isArray(data?.free_spots) || !Array.isArray(data?.not_currently_available)) {
    return ['足湯資料格式無效'];
  }
  const ids = new Set();
  for (const bath of data.free_spots) {
    if (!bath.id || ids.has(bath.id)) issues.push(`足湯條目編號缺失或重複：${bath.name_ja ?? '空值'}`);
    ids.add(bath.id);
    if (bath.free_confirmed !== true) issues.push(`${bath.name_ja ?? bath.id}的免費狀態未經確認`);
    if (!bath.name_ja || !bath.name_zh_hans || !bath.hours_zh_hans || !bath.notes_zh_hans) issues.push(`${bath.id}缺少名稱或入浴提示`);
    if (!isHttps(bath.source_url)) issues.push(`${bath.name_ja ?? bath.id}缺少HTTPS來源`);
    if (bath.verified_on !== '2026-12-21') issues.push(`${bath.name_ja ?? bath.id}缺少核實日期`);
  }
  for (const bath of data.not_currently_available) {
    if (bath.free_confirmed === true || bath.status !== 'closed-for-maintenance') issues.push(`${bath.name_ja ?? bath.id}未明確標註關閉狀態`);
    if (!isHttps(bath.source_url) || bath.verified_on !== '2026-12-21') issues.push(`${bath.name_ja ?? bath.id}缺少來源或核實日期`);
  }
  return issues;
}

export function flattenCatalog(prefectures = []) {
  return prefectures.flatMap((prefecture) => (prefecture.onsen_areas ?? []).map((area) => ({
    ...area,
    id: `${prefecture.prefecture_code}:${area.name_ja || area.name_zh_hant}`,
    prefecture_code: prefecture.prefecture_code,
    prefecture_zh_hant: prefecture.prefecture_zh_hant,
    prefecture_ja: prefecture.prefecture_ja,
    region_zh_hant: prefecture.region_zh_hant || ''
  })));
}

const normalizeSearch = (value) => value.normalize('NFKC').toLocaleLowerCase().replace(/溫/g, '温').replace(/群/g, '羣');

// shortcut: 現有名次放在記錄開頭；增加其他格式時改用結構化名次欄位。
export const hasPublishedRanking = (claim) => /^(?:全國|[\p{Script=Han}・]+(?:温泉|溫泉)(?:類別)?)?第\s*\d+\s*(?:[名位]|(?=[；，,]|$))/u.test(claim.rank_or_score || '');

export function filterAreas(areas, { query = '', prefecture = '', rankedOnly = false } = {}) {
  const needle = normalizeSearch(query.trim());
  return areas.filter((area) => {
    if (prefecture && area.prefecture_code !== prefecture) return false;
    if (rankedOnly && !area.ranking_claims?.some(hasPublishedRanking)) return false;
    if (!needle) return true;
    const searchable = [
      area.name_zh_hant, area.name_ja, area.town_or_area, area.summary_zh_hant,
      area.history_zh_hant, area.travel_recommendation_zh_hant,
      area.prefecture_zh_hant, area.prefecture_ja,
      ...(area.highlights ?? [])
    ].filter(Boolean).join(' ');
    return normalizeSearch(searchable).includes(needle);
  });
}

export function toggleComparison(selectedIds, id, maximum = 3) {
  if (selectedIds.includes(id)) return selectedIds.filter((selected) => selected !== id);
  if (selectedIds.length >= maximum) return [...selectedIds];
  return [...selectedIds, id];
}

export function displayFact(value) {
  if (value == null || value === '') return MISSING_FACT;
  if (Array.isArray(value)) {
    const items = value.map(displayFact).filter((item) => item !== MISSING_FACT);
    return items.length ? items.join('、') : MISSING_FACT;
  }
  if (typeof value === 'object') {
    const internalKeys = new Set(['url', 'source_url', 'source_urls', 'sources', 'citation_url']);
    const pieces = Object.entries(value)
      .filter(([key]) => !internalKeys.has(key.toLocaleLowerCase()))
      .map(([, item]) => displayFact(item))
      .filter((item) => item !== MISSING_FACT);
    return pieces.length ? pieces.join('；') : MISSING_FACT;
  }
  const text = String(value).trim();
  return !text || text === MISSING_FACT || text === LEGACY_MISSING_FACT ? MISSING_FACT : text;
}

const facilityName = (facility) => facility.facility_name_ja || facility.facility_name || facility.name || '具名設施';
const facilityHours = (facility) => facility.hours_and_conditions_zh_hant || facility.hours_or_conditions || facility.hours_and_conditions || facility.hours_conditions || '';
const facilityFee = (facility) => facility.adult_fee_jpy ?? facility.adult_price_jpy ?? MISSING_FACT;

function formatYen(value) {
  const text = displayFact(value).replace(/日元/g, '日圓');
  if (text === MISSING_FACT || /(?:日元|日圓|円|JPY)/i.test(text)) return text;
  return /^[\d,]+(?:\.\d+)?$/.test(text) ? `${text}日圓` : text;
}

function formatPass(pass) {
  if (typeof pass === 'string') return pass;
  const first = (...keys) => keys.map((key) => pass[key]).find((value) => value != null && value !== '');
  const lines = [
    first('pass_name', 'name') && `套票：${first('pass_name', 'name')}`,
    first('price_jpy', 'adult_fee_jpy', 'adult_price_jpy', 'price_and_terms', 'price_and_purchase', 'price_or_purchase') && `價格：${formatYen(first('price_jpy', 'adult_fee_jpy', 'adult_price_jpy', 'price_and_terms', 'price_and_purchase', 'price_or_purchase'))}`,
    first('confirmed_multi_bath_count_in_onsen_area', 'number_of_facilities', 'facilities_count', 'participating_facility_count', 'facility_count_or_scope') && `已確認可用浴場／設施數：${first('confirmed_multi_bath_count_in_onsen_area', 'number_of_facilities', 'facilities_count', 'participating_facility_count', 'facility_count_or_scope')}`,
    first('places_covered', 'places_or_count', 'places_or_users', 'baths_or_facilities', 'covered_facilities', 'facilities_or_coverage', 'coverage', 'confirmed_facilities') && `可用地點或人數：${first('places_covered', 'places_or_count', 'places_or_users', 'baths_or_facilities', 'covered_facilities', 'facilities_or_coverage', 'coverage', 'confirmed_facilities')}`,
    first('validity_and_limitations', 'validity_and_purchase', 'validity') && `有效期與限制：${first('validity_and_limitations', 'validity_and_purchase', 'validity')}`,
    first('purchase_and_conditions', 'purchase_and_limits', 'purchase_method_or_limits', 'purchase_method_or_restrictions', 'purchase_method') && `購買方式與條件：${first('purchase_and_conditions', 'purchase_and_limits', 'purchase_method_or_limits', 'purchase_method_or_restrictions', 'purchase_method')}`,
    first('status_zh_hant', 'status_as_of_checked_date', 'status', 'finding', 'details', 'conditions', 'limits_or_conditions', 'restrictions') && `核實情況：${first('status_zh_hant', 'status_as_of_checked_date', 'status', 'finding', 'details', 'conditions', 'limits_or_conditions', 'restrictions')}`,
    first('verified_on', 'verified_date', 'checked_date') && `核實日期：${first('verified_on', 'verified_date', 'checked_date')}`
  ].filter(Boolean);
  return lines.length ? lines.join('；') : displayFact(pass);
}

export function comparisonValue(area, key) {
  if (key === 'history_zh_hant') return area.history_zh_hant || MISSING_FACT;
  if (key === 'day_use_facilities') {
    const facilities = area.day_use_facilities ?? [];
    if (!facilities.length) return MISSING_FACT;
    return facilities.map((facility) => {
      const available = facility.day_use_available === true ? '可日歸入浴' : facility.day_use_available === false ? '暫停或不可日歸' : facility.day_use_available || '';
      const verified = facility.verified_on ? `核實日期：${facility.verified_on}` : '';
      return [facilityName(facility), available, facilityHours(facility), verified].filter(Boolean).join('：');
    });
  }
  if (key === 'admission_fee') {
    const facilities = area.day_use_facilities ?? [];
    if (!facilities.length) return MISSING_FACT;
    return facilities.map((facility) => `${facilityName(facility)}：成人票價：${formatYen(facilityFee(facility))}（核實日期：${facility.verified_on || MISSING_FACT}）`);
  }
  if (key === 'passes') {
    const passes = area.passes ?? [];
    return passes.length ? passes.map(formatPass) : MISSING_FACT;
  }
  return area.characteristics?.[key] ?? MISSING_FACT;
}
