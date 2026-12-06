/** 错题复盘中心：筛选、统计、批量开始复盘、单题/题组重做入口。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { QuestionType } from '../types';
import type { StoredTest } from '../lib/store';
import type { ReviewCause, ReviewItem, ReviewSkill, ReviewStatus } from '../lib/review';
import {
  REVIEW_CAUSES, buildReviewSession, causeLabel, filterReviewItems,
  removeReviewItem, reviewStats, reviewTypeLabel, setReviewStatus, skillLabel, statusLabel,
} from '../lib/review';
import { loadLearningData } from '../lib/learningStore';
import ReviewQuestionView, { reviewGroupKey } from './ReviewQuestionView';
import { useI18n } from '../lib/i18n';

interface Props {
  tests: StoredTest[];
  initialSkill?: ReviewSkill;
  initialType?: QuestionType;
  onClose: () => void;
  onChanged: () => void;
  onOpenIntensive: (t: StoredTest, passageIdx: number) => void;
  onOpenListenLab: (t: StoredTest, sectionIdx: number) => void;
  embedded?: boolean;
}

const ALL = 'all' as const;

export default function ReviewCenter(p: Props) {
  const { t: tr, language } = useI18n();
  const [tick, setTick] = useState(0);
  const [skill, setSkill] = useState<ReviewSkill | typeof ALL>(p.initialSkill ?? ALL);
  const [type, setType] = useState<QuestionType | typeof ALL>(p.initialType ?? ALL);
  const [cause, setCause] = useState<ReviewCause | typeof ALL>(ALL);
  const [status, setStatus] = useState<ReviewStatus | typeof ALL>(ALL);
  const [testId, setTestId] = useState<string | typeof ALL>(ALL);
  const [showMastered, setShowMastered] = useState(false);
  const [session, setSession] = useState<{ queue: ReviewItem[]; idx: number } | null>(null);
  const [completedGroups, setCompletedGroups] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState('');

  // 初始筛选只在本轮打开时应用（来自分析页的跳转）
  useEffect(() => {
    setSkill(p.initialSkill ?? ALL);
    setType(p.initialType ?? ALL);
    setSession(null);
  }, [p.initialSkill, p.initialType]);

  const refresh = useCallback(() => {
    setTick(t => t + 1);
    p.onChanged();
  }, [p.onChanged]);

  const items = useMemo(() => {
    void tick;
    return loadLearningData().reviewItems;
  }, [tick]);
  const stats = useMemo(() => reviewStats(items), [items]);

  const types = useMemo(() => {
    const set = new Set<QuestionType>();
    for (const it of items) if (skill === ALL || it.skill === skill) set.add(it.type);
    return [...set];
  }, [items, skill]);

  const filtered = useMemo(() => filterReviewItems(items, { skill, type, cause, status, testId }), [items, skill, type, cause, status, testId]);

  const visible = useMemo(() => {
    const rank = (s: ReviewStatus) => (s === 'pending' ? 0 : s === 'learning' ? 1 : 2);
    return filtered
      .filter(it => showMastered || status === 'mastered' || it.status !== 'mastered')
      .sort((a, b) => rank(a.status) - rank(b.status) || b.updatedAt - a.updatedAt);
  }, [filtered, showMastered, status]);

  const startSession = () => {
    const { queue, skippedMissing } = buildReviewSession(filtered, p.tests, 10);
    if (!queue.length) { setNotice(tr('当前筛选下没有可复盘的题。', 'No questions are available for review with these filters.')); return; }
    setNotice(skippedMissing.length ? tr('有 {count} 道题的题包已删除，已跳过。', '{count} questions were skipped because their test packs were deleted.', { count: skippedMissing.length }) : '');
    setCompletedGroups(new Set());
    setSession({ queue, idx: 0 });
    refresh();
  };

  if (session) {
    const item = session.queue[session.idx];
    if (!item) {
      setSession(null);
      return null;
    }
    const test = p.tests.find(t => t.id === item.testId);
    if (!test) {
      setSession(null);
      return null;
    }
    return (
      <ReviewQuestionView
        key={item.id}
        item={item}
        sessionItems={session.queue}
        test={test}
        index={session.idx}
        total={session.queue.length}
        onClose={() => { setSession(null); refresh(); }}
        onNext={() => {
          const nextIdx = session.queue.findIndex((x, i) => i > session.idx && !completedGroups.has(reviewGroupKey(test, x)));
          if (nextIdx >= 0) setSession({ ...session, idx: nextIdx });
          else setSession(null);
        }}
        onPrev={() => setSession({ ...session, idx: Math.max(0, session.idx - 1) })}
        onSubmittedGroup={key => setCompletedGroups(prev => new Set(prev).add(key))}
        onChanged={refresh}
        onOpenIntensive={(pi) => p.onOpenIntensive(test, pi)}
        onOpenListenLab={(si) => p.onOpenListenLab(test, si)}
      />
    );
  }

  return (
    <div className={p.embedded ? 'rv-center gm-embedded' : 'rv-center'}>
      {p.embedded ? (
        <div className="gm-subhead">
          <div>
            <h2>{tr('错题复盘', 'Mistake review')}</h2>
            <p>{tr('待复盘 {pending} · 仍需复习 {learning} · 已掌握 {mastered}', 'To review {pending} · Still learning {learning} · Mastered {mastered}', stats)}</p>
          </div>
          <button className="as-primary" onClick={startSession}>{tr('开始本次复盘（最多 10 题）', 'Start review (up to 10)')}</button>
        </div>
      ) : (
        <header className="iv-top">
          <button className="iv-back" onClick={p.onClose}>← {tr('返回', 'Back')}</button>
          <div className="iv-title">
            <b>{tr('错题复盘', 'Mistake review')}</b>
            <span>{tr('待复盘 {pending} · 仍需复习 {learning} · 已掌握 {mastered}', 'To review {pending} · Still learning {learning} · Mastered {mastered}', stats)}</span>
          </div>
          <button className="as-primary" onClick={startSession}>{tr('开始本次复盘（最多 10 题）', 'Start this review (up to 10 questions)')}</button>
        </header>
      )}

      <div className="rv-filters">
        <label>
          {tr('科目', 'Skill')}
          <select value={skill} onChange={e => { setSkill(e.target.value as ReviewSkill | typeof ALL); setType(ALL); }}>
            <option value={ALL}>{tr('全部', 'All')}</option>
            <option value="reading">{tr('阅读', 'Reading')}</option>
            <option value="listening">{tr('听力', 'Listening')}</option>
          </select>
        </label>
        <label>
          {tr('题型', 'Question type')}
          <select value={type} onChange={e => setType(e.target.value as QuestionType | typeof ALL)}>
            <option value={ALL}>{tr('全部', 'All')}</option>
            {types.map(t => <option key={t} value={t}>{reviewTypeLabel(t, language)}</option>)}
          </select>
        </label>
        <label>
          {tr('错因', 'Cause')}
          <select value={cause} onChange={e => setCause(e.target.value as ReviewCause | typeof ALL)}>
            <option value={ALL}>{tr('全部', 'All')}</option>
            {REVIEW_CAUSES.map(c => <option key={c.key} value={c.key}>{causeLabel(c.key, language)}</option>)}
          </select>
        </label>
        <label>
          {tr('状态', 'Status')}
          <select value={status} onChange={e => setStatus(e.target.value as ReviewStatus | typeof ALL)}>
            <option value={ALL}>{tr('全部', 'All')}</option>
            <option value="pending">{tr('待复盘', 'To review')}</option>
            <option value="learning">{tr('仍需复习', 'Still learning')}</option>
            <option value="mastered">{tr('已掌握', 'Mastered')}</option>
          </select>
        </label>
        <label>
          {tr('题包', 'Test pack')}
          <select value={testId} onChange={e => setTestId(e.target.value)}>
            <option value={ALL}>{tr('全部', 'All')}</option>
            {[...new Set(items.map(it => it.testId))].map(id => {
              const t = p.tests.find(x => x.id === id);
              return <option key={id} value={id}>{t?.name ?? `${items.find(x => x.testId === id)?.testName ?? id}${tr('（题包已删除）', ' (deleted)')}`}</option>;
            })}
          </select>
        </label>
        <label className="rv-check">
          <input type="checkbox" checked={showMastered} onChange={e => setShowMastered(e.target.checked)} />
          {tr('显示已掌握', 'Show mastered')}
        </label>
      </div>

      {notice && <p className="rv-notice" aria-live="polite">{notice}</p>}

      {visible.length === 0 ? (
        <div className="rv-empty">
          {items.length === 0
            ? tr('还没有错题。做完一套阅读或听力并交卷后，错题会自动收进这里。', 'No mistakes yet. Incorrect answers from submitted Reading or Listening practice will appear here automatically.')
            : tr('当前筛选下没有题目。', 'No questions match these filters.')}
        </div>
      ) : (
        <div className="rv-list">
          {visible.map(it => {
            const test = p.tests.find(t => t.id === it.testId);
            return (
              <div className={`rv-row ${it.status}`} key={it.id}>
                <div className="rv-row-main">
                  <div className="rv-row-title">
                    <b>{skillLabel(it.skill, language)} · {reviewTypeLabel(it.type, language)} · Q{it.no}</b>
                    <span className={`rv-status-tag ${it.status}`}>{statusLabel(it.status, language)}</span>
                  </div>
                  <small>
                    {it.testName}{test ? '' : tr('（题包已删除）', ' (deleted)')}
                    {' · '}{causeLabel(it.cause, language)}
                    {' · '}{tr('答错 {count} 次', 'Incorrect {count} times', { count: it.wrongCount })}
                    {it.attempts.length > 0 ? tr(' · 重做 {count} 次', ' · Retried {count} times', { count: it.attempts.length }) : ''}
                    {it.wasBlank ? tr(' · 上次漏答', ' · Unanswered last time') : ''}
                  </small>
                </div>
                <div className="rv-row-ops">
                  <button
                    className="as-secondary"
                    disabled={!test}
                    title={test ? tr('开始这道题的复盘', 'Review this question') : tr('题包已删除，无法重做', 'The test pack was deleted; this question cannot be retried')}
                    onClick={() => setSession({ queue: [it], idx: 0 })}
                  >{tr('复盘', 'Review')}</button>
                  <button className="as-secondary" onClick={() => { setReviewStatus(it.id, 'mastered'); refresh(); }}>{tr('标为已掌握', 'Mark as mastered')}</button>
                  <button
                    className="danger"
                    title={tr('只删除复盘状态，不删除原成绩', 'Delete only the review state, not the original score')}
                    onClick={() => {
                      if (confirm(tr('删除这道题的复盘记录？\n只删除学习状态与错因，原练习成绩不会被删除。', 'Delete this review record?\nOnly its learning state and cause are deleted; the original score is kept.'))) {
                        removeReviewItem(it.id);
                        refresh();
                      }
                    }}
                  >{tr('删除', 'Delete')}</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      <p className="affil-note">{tr('同一批次的同组题会合并成一次题组作答；标准答案在提交后显示。', 'Questions from the same group are answered together; answer keys appear after submission.')}</p>
    </div>
  );
}
