import { useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import type { StoredTest } from '../lib/store';
import type { GradeRow } from '../lib/scoring';
import { fmtTime, roundBand } from '../lib/scoring';
import type { QuestionType } from '../types';
import { useI18n } from '../lib/i18n';

interface Props {
  test: StoredTest;
  rows: GradeRow[];            // 逐题（不含标准答案原文）
  score: number;
  total: number;
  band: number | null;         // 阅读 Band（非整卷 null）
  times: Record<number, number>;
  flagged?: Record<number, boolean>;
  readingDone: boolean;
  listeningDone?: boolean;
  listeningBand?: number | null;
  detail2?: { label: string; rows: GradeRow[]; score: number; total: number; times: Record<number, number> };
  writingDone: boolean;
  writingBand: number | null;  // null = Not graded
  durationSec: number;
  onExportMd: () => void;
  onRetry: () => void;
  onHome: () => void;
  /** 精读入口：可精读的篇章（scope=passage/reading/listeningReading/full 且有阅读内容时由 App 传入） */
  intensivePassages?: { idx: number; title: string }[];
  onIntensive?: (passageIdx: number) => void;
  /** 精听入口：可精听的听力 section（scope=listening/lsection/listeningReading/full 且有听力内容时由 App 传入） */
  listenSections?: { idx: number; title: string }[];
  onListenLab?: (sectionIdx: number) => void;
  /** 结算屏里的写作判改区（已出分 / 现场判改入口），由 App 注入 */
  writingSlot?: ReactNode;
}

/** 逐题表的行结构：成绩单的 GradeRow 与练习记录里存的 AttemptRow 都归一到这个形状 */
export interface AnswerTableRow {
  no: number;
  user: string;
  correct: boolean;
  unanswered: boolean;
  flagged?: boolean;
}

type Filter = 'all' | 'wrong' | 'blank' | 'flagged';

/** 逐题对错表 —— 成绩单（A. 作答回顾）与首页「练习记录 → 看对错表」共用同一份渲染。
 *  times 传 null（练习记录里连逐题用时快照都没有）时 Time 列显示 —；列结构与成绩单完全一致。 */
export function AnswerTable({ rows, times, filter = 'all' }: {
  rows: AnswerTableRow[];
  times?: Record<number, number> | null;
  filter?: Filter;
}) {
  const { t } = useI18n();
  const shown = rows.filter(r => {
    if (filter === 'wrong') return !r.correct && !r.unanswered;
    if (filter === 'blank') return r.unanswered;
    if (filter === 'flagged') return !!r.flagged;
    return true;
  });
  if (!shown.length) return <p className="home-empty">{t('这个筛选下没有题目。', 'No questions match this filter.')}</p>;
  return (
    <div className="result-table-wrap">
      <table className="result-table">
        <thead>
          <tr><th>Q</th><th>{t('你的答案', 'Your answer')}</th><th>{t('结果', 'Result')}</th><th>{t('用时', 'Time')}</th></tr>
        </thead>
        <tbody>
          {shown.map(r => {
            const state = r.correct ? 'ok' : r.unanswered ? 'blank' : 'bad';
            return (
              <tr key={r.no} className={state}>
                <td><b>{r.no}</b>{r.flagged ? ' ⚑' : ''}</td>
                <td className={r.unanswered ? 'dim' : ''}>{r.unanswered ? '—' : r.user}</td>
                <td>
                  <span className={`gm-res-badge ${state}`}>
                    {r.correct ? t('✓ 正确', '✓ Correct') : r.unanswered ? t('— 未答', '— Unanswered') : t('✗ 答错', '✗ Incorrect')}
                  </span>
                </td>
                <td className="gm-time-cell">{times == null ? '—' : fmtTime(times[r.no] ?? 0)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const toRow = (r: GradeRow, flagged?: Record<number, boolean>): AnswerTableRow => ({
  no: r.no, user: r.user, correct: r.correct, unanswered: r.unanswered, flagged: !!flagged?.[r.no],
});

/** 交卷后：结论 → 下一步 → 明细（A 作答回顾，不显示标准答案；B 成绩报告） */
export default function ResultsView(p: Props) {
  const { t } = useI18n();
  const [tab, setTab] = useState<'detail' | 'report'>('detail');
  const [filter, setFilter] = useState<Filter>('all');
  const [showAllTypes, setShowAllTypes] = useState(false);
  const [pickPassage, setPickPassage] = useState(false);   // 多篇时先选精读哪一篇
  const [pickSection, setPickSection] = useState(false);   // 多个听力 section 时先选精听哪一篇

  const wrong = p.rows.filter(r => !r.correct && !r.unanswered).length;
  const blank = p.rows.filter(r => r.unanswered).length;
  const accuracy = p.total ? Math.round(((p.total - wrong - blank) / p.total) * 100) : 0;

  const timeByType = useMemo(() => {
    const m = new Map<QuestionType, number>();
    for (const r of p.rows) m.set(r.type, (m.get(r.type) ?? 0) + (p.times[r.no] ?? 0));
    return [...m.entries()].sort((a, b) => b[1] - a[1]).filter(([, s]) => s > 0);
  }, [p.rows, p.times]);
  const shownTypes = showAllTypes ? timeByType : timeByType.slice(0, 4);
  const typeLabel = (type: QuestionType) => ({
    tfng: t('判断题', 'True / False / Not Given'),
    single: t('单选', 'Single choice'),
    multiple: t('多选', 'Multiple choice'),
    gapfill: t('填空', 'Gap fill'),
    matchingHeadings: t('匹配标题', 'Matching headings'),
    matchingFeatures: t('匹配特征', 'Matching features'),
    matchingInfo: t('匹配段落信息', 'Matching information'),
  })[type];

  // Overall：只有所有已考科目都有有效 Band 才计算，避免把部分成绩当成完整 Overall
  const bandList: number[] = [];
  if (p.listeningDone && p.listeningBand != null) bandList.push(p.listeningBand);
  if (p.readingDone && p.band != null) bandList.push(p.band);
  if (p.writingDone && p.writingBand != null) bandList.push(p.writingBand);
  const expected = (p.listeningDone ? 1 : 0) + (p.readingDone ? 1 : 0) + (p.writingDone ? 1 : 0);
  const overall = expected > 0 && bandList.length === expected
    ? roundBand(bandList.reduce((a, b) => a + b, 0) / bandList.length)
    : null;

  return (
    <div className="overlay result-overlay" style={{ overflowY: 'auto' }}>
      <div className="result-card">
        <h2>{t('练习完成', 'Practice complete')}</h2>
        <p className="result-test-name">{p.test.name} · {t('用时 {time}', 'Time: {time}', { time: fmtTime(p.durationSec) })}</p>

        <div className="result-summary">
          <div className="result-score">
            <div className="big band">{p.band != null ? p.band.toFixed(1) : '—'}</div>
            <div className="dim">
              {p.band != null
                ? (p.listeningDone && !p.readingDone ? 'Listening Band' : 'Reading Band')
                : t('部分练习，无 Band 折算', 'Partial practice; no Band score')}
            </div>
          </div>
          <div className="result-score">
            <div className="big">{p.score}<span className="dim"> / {p.total}</span></div>
            <div className="dim">{t('原始分 · 正确率 {accuracy}%', 'Raw score · {accuracy}% correct', { accuracy })}</div>
          </div>
          <div className="result-score">
            <div className="big wrong">{wrong}</div>
            <div className="dim">{t('答错', 'Incorrect')}</div>
          </div>
          <div className="result-score">
            <div className="big blank">{blank}</div>
            <div className="dim">{t('未答', 'Unanswered')}</div>
          </div>
        </div>

        {/* 结论后的常用操作：不再需要滚过 40 行才看得到 */}
        <div className="result-actions">
          <button className="gm-act-primary" onClick={p.onHome}>{t('返回题库', 'Back to library')}</button>
          {p.onIntensive && p.intensivePassages && p.intensivePassages.length > 0 && (
            <button
              className="gm-act-tonal"
              title={t('在原文上划重点词句、写批注；划过的内容会收进词汇册', 'Highlight the original text and add notes; highlights are saved to your wordbook')}
              onClick={() => {
                if (p.intensivePassages!.length === 1) p.onIntensive!(p.intensivePassages![0].idx);
                else setPickPassage(true);
              }}
            >
              {t('精读', 'Intensive reading')}
            </button>
          )}
          {p.onListenLab && p.listenSections && p.listenSections.length > 0 && (
            <button
              className="gm-act-teal"
              data-ll="results-enter"
              title={t('逐句精听：断句、听写对照、生词与跟读', 'Sentence-by-sentence listening, dictation, vocabulary and shadowing')}
              onClick={() => {
                if (p.listenSections!.length === 1) p.onListenLab!(p.listenSections![0].idx);
                else setPickSection(true);
              }}
            >
              {t('精听', 'Intensive listening')}
            </button>
          )}
          <button className="gm-act-ghost" onClick={p.onExportMd}>{t('导出作答记录（.md）', 'Export answers (.md)')}</button>
          <button className="gm-act-ghost" onClick={p.onRetry}>{t('清空答案并再练一次', 'Clear answers and practise again')}</button>
        </div>

        <div className="result-tabs">
          <button className={tab === 'detail' ? 'on' : ''} onClick={() => setTab('detail')}>{t('作答回顾', 'Answer review')}</button>
          <button className={tab === 'report' ? 'on' : ''} onClick={() => setTab('report')}>{t('成绩报告', 'Score report')}</button>
        </div>

        {tab === 'detail' && (
          <>
            {timeByType.length > 0 && (
              <div className="result-times">
                <b>{t('题型用时：', 'Time by question type:')}</b>
                {shownTypes.map(([t, s]) => (
                  <span key={t} className="time-chip">{typeLabel(t)} {fmtTime(s)}</span>
                ))}
                {timeByType.length > 4 && (
                  <button className="link-btn" onClick={() => setShowAllTypes(v => !v)}>
                    {showAllTypes ? t('收起', 'Show less') : t('其余 {count} 项', '{count} more', { count: timeByType.length - 4 })}
                  </button>
                )}
              </div>
            )}

            <div className="result-filters" role="group" aria-label={t('作答回顾筛选', 'Filter answer review')}>
              {([
                ['all', t('全部 {count}', 'All {count}', { count: p.total })],
                ['wrong', t('答错 {count}', 'Incorrect {count}', { count: wrong })],
                ['blank', t('未答 {count}', 'Unanswered {count}', { count: blank })],
                ['flagged', t('已标记 {count}', 'Flagged {count}', { count: Object.values(p.flagged ?? {}).filter(Boolean).length })],
              ] as [Filter, string][]).map(([f, label]) => (
                <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>{label}</button>
              ))}
            </div>

            {p.detail2 && (
              <>
                <h3 style={{ margin: '16px 0 6px' }}>{p.detail2.label}: {p.detail2.score} / {p.detail2.total}</h3>
                <AnswerTable
                  rows={p.detail2.rows.map(r => toRow(r, p.flagged))}
                  times={p.detail2.times}
                  filter={filter}
                />
                <h3 style={{ margin: '18px 0 6px' }}>Reading: {p.score} / {p.total}</h3>
              </>
            )}
            <AnswerTable
              rows={p.rows.map(r => toRow(r, p.flagged))}
              times={p.times}
              filter={filter}
            />
            <p className="affil-note">{t('只显示对错，不显示标准答案；标准答案在错题复盘或精读里查看，以保护复练价值。', 'Only correctness is shown here. View answer keys in Mistake review or Intensive reading to preserve their practice value.')}</p>
          </>
        )}

        {tab === 'report' && (
          <div className="trf-card">
            <div className="trf-title">Practice Test Report</div>
            <table className="trf-table">
              <tbody>
                {p.listeningDone && (
                  <tr><td>Listening</td><td>{p.listeningBand != null ? p.listeningBand.toFixed(1) : '— (partial)'}</td></tr>
                )}
                {p.readingDone && (
                  <tr><td>Reading</td><td>{p.band != null ? p.band.toFixed(1) : '— (partial)'}</td></tr>
                )}
                {p.writingDone && (
                  <tr><td>Writing</td><td>{p.writingBand != null ? p.writingBand.toFixed(1) : 'Not graded'}</td></tr>
                )}
                <tr className="trf-overall">
                  <td>Overall Band</td>
                  <td>{overall != null ? overall.toFixed(1) : t('暂无法计算', 'Not available')}</td>
                </tr>
              </tbody>
            </table>
            {overall == null && (
              <p className="affil-note">
                {t('Overall 需要所有已考科目都有有效 Band（整卷 40 题折算）；部分练习或未判改写作不计算 Overall。', 'Overall requires a valid Band for every completed skill (full 40-question tests). Partial practice and ungraded Writing are excluded.')}
              </p>
            )}
            <div className="trf-footer">Practice simulation — not an official score</div>
          </div>
        )}

        {p.writingSlot}

        {/* 多篇阅读：先选要精读哪一篇 */}
        {pickPassage && p.intensivePassages && (
          <div className="overlay" style={{ zIndex: 70 }} onClick={() => setPickPassage(false)}>
            <div className="modal" onClick={e => e.stopPropagation()}>
              <h2>{t('选择要精读的篇章', 'Choose a passage for intensive reading')}</h2>
              {p.intensivePassages.map(ps => (
                <button
                  key={ps.idx}
                  className="iv-pick-row"
                  onClick={() => { setPickPassage(false); p.onIntensive!(ps.idx); }}
                >
                  <b>Passage {ps.idx + 1}</b>
                  <span>{ps.title}</span>
                </button>
              ))}
              <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 0 }}>
                <button className="btn-ok" onClick={() => setPickPassage(false)}>{t('取消', 'Cancel')}</button>
              </div>
            </div>
          </div>
        )}

        {/* 多个听力 section：先选要精听哪一篇 */}
        {pickSection && p.listenSections && (
          <div className="overlay" style={{ zIndex: 70 }} onClick={() => setPickSection(false)}>
            <div className="modal" onClick={e => e.stopPropagation()}>
              <h2>{t('选择要精听的 Section', 'Choose a Section for intensive listening')}</h2>
              {p.listenSections.map(s => (
                <button
                  key={s.idx}
                  className="iv-pick-row"
                  data-ll={`pick-section-${s.idx}`}
                  onClick={() => { setPickSection(false); p.onListenLab!(s.idx); }}
                >
                  <b>Section {s.idx + 1}</b>
                  <span>{s.title}</span>
                </button>
              ))}
              <div className="row" style={{ justifyContent: 'flex-end', marginBottom: 0 }}>
                <button className="btn-ok" onClick={() => setPickSection(false)}>{t('取消', 'Cancel')}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
