import { useState } from 'react';
import AppDialog from './AppDialog';
import { useI18n } from '../lib/i18n';

export type SubmitSkill = 'reading' | 'listening' | 'writing';

export interface ObjectiveSummary {
  kind: 'objective';
  answered: number;
  total: number;
  unanswered: number[];
  flagged: number[];
}

export interface WritingSummary {
  kind: 'writing';
  tasks: {
    task: 1 | 2;
    words: number;
    minWords: number;
    hasText: boolean;
  }[];
  flagged: number[];
}

interface Props {
  skill: SubmitSkill;
  testName: string;
  scopeLabel: string;
  elapsedSec: number;
  fullTransition: boolean;
  summary: ObjectiveSummary | WritingSummary;
  actionLabel?: string;
  onJump: (questionNo: number) => void;
  onClose: () => void;
  onConfirm: () => void;
}

const CHIP_LIMIT = 12;

function fmt(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function Chips({ nos, tone, onJump }: { nos: number[]; tone: 'warn' | 'flag'; onJump: (n: number) => void }) {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState(false);
  if (!nos.length) return <span className="sr-ok">{t('无', 'None')}</span>;
  const shown = expanded ? nos : nos.slice(0, CHIP_LIMIT);
  return (
    <span className={`sr-chips ${tone}`}>
      {shown.map(n => (
        <button key={n} className="sr-chip" onClick={() => onJump(n)} title={t('跳到第 {n} 题', 'Go to question {n}', { n })}>{n}</button>
      ))}
      {!expanded && nos.length > CHIP_LIMIT && (
        <button className="sr-expand" onClick={() => setExpanded(true)}>{t('展开全部（{count}）', 'Show all ({count})', { count: nos.length })}</button>
      )}
      {expanded && nos.length > CHIP_LIMIT && (
        <button className="sr-expand" onClick={() => setExpanded(false)}>{t('收起', 'Show less')}</button>
      )}
    </span>
  );
}

export default function SubmitReviewModal(p: Props) {
  const { t } = useI18n();
  const [note, setNote] = useState('');
  const s = p.summary;
  const flagged = s.flagged;
  const unanswered = s.kind === 'objective' ? s.unanswered : [];
  const confirmLabel = p.actionLabel ?? (p.fullTransition ? t('结束本阶段', 'Finish this section') : t('确认交卷', 'Submit test'));

  return (
    <AppDialog labelledBy="sr-title" onClose={p.onClose} className="sr-modal">
      <h2 id="sr-title">{t('确认交卷？', 'Submit your answers?')}</h2>
      <p className="sr-sub">{p.testName} · {p.scopeLabel} · {t('用时 {time}', 'Time: {time}', { time: fmt(p.elapsedSec) })}</p>

      {s.kind === 'objective' ? (
        <>
          <div className="sr-summary">
            <div className="sr-stat"><b>{s.answered}</b><span>/ {s.total} {t('已答', 'answered')}</span></div>
            <div className={`sr-stat${unanswered.length ? ' warn' : ''}`}><b>{unanswered.length}</b><span>{t('未答', 'Unanswered')}</span></div>
            <div className={`sr-stat${flagged.length ? ' flag' : ''}`}><b>{flagged.length}</b><span>{t('已标记', 'Flagged')}</span></div>
          </div>
          <div className="sr-line"><span className="sr-line-label">{t('未答题号', 'Unanswered questions')}</span><Chips nos={unanswered} tone="warn" onJump={p.onJump} /></div>
          <div className="sr-line"><span className="sr-line-label">{t('待检查（Flag）', 'To review (Flag)')}</span><Chips nos={flagged} tone="flag" onJump={p.onJump} /></div>
          {unanswered.length > 0 && <p className="sr-hint">{t('还有题没作答。点击题号可以回到那道题继续作答。', 'Some questions are unanswered. Select a question number to return to it.')}</p>}
        </>
      ) : (
        <div className="sr-writing">
          {s.tasks.map(task => (
            <div className="sr-task" key={task.task}>
              <b>Task {task.task}</b>
              <span className={!task.hasText ? 'warn-text' : task.words < task.minWords ? 'hint-text' : 'ok-text'}>
                {!task.hasText
                  ? t('未作答', 'No answer')
                  : task.words < task.minWords
                    ? t('{words} 词（未达到建议 {min} 词）', '{words} words (below the recommended {min})', { words: task.words, min: task.minWords })
                    : t('{words} 词（建议最低 {min} 词）', '{words} words (recommended minimum: {min})', { words: task.words, min: task.minWords })}
              </span>
            </div>
          ))}
          <div className="sr-line">
            <span className="sr-line-label">{t('已标记', 'Flagged')}</span>
            <Chips nos={flagged} tone="flag" onJump={() => setNote(t('写作没有题号跳转，可在底部导航切换 Task。', 'Writing has no question-number navigation. Use the bottom navigation to switch Tasks.'))} />
          </div>
          {note && <p className="sr-hint">{note}</p>}
          <p className="sr-hint">{t('词数不足只提醒，不会阻止交卷。', 'A low word count is only a warning and will not prevent submission.')}</p>
        </div>
      )}

      <div className="sr-ops">
        <button className="sr-back" autoFocus onClick={p.onClose}>{t('返回答题', 'Return to answers')}</button>
        <button className="sr-confirm" onClick={p.onConfirm}>{confirmLabel}</button>
      </div>
      <p className="sr-esc">{t('按 Esc 与「返回答题」效果相同', 'Esc has the same effect as “Return to answers”')}</p>
    </AppDialog>
  );
}
