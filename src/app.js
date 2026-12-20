import { COMPARISON_FIELDS, flattenCatalog, filterAreas, toggleComparison, displayFact, comparisonValue, hasPublishedRanking } from './catalog.js';

const $ = (selector) => document.querySelector(selector);
const searchInput = $('#search-input');
const regionFilter = $('#region-filter');
const prefectureFilter = $('#prefecture-filter');
const rankedFilter = $('#ranked-filter');
const areaGrid = $('#area-grid');
const emptyState = $('#empty-state');
const groupsHost = $('#prefecture-groups');
const bathsGrid = $('#public-baths-grid');
const tray = $('#compare-tray');
const compareDialog = $('#compare-dialog');
let prefectures = [];
let allAreas = [];
let selectedIds = [];

function textNode(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = String(text);
  return node;
}

function safeUrl(raw, youtubeOnly = false) {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:') return '';
    if (youtubeOnly && !['youtube.com', 'www.youtube.com', 'm.youtube.com', 'youtu.be'].includes(url.hostname)) return '';
    return url.href;
  } catch {
    return '';
  }
}

function externalLink(raw, label, className = '') {
  const href = safeUrl(raw);
  if (!href) return null;
  const link = textNode('a', className, label);
  link.href = href;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  return link;
}

function displayText(value) {
  return displayFact(value).replace(/(?:來源|来源)[:：]\s*https?:\/\/\S+/g, '').trim();
}

function areaSources(area) {
  const raw = [
    ...(Array.isArray(area.characteristic_sources) ? area.characteristic_sources : []),
    ...(Array.isArray(area.sources) ? area.sources : []),
    ...(Array.isArray(area.official_sources) ? area.official_sources : [])
  ];
  if (area.source_url) raw.push({ source_name: area.official_or_tourism_source || '官方／觀光來源', source_url: area.source_url });
  const seen = new Set();
  return raw.flatMap((source) => [source.source_url || source.url || source.href, ...(source.additional_source_urls || [])]
    .map((url) => ({ name: source.source_name || source.name || source.title || '資料來源', url: safeUrl(url) })))
    .filter((source) => source.url && !seen.has(source.url) && seen.add(source.url));
}

function sourcesForField(area, key) {
  if (key === 'history_zh_hant' && area.history_source_url) {
    const historyUrl = safeUrl(area.history_source_url);
    if (historyUrl) return [{ name: '歷史資料來源', url: historyUrl }];
  }
  const dimensions = Array.isArray(area.characteristic_sources) ? area.characteristic_sources : [];
  const matches = dimensions.filter((source) => source.dimension === key || source.dimension?.includes(key));
  let sources = matches.flatMap((source) => [source.source_url || source.url, ...(source.additional_source_urls || [])]
    .map((url) => ({ name: source.source_name || '資料來源', url: safeUrl(url) }))).filter((item) => item.url);
  if (['day_use_facilities', 'admission_fee', 'passes'].includes(key)) {
    const factValue = key === 'passes' ? area.passes : area.day_use_facilities;
    const entries = Array.isArray(factValue) ? factValue : factValue ? [factValue] : [];
    sources = sources.concat(entries.flatMap((entry) => [entry.source_url || entry.url, ...(entry.additional_source_urls || [])]
      .map((url) => ({ name: entry.pass_name || entry.facility_name_ja || entry.facility_name || entry.name || '設施來源', url: safeUrl(url) }))).filter((item) => item.url));
  }
  if (!sources.length && area.source_url) sources.push({ name: area.official_or_tourism_source || '資料來源', url: safeUrl(area.source_url) });
  const seen = new Set();
  return sources.filter((source) => source.url && !seen.has(source.url) && seen.add(source.url));
}

function addRankingBadges(parent, area) {
  for (const claim of area.ranking_claims || []) {
    const badge = textNode('span', hasPublishedRanking(claim) ? 'badge badge-rank' : 'badge', `${claim.year || ''} ${claim.ranking_name || '調查資料'} ${claim.rank_or_score || ''}`.trim());
    parent.appendChild(badge);
  }
}

function appendRankingDetails(parent, area) {
  const claims = area.ranking_claims || [];
  if (!claims.length) return;
  const details = document.createElement('details');
  details.className = 'ranking-details';
  details.appendChild(textNode('summary', '', `查看${claims.length}條排行或調查資料及範圍`));
  const list = textNode('ul', 'ranking-claim-list');
  for (const claim of claims) {
    const item = document.createElement('li');
    item.appendChild(textNode('strong', '', `${claim.year || ''} ${claim.ranking_name || '調查資料'}：${claim.rank_or_score || ''}`.trim()));
    if (claim.category) item.appendChild(textNode('p', '', `項目：${claim.category}`));
    if (claim.sample_size_or_context) item.appendChild(textNode('p', '', `調查範圍：${claim.sample_size_or_context}`));
    const link = externalLink(claim.source_url, '排行榜來源 ↗', 'ranking-source');
    if (link) item.appendChild(link);
    list.appendChild(item);
  }
  details.appendChild(list);
  parent.appendChild(details);
}

function appendFactRows(list, area) {
  for (const field of COMPARISON_FIELDS) {
    const row = document.createElement('div');
    row.className = 'fact-row';
    const term = textNode('dt', '', field.label);
    const desc = document.createElement('dd');
    const value = displayText(comparisonValue(area, field.key));
    desc.appendChild(document.createTextNode(value));
    for (const source of sourcesForField(area, field.key).slice(0, 2)) {
      const link = externalLink(source.url, '來源 ↗', 'fact-source');
      if (link) {
        link.title = source.name;
        desc.appendChild(link);
      }
    }
    row.append(term, desc);
    list.appendChild(row);
  }
}

function renderVideos(container, area) {
  const videos = area.youtube_videos || area.video_links || area.youtube || [];
  const entries = Array.isArray(videos) ? videos : [videos];
  const links = entries.map((video) => {
    if (typeof video === 'string') return { title: 'YouTube 影片', url: video };
    return { title: video.title || video.video_title || 'YouTube 影片', channel: video.creator_or_channel || video.channel || video.creator || video.channel_name || '', url: video.url || video.video_url || video.youtube_url };
  }).filter((video) => safeUrl(video.url, true));
  for (const video of links.slice(0, 4)) {
    const label = video.channel ? `${video.title} · ${video.channel} ↗` : `${video.title} ↗`;
    const link = externalLink(video.url, label);
    if (link) container.appendChild(link);
  }
}

function renderCard(area) {
  const card = textNode('article', 'area-card');
  const top = textNode('div', 'area-card-top');
  top.appendChild(textNode('span', 'area-pref', area.prefecture_zh_hant));
  const chooseLabel = textNode('label', 'select-for-compare');
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.checked = selectedIds.includes(area.id);
  checkbox.setAttribute('aria-label', `選擇${area.name_zh_hant}進行比較`);
  checkbox.addEventListener('change', () => {
    const next = toggleComparison(selectedIds, area.id, 3);
    if (checkbox.checked && next.length === selectedIds.length) {
      checkbox.checked = false;
      announce('最多選擇三個温泉地進行比較。');
      return;
    }
    selectedIds = next;
    updateTray();
    renderCards();
  });
  chooseLabel.append(checkbox, document.createTextNode('並排比較'));
  top.appendChild(chooseLabel);
  card.appendChild(top);
  card.appendChild(textNode('h3', '', area.name_zh_hant || area.name_ja || '温泉地'));
  if (area.name_ja) card.appendChild(textNode('div', 'area-ja', `${area.name_ja}${area.town_or_area ? ` · ${area.town_or_area}` : ''}`));
  const summary = displayText(area.summary_zh_hant || area.description_zh_hant || '尚無簡介。請參看下方有來源的特色欄位。');
  card.appendChild(textNode('p', 'area-summary', summary));
  const badges = textNode('div', 'area-badges');
  for (const highlight of (area.highlights || []).slice(0, 2)) badges.appendChild(textNode('span', 'badge', displayText(highlight).slice(0, 84)));
  addRankingBadges(badges, area);
  if (badges.childElementCount) card.appendChild(badges);
  appendRankingDetails(card, area);
  if (area.travel_recommendation_zh_hant) {
    card.appendChild(textNode('h4', 'card-subheading', '旅遊建議'));
    card.appendChild(textNode('p', 'area-summary', displayText(area.travel_recommendation_zh_hant)));
  }
  const highlightValues = (area.highlights || []).slice(2, 5);
  if (highlightValues.length) {
    card.appendChild(textNode('h4', 'card-subheading', '值得留意'));
    const bullets = document.createElement('ul');
    bullets.className = 'area-highlights';
    for (const highlight of highlightValues) bullets.appendChild(textNode('li', '', displayText(highlight)));
    card.appendChild(bullets);
  }
  const details = document.createElement('details');
  details.appendChild(textNode('summary', '', '展開共同比較資料（泉質、費用、交通等）'));
  const list = textNode('dl', 'fact-list');
  appendFactRows(list, area);
  details.appendChild(list);
  card.appendChild(details);
  const footer = textNode('div', 'card-links');
  renderVideos(footer, area);
  for (const source of areaSources(area).slice(0, 2)) {
    const link = externalLink(source.url, `${source.name} ↗`);
    if (link) footer.appendChild(link);
  }
  const mapQuery = encodeURIComponent(`${area.name_ja || area.name_zh_hant} ${area.prefecture_ja || ''}`);
  const mapLink = externalLink(`https://www.google.com/maps/search/?api=1&query=${mapQuery}`, '地圖 ↗');
  if (mapLink) footer.appendChild(mapLink);
  if (footer.childElementCount) card.appendChild(footer);
  return card;
}

function renderCards() {
  const visible = filterAreas(allAreas, {
    query: searchInput.value,
    prefecture: prefectureFilter.value,
    rankedOnly: rankedFilter.checked
  }).filter((area) => !regionFilter.value || area.region_zh_hant === regionFilter.value);
  areaGrid.replaceChildren(...visible.map(renderCard));
  emptyState.hidden = visible.length !== 0;
  const picked = prefectureFilter.selectedOptions[0]?.textContent || '';
  $('#results-title').textContent = picked && prefectureFilter.value ? `${picked}的代表温泉地` : (searchInput.value ? `搜尋結果：${visible.length} 個温泉地` : '全部代表温泉地');
}

function renderPublicBath(bath) {
  const card = textNode('article', 'bath-card');
  card.appendChild(textNode('div', 'bath-location', `${bath.onsen_zh_hans} · ${bath.prefecture_zh_hans}`));
  card.appendChild(textNode('h3', '', bath.name_zh_hans));
  card.appendChild(textNode('div', 'bath-japanese', bath.name_ja));
  card.appendChild(textNode('p', 'bath-hours', `開放時間：${bath.hours_zh_hans}`));
  card.appendChild(textNode('p', 'bath-notes', bath.notes_zh_hans));
  const footer = textNode('div', 'bath-footer', `免費已核實 · 核實日期：${bath.verified_on}`);
  const source = externalLink(bath.source_url, '查看官方來源 ↗', 'bath-source');
  if (source) {
    source.title = bath.source_name || '足湯來源';
    footer.appendChild(source);
  }
  const query = encodeURIComponent(`${bath.name_ja} ${bath.onsen_zh_hans} ${bath.prefecture_zh_hans}`);
  const map = externalLink(`https://www.google.com/maps/search/?api=1&query=${query}`, '地圖 ↗', 'bath-map');
  if (map) footer.appendChild(map);
  card.appendChild(footer);
  return card;
}

async function loadPublicBaths() {
  try {
    const response = await fetch(new URL('../data/public-baths.json', import.meta.url));
    if (!response.ok) throw new Error(`足湯資料讀取失敗（${response.status}）`);
    const data = await response.json();
    bathsGrid.replaceChildren(...data.free_spots.map(renderPublicBath));
    $('#public-bath-status').textContent = `${data.free_spots.length} 個已核實免費地點`;
    const station = data.not_currently_available.find((bath) => bath.id === 'yufuin-station-platform');
    if (station) {
      const notice = $('#station-closure');
      notice.appendChild(textNode('strong', '', `${station.name_zh_hans}：暫時關閉`));
      notice.appendChild(textNode('p', '', station.hours_zh_hans));
      notice.appendChild(textNode('p', '', station.notes_zh_hans));
      const source = externalLink(station.source_url, '查看維修公告 ↗');
      if (source) notice.appendChild(source);
    }
  } catch (error) {
    $('#public-bath-status').textContent = '足湯資料暫時無法載入';
    console.error(error);
  }
}

function buildPrefectureNavigation() {
  const regionNames = [...new Set(prefectures.map((pref) => pref.region_zh_hant || '其他地區'))];
  for (const region of regionNames) regionFilter.appendChild(new Option(region, region));
  const groups = new Map();
  for (const prefecture of prefectures) {
    const region = prefecture.region_zh_hant || '其他地區';
    if (!groups.has(region)) groups.set(region, []);
    groups.get(region).push(prefecture);
    prefectureFilter.appendChild(new Option(prefecture.prefecture_zh_hant, prefecture.prefecture_code));
  }
  groupsHost.replaceChildren();
  for (const [region, members] of groups) {
    const row = textNode('div', 'region-row');
    row.appendChild(textNode('div', 'region-name', region));
    const chips = textNode('div', 'prefecture-chips');
    for (const prefecture of members) {
      const chip = textNode('button', 'pref-chip', prefecture.prefecture_zh_hant);
      chip.type = 'button';
      chip.addEventListener('click', () => {
        const selected = prefectureFilter.value === prefecture.prefecture_code ? '' : prefecture.prefecture_code;
        prefectureFilter.value = selected;
        document.querySelectorAll('.pref-chip').forEach((node) => node.classList.toggle('active', node === chip && Boolean(selected)));
        renderCards();
      });
      chips.appendChild(chip);
    }
    row.appendChild(chips);
    groupsHost.appendChild(row);
  }
}

function updateTray() {
  $('#compare-count').textContent = String(selectedIds.length);
  tray.hidden = selectedIds.length === 0;
  $('#open-compare').disabled = selectedIds.length < 2;
}

function announce(message) {
  let live = $('#live-announcement');
  if (!live) {
    live = textNode('span', 'sr-only');
    live.id = 'live-announcement';
    live.setAttribute('aria-live', 'assertive');
    document.body.appendChild(live);
  }
  live.textContent = message;
}

function renderComparison() {
  const chosen = selectedIds.map((id) => allAreas.find((area) => area.id === id)).filter(Boolean);
  const table = textNode('table', 'comparison-table');
  const head = document.createElement('thead');
  const headerRow = document.createElement('tr');
  headerRow.appendChild(textNode('th', '', '比較項目'));
  for (const area of chosen) headerRow.appendChild(textNode('th', '', `${area.name_zh_hant} · ${area.prefecture_zh_hant}`));
  head.appendChild(headerRow);
  table.appendChild(head);
  const body = document.createElement('tbody');
  for (const field of COMPARISON_FIELDS) {
    const row = document.createElement('tr');
    row.appendChild(textNode('td', '', field.label));
    for (const area of chosen) {
      const cell = document.createElement('td');
      const value = displayText(comparisonValue(area, field.key));
      cell.appendChild(document.createTextNode(value));
      if (value === '未找到可靠公開資料') cell.className = 'unknown';
      for (const source of sourcesForField(area, field.key).slice(0, 2)) {
        const link = externalLink(source.url, `${source.name} ↗`, 'fact-source');
        if (link) cell.appendChild(link);
      }
      row.appendChild(cell);
    }
    body.appendChild(row);
  }
  table.appendChild(body);
  $('#comparison-table-wrap').replaceChildren(table);
}

searchInput.addEventListener('input', renderCards);
regionFilter.addEventListener('change', renderCards);
prefectureFilter.addEventListener('change', () => {
  document.querySelectorAll('.pref-chip').forEach((chip) => chip.classList.toggle('active', chip.textContent === prefectureFilter.selectedOptions[0]?.textContent && Boolean(prefectureFilter.value)));
  renderCards();
});
rankedFilter.addEventListener('change', renderCards);
$('#clear-filters').addEventListener('click', () => {
  searchInput.value = '';
  regionFilter.value = '';
  prefectureFilter.value = '';
  rankedFilter.checked = false;
  document.querySelectorAll('.pref-chip').forEach((chip) => chip.classList.remove('active'));
  renderCards();
});
$('#clear-compare').addEventListener('click', () => { selectedIds = []; updateTray(); renderCards(); });
$('#open-compare').addEventListener('click', () => { renderComparison(); compareDialog.showModal(); });
$('#close-dialog').addEventListener('click', () => compareDialog.close());
compareDialog.addEventListener('click', (event) => { if (event.target === compareDialog) compareDialog.close(); });

try {
  const response = await fetch(new URL('../data/onsen.json', import.meta.url));
  if (!response.ok) throw new Error(`目錄讀取失敗（${response.status}）`);
  prefectures = await response.json();
  allAreas = flattenCatalog(prefectures);
  buildPrefectureNavigation();
  $('#area-count').textContent = String(allAreas.length);
  $('#prefecture-count').textContent = String(prefectures.length);
  $('#catalog-status').textContent = `${prefectures.length} / 47 個都道府縣`;
  if (prefectures.length < 47) $('#catalog-status').textContent += ' · 研究資料尚未完整';
  renderCards();
} catch (error) {
  $('#catalog-status').textContent = '目錄暫時無法載入';
  $('#area-count').textContent = '—';
  $('#prefecture-count').textContent = '—';
  console.error(error);
}

void loadPublicBaths();
