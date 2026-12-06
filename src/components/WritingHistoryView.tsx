/** 写作答卷历史：本次答卷 / 判改结果 / 修改稿与对比。
 *  原稿不可变；修改稿判改只写 revision（gradedEssays 快照），绝不覆盖原场次成绩。 */
import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import type { PracticeRecord } from '../lib/history';
import type { WritingAttempt, WritingRevision } from '../lib/writingHistory';
import {
  createRevision, getWritingAttempt, saveRevisionDraft, saveRevisionGrade,
  setRevisionStatus, writingBandOf,
} from '../lib/writingHistory';
import type { WritingGradeResult } from '../lib/llm';
import { gradeWriting, gradeWritingRationale } from '../lib/llm';
import { loadLlmConfig, saveLlmConfig } from '../lib/store';
import { buildGradingMdFallback, downloadMd } from '../lib/reportMd';
import { countWords } from './WritingView';
import WritingGradeBox from './WritingGradeBox';
import WritingReportBox from './WritingReportBox';
import GradingSetupModal from './GradingSetupModal';
import { WRITING_GRADING } from '../lib/features';
import { useI18n } from '../lib/i18n';

interface Props {
  record: PracticeRecord;
}

type Tab = 'answer' | 'grade' | 'revision';

const DIMS: { k: 'ta' | 'cc' | 'lr' | 'gra'; label: string }[] = [
  { k: 'ta', label: 'TA/TR' },
  { k: 'cc', label: 'CC' },
  { k: 'lr', label: 'LR' },
  { k: 'gra', label: 'GRA' },
];

const delta = (from: number | undefined, to: number | undefined) => {
  if (from == null || to == null) return '—';
  const d = Math.round((to - from) * 10) / 10;
  if (d === 0) return '—';
  return d > 0 ? `+${d.toFixed(1)}` : d.toFixed(1);
};

const whenText = (at?: number) => (at ? new Date(at).toLocaleString() : '—');

export default function WritingHistoryView({ record }: Props) {
  const { t } = useI18n();
  const [attempt, setAttempt] = useState<WritingAttempt | null | 'loading'>('loading');
  const [tab, setTab] = useState<Tab>('answer');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let alive = true;
    void getWritingAttempt(record.id).then(a => { if (alive) setAttempt(a); });
    return () => { alive = false; };
  }, [record.id, reloadKey]);

  const reload = useCallback(() => setReloadKey(k => k + 1), []);

  const gradeId = record.writingGrade;

  return (
    <div className="wh-wrap">
      <div className="wh-tabs" role="tablist" aria-label={t('写作答卷历史', 'Writing attempt history')}>
        <button role="tab" aria-selected={tab === 'answer'} className={tab === 'answer' ? 'on' : ''} onClick={() => setTab('answer')}>{t('本次答卷', 'Original attempt')}</button>
        <button role="tab" aria-selected={tab === 'grade'} className={tab === 'grade' ? 'on' : ''} onClick={() => setTab('grade')}>{t('判改结果', 'Grading result')}</button>
        <button role="tab" aria-selected={tab === 'revision'} className={tab === 'revision' ? 'on' : ''} onClick={() => setTab('revision')}>{t('修改稿与对比', 'Revisions and comparison')}</button>
      </div>

      {attempt === 'loading' ? (
        <p className="wh-empty">{t('载入答卷…', 'Loading attempt…')}</p>
      ) : tab === 'answer' ? (
        attempt ? (
          <AnswerTab attempt={attempt} />
        ) : (
          <div className="wh-empty">
            {record.writing
              ? t('该记录创建于答卷历史功能之前，未保存正文。已有的判改结果仍可在「判改结果」页查看。', 'This record predates writing history, so no essay text was saved. Existing grading is still available in Grading result.')
              : t('这条记录没有写作部分。', 'This record has no Writing section.')}
          </div>
        )
      ) : tab === 'grade' ? (
        gradeId ? (
          <>
            <div className="wh-grade-head">
              <b>{t('原稿判改', 'Original grading')}</b>
              <span>Band {record.writingBand != null ? record.writingBand.toFixed(1) : (writingBandOf(gradeId) ?? '—')}</span>
            </div>
            <WritingGradeBox grade={gradeId} />
            <WritingReportBox
              md={record.writingReportMd ?? null}
              loading={false}
              onDownload={() => record.writingReportMd
                && downloadMd(`写作判改报告-${record.testName}.md`, record.writingReportMd)}
            />
          </>
        ) : (
          <div className="wh-empty">
            {t('这场写作还没有 AI 判改结果。', 'This Writing attempt has no AI grading result yet.')}{WRITING_GRADING ? t('可在交卷后的成绩单上点「现场判改」。', 'You can grade it from the results page after submission.') : ''}
          </div>
        )
      ) : attempt === null ? (
        <div className="wh-empty">
          {t('该记录创建于答卷历史功能之前，没有保存正文，无法创建修改稿。', 'This record predates writing history and has no essay text, so a revision cannot be created.')}
        </div>
      ) : (
        <RevisionTab record={record} attempt={attempt} onChanged={reload} />
      )}
    </div>
  );
}

/* ---------------- 本次答卷 ---------------- */

function PromptSnapshot({ task }: { task: WritingAttempt['tasks'][number] }) {
  const { t } = useI18n();
  const p = task.prompt;
  return (
    <details className="wh-prompt">
      <summary>{t('本题题目（历史快照）', 'Prompt (historical snapshot)')}</summary>
      <div className="wh-prompt-body">
        <div className="wh-prompt-part">{p.part} · {p.timing}</div>
        {p.promptLines?.map((l, i) => <p key={i} className={l.style}>{l.text}</p>)}
        {p.hasChart && p.figureImage && <img src={p.figureImage} alt="Task 1 figure" />}
        {p.hasChart && !p.figureImage && p.figureData?.columns?.length ? (
          <table className="fig-table">
            <thead><tr>{p.figureData.columns.map((c, i) => <th key={i}>{c}</th>)}</tr></thead>
            <tbody>
              {(p.figureData.rows ?? []).map((r, i) => <tr key={i}>{r.map((cell, j) => <td key={j}>{String(cell)}</td>)}</tr>)}
            </tbody>
          </table>
        ) : null}
        <div className="wh-prompt-min">{t('建议最低词数：{count}', 'Recommended minimum: {count} words', { count: p.minWords })}</div>
      </div>
    </details>
  );
}

function AnswerTab({ attempt }: { attempt: WritingAttempt }) {
  const { t: tr } = useI18n();
  return (
    <div className="wh-answer">
      <div className="wh-meta">
        <span>{attempt.testName}</span>
        <span>{tr('交卷 {time}', 'Submitted {time}', { time: whenText(attempt.submittedAt) })}</span>
        <span>{tr('用时 {count} 分钟', 'Time: {count} minutes', { count: Math.max(0, Math.round(attempt.durationSec / 60)) })}</span>
        {attempt.originalBand != null && <span>{tr('总 Band {band}', 'Overall Band {band}', { band: attempt.originalBand.toFixed(1) })}</span>}
      </div>
      {attempt.tasks.length === 0 && <p className="wh-empty">{tr('这次没有保存到作文正文。', 'No essay text was saved for this attempt.')}</p>}
      {attempt.tasks.map(task => (
        <article className="wh-task" key={task.task}>
          <header>
            <b>Writing Task {task.task === 'task1' ? 1 : 2}</b>
            <span>{tr('{count} 词', '{count} words', { count: task.wordCount })}</span>
          </header>
          <PromptSnapshot task={task} />
          <div className="wh-essay">{task.essay.trim() || tr('（未作答）', '(No answer)')}</div>
        </article>
      ))}
      <p className="affil-note">{tr('正文为交卷时的不可变快照；此后在题库里修正题目或修改稿，都不会改变这份答卷。', 'This text is an immutable submission snapshot. Later prompt edits or revisions do not change this attempt.')}</p>
    </div>
  );
}

/* ---------------- 修改稿与对比 ---------------- */

function RevisionTab({ record, attempt, onChanged }: {
  record: PracticeRecord;
  attempt: WritingAttempt;
  onChanged: () => void;
}) {
  const { t: tr } = useI18n();
  const revisions = attempt.revisions ?? [];
  const [revId, setRevId] = useState<string | null>(revisions[0]?.id ?? null);
  const rev = revisions.find(r => r.id === revId) ?? null;
  const [draft, setDraft] = useState<[string, string]>([rev?.essays[0] ?? '', rev?.essays[1] ?? '']);
  const [task, setTask] = useState<0 | 1>(0);
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [err, setErr] = useState('');
  const [gradeBusy, setGradeBusy] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [showSetup, setShowSetup] = useState(false);
  const [compareTask, setCompareTask] = useState<0 | 1>(0);
  const timer = useRef<number | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const revRef = useRef(rev);
  revRef.current = rev;

  useEffect(() => {
    if (rev) {
      setDraft([rev.essays[0] ?? '', rev.essays[1] ?? '']);
      setSaveState('idle');
    }
  }, [rev?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const flush = useCallback(async () => {
    const r = revRef.current;
    if (!r) return;
    if (timer.current != null) { window.clearTimeout(timer.current); timer.current = null; }
    setSaveState('saving');
    try {
      await saveRevisionDraft(record.id, r.id, draftRef.current, [
        countWords(draftRef.current[0]), countWords(draftRef.current[1]),
      ]);
      setSaveState('saved');
      onChanged();
    } catch (e) {
      setSaveState('error');
      setErr(`保存失败：${(e as Error).message}`);
    }
  }, [record.id, onChanged]);

  const edit = (text: string) => {
    const next: [string, string] = task === 0 ? [text, draft[1]] : [draft[0], text];
    setDraft(next);
    setSaveState('saving');
    if (timer.current != null) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { void flush(); }, 500);
  };

  useEffect(() => () => {
    // 关闭前 flush：500ms 防抖窗口内尚未落盘的编辑不能丢
    if (timer.current == null) return;
    window.clearTimeout(timer.current);
    timer.current = null;
    const r = revRef.current;
    const d = draftRef.current;
    if (r) {
      void saveRevisionDraft(record.id, r.id, d, [countWords(d[0]), countWords(d[1])]).catch(() => {});
    }
  }, [record.id]);

  const chooseRevision = async (id: string) => {
    setSwitching(true);
    try {
      await flush();
      setRevId(id);
    } finally {
      setSwitching(false);
    }
  };

  const createNew = async () => {
    setErr('');
    setSwitching(true);
    try {
      await flush();
      const r = await createRevision(record.id);
      setRevId(r.id);
      onChanged();
    } catch (e) {
      setErr(`创建修改稿失败：${(e as Error).message}`);
    } finally {
      setSwitching(false);
    }
  };

  const startGrade = async () => {
    const r = revRef.current;
    if (!r) return;
    setErr('');
    await flush();
    const gradedEssays: [string, string] = [draftRef.current[0], draftRef.current[1]];
    const items = ([
      { task: 'task1' as const, prompt: (attempt.tasks[0]?.prompt.promptLines ?? []).map(l => l.text).join('\n'), essay: gradedEssays[0] },
      { task: 'task2' as const, prompt: (attempt.tasks[1]?.prompt.promptLines ?? []).map(l => l.text).join('\n'), essay: gradedEssays[1] },
    ]).filter(it => it.essay.trim());
    if (!items.length) { setErr('修改稿两个 Task 都是空的，没有可判改的内容。'); return; }
    setGradeBusy(true);
    try {
      await setRevisionStatus(record.id, r.id, 'grading');
      const cfg = loadLlmConfig();
      const ok = (s: { baseUrl: string; apiKey: string; model: string }) => !!(s.baseUrl && s.apiKey && s.model);
      const slot = ok(cfg.grader) ? cfg.grader : cfg.text;
      const grade: WritingGradeResult = await gradeWriting(slot, items);
      let md: string;
      try {
        md = await gradeWritingRationale(slot, items, grade);
      } catch {
        md = buildGradingMdFallback(attempt.testName, grade,
          items.map(it => ({ ...it, wordCount: countWords(it.essay) })))
          + '\n\n（本报告为离线简版：模型生成详细理由失败）';
      }
      await saveRevisionGrade(record.id, r.id, gradedEssays, grade, md);
      await flush();           // 若判改期间继续编辑，把草稿状态落盘（不会改判改快照）
      onChanged();
    } catch (e) {
      setErr(`判改失败：${(e as Error).message}`);
      try { await setRevisionStatus(record.id, r.id, 'draft'); } catch { /* 忽略 */ }
    } finally {
      setGradeBusy(false);
    }
  };

  if (!revisions.length) {
    return (
      <div className="wh-empty">
        <p>{tr('还没有修改稿。原稿保持不变，修改稿单独保存与判改。', 'No revisions yet. The original stays unchanged; revisions are saved and graded separately.')}</p>
        <button className="as-primary" onClick={() => void createNew()}>{tr('复制为修改稿', 'Create a revision')}</button>
        {err && <div className="form-err-box">{err}</div>}
      </div>
    );
  }

  const graded = !!rev?.grade && !!rev.gradedEssays;
  const originalBand = writingBandOf(attempt.originalGrade ?? record.writingGrade);
  const newBand = rev?.band ?? writingBandOf(rev?.grade);

  return (
    <div className="wh-rev">
      <div className="wh-rev-bar">
        <label>
          {tr('修改稿', 'Revision')}
          <select value={revId ?? ''} onChange={e => { void chooseRevision(e.target.value); }}>
            {revisions.map((r, i) => (
              <option key={r.id} value={r.id}>
                {tr('第 {n} 稿', 'Revision {n}', { n: i + 1 })} · {r.status === 'graded' ? tr('已判改', 'Graded') : r.status === 'grading' ? tr('判改中', 'Grading') : tr('草稿', 'Draft')} · {new Date(r.updatedAt).toLocaleDateString()}
              </option>
            ))}
          </select>
        </label>
        <button className="link-btn" onClick={() => void createNew()}>{tr('新建修改稿', 'New revision')}</button>
      </div>

      {rev && (
        <>
          <div className="wh-rev-grid">
            <section className="wh-rev-pane">
              <header>{tr('原稿（只读）', 'Original (read-only)')}</header>
              {attempt.tasks.map((t, i) => (
                <div className="wh-orig" key={t.task}>
                  <div className="wh-orig-head">
                    <b>Task {i + 1}</b><span>{tr('{count} 词', '{count} words', { count: countWords(attempt.tasks[i]?.essay ?? '') })}</span>
                  </div>
                  <div className="wh-orig-text">{attempt.tasks[i]?.essay.trim() || tr('（未作答）', '(No answer)')}</div>
                </div>
              ))}
            </section>
            <section className="wh-rev-pane">
              <header>
                {tr('修改稿（自动保存）', 'Revision (autosave)')}
                <span className={`wh-save ${saveState}`}>
                  {saveState === 'saving' ? tr('保存中…', 'Saving…') : saveState === 'saved' ? tr('已保存', 'Saved') : saveState === 'error' ? tr('保存失败', 'Save failed') : ''}
                </span>
              </header>
              <div className="wh-rev-tasks">
                <button className={task === 0 ? 'on' : ''} onClick={() => setTask(0)}>
                  Task 1 · {tr('{count} 词', '{count} words', { count: countWords(draft[0]) })}
                </button>
                <button className={task === 1 ? 'on' : ''} onClick={() => setTask(1)}>
                  Task 2 · {tr('{count} 词', '{count} words', { count: countWords(draft[1]) })}
                </button>
              </div>
              <textarea
                className="wh-editor"
                spellCheck={false}
                disabled={switching}
                value={draft[task]}
                onChange={e => edit(e.target.value)}
                placeholder={tr('在这里修改作文…', 'Revise your essay here…')}
              />
            </section>
          </div>

          <div className="wh-rev-ops">
            {WRITING_GRADING ? (
              <button
                className="as-primary"
                disabled={gradeBusy}
                onClick={() => {
                  const cfg = loadLlmConfig();
                  const ready = !!(cfg.grader.baseUrl && cfg.grader.apiKey && cfg.grader.model)
                    || !!(cfg.text.baseUrl && cfg.text.apiKey && cfg.text.model);
                  if (!ready) { setShowSetup(true); return; }
                  void startGrade();
                }}
              >
                {gradeBusy ? tr('判改中…', 'Grading…') : rev.status === 'graded' ? tr('再次判改', 'Grade again') : tr('提交判改', 'Submit for grading')}
              </button>
            ) : (
              <span className="wh-rev-note">{tr('本版本关闭了写作 AI 判改，只能保存修改稿。', 'AI grading is disabled in this version; revisions can only be saved.')}</span>
            )}
            <button className="as-secondary" onClick={() => void flush()}>{tr('保存并关闭', 'Save and close')}</button>
            {WRITING_GRADING && <span className="wh-rev-note">{tr('判改只使用点击瞬间的正文快照；之后继续编辑不会改写这次结果。', 'Grading uses the text snapshot from the moment you submit; later edits do not change that result.')}</span>}
          </div>

          {err && <div className="form-err-box">{err}</div>}

          {graded && (
            <section className="wh-compare">
              <h4>{tr('版本对比（原稿 → 修改稿）', 'Version comparison (original → revision)')}</h4>
              <table className="wh-diff">
                <thead>
                  <tr><th>{tr('维度', 'Criterion')}</th><th>{tr('原稿', 'Original')}</th><th>{tr('修改稿', 'Revision')}</th><th>{tr('变化', 'Change')}</th></tr>
                </thead>
                <tbody>
                  {[0, 1].map(i => {
                    const key = i === 0 ? 'task1' as const : 'task2' as const;
                    const g0 = attempt.originalGrade?.[key];
                    const g1 = rev.grade?.[key];
                    if (!g0 && !g1) return null;
                    return (
                      <Fragment key={`t${i}`}>
                        <tr className="wh-diff-task">
                          <td colSpan={4}>Writing Task {i + 1}</td>
                        </tr>
                        {DIMS.map(d => (
                          <tr key={`${i}-${d.k}`}>
                            <td>{d.label}</td>
                            <td>{g0 ? g0[d.k].toFixed(1) : '—'}</td>
                            <td>{g1 ? g1[d.k].toFixed(1) : '—'}</td>
                            <td>{g0 && g1 ? delta(g0[d.k], g1[d.k]) : '—'}</td>
                          </tr>
                        ))}
                        <tr className="wh-diff-band">
                          <td>Task Band</td>
                          <td>{g0 ? g0.band.toFixed(1) : '—'}</td>
                          <td>{g1 ? g1.band.toFixed(1) : '—'}</td>
                          <td>{g0 && g1 ? delta(g0.band, g1.band) : '—'}</td>
                        </tr>
                      </Fragment>
                    );
                  })}
                  <tr className="wh-diff-band">
                    <td>{tr('写作总 Band', 'Overall Writing Band')}</td>
                    <td>{originalBand != null ? originalBand.toFixed(1) : '—'}</td>
                    <td>{newBand != null ? newBand.toFixed(1) : '—'}</td>
                    <td>{delta(originalBand ?? undefined, newBand ?? undefined)}</td>
                  </tr>
                </tbody>
              </table>

              <div className="wh-compare-text">
                <div className="wh-compare-tabs">
                  <button className={compareTask === 0 ? 'on' : ''} onClick={() => setCompareTask(0)}>{tr('Task 1 正文', 'Task 1 text')}</button>
                  <button className={compareTask === 1 ? 'on' : ''} onClick={() => setCompareTask(1)}>{tr('Task 2 正文', 'Task 2 text')}</button>
                </div>
                <div className="wh-compare-cols">
                  <div>
                    <b>{tr('原稿', 'Original')}</b>
                    <div className="wh-essay">{attempt.tasks[compareTask]?.essay.trim() || tr('（未作答）', '(No answer)')}</div>
                  </div>
                  <div>
                    <b>{tr('修改稿（已判改快照）', 'Revision (graded snapshot)')}</b>
                    <div className="wh-essay">{rev.gradedEssays?.[compareTask]?.trim() || tr('（未作答）', '(No answer)')}</div>
                  </div>
                </div>
              </div>

              {rev.reportMd && (
                <WritingReportBox
                  md={rev.reportMd}
                  loading={false}
                  onDownload={() => rev.reportMd && downloadMd(`写作修改稿判改报告-${attempt.testName}.md`, rev.reportMd)}
                />
              )}
              <p className="affil-note">
                {tr('修改稿成绩只保存在修改稿里，不会改写原场次成绩。', 'Revision grades are stored only on the revision and never overwrite the original attempt score.')} {
                  rev.status === 'draft' ? tr('（判改后继续编辑，当前状态为草稿；上次判改结果仍保留。）', '(Edited after grading; current state is Draft. The previous grading result is kept.)') : ''}
              </p>
            </section>
          )}
        </>
      )}

      {showSetup && (
        <GradingSetupModal
          mode="post"
          cfg={loadLlmConfig()}
          busy={gradeBusy}
          error={err}
          onSave={slot => {
            const c = loadLlmConfig();
            saveLlmConfig({ ...c, grader: slot });
          }}
          onSubmit={chosen => {
            setShowSetup(false);
            if (chosen) void startGrade();
          }}
          onSkip={() => setShowSetup(false)}
        />
      )}
    </div>
  );
}

export type { WritingRevision };
