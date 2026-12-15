// 「전체 백업 (JSON)」 파일을 분석해 결론을 글로 출력한다.
// node tools/analyze-backup.mjs <backup.json> [today YYYY-MM-DD] [--json]
import { readFileSync } from 'node:fs';
import { analyze, SOURCES } from '../js/analysis/insights.js';
import { BUILTIN_EXERCISES, normalizeCustom } from '../js/data/exerciseDb.js';
import { dateKey } from '../js/utils/date.js';

const [, , file, todayArg, flag] = process.argv;
if (!file) { console.error('사용법: node tools/analyze-backup.mjs <backup.json> [YYYY-MM-DD] [--json]'); process.exit(1); }
const data = JSON.parse(readFileSync(file, 'utf8'));
const today = todayArg && /^\d{4}-\d{2}-\d{2}$/.test(todayArg) ? todayArg : dateKey(new Date());
const custom = (data.custom || []).map(normalizeCustom);
const lookup = id => BUILTIN_EXERCISES.find(e => e.id === id) || custom.find(e => e.id === id) || null;
const res = analyze({ sessions: data.sessions || [], body: data.body || [], settings: data.settings || {}, profile: data.profile || {} }, { today, exLookup: lookup });

if (flag === '--json' || todayArg === '--json') { console.log(JSON.stringify(res, null, 1)); process.exit(0); }

const icon = { warn: '⚠️', info: 'ℹ️', good: '✅' };
const out = [];
out.push(`# 운동 분석 (${today} 기준)`);
if (!res.ready) { out.push(res.findings[0].body); console.log(out.join('\n')); process.exit(0); }
const c = res.stats.consistency;
out.push(`운동한 날 ${c.trainingDays}일 · 첫 기록 ${c.firstDay} · 최근 8주 평균 주 ${c.avg}일 (목표 ${c.goal}일)`);
out.push('\n## 이번 주 할 일');
res.actions.forEach((a, i) => out.push(`${i + 1}. ${a.title}`));
out.push('\n## 근육별 주간 세트 (최근 4주 평균, 보조근 0.5)');
res.stats.volume.filter(v => v.avg4w > 0).forEach(v => out.push(`- ${v.ko}: ${v.avg4w}세트/주 · 주 ${v.freq4w}회 · 한 세션 최대 ${v.maxSession} · 이번 주 ${v.week}`));
out.push('\n## 종목 추세 (최근 8주 추정 1RM)');
res.stats.lifts.filter(l => l.trend.status !== 'sparse').forEach(l => out.push(`- ${l.name}: ${l.trend.status} · ${l.trend.level}kg · 주 ${l.trend.pctWeek > 0 ? '+' : ''}${l.trend.pctWeek}% · 마지막 갱신 ${l.trend.lastPrDay}`));
out.push('\n## 결론');
res.findings.forEach(f => {
  out.push(`\n### ${icon[f.level]} [${f.area}] ${f.title}`);
  out.push(f.body);
  if (f.sources.length) out.push(`근거: ${f.sources.map(s => SOURCES[s].short).join(' · ')}`);
});
console.log(out.join('\n'));
