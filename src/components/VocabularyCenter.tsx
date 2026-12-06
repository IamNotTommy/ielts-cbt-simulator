/** 词汇中心：今日复习（SRS）/ 自由翻卡 / 全部词句。
 *  同词合并精读与精听来源；句子只浏览，不进入间隔复习。 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { StoredTest } from '../lib/store';
import { syncWordbookFromServer } from '../lib/intensive';
import { syncLWordsFromServer } from '../lib/listenLab';
import type { ReviewRating, VocabularyItem } from '../lib/vocabulary';
import {
  applyRating, buildReviewQueue, buildVocabularyItems, dueLabel, progressMap, queueCounts, ratingLabel,
} from '../lib/vocabulary';
import type { LearningData } from '../lib/learningStore';
import { loadLearningData, updateLearningData } from '../lib/learningStore';
import FlashcardDeck from './FlashcardDeck';
import { useI18n } from '../lib/i18n';

interface Props {
  tests: StoredTest[];
  initialTab?: 'today' | 'free' | 'all';
  initialEntryKey?: string;
  onClose: () => void;
  onJumpReading: (t: StoredTest, passageIdx: number, noteId: string) => void;
  onJumpListening: (t: StoredTest, sectionIdx: number) => void;
  onChanged?: () => void;
  embedded?: boolean;
}

type Tab = 'today' | 'free' | 'all';
type Filter = 'all' | 'word' | 'sentence' | 'reading' | 'listening';

const DAY = 86400000;

export default function VocabularyCenter(p: Props) {
  const { t: tr, language } = useI18n();
  const [items, setItems] = useState<VocabularyItem[] | null>(null);
  const [data, setData] = useState<LearningData>(loadLearningData);
  const [tab, setTab] = useState<Tab>(p.initialTab ?? 'today');
  const [filter, setFilter] = useState<Filter>('all');
  const [detail, setDetail] = useState<VocabularyItem | null>(null);
  const [missingEntry, setMissingEntry] = useState(false);
  const [session, setSession] = useState<{
    queue: VocabularyItem[];
    idx: number;
    seen: Record<string, number>;
    done: { again: number; hard: number; good: number };
  } | null>(null);
  const [now, setNow] = useState(Date.now());
  const sourceText = (it: VocabularyItem) => [
    it.reading ? `${tr('精读', 'Reading')}: ${it.reading.testName} · Passage ${it.reading.passageIdx + 1}` : '',
    it.listening ? `${tr('精听', 'Listening')}: ${it.listening.testName} · Section ${it.listening.section}` : '',
  ].filter(Boolean).join(language === 'zh' ? '；' : ' · ');

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [wb, lw] = await Promise.all([syncWordbookFromServer(), syncLWordsFromServer()]);
      if (!alive) return;
      const built = buildVocabularyItems(wb, lw);
      setItems(built);
      if (p.initialEntryKey) {
        const hit = built.find(x => x.key === p.initialEntryKey);
        if (hit) setDetail(hit);
        else setMissingEntry(true);
      }
    })();
    return () => { alive = false; };
  }, [p.initialEntryKey]);

  const persist = useCallback((mutator: (d: LearningData) => void) => {
    const next = updateLearningData(mutator);
    setData(next);
    p.onChanged?.();
  }, [p]);

  const pmap = useMemo(() => progressMap(data.vocabularyProgress), [data.vocabularyProgress]);
  const counts = useMemo(() => (items ? queueCounts(items, pmap, now) : null), [items, pmap, now]);

  const startReview = () => {
    if (!items) return;
    const t = Date.now();
    setNow(t);
    const queue = buildReviewQueue(items, pmap, t);
    setSession({ queue, idx: 0, seen: {}, done: { again: 0, hard: 0, good: 0 } });
  };

  const rate = (item: VocabularyItem, rating: ReviewRating) => {
    if (!session) return;
    const t = Date.now();
    const prev = pmap.get(item.key);
    const next = applyRating(item, prev, rating, t);
    persist(d => {
      const i = d.vocabularyProgress.findIndex(x => x.key === item.key);
      if (i >= 0) d.vocabularyProgress[i] = next;
      else d.vocabularyProgress.push(next);
    });
    const seen = session.seen[item.key] ?? 0;
    // 同一张卡本次会话最多出现 3 次：第 3 次评分后不再重新排队
    const canRequeue = rating === 'again' && seen < 2;
    const rest = [...session.queue.slice(0, session.idx), ...session.queue.slice(session.idx + 1)];
    if (canRequeue) rest.splice(Math.min(rest.length, session.idx + 2), 0, item);
    setSession({
      queue: rest,
      idx: session.idx,
      seen: { ...session.seen, [item.key]: seen + 1 },
      done: { ...session.done, [rating]: session.done[rating] + 1 },
    });
    setNow(t);
  };

  const freeItems = useMemo(() => {
    if (!items) return [];
    const kind = filter === 'word' || filter === 'sentence' ? filter : null;
    return items
      .filter(it => !kind || it.kind === kind)
      .map(it => ({
        id: it.key,
        kind: it.kind,
        text: it.text,
        note: it.note,
        phonetic: it.phonetic,
        gloss: it.gloss,
        sentence: it.sentence,
        context: it.context,
        source: sourceText(it),
      }));
  }, [items, filter]);

  const allItems = useMemo(() => {
    if (!items) return [];
    return items.filter(it => {
      if (filter === 'all') return true;
      if (filter === 'word' || filter === 'sentence') return it.kind === filter;
      if (filter === 'reading') return !!it.reading;
      return !!it.listening;
    });
  }, [items, filter]);

  const findTest = (testId: string) => p.tests.find(t => t.id === testId);
  const jumpReading = (it: VocabularyItem) => {
    if (!it.reading) return;
    const t = findTest(it.reading.testId);
    if (t) p.onJumpReading(t, it.reading.passageIdx, it.reading.noteId);
  };
  const jumpListening = (it: VocabularyItem) => {
    if (!it.listening) return;
    const t = findTest(it.listening.testId);
    const si = t?.listening?.sections.findIndex(s => s.section_number === it.listening!.section) ?? -1;
    if (t && si >= 0) p.onJumpListening(t, si);
  };

  const toggleSuspend = (it: VocabularyItem) => {
    persist(d => {
      const i = d.vocabularyProgress.findIndex(x => x.key === it.key);
      if (i >= 0) {
        d.vocabularyProgress[i] = { ...d.vocabularyProgress[i], suspended: !d.vocabularyProgress[i].suspended };
      } else {
        d.vocabularyProgress.push({
          key: it.key, text: it.text, reps: 0, intervalDays: 0, dueAt: Date.now(),
          lapses: 0, suspended: true,
        });
      }
    });
  };

  const wrapClass = p.embedded ? 'vc-wrap gm-embedded' : 'vc-wrap';

  return (
    <div className={wrapClass}>
      {p.embedded ? (
        <div className="gm-subhead">
          <div>
            <h2>{tr('词汇复习', 'Vocabulary review')}</h2>
            <p>{items ? tr('{words} 个单词 · {sentences} 个句子', '{words} words · {sentences} sentences', { words: items.filter(i => i.kind === 'word').length, sentences: items.filter(i => i.kind === 'sentence').length }) : tr('载入中…', 'Loading…')}</p>
          </div>
          <div className="iv-wb-tabs" role="tablist" aria-label={tr('词汇中心页签', 'Vocabulary tabs')}>
            <button role="tab" aria-selected={tab === 'today'} className={tab === 'today' ? 'on' : ''} onClick={() => setTab('today')}>{tr('今日复习', 'Today')}</button>
            <button role="tab" aria-selected={tab === 'free'} className={tab === 'free' ? 'on' : ''} onClick={() => { setTab('free'); setSession(null); }}>{tr('自由翻卡', 'Free review')}</button>
            <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => { setTab('all'); setSession(null); }}>{tr('全部词句', 'All entries')}</button>
          </div>
        </div>
      ) : (
        <header className="iv-top">
          <button className="iv-back" onClick={p.onClose}>← {tr('返回', 'Back')}</button>
          <div className="iv-title">
            <b>{tr('词汇复习', 'Vocabulary review')}</b>
            <span>{items ? tr('{words} 个单词 · {sentences} 个句子', '{words} words · {sentences} sentences', { words: items.filter(i => i.kind === 'word').length, sentences: items.filter(i => i.kind === 'sentence').length }) : tr('载入中…', 'Loading…')}</span>
          </div>
          <div className="iv-wb-tabs" role="tablist" aria-label={tr('词汇中心页签', 'Vocabulary tabs')}>
            <button role="tab" aria-selected={tab === 'today'} className={tab === 'today' ? 'on' : ''} onClick={() => setTab('today')}>{tr('今日复习', 'Today')}</button>
            <button role="tab" aria-selected={tab === 'free'} className={tab === 'free' ? 'on' : ''} onClick={() => { setTab('free'); setSession(null); }}>{tr('自由翻卡', 'Free review')}</button>
            <button role="tab" aria-selected={tab === 'all'} className={tab === 'all' ? 'on' : ''} onClick={() => { setTab('all'); setSession(null); }}>{tr('全部词句', 'All entries')}</button>
          </div>
        </header>
      )}

      {missingEntry && (
        <p className="vc-missing" role="status">{tr('该词条已移除（可能来自已删除的精读/精听记录）。', 'This entry was removed, possibly with its reading or listening record.')}</p>
      )}

      {items === null ? (
        <div className="iv-wb-empty">{tr('载入词汇…', 'Loading vocabulary…')}</div>
      ) : tab === 'today' ? (
        session ? (
          session.queue.length === 0 || session.idx >= session.queue.length ? (
            <div className="vc-done">
              <h3>{tr('本轮完成', 'Round complete')}</h3>
              <div className="vc-done-stats">
                <div><b>{session.done.again}</b><span>{tr('不认识', 'Again')}</span></div>
                <div><b>{session.done.hard}</b><span>{tr('模糊', 'Hard')}</span></div>
                <div><b>{session.done.good}</b><span>{tr('认识', 'Good')}</span></div>
              </div>
              <p>
                {(() => {
                  const t = Date.now();
                  const within1 = data.vocabularyProgress.filter(x => !x.suspended && x.dueAt > t && x.dueAt <= t + DAY).length;
                  const within2 = data.vocabularyProgress.filter(x => !x.suspended && x.dueAt > t + DAY && x.dueAt <= t + 2 * DAY).length;
                  return tr('明天到期 {within1} 个，两天内再到期 {within2} 个。', '{within1} due tomorrow, and another {within2} due within two days.', { within1, within2 });
                })()}
              </p>
              <button className="as-primary" onClick={() => { setSession(null); setNow(Date.now()); }}>{tr('回到今日复习', 'Back to today’s review')}</button>
            </div>
          ) : (() => {
            const cur = session.queue[session.idx];
            return (
              <div className="vc-session">
                <div className="vc-session-head">
                  <span>{tr('本次 {current}/{total}', 'This round {current}/{total}', { current: session.idx + 1, total: session.queue.length })}</span>
                  <span>{tr('不认识 {again} · 模糊 {hard} · 认识 {good}', 'Again {again} · Hard {hard} · Good {good}', session.done)}</span>
                  <button className="link-btn" onClick={() => setSession(null)}>{tr('结束本轮', 'End round')}</button>
                </div>
                <FlashcardDeck
                  entries={[{
                    id: cur.key,
                    kind: cur.kind,
                    text: cur.text,
                    note: cur.note,
                    phonetic: cur.phonetic,
                    gloss: cur.gloss,
                    sentence: cur.sentence,
                    context: cur.context,
                    source: sourceText(cur),
                  }]}
                  className="fc-full"
                  reviewMode
                  label={tr('本次 {current} / {total}', 'This round {current} / {total}', { current: session.idx + 1, total: session.queue.length })}
                  onRate={(_e, r) => rate(cur, r)}
                />
              </div>
            );
          })()
        ) : (
          <div className="vc-today">
            <div className="vc-stats">
              <div><b>{counts?.due ?? 0}</b><span>{tr('今日到期', 'Due today')}</span></div>
              <div><b>{Math.min(counts?.fresh ?? 0, 10)}</b><span>{tr('新词（最多 10）', 'New (up to 10)')}</span></div>
              <div><b>{data.vocabularyProgress.filter(x => x.suspended).length}</b><span>{tr('已暂停', 'Paused')}</span></div>
            </div>
            {(counts?.queueLength ?? 0) === 0 ? (
              <div className="iv-wb-empty">
                {tr('今天没有到期的单词。可以去「全部词句」查看下次到期时间，或先做一套题积累词汇。', 'No words are due today. Check upcoming due dates in All entries, or practise a test to build your vocabulary.')}
              </div>
            ) : (
              <>
                <button className="as-primary" onClick={startReview}>
                  {tr('开始复习（{count} 张）', 'Start review ({count} cards)', { count: counts?.queueLength ?? 0 })}
                </button>
                {(counts?.overflow ?? 0) > 0 && (
                  <p className="vc-hint">{tr('今日还有 {count} 个，完成本轮后可继续。', '{count} more today; continue after this round.', { count: counts!.overflow })}</p>
                )}
                <p className="vc-hint">{tr('间隔：3 → 7 → 14 → 30 → 60 → 120 → 180 天；「不认识」会在本轮稍后重现，最多 3 次。', 'Intervals: 3 → 7 → 14 → 30 → 60 → 120 → 180 days. “Again” repeats later in this round, up to 3 times.')}</p>
              </>
            )}
          </div>
        )
      ) : tab === 'free' ? (
        <div className="vc-free">
          <div className="iv-wb-filter" role="group" aria-label={tr('翻卡筛选', 'Filter flashcards')}>
            {(['all', 'word', 'sentence'] as const).map(f => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'all' ? tr('全部', 'All') : f === 'word' ? tr('单词', 'Words') : tr('句子', 'Sentences')}
              </button>
            ))}
          </div>
          <FlashcardDeck
            entries={freeItems}
            className="fc-full"
            onDetail={e => setDetail(items.find(i => i.key === e.id) ?? null)}
            emptyText={tr('还没有词条。精读划词或精听加入生词后，这里就会出现。', 'No entries yet. Highlight vocabulary during reading or add words during listening to see them here.')}
          />
          <p className="affil-note">{tr('自由翻卡只浏览，不会改变复习进度和到期时间。', 'Free review is browse-only and does not change progress or due dates.')}</p>
        </div>
      ) : (
        <div className="vc-all">
          <div className="iv-wb-filter" role="group" aria-label={tr('词条筛选', 'Filter entries')}>
            {(['all', 'word', 'sentence', 'reading', 'listening'] as const).map(f => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'all' ? tr('全部', 'All') : f === 'word' ? tr('单词', 'Words') : f === 'sentence' ? tr('句子', 'Sentences') : f === 'reading' ? tr('精读来源', 'From reading') : tr('精听来源', 'From listening')}
              </button>
            ))}
          </div>
          {allItems.length === 0 ? (
            <div className="iv-wb-empty">{tr('没有符合条件的词条。', 'No entries match this filter.')}</div>
          ) : (
            <div className="iv-wb-list">
              {allItems.map(it => {
                const pr = pmap.get(it.key);
                return (
                  <div className="vc-row" key={it.key}>
                    <button className="vc-row-main" onClick={() => setDetail(it)}>
                      <span className={`iv-chip ${it.kind}`}>{it.kind === 'word' ? tr('单词', 'Word') : tr('句子', 'Sentence')}</span>
                      <span className="iv-wb-row-text">{it.text}</span>
                      <small>{sourceText(it) || tr('来源未知', 'Unknown source')}</small>
                    </button>
                    <div className="vc-row-side">
                      {it.kind === 'word' && (
                        <>
                          <span className="vc-due">{dueLabel(pr, now, language)}</span>
                          {pr?.lastRating && <span className="vc-last">{tr('上次：{rating}', 'Last: {rating}', { rating: ratingLabel(pr.lastRating, language) })}</span>}
                          <button className="link-btn" onClick={() => toggleSuspend(it)}>
                            {pr?.suspended ? tr('恢复复习', 'Resume review') : tr('暂停复习', 'Pause review')}
                          </button>
                        </>
                      )}
                      {it.reading && (
                        <button className="link-btn" onClick={() => jumpReading(it)}>{tr('精读原文', 'Reading text')}</button>
                      )}
                      {it.listening && (
                        <button className="link-btn" onClick={() => jumpListening(it)}>{tr('精听篇目', 'Listening section')}</button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {detail && (
        <div className="iv-wb-detail-bg" onClick={() => setDetail(null)}>
          <div
            className={`iv-wb-detail ${detail.kind}`}
            role="dialog"
            aria-modal="true"
            aria-label={tr('{text} 词条详情', '{text} entry details', { text: detail.text })}
            onClick={e => e.stopPropagation()}
          >
            <div className="iv-wb-detail-head">
              <span className={`iv-chip ${detail.kind}`}>{detail.kind === 'word' ? tr('单词', 'Word') : tr('句子', 'Sentence')}</span>
              <b className="iv-wb-detail-text">{detail.text}</b>
              <button className="iv-x" aria-label={tr('关闭词条详情', 'Close entry details')} onClick={() => setDetail(null)}>✕</button>
            </div>
            {(detail.phonetic || detail.gloss) && (
              <p className="iv-wb-lex">{[detail.phonetic, detail.gloss].filter(Boolean).join(' · ')}</p>
            )}
            {detail.note && <div className="iv-wb-note">{detail.note}</div>}
            {detail.sentence && <p className="iv-wb-sent">{detail.sentence}</p>}
            {detail.context && <p className="iv-wb-ctx">{detail.context}</p>}
            <div className="iv-wb-src">{tr('出处：{source}', 'Source: {source}', { source: sourceText(detail) || tr('未知', 'Unknown') })}</div>
            {detail.kind === 'word' && (
              <div className="iv-wb-src">
                {(() => {
                  const pr = pmap.get(detail.key);
                  return pr
                    ? tr('{due} · 复习 {reps} 次 · 遗忘 {lapses} 次{suspended}', '{due} · {reps} reviews · {lapses} lapses{suspended}', {
                      due: dueLabel(pr, now, language), reps: pr.reps, lapses: pr.lapses,
                      suspended: pr.suspended ? tr(' · 已暂停', ' · Paused') : '',
                    })
                    : tr('新词，还没有复习记录', 'New word; no review history yet');
                })()}
              </div>
            )}
            <div className="iv-wb-detail-ops">
              {detail.reading && (
                <button className="iv-btn" onClick={() => { jumpReading(detail); setDetail(null); }}>{tr('跳回精读原文', 'Back to reading text')}</button>
              )}
              {detail.listening && (
                <button className="iv-btn" onClick={() => { jumpListening(detail); setDetail(null); }}>{tr('跳回精听篇目', 'Back to listening section')}</button>
              )}
              <button className="iv-btn plain" onClick={() => setDetail(null)}>{tr('关闭', 'Close')}</button>
            </div>
          </div>
        </div>
      )}

      <p className="affil-note">
        {tr('同词来自精读与精听时只生成一个复习单位，两个来源都可以跳转。', 'A word found in both reading and listening creates one review item, with links to both sources.')}
      </p>
    </div>
  );
}
