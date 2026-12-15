'use strict';
/**
 * BubbleMusic 后端：练习数据接收与管理接口。
 *
 * 部署在 CloudBase Event Function（function_v2 / Nodejs24），通过 HTTP 访问服务
 * 把 /api/* 映射到本函数。数据落在 CloudBase PostgreSQL，用 REST 网关 + 服务端
 * API Key（管理员身份，绕过 RLS）访问；客户端不直连数据库。
 *
 * 路由：
 *   POST /api/practice-rounds/batch   接收一轮/多轮记录，按 (pid,id) 去重
 *   POST /api/visit                   初始化参与者与会话（可选）
 *   GET  /api/admin/rounds            筛选 + 分页明细（需 X-Admin-Token）
 *   GET  /api/admin/summary           汇总（需 X-Admin-Token）
 *   GET  /api/admin/export.csv        按筛选导出 CSV（需 X-Admin-Token）
 *
 * 安全：不回显 event.headers / process.env / context；错误统一 JSON。
 */

const ENV_ID = process.env.TCB_ENV || process.env.SCB_ENV || 'critical-sheep-d5ghp94amcf412877';
// 服务端 API Key 分三段注入（单段过长会触发部署工具参数限制），此处拼回。
const API_KEY = (process.env.CBK0 || '') + (process.env.CBK1 || '') + (process.env.CBK2 || '') || process.env.CLOUDBASE_APIKEY || '';
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const PG_BASE = `https://${ENV_ID}.api.tcloudbasegateway.com/v1/rdb/rest`;

const MAX_BODY = 2 * 1024 * 1024; // 2MB
const MAX_RECORDS = 100;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, X-Admin-Token',
};

function json(statusCode, data, extraHeaders) {
  return {
    statusCode,
    headers: Object.assign(
      { 'Content-Type': 'application/json; charset=utf-8' },
      CORS_HEADERS,
      extraHeaders || {},
    ),
    body: JSON.stringify(data),
  };
}

/** 兼容 HTTP 访问触发与直接 invoke 两种形态 */
function normalizeEvent(event) {
  const e = event || {};
  const httpMethod = String(e.httpMethod || (e.requestContext && e.requestContext.httpMethod) || 'GET').toUpperCase();
  let path = String(e.path || (e.requestContext && e.requestContext.path) || '');
  if (!path && e.pathParameters && e.pathParameters.path) path = String(e.pathParameters.path);
  let body = e.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  if (!body || typeof body !== 'object') body = {};
  const headers = {};
  const rawHeaders = e.headers || {};
  Object.keys(rawHeaders).forEach((k) => { headers[k.toLowerCase()] = rawHeaders[k]; });
  return { httpMethod, path, body, headers, query: e.queryStringParameters || {} };
}

function headerValue(headers, name) {
  const v = headers[String(name).toLowerCase()];
  return Array.isArray(v) ? v[0] : v;
}

/** 调 PG REST 网关 */
async function pg(table, { method = 'GET', query = {}, body, prefer, acceptSingle } = {}) {
  if (!API_KEY) throw new Error('SERVER_KEY_MISSING');
  const url = new URL(`${PG_BASE}/${table}`);
  Object.keys(query).forEach((k) => {
    if (query[k] !== undefined && query[k] !== null && query[k] !== '') url.searchParams.set(k, query[k]);
  });
  const headers = { Authorization: `Bearer ${API_KEY}`, 'Content-Type': 'application/json' };
  if (prefer) headers['Prefer'] = prefer;
  if (acceptSingle) headers['Accept'] = 'application/vnd.pgrst.object+json';
  const init = { method, headers };
  if (body !== undefined) init.body = JSON.stringify(body);
  const res = await fetch(url.toString(), init);
  const text = await res.text();
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  return { ok: res.ok, status: res.status, data, headers: { 'content-range': res.headers.get('content-range') } };
}

function num(v, fallback = null) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

/** 把前端记录（驼峰）映射成practice_rounds的行 */
function toRow(rec) {
  const pid = String(rec.pid || '');
  const rid = String(rec.id || '');
  const rating = rec.rating && typeof rec.rating === 'object' ? rec.rating : null;
  return {
    id: `${pid}_${rid}`,
    pid,
    sid: rec.sid ? String(rec.sid) : null,
    round_id: rid,
    at: num(rec.at, Date.now()),
    received_at: Date.now(),
    schema_version: num(rec.schemaVersion, 2),
    lesson: rec.lesson ?? null,
    level: num(rec.level),
    step_id: rec.stepId ?? null,
    title: rec.title ?? null,
    version: rec.version ?? null,
    exercise: rec.exercise ?? null,
    source_round: rec.sourceRound ?? null,
    mode: rec.mode ?? null,
    hint: rec.hint ?? null,
    bpm: num(rec.bpm),
    attempt: num(rec.attempt),
    from: num(rec.from, 0),
    total: num(rec.total),
    hits: num(rec.hits),
    misses: num(rec.misses),
    extras: num(rec.extras),
    duration_hits: num(rec.durationHits),
    mean_abs: num(rec.meanAbs),
    avg_offset: num(rec.avgOffset),
    shift: num(rec.shift),
    correct_rate: num(rec.correctRate),
    passed: typeof rec.passed === 'boolean' ? rec.passed : null,
    issue: rec.issue ?? null,
    precision: rec.precision ?? null,
    experience: rec.experience ?? 'unknown',
    device_type: rec.deviceType ?? 'unknown',
    input_methods: Array.isArray(rec.inputMethods) ? rec.inputMethods : [],
    rating_difficulty: rating ? num(rating.difficulty) : null,
    rating_hint_helpful: rating && rating.hintHelpful != null ? num(rating.hintHelpful) : null,
    quick_id: rec.quickId ?? null,
    quick_phase: rec.quickPhase ?? null,
    quick_step: num(rec.quickStep),
    record: rec,
  };
}

function validRecord(rec) {
  if (!rec || typeof rec !== 'object') return false;
  if (!rec.pid || !rec.id) return false;
  if (!Array.isArray(rec.targets) || !Array.isArray(rec.events)) return false;
  if (!Number.isFinite(Number(rec.total)) || !Number.isFinite(Number(rec.hits))) return false;
  if (Number(rec.hits) + Number(rec.misses) > Number(rec.total) + 1) return false;
  return true;
}

/** 批量接收：新记录插入，重复 id 忽略；带评价的重复 id 只更新评价字段 */
async function batch(body) {
  const records = Array.isArray(body.records) ? body.records : [];
  if (!Number.isFinite(Number(body.schemaVersion))) {
    return json(400, { ok: false, error: 'schemaVersion required' });
  }
  if (records.length === 0) return json(200, { ok: true, acceptedIds: [], duplicateIds: [], rejected: [] });
  if (records.length > MAX_RECORDS) return json(413, { ok: false, error: 'too many records' });

  const acceptedIds = [];
  const duplicateIds = [];
  const rejected = [];

  for (const rec of records) {
    if (!validRecord(rec)) { rejected.push({ id: rec && rec.id, reason: 'invalid' }); continue; }
    const row = toRow(rec);
    const hasRating = !!(rec.rating && typeof rec.rating === 'object');

    // 先看是否已存在（主键 id）
    const found = await pg('practice_rounds', {
      method: 'GET',
      query: { id: `eq.${row.id}`, select: 'id,rating_difficulty,rating_hint_helpful', limit: 1 },
    });
    const exists = found.ok && Array.isArray(found.data) && found.data.length > 0;

    if (!exists) {
      const ins = await pg('practice_rounds', {
        method: 'POST',
        body: row,
        prefer: 'resolution=ignore-duplicates,return=minimal',
      });
      if (ins.ok || ins.status === 409) acceptedIds.push(rec.id);
      else rejected.push({ id: rec.id, reason: 'insert_failed', status: ins.status });
    } else if (hasRating) {
      // 评价补写：只更新评价两列，不动其他字段
      const upd = await pg('practice_rounds', {
        method: 'PATCH',
        query: { id: `eq.${row.id}` },
        body: {
          rating_difficulty: row.rating_difficulty,
          rating_hint_helpful: row.rating_hint_helpful,
          record: row.record,
        },
        prefer: 'return=minimal',
      });
      if (upd.ok) acceptedIds.push(rec.id);
      else rejected.push({ id: rec.id, reason: 'rating_update_failed', status: upd.status });
    } else {
      duplicateIds.push(rec.id);
    }

    // 顺带 upsert 参与者与会话（失败不影响轮次结果）
    await touchParticipant(row);
    if (row.sid) await touchSession(row);
  }

  return json(200, { ok: true, acceptedIds, duplicateIds, rejected });
}

async function touchParticipant(row) {
  const exists = await pg('participants', { method: 'GET', query: { pid: `eq.${row.pid}`, select: 'pid', limit: 1 } });
  if (exists.ok && Array.isArray(exists.data) && exists.data.length) {
    await pg('participants', { method: 'PATCH', query: { pid: `eq.${row.pid}` }, body: { experience: row.experience, updated_at: row.received_at }, prefer: 'return=minimal' });
  } else {
    await pg('participants', { method: 'POST', body: { pid: row.pid, experience: row.experience, first_seen: row.at, updated_at: row.received_at }, prefer: 'resolution=ignore-duplicates,return=minimal' });
  }
}

async function touchSession(row) {
  const sid = row.sid;
  const exists = await pg('sessions', { method: 'GET', query: { sid: `eq.${sid}`, select: 'sid', limit: 1 } });
  if (exists.ok && Array.isArray(exists.data) && exists.data.length) {
    await pg('sessions', { method: 'PATCH', query: { sid: `eq.${sid}` }, body: { input_methods: row.input_methods, updated_at: row.received_at }, prefer: 'return=minimal' });
  } else {
    await pg('sessions', { method: 'POST', body: { sid, pid: row.pid, device_type: row.device_type, input_methods: row.input_methods, started_at: row.at, updated_at: row.received_at }, prefer: 'resolution=ignore-duplicates,return=minimal' });
  }
}

async function visit(body) {
  const pid = String(body.pid || '');
  const sid = String(body.sid || '');
  if (!pid) return json(400, { ok: false, error: 'pid required' });
  const now = Date.now();
  await touchParticipant({ pid, experience: body.experience || 'unknown', at: now, received_at: now });
  if (sid) await touchSession({ sid, pid, device_type: body.deviceType || 'unknown', input_methods: Array.isArray(body.inputMethods) ? body.inputMethods : [], at: now, received_at: now });
  return json(200, { ok: true });
}

function requireAdmin(headers) {
  if (!ADMIN_TOKEN) return false;
  return headerValue(headers, 'x-admin-token') === ADMIN_TOKEN;
}

/** 公共筛选条件 -> PG query */
function filterQuery(q) {
  const out = { select: '*', order: 'at.desc' };
  const eqFields = ['pid', 'lesson', 'level', 'version', 'mode', 'precision', 'step_id', 'quick_id', 'exercise'];
  eqFields.forEach((f) => { if (q[f]) out[f] = `eq.${q[f]}`; });
  if (q.quick === '1') out.quick_id = 'not.is.null';
  if (q.quick === '0') out.quick_id = 'is.null';
  if (q.from) out.at = `gte.${Date.parse(q.from)}`;
  if (q.to) out.at = `lte.${Date.parse(q.to)}`;
  return out;
}

async function adminRounds(q) {
  const query = filterQuery(q);
  const page = Math.max(0, num(q.page, 0));
  const size = Math.min(200, Math.max(1, num(q.size, 50)));
  query.limit = size;
  query.offset = page * size;
  const res = await pg('practice_rounds', { method: 'GET', query, prefer: 'count=exact' });
  const range = res.headers && res.headers['content-range'];
  return json(200, { ok: true, rows: res.ok ? res.data : [], page, size, range: range || null });
}

async function adminSummary(q) {
  const query = filterQuery(q);
  delete query.select; delete query.order; delete query.limit; delete query.offset;
  query.select = 'pid,level,hits,misses,extras,total,duration_hits,correct_rate,mean_abs,rating_difficulty,rating_hint_helpful';
  const res = await pg('practice_rounds', { method: 'GET', query, prefer: 'count=exact' });
  const rows = res.ok ? res.data : [];
  const uniq = new Set(rows.map((r) => r.pid));
  const avg = (xs) => {
    const a = xs.filter((x) => typeof x === 'number');
    return a.length ? Math.round((a.reduce((s, x) => s + x, 0) / a.length) * 100) / 100 : null;
  };
  const byLevel = {};
  rows.forEach((r) => {
    const k = r.level || '?';
    byLevel[k] = byLevel[k] || { rounds: 0, correctRate: [] };
    byLevel[k].rounds += 1;
    if (typeof r.correct_rate === 'number') byLevel[k].correctRate.push(r.correct_rate);
  });
  Object.keys(byLevel).forEach((k) => { byLevel[k].avgCorrectRate = avg(byLevel[k].correctRate); delete byLevel[k].correctRate; });
  return json(200, {
    ok: true,
    participants: uniq.size,
    rounds: rows.length,
    avgCorrectRate: avg(rows.map((r) => r.correct_rate)),
    avgMeanAbs: avg(rows.map((r) => r.mean_abs)),
    avgDifficulty: avg(rows.map((r) => r.rating_difficulty)),
    avgHintHelpful: avg(rows.map((r) => r.rating_hint_helpful)),
    byLevel,
  });
}

const CSV_COLS = [
  'id','pid','sid','round_id','at','received_at','schema_version','lesson','level','step_id','title','version','exercise','source_round',
  'mode','hint','bpm','attempt','from','total','hits','misses','extras','duration_hits','mean_abs','avg_offset','shift',
  'correct_rate','passed','issue','precision','experience','device_type','input_methods','rating_difficulty','rating_hint_helpful',
  'quick_id','quick_phase','quick_step','record',
];
function csvCell(v) {
  if (v === null || v === undefined) return '';
  // record 是 jsonb 对象/数组，序列化成紧凑 JSON；其余数组沿用空格拼接。
  const s = Array.isArray(v)
    ? (v.every((x) => x === null || typeof x !== 'object') ? v.join(' ') : JSON.stringify(v))
    : (typeof v === 'object' ? JSON.stringify(v) : String(v));
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
async function adminExport(q) {
  const query = filterQuery(q);
  query.select = CSV_COLS.join(',');
  query.limit = 10000;
  const res = await pg('practice_rounds', { method: 'GET', query });
  const rows = res.ok ? res.data : [];
  const lines = [CSV_COLS.join(',')];
  rows.forEach((r) => lines.push(CSV_COLS.map((c) => csvCell(r[c])).join(',')));
  const body = '\uFEFF' + lines.join('\n');
  return {
    statusCode: 200,
    headers: Object.assign({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="bubblemusic-rounds.csv"' }, CORS_HEADERS),
    body,
  };
}

/**
 * CloudBase HTTP 访问服务把请求体直接作为 event 传入，不透传 path/method/header/query。
 * 因此路由统一走 body.action，鉴权走 body.token；直接 invoke 也是同一形态。
 */
exports.main = async (event) => {
  const body = (event && typeof event === 'object' && !Array.isArray(event)) ? event : {};
  const action = String(body.action || '');

  try {
    if (action === 'health' || !action) {
      return json(200, { ok: true, service: 'bubblemusic-api' });
    }
    if (action === 'batch') {
      if (JSON.stringify(body).length > MAX_BODY) return json(413, { ok: false, error: 'body too large' });
      return await batch(body);
    }
    if (action === 'visit') {
      return await visit(body);
    }
    if (action.indexOf('admin.') === 0) {
      if (!ADMIN_TOKEN || body.token !== ADMIN_TOKEN) {
        return json(401, { ok: false, error: 'unauthorized' });
      }
      if (action === 'admin.rounds') return await adminRounds(body);
      if (action === 'admin.summary') return await adminSummary(body);
      if (action === 'admin.export') return await adminExport(body);
      return json(404, { ok: false, error: 'not found' });
    }
    return json(404, { ok: false, error: 'unknown action' });
  } catch (err) {
    const msg = err && err.message ? err.message : 'internal error';
    return json(500, { ok: false, error: msg });
  }
};
