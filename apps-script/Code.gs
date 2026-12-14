/** @OnlyCurrentDoc */
/**
 * 業務ノート：スプレッドシート側のプログラム（Google Apps Script）
 *
 * ブラウザ版の業務ノート（https://nksin06331-creator.github.io/ToDo/）と、このスプレッドシートの間で
 * データをやり取りします。使い方は README の「Google スプレッドシートと同期」を見てください。
 *
 * 1 行目の @OnlyCurrentDoc で、このプログラムが触れるのを「このスプレッドシートだけ」に限っています。
 * Google カレンダーは読むだけです（appsscript.json で「読み取り専用」の権限だけを求めます）。
 *
 * このファイルに合言葉や個人の情報は入っていません。合言葉は setup を実行したときに作られ、
 * このスクリプトのプロパティにだけ保存されます。
 */
var VERSION = 2;
var TOMBSTONE_DAYS = 30; /* 削除の印を残しておく日数（ほかの PC に削除を伝えるため） */
var GCAL_PAST_DAYS = 31, GCAL_AHEAD_DAYS = 120; /* Google カレンダーから読む範囲（今日から前後の日数） */

/* シートと列。[見出し, 項目名, 種類]（種類：bool＝チェックボックス、num＝数値、なし＝文字） */
var SHEETS = {
  tasks: { name: 'タスク', cols: [
    ['id', 'id'], ['種類', 'category'], ['名前', 'text'], ['優先度', 'priority'], ['予定', 'scheduled_at'], ['期限', 'due'],
    ['完了', 'done', 'bool'], ['進捗', 'progress'], ['ラインコード', 'line_code'], ['機番', 'machine_number'], ['依頼No.', 'request_no'],
    ['メモ', 'memo'], ['並び順', 'order', 'num'], ['作成', 'created_at'], ['完了日時', 'completed_at'], ['更新', 'updated_at'],
    ['削除', 'deleted', 'bool'], ['その他', '_json']] },
  routines: { name: '毎日のチェック', cols: [
    ['id', 'id'], ['名前', 'text'], ['チェック', 'checked', 'bool'], ['並び順', 'order', 'num'], ['更新', 'updated_at'],
    ['削除', 'deleted', 'bool'], ['その他', '_json']] },
  notes: { name: 'ノート', cols: [
    ['id', 'id'], ['タイトル', 'title'], ['種類', 'type'], ['本文', 'body'], ['固定', 'pinned', 'bool'], ['固定順', 'pin_order', 'num'],
    ['作成', 'created_at'], ['更新', 'updated_at'], ['削除', 'deleted', 'bool'], ['その他', '_json']] },
  events: { name: '予定', cols: [
    ['id', 'id'], ['タイトル', 'title'], ['日時', 'start_at'], ['詳細', 'details'], ['作成', 'created_at'], ['更新', 'updated_at'],
    ['削除', 'deleted', 'bool'], ['その他', '_json']] },
  history: { name: 'チェックの記録', cols: [
    ['日付', 'id'], ['完了数', 'completed', 'num'], ['件数', 'total', 'num'], ['更新', 'updated_at'], ['削除', 'deleted', 'bool'], ['その他', '_json']] },
  links: { name: 'リンク', cols: [
    ['id', 'id'], ['名前', 'title'], ['URL', 'url'], ['グループ', 'group'], ['並び順', 'order', 'num'], ['作成', 'created_at'], ['更新', 'updated_at'],
    ['削除', 'deleted', 'bool'], ['その他', '_json']] }
};

/** 最初に 1 回だけ実行する：シートを作り、合言葉を作って実行ログに表示する */
function setup() {
  var ss = SpreadsheetApp.getActive();
  Object.keys(SHEETS).forEach(function (k) { sheetFor_(k); });
  var blank = ss.getSheetByName('シート1');
  if (blank && blank.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(blank);
  var props = PropertiesService.getScriptProperties();
  var key = props.getProperty('KEY');
  if (!key) { key = Utilities.getUuid().replace(/-/g, ''); props.setProperty('KEY', key); }
  console.log('合言葉：' + key);
}

/** 合言葉をもう一度表示する */
function showKey() { console.log('合言葉：' + PropertiesService.getScriptProperties().getProperty('KEY')); }

/** 合言葉を作り直す（漏れたかもしれないとき）。各ブラウザで新しい合言葉を入れ直す */
function changeKey() {
  var key = Utilities.getUuid().replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('KEY', key);
  console.log('新しい合言葉：' + key);
}

function doGet() { return ContentService.createTextOutput('業務ノートの同期用の窓口です。'); }

function doPost(e) {
  var res;
  try {
    var req = JSON.parse(e.postData.contents);
    var key = PropertiesService.getScriptProperties().getProperty('KEY');
    if (!key) res = { ok: false, error: 'setup' };
    else if (req.key !== key) res = { ok: false, error: 'key' };
    else res = sync_(req.changes || {});
  } catch (err) {
    res = { ok: false, error: String(err && err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(res)).setMimeType(ContentService.MimeType.JSON);
}

/* 届いた変更を反映し（新しい方を残す）、全件を返す */
function sync_(changes) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var out = {};
    Object.keys(SHEETS).forEach(function (k) { out[k] = apply_(k, changes[k] || []); });
    return { ok: true, version: VERSION, data: out, gcal: gcal_() };
  } finally {
    lock.releaseLock();
  }
}

function apply_(k, list) {
  var def = SHEETS[k], sh = sheetFor_(k), map = {}, order = [];
  readAll_(sh, def).forEach(function (r) { if (!map[r.item.id]) order.push(r.item.id); map[r.item.id] = r; });
  var adds = [];
  list.forEach(function (it) {
    if (!it || it.id === undefined || it.id === null || it.id === '') return;
    it.id = String(it.id);
    var cur = map[it.id];
    if (!cur) { cur = { row: 0, item: it }; map[it.id] = cur; order.push(it.id); adds.push(cur); return; }
    if (String(it.updated_at || '') >= String(cur.item.updated_at || '')) {
      cur.item = it;
      if (cur.row) writeRows_(sh, def, cur.row, [it]);
    }
  });
  if (adds.length) {
    var start = sh.getLastRow() + 1;
    writeRows_(sh, def, start, adds.map(function (a) { return a.item; }));
    adds.forEach(function (a, i) { a.row = start + i; });
  }
  /* 古い削除の印を片付ける */
  var cutoff = stamp_(new Date(Date.now() - TOMBSTONE_DAYS * 86400000));
  var old = order.filter(function (id) { var r = map[id]; return r.item.deleted && String(r.item.updated_at || '') < cutoff; });
  old.map(function (id) { return map[id].row; }).sort(function (a, b) { return b - a; }).forEach(function (row) { sh.deleteRow(row); });
  var gone = {}; old.forEach(function (id) { gone[id] = true; });
  return order.filter(function (id) { return !gone[id]; }).map(function (id) { return map[id].item; });
}

/* Google カレンダー（既定のカレンダー）の予定を読む。5 分間は前の結果を使う */
function gcal_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('gcal');
  if (hit) { try { return JSON.parse(hit); } catch (e) {} }
  var out;
  try {
    var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone(), now = Date.now();
    var from = new Date(now - GCAL_PAST_DAYS * 86400000), to = new Date(now + GCAL_AHEAD_DAYS * 86400000);
    var f = function (d, all) { return Utilities.formatDate(d, tz, all ? 'yyyy-MM-dd' : 'yyyy-MM-dd HH:mm'); };
    out = { ok: true, events: CalendarApp.getDefaultCalendar().getEvents(from, to).slice(0, 600).map(function (ev) {
      var all = ev.isAllDayEvent();
      return { title: ev.getTitle(), all_day: all, start: f(all ? ev.getAllDayStartDate() : ev.getStartTime(), all), end: f(all ? ev.getAllDayEndDate() : ev.getEndTime(), all), location: ev.getLocation() || '' };
    }) };
  } catch (err) {
    out = { ok: false, error: String(err && err.message || err) };
  }
  try { cache.put('gcal', JSON.stringify(out), out.ok ? 300 : 60); } catch (e) {}
  return out;
}

function sheetFor_(k) {
  var def = SHEETS[k], ss = SpreadsheetApp.getActive(), sh = ss.getSheetByName(def.name);
  if (sh) return sh;
  sh = ss.insertSheet(def.name);
  sh.getRange(1, 1, 1, def.cols.length).setValues([def.cols.map(function (c) { return c[0]; })]).setFontWeight('bold');
  sh.setFrozenRows(1);
  return sh;
}

function readAll_(sh, def) {
  var n = sh.getLastRow() - 1;
  if (n < 1) return [];
  var tz = SpreadsheetApp.getActive().getSpreadsheetTimeZone();
  return sh.getRange(2, 1, n, def.cols.length).getValues().map(function (row, i) {
    return { row: i + 2, item: toItem_(def, row, tz) };
  }).filter(function (r) { return r.item.id !== ''; });
}

function toItem_(def, row, tz) {
  var it = {}, last = def.cols.length - 1;
  try { it = JSON.parse(row[last] || '{}') || {}; } catch (e) { it = {}; }
  def.cols.forEach(function (c, i) {
    var f = c[1], v = row[i];
    if (f === '_json') return;
    if (c[2] === 'bool') {
      var on = v === true || v === 'TRUE' || v === 'true';
      if (f === 'deleted') { if (on) it.deleted = true; else delete it.deleted; } else it[f] = on;
    } else if (c[2] === 'num') {
      if (v === '' || v === null || isNaN(Number(v))) delete it[f]; else it[f] = Number(v);
    } else if (v instanceof Date) {
      var hm = Utilities.formatDate(v, tz, 'HH:mm');
      it[f] = Utilities.formatDate(v, tz, 'yyyy-MM-dd') + (hm === '00:00' ? '' : ' ' + hm);
    } else {
      if (v === null || v === undefined || v === '') delete it[f]; else it[f] = String(v);
    }
  });
  return it;
}

function toRow_(def, it) {
  var known = {}, extra = {}, has = false;
  def.cols.forEach(function (c) { known[c[1]] = true; });
  Object.keys(it).forEach(function (f) { if (!known[f]) { extra[f] = it[f]; has = true; } });
  return def.cols.map(function (c) {
    var f = c[1], v = it[f];
    if (f === '_json') return has ? JSON.stringify(extra) : '';
    if (c[2] === 'bool') return v === true;
    if (c[2] === 'num') return v === undefined || v === null || v === '' ? '' : Number(v);
    return v === undefined || v === null ? '' : String(v);
  });
}

function writeRows_(sh, def, start, items) {
  var n = items.length;
  if (!n) return;
  var formats = def.cols.map(function (c) { return c[2] === 'num' ? '0' : c[2] === 'bool' ? 'General' : '@'; });
  var range = sh.getRange(start, 1, n, def.cols.length);
  range.setNumberFormats(items.map(function () { return formats; }));
  def.cols.forEach(function (c, i) { if (c[2] === 'bool') sh.getRange(start, i + 1, n, 1).insertCheckboxes(); });
  range.setValues(items.map(function (it) { return toRow_(def, it); }));
}

function stamp_(d) { return Utilities.formatDate(d, SpreadsheetApp.getActive().getSpreadsheetTimeZone(), "yyyy-MM-dd'T'HH:mm:ss"); }

/** シートを手で直したとき：その行の「更新」を今の時刻にする（新しい行には id も付ける） */
function onEdit(e) {
  if (!e || !e.range) return;
  var sh = e.range.getSheet(), def = null;
  Object.keys(SHEETS).forEach(function (k) { if (SHEETS[k].name === sh.getName()) def = SHEETS[k]; });
  if (!def) return;
  var upCol = 0;
  def.cols.forEach(function (c, i) { if (c[1] === 'updated_at') upCol = i + 1; });
  var r0 = Math.max(2, e.range.getRow()), r1 = e.range.getRow() + e.range.getNumRows() - 1;
  if (r1 < r0) return;
  var c0 = e.range.getColumn(), c1 = c0 + e.range.getNumColumns() - 1;
  if (c0 === upCol && c1 === upCol) return;
  var now = stamp_(new Date()), n = r1 - r0 + 1;
  var rows = sh.getRange(r0, 1, n, def.cols.length).getValues();
  var ids = [], ups = [];
  rows.forEach(function (row) {
    var filled = row.some(function (v, i) { return i > 0 && v !== '' && v !== false && v !== null; });
    var id = row[0];
    if (id === '' && filled && def.cols[0][1] === 'id') id = Utilities.getUuid().replace(/-/g, '').slice(0, 12);
    ids.push([id]); ups.push([id === '' ? '' : now]);
  });
  sh.getRange(r0, 1, n, 1).setNumberFormat('@').setValues(ids);
  sh.getRange(r0, upCol, n, 1).setNumberFormat('@').setValues(ups);
}
