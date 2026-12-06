import type { StoredTest } from '../lib/store';
import { tk } from '../lib/store';
import type { ActiveSessionMeta } from '../lib/activeSession';
import { clearActiveSession, discardSession } from '../lib/activeSession';
import { countWords } from './WritingView';
import { fmtDuration } from '../lib/history';
import { useI18n, type TranslationValues, type UiLanguage } from '../lib/i18n';

interface Props {
  sessions: ActiveSessionMeta[];
  tests: StoredTest[];
  onContinue: (m: ActiveSessionMeta, t: StoredTest) => void;
  onRestart: (m: ActiveSessionMeta, t: StoredTest) => void;
  onDiscard: (m: ActiveSessionMeta) => void;
}

type Translator = (zh: string, en: string, values?: TranslationValues) => string;

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};

function scopeText(m: ActiveSessionMeta, t: Translator): string {
  const c = m.config;
  switch (c.scope) {
    case 'passage': return t('阅读单篇 Passage {n}', 'Reading Passage {n}', { n: c.passageIdx + 1 });
    case 'reading': return t('阅读整卷', 'Full Reading test');
    case 'writing': return t('写作', 'Writing');
    case 'listening': return c.listeningMode === 'practice'
      ? t('听力整套（练习模式）', 'Full Listening test (Practice mode)')
      : t('听力整套', 'Full Listening test');
    case 'lsection': return t('听力单节 Section {n}', 'Listening Section {n}', { n: c.passageIdx + 1 });
    case 'listeningReading': {
      const phase = m.fullPhase === 'listening' ? t('听力段', 'Listening') : t('阅读段', 'Reading');
      return t('听力 + 阅读 · 当前{phase}', 'Listening + Reading · Current: {phase}', { phase });
    }
    case 'full': {
      const phase = m.fullPhase === 'listening'
        ? t('听力段', 'Listening')
        : m.fullPhase === 'writing' ? t('写作段', 'Writing') : t('阅读段', 'Reading');
      return t('全科连练 · 当前{phase}', 'Full test · Current: {phase}', { phase });
    }
    default: return c.scope;
  }
}

function phaseOf(m: ActiveSessionMeta): 'reading' | 'listening' | 'writing' {
  if (m.config.scope === 'full' || m.config.scope === 'listeningReading') return m.fullPhase;
  if (m.config.scope === 'writing') return 'writing';
  if (m.config.scope === 'listening' || m.config.scope === 'lsection') return 'listening';
  return 'reading';
}

function isUntimed(m: ActiveSessionMeta): boolean {
  const c = m.config;
  return c.listeningMode === 'practice'
    && (c.scope === 'listening' || c.scope === 'lsection' || ((c.scope === 'full' || c.scope === 'listeningReading') && m.fullPhase === 'listening'));
}

function progressOf(m: ActiveSessionMeta, test: StoredTest | undefined, t: Translator) {
  const phase = phaseOf(m);
  const c = m.config;
  let text = '';
  if (phase === 'writing') {
    const essays = readJson<string[]>(tk(m.testId, 'essays'), ['', '']);
    text = t('Task 1 {w1} 词 · Task 2 {w2} 词', 'Task 1: {w1} words · Task 2: {w2} words', {
      w1: countWords(essays[0] ?? ''), w2: countWords(essays[1] ?? ''),
    });
  } else {
    const ans = readJson<Record<string, unknown>>(tk(m.testId, phase === 'listening' ? 'lanswers' : 'answers'), {});
    const counted = Object.values(ans).filter(v =>
      Array.isArray(v) ? v.length > 0 : String(v ?? '').trim() !== '').length;
    const passages = phase === 'listening' ? [] : (test?.passages ?? []);
    const scoped = phase === 'reading' && c.scope === 'passage'
      ? passages.slice(c.passageIdx, c.passageIdx + 1)
      : passages;
    const readingTotal = scoped.reduce((n, p) => n + p.groups.reduce((k, g) => k + g.questions.length, 0), 0);
    const listeningSections = phase === 'listening' ? (test?.listening?.sections ?? []) : [];
    const listeningTotal = listeningSections.reduce((n, s) => n + (s.question_groups ?? [])
      .reduce((k, g) => k + (g.questions?.length ?? 0), 0), 0);
    const total = phase === 'listening' ? listeningTotal : readingTotal;
    text = total ? t('已答 {counted}/{total}', '{counted}/{total} answered', { counted, total }) : t('已答 {counted}', '{counted} answered', { counted });
  }

  let remain = '';
  if (m.untimed || isUntimed(m)) {
    remain = t('当前阶段不限时', 'Current section is untimed');
  } else {
    const timer = readJson<{ secondsLeft?: number } | null>(tk(m.testId, 'timer'), null);
    const seconds = timer && Number(timer.secondsLeft) > 0
      ? Number(timer.secondsLeft)
      : (phase === 'writing' ? c.writingMinutes : c.minutes) * 60;
    remain = t('剩余 {time}', '{time} left', { time: fmtDuration(seconds).padStart(5, '0') });
  }
  const position = phase === 'writing'
    ? `Task ${m.wPart + 1}`
    : phase === 'listening'
      ? t('Section {section} · 第 {current} 题', 'Section {section} · Question {current}', { section: (m.listeningSection ?? 0) + 1, current: m.current })
      : t('Part {part} · 第 {current} 题', 'Part {part} · Question {current}', { part: m.partIdx + 1, current: m.current });
  return { text, remain, position };
}

function whenText(at: number, language: UiLanguage, t: Translator): string {
  const d = new Date(at);
  const now = new Date();
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  if (d.toDateString() === now.toDateString()) return t('今天 {time}', 'Today, {time}', { time: hm });
  const yesterday = new Date(now.getTime() - 86400000);
  if (d.toDateString() === yesterday.toDateString()) return t('昨天 {time}', 'Yesterday, {time}', { time: hm });
  return d.toLocaleDateString(language === 'zh' ? 'zh-CN' : 'en', { month: 'numeric', day: 'numeric' }) + ` ${hm}`;
}

export default function ActiveSessionCard({ sessions, tests, onContinue, onRestart, onDiscard }: Props) {
  const { language, t } = useI18n();
  const m = sessions[0];
  const test = m ? tests.find(x => x.id === m.testId) : undefined;
  if (!m || !test) return null;
  const p = progressOf(m, test, t);
  const name = test.name;

  return (
    <section className="as-wrap" aria-label={t('继续上次练习', 'Continue last practice')}>
      <div className="as-card">
        <div className="as-head">
          <span className="as-label">{t('继续上次练习', 'Continue last practice')}</span>
          <span className="as-when">{t('上次作答：{time}', 'Last worked on: {time}', { time: whenText(m.updatedAt, language, t) })}</span>
        </div>
        <div className="as-title">{name}</div>
        <div className="as-meta">{scopeText(m, t)} · {p.position} · {p.text} · {p.remain}</div>
        <div className="as-ops">
          <button className="as-primary" onClick={() => onContinue(m, test)}>{t('继续练习', 'Continue practice')}</button>
          <button className="as-secondary" onClick={() => onRestart(m, test)}>{t('重新开始', 'Start over')}</button>
          <button className="as-danger" onClick={() => {
            const message = t(
              '放弃「{name}」的当前进度？\n\n将删除这套题的作答、作文、笔记、高亮和计时。\n已交卷的练习记录、写作答卷和学习数据不会被删除。此操作不可撤销。',
              'Discard your current progress for “{name}”?\n\nThis deletes its answers, essays, notes, highlights and timer.\nSubmitted records, writing attempts and learning data will be kept. This cannot be undone.',
              { name },
            );
            if (confirm(message)) {
              discardSession(m.testId);
              clearActiveSession(m.testId);
              onDiscard(m);
            }
          }}>{t('放弃进度', 'Discard progress')}</button>
        </div>
      </div>
    </section>
  );
}
