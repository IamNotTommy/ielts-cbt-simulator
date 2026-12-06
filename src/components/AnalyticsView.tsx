/** 学习分析看板：Band 趋势 / 正确率趋势 / 题型正确率 / 写作四维 / 错题状态。
 *  所有统计口径见 analytics.ts；图表下方都给文字摘要，颜色不是唯一信息载体。 */
import { useMemo } from 'react';
import {
  Bar, BarChart, CartesianGrid, Cell, LabelList, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import type { PracticeRecord } from '../lib/history';
import type { StoredTest } from '../lib/store';
import type { QuestionType } from '../types';
import {
  buildAccuracyTrend, buildBandTrend, buildSummary, buildTypeStats,
  buildWritingDimensionStats, filterRecords,
} from '../lib/analytics';
import { reviewStats } from '../lib/review';
import { loadLearningData } from '../lib/learningStore';
import { useI18n } from '../lib/i18n';
import { reviewTypeLabel } from '../lib/review';

export interface AnalyticsFilters {
  range: '30' | '90' | 'all';
  skill: 'all' | 'reading' | 'listening' | 'writing';
  testId: string;
  chartSkill: 'reading' | 'listening';
}

interface Props {
  records: PracticeRecord[];
  tests: StoredTest[];
  filters: AnalyticsFilters;
  onFiltersChange: (filters: AnalyticsFilters) => void;
  onClose: () => void;
  onOpenReview: (skill?: 'reading' | 'listening', type?: QuestionType) => void;
  onOpenWriting: () => void;
  embedded?: boolean;
}

type Range = AnalyticsFilters['range'];
type SkillFilter = AnalyticsFilters['skill'];

const fmtDur = (sec: number) => {
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return h ? `${h}h${m}m` : `${m}m`;
};
const dayLabel = (at: number) => `${new Date(at).getMonth() + 1}/${new Date(at).getDate()}`;
const pct = (v: number) => `${Math.round(v * 100)}%`;

const ChartEmpty = ({ text }: { text: string }) => <div className="an-empty">{text}</div>;

export default function AnalyticsView(p: Props) {
  const { t: tr, language } = useI18n();
  const { range, skill, testId, chartSkill } = p.filters;
  const setRange = (value: Range) => p.onFiltersChange({ ...p.filters, range: value });
  const setSkill = (value: SkillFilter) => p.onFiltersChange({ ...p.filters, skill: value });
  const setTestId = (value: string) => p.onFiltersChange({ ...p.filters, testId: value });
  const setChartSkill = (value: 'reading' | 'listening') => p.onFiltersChange({ ...p.filters, chartSkill: value });

  const filtered = useMemo(() => {
    const to = Date.now();
    const from = range === 'all' ? undefined : to - Number(range) * 24 * 60 * 60 * 1000;
    return filterRecords(p.records, {
      skill,
      testId: testId === 'all' ? undefined : testId,
      ...(from != null ? { from } : {}),
      to,
    });
  }, [p.records, range, skill, testId]);

  const summary = useMemo(() => buildSummary(filtered, skill === 'all' ? undefined : skill), [filtered, skill]);
  const effectiveSkill: 'reading' | 'listening' = skill === 'listening' ? 'listening' : skill === 'reading' ? 'reading' : chartSkill;
  const trendRecords = skill === 'writing' ? [] : filtered;
  const bandTrend = useMemo(() => buildBandTrend(trendRecords, effectiveSkill), [trendRecords, effectiveSkill]);
  const accTrend = useMemo(() => buildAccuracyTrend(trendRecords, effectiveSkill), [trendRecords, effectiveSkill]);
  const typeStats = useMemo(() => skill === 'writing' ? [] : buildTypeStats(filtered, skill === 'all' ? undefined : skill), [filtered, skill]);
  const writing = useMemo(() => buildWritingDimensionStats(filtered), [filtered]);
  const review = useMemo(() => reviewStats(loadLearningData().reviewItems), []);

  const bandData = bandTrend.map(x => ({ ...x, day: dayLabel(x.at) }));
  const accData = accTrend.map(x => ({ ...x, day: dayLabel(x.at), percent: Math.round(x.accuracy * 100) }));
  const typeData = typeStats.map(s => ({
    ...s,
    label: `${s.skill === 'reading' ? tr('阅读', 'Reading') : tr('听力', 'Listening')} · ${reviewTypeLabel(s.type, language)}`,
    percent: Math.round(s.accuracy * 100),
  }));

  return (
    <div className={p.embedded ? 'an-wrap gm-embedded' : 'an-wrap'}>
      {p.embedded ? (
        <div className="gm-subhead">
          <div>
            <h2>{tr('学习分析', 'Learning analytics')}</h2>
            <p>{tr('{count} 场练习', '{count} attempts', { count: filtered.length })}{summary.total ? tr(' · 累计 {count} 题', ' · {count} questions', { count: summary.total }) : ''}</p>
          </div>
        </div>
      ) : (
        <header className="iv-top">
          <button className="iv-back" onClick={p.onClose}>← {tr('返回', 'Back')}</button>
          <div className="iv-title">
            <b>{tr('学习分析', 'Learning analytics')}</b>
            <span>{tr('{count} 场练习', '{count} attempts', { count: filtered.length })}{summary.total ? tr(' · {count} 题', ' · {count} questions', { count: summary.total }) : ''}</span>
          </div>
        </header>
      )}

      <div className="an-filters">
        <label>
          {tr('时间', 'Date range')}
          <select value={range} onChange={e => setRange(e.target.value as Range)}>
            <option value="30">{tr('最近 30 天', 'Last 30 days')}</option>
            <option value="90">{tr('最近 90 天', 'Last 90 days')}</option>
            <option value="all">{tr('全部', 'All')}</option>
          </select>
        </label>
        <label>
          {tr('科目', 'Skill')}
          <select value={skill} onChange={e => setSkill(e.target.value as SkillFilter)}>
            <option value="all">{tr('全部科目', 'All skills')}</option>
            <option value="reading">{tr('阅读', 'Reading')}</option>
            <option value="listening">{tr('听力', 'Listening')}</option>
            <option value="writing">{tr('写作', 'Writing')}</option>
          </select>
        </label>
        <label>
          {tr('题包', 'Test pack')}
          <select value={testId} onChange={e => setTestId(e.target.value)}>
            <option value="all">{tr('全部题包', 'All test packs')}</option>
            {p.tests.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </label>
      </div>

      <div className="an-cards">
        <div className="an-card">
          <b>{summary.sessions}</b>
          <span>{tr('练习场次', 'Attempts')}</span>
        </div>
        <div className="an-card">
          <b>{fmtDur(summary.totalSec)}</b>
          <span>{tr('总练习时间', 'Total practice time')}</span>
        </div>
        <div className="an-card">
          <b>{summary.latestBand != null ? summary.latestBand.toFixed(1) : '—'}</b>
          <span>{tr('最近整卷 Band', 'Latest full-test Band')}</span>
        </div>
        <div className="an-card">
          <b>{summary.accuracy != null ? pct(summary.accuracy) : '—'}</b>
          <span>{tr('平均正确率', 'Average accuracy')}</span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="an-empty an-empty-big">
          <p>{tr('当前筛选下还没有练习记录。', 'No practice records match these filters.')}</p>
          <p>{tr('做完一套并交卷后，这里会显示趋势、题型正确率与写作四维。', 'Submit a practice test to see trends, accuracy by question type and Writing criteria here.')}</p>
        </div>
      ) : (
        <>
          <section className="an-panel">
            <div className="an-panel-head">
              <h3>{tr('Band 趋势（仅整卷）', 'Band trend (full tests only)')}</h3>
              {skill === 'all' && (
                <div className="an-tabs">
                  <button className={chartSkill === 'reading' ? 'on' : ''} onClick={() => setChartSkill('reading')}>{tr('阅读', 'Reading')}</button>
                  <button className={chartSkill === 'listening' ? 'on' : ''} onClick={() => setChartSkill('listening')}>{tr('听力', 'Listening')}</button>
                </div>
              )}
            </div>
            {bandData.length < 2 ? (
              <ChartEmpty text={bandData.length === 1
                ? tr('只有 1 个有效整卷成绩（Band {band}），再积累一场才能画趋势。', 'Only one valid full-test score (Band {band}); another attempt is needed for a trend.', { band: bandData[0].band?.toFixed(1) ?? '—' })
                : tr('还没有整卷成绩。单篇/单 Section 练习不生成 Band，请看下面的正确率趋势。', 'No full-test scores yet. Single passages or Sections do not produce a Band; see the accuracy trend below.')} />
            ) : (
              <>
                <div className="an-chart">
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={bandData} margin={{ top: 8, right: 16, bottom: 0, left: -18 }}>
                      <CartesianGrid stroke="#e1e6ef" strokeDasharray="3 3" />
                      <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                      <YAxis domain={[4, 9]} ticks={[4, 5, 5.5, 6, 6.5, 7, 7.5, 8, 9]} tick={{ fontSize: 12 }} />
                      <Tooltip
                        formatter={(v: number) => [`Band ${Number(v).toFixed(1)}`, tr('整卷', 'Full test')]}
                        labelFormatter={(_l, payload) => payload?.[0]?.payload?.day ?? ''}
                      />
                      <Line type="monotone" dataKey="band" stroke="#0b57d0" strokeWidth={2.5} dot={{ r: 3.5, fill: '#0b57d0' }} connectNulls />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="an-caption">
                  {tr('基于最近 {count} 场整卷{skill}成绩。单篇与单 Section 不计入 Band。', 'Based on the latest {count} full {skill} tests. Single passages and Sections are excluded from Band.', { count: bandData.length, skill: effectiveSkill === 'reading' ? tr('阅读', 'Reading') : tr('听力', 'Listening') })}
                </p>
              </>
            )}
          </section>

          <section className="an-panel">
            <div className="an-panel-head">
              <h3>{tr('正确率趋势', 'Accuracy trend')}</h3>
            </div>
            {accData.length === 0 ? (
              <ChartEmpty text={tr('还没有可用于统计正确率的记录。', 'No records are available for accuracy statistics yet.')} />
            ) : (
              <>
                <div className="an-chart">
                  <ResponsiveContainer width="100%" height={200}>
                    <LineChart data={accData} margin={{ top: 8, right: 16, bottom: 0, left: -18 }}>
                      <CartesianGrid stroke="#e1e6ef" strokeDasharray="3 3" />
                      <XAxis dataKey="day" tick={{ fontSize: 12 }} />
                      <YAxis domain={[0, 100]} tick={{ fontSize: 12 }} unit="%" />
                      <Tooltip formatter={(v: number) => [`${v}%`, tr('正确率', 'Accuracy')]} />
                      <Line type="monotone" dataKey="percent" stroke="#146c2e" strokeWidth={2.5} dot={{ r: 3.5, fill: '#146c2e' }} />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                <p className="an-caption">
                  {tr('基于 {attempts} 场练习、{count} 题（含未答）；{skill}单独统计。', 'Based on {attempts} attempts and {count} questions (including unanswered); {skill} is counted separately.', { attempts: accData.length, count: accTrend.reduce((n, x) => n + x.total, 0), skill: effectiveSkill === 'reading' ? tr('阅读', 'Reading') : tr('听力', 'Listening') })}
                </p>
              </>
            )}
          </section>

          <section className="an-panel">
            <div className="an-panel-head">
              <h3>{tr('题型正确率', 'Accuracy by question type')}</h3>
              <small>{tr('点击条形可直接进入错题复盘', 'Select a bar to open mistake review')}</small>
            </div>
            {typeData.length === 0 ? (
              <ChartEmpty text={tr('还没有带题型的新记录。旧记录没有题型字段，不做猜测；新交卷的记录会补齐。', 'No new records include question types. Older records are not inferred; newly submitted attempts will include them.')} />
            ) : (
              <>
                <div className="an-chart an-chart-tall">
                  <ResponsiveContainer width="100%" height={Math.max(180, typeData.length * 34)}>
                    <BarChart data={typeData} layout="vertical" margin={{ top: 4, right: 46, bottom: 4, left: 8 }}>
                      <CartesianGrid stroke="#eef1f4" horizontal={false} />
                      <XAxis type="number" domain={[0, 100]} unit="%" tick={{ fontSize: 12 }} />
                      <YAxis type="category" dataKey="label" width={190} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(v: number, _n, item) => [`${v}%（${item?.payload?.correct}/${item?.payload?.total} ${tr('题', 'questions')}）`, tr('正确率', 'Accuracy')]} />
                      <Bar dataKey="percent" barSize={16} radius={[0, 6, 6, 0]} onClick={(d: { payload?: { skill: 'reading' | 'listening'; type: QuestionType } }) => {
                        if (d?.payload) p.onOpenReview(d.payload.skill, d.payload.type);
                      }}>
                        {typeData.map(d => (
                          <Cell key={d.label} fill={d.percent < 60 ? '#b3261e' : d.percent < 80 ? '#b06000' : '#146c2e'} cursor="pointer" />
                        ))}
                        <LabelList dataKey="percent" position="right" formatter={(v: number) => `${v}%`} style={{ fontSize: 11, fill: '#575b5f' }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="an-caption">
                  {tr('基于有题型记录的 {count} 题中的可统计部分；样本题数见条形末尾的百分比与提示。未答题计入总数、不计入正确。', 'Based on the measurable portion of {count} questions with type data. Unanswered questions count toward the total but not as correct.', { count: summary.total })}
                </p>
              </>
            )}
          </section>

          <section className="an-panel">
            <div className="an-panel-head">
              <h3>{tr('写作四维平均', 'Writing criteria averages')}</h3>
              <button className="link-btn" onClick={p.onOpenWriting}>{tr('去看写作详情 →', 'View writing details →')}</button>
            </div>
            {writing.every(w => w.samples === 0) ? (
              <ChartEmpty text={tr('完成并判改写作后生成四维分析。', 'Complete and grade Writing to generate criterion analysis.')} />
            ) : (
              <>
                <div className="an-chart">
                  <ResponsiveContainer width="100%" height={190}>
                    <BarChart
                      data={writing.map(w => ({ ...w, label: w.dim === 'ta' ? 'TA/TR' : w.dim.toUpperCase() }))}
                      layout="vertical"
                      margin={{ top: 4, right: 40, bottom: 4, left: 8 }}
                    >
                      <CartesianGrid stroke="#eef1f4" horizontal={false} />
                      <XAxis type="number" domain={[0, 9]} tick={{ fontSize: 12 }} />
                      <YAxis type="category" dataKey="label" width={70} tick={{ fontSize: 12 }} />
                      <Tooltip formatter={(v: number) => [Number(v).toFixed(1), tr('平均分', 'Average')]} />
                      <Bar dataKey="avg" fill="#0b57d0" barSize={18} radius={[0, 6, 6, 0]}>
                        <LabelList dataKey="avg" position="right" formatter={(v: number) => Number(v).toFixed(1)} style={{ fontSize: 11, fill: '#575b5f' }} />
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
                <p className="an-caption">
                  {tr('基于 {count} 个 Task 的判改结果；修改稿成绩不纳入原场次趋势。', 'Based on grading results from {count} Tasks; revised drafts are excluded from attempt trends.', { count: writing[0]?.samples ?? 0 })}
                </p>
              </>
            )}
          </section>
        </>
      )}

      <section className="an-panel an-review">
        <div className="an-panel-head">
          <h3>{tr('错题状态', 'Mistake status')}</h3>
          <button className="as-secondary" onClick={() => p.onOpenReview()}>{tr('打开错题复盘', 'Open mistake review')}</button>
        </div>
        <div className="an-review-stats">
          <button onClick={() => p.onOpenReview()}><b>{review.pending}</b><span>{tr('待复盘', 'To review')}</span></button>
          <button onClick={() => p.onOpenReview()}><b>{review.learning}</b><span>{tr('仍需复习', 'Still learning')}</span></button>
          <button onClick={() => p.onOpenReview()}><b>{review.mastered}</b><span>{tr('已掌握', 'Mastered')}</span></button>
        </div>
      </section>

      <p className="affil-note">
        {tr('统计口径：Band 只用整卷成绩；正确率含单篇/单 Section；Full length 的听力与阅读分别统计，时长不重复计算。', 'Band uses full tests only; accuracy includes single passages and Sections. Listening and Reading in a full test are counted separately without duplicating time.')}
      </p>
    </div>
  );
}
