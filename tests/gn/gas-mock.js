// Apps Script の模擬（Code.gs をそのまま動かす）
const vm = require('vm'), fs = require('fs'), crypto = require('crypto');
function pad(n) { return String(n).padStart(2, '0'); }
function fmt(d, tz, f) {
  return f.replace("'T'", 'T').replace('yyyy', d.getFullYear()).replace('MM', pad(d.getMonth() + 1)).replace('dd', pad(d.getDate()))
    .replace('HH', pad(d.getHours())).replace('mm', pad(d.getMinutes())).replace('ss', pad(d.getSeconds()));
}
function makeGas(file) {
  const sheets = [], props = {};
  function Sheet(name) {
    const sh = { name, rows: [] };
    sh.getName = () => name;
    sh.getLastRow = () => { let n = sh.rows.length; while (n && sh.rows[n - 1].every(v => v === '' || v === undefined)) n--; return n; };
    sh.setFrozenRows = () => {};
    sh.deleteRow = r => { sh.rows.splice(r - 1, 1); };
    sh.getRange = (r, c, nr = 1, nc = 1) => {
      const g = {
        getRow: () => r, getColumn: () => c, getNumRows: () => nr, getNumColumns: () => nc, getSheet: () => sh,
        getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => { const row = sh.rows[r - 1 + i] || []; const v = row[c - 1 + j]; return v === undefined ? '' : v; })),
        setValues: vals => { vals.forEach((row, i) => { while (sh.rows.length < r + i) sh.rows.push([]); row.forEach((v, j) => { sh.rows[r - 1 + i][c - 1 + j] = v; }); }); return g; },
        setNumberFormats: () => g, setNumberFormat: () => g, insertCheckboxes: () => g, setFontWeight: () => g
      };
      return g;
    };
    return sh;
  }
  const ss = {
    getSheetByName: n => sheets.find(s => s.name === n) || null,
    insertSheet: n => { const s = Sheet(n); sheets.push(s); return s; },
    deleteSheet: s => { sheets.splice(sheets.indexOf(s), 1); },
    getSheets: () => sheets.slice(),
    getSpreadsheetTimeZone: () => 'Asia/Tokyo'
  };
  sheets.push(Sheet('シート1'));
  const logs = [], cache = {}; let gcalEvents = [], gcalFail = false; let gcalExtra = [];
  /* Google ドライブの模擬（UrlFetchApp で呼ばれる Drive API） */
  const drive = {}; let dn = 0; const calls = [];
  const blob = str => ({ getBytes: () => Array.from(Buffer.from(str, 'utf8')).map(b => b > 127 ? b - 256 : b) });
  function resp(code, body, headers) { return { getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : Buffer.from(body).toString('utf8'), getContent: () => Array.from(Buffer.from(body)).map(b => b > 127 ? b - 256 : b), getHeaders: () => headers || {} }; }
  function fetchMock(url, o) {
    o = o || {}; const m = (o.method || 'get').toLowerCase(); calls.push(m + ' ' + url.replace(/\?.*/, ''));
    if (!/^Bearer /.test((o.headers || {}).Authorization || '')) return resp(401, '{}');
    let mm;
    if (m === 'post' && /\/upload\/drive\/v3\/files\?uploadType=multipart/.test(url)) {
      const buf = Buffer.from(o.payload.map(b => b & 255)); const txt = buf.toString('latin1');
      const meta = JSON.parse(Buffer.from(txt.split('\r\n\r\n')[1].split('\r\n--gnb')[0], 'latin1').toString('utf8'));
      const start = txt.indexOf('\r\n\r\n', txt.indexOf('Content-Type: image')) + 4, end = txt.lastIndexOf('\r\n--gnb--');
      const id = 'F' + (++dn); drive[id] = { meta, data: buf.slice(start, end), trashed: false }; return resp(200, JSON.stringify({ id }));
    }
    if (m === 'post' && /\/drive\/v3\/files\?/.test(url)) { const id = 'D' + (++dn); drive[id] = { meta: JSON.parse(o.payload), trashed: false }; return resp(200, JSON.stringify({ id })); }
    if ((mm = url.match(/\/drive\/v3\/files\/([\w-]+)(\?(.*))?$/))) {
      const f = drive[mm[1]]; if (!f) return resp(404, '{}');
      if (m === 'patch') { Object.assign(f, JSON.parse(o.payload)); return resp(200, '{}'); }
      if (/alt=media/.test(url)) return resp(200, f.data, { 'Content-Type': f.meta.mimeType });
      return resp(200, JSON.stringify({ id: mm[1], trashed: f.trashed }));
    }
    return resp(400, '{}');
  }
  const ctx = {
    SpreadsheetApp: { getActive: () => ss },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] || null, setProperty: (k, v) => { props[k] = v; } }) },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { createTextOutput: s => ({ content: s, setMimeType() { return this; } }), MimeType: { JSON: 'json' } },
    Utilities: { formatDate: fmt, getUuid: () => crypto.randomUUID(), newBlob: blob, base64Decode: b => Array.from(Buffer.from(b, 'base64')).map(x => x > 127 ? x - 256 : x), base64Encode: a => Buffer.from(a.map(x => x & 255)).toString('base64') },
    UrlFetchApp: { fetch: fetchMock }, ScriptApp: { getOAuthToken: () => 'tok' },
    CacheService: { getScriptCache: () => ({ get: k => cache[k] || null, put: (k, v) => { cache[k] = v; } }) },
    CalendarApp: (function () {
      const evs = l => l.map((e, i) => ({ getId: () => e.id || (e.title + i), getTitle: () => e.title, isAllDayEvent: () => !!e.all, getStartTime: () => e.s, getEndTime: () => e.e, getAllDayStartDate: () => e.s, getAllDayEndDate: () => e.e, getLocation: () => '' }));
      const cal = (name, sel, hid, get) => ({ getName: () => name, isSelected: () => sel, isHidden: () => hid, getEvents: () => { if (gcalFail) throw new Error('権限がありません'); return evs(get()); } });
      return {
        getDefaultCalendar: () => { if (gcalFail) throw new Error('権限がありません'); return cal('me@example.com', true, false, () => gcalEvents); },
        getAllCalendars: () => { if (gcalFail) throw new Error('権限がありません'); return [cal('me@example.com', true, false, () => gcalEvents), cal('friend@example.com', true, false, () => gcalExtra), cal('hidden@example.com', false, false, () => [{ title: '出さない予定', all: true, s: new Date(2026, 11, 20), e: new Date(2026, 11, 21) }])]; }
      };
    })(),
    console: { log: m => logs.push(m) }, JSON, Date, Math, Object, String, Number, isNaN
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  return { ctx, ss, sheets, props, logs, cache, drive, calls, setGcalExtra: l => { gcalExtra = l; Object.keys(cache).forEach(k => delete cache[k]); }, setGcal: (l, fail) => { gcalEvents = l; gcalFail = !!fail; Object.keys(cache).forEach(k => delete cache[k]); }, post: body => ctx.doPost({ postData: { contents: body } }).content };
}
module.exports = { makeGas };
