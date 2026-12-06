import { useState } from 'react';
import type { SessionConfig, StoredTest } from '../lib/store';
import { loadLlmConfig } from '../lib/store';
import { WRITING_GRADING } from '../lib/features';
import { useI18n } from '../lib/i18n';
import AppDialog from './AppDialog';

interface Props {
  test: StoredTest;
  willReplace?: boolean;
  onCancel: () => void;
  onStart: (cfg: SessionConfig) => void;
}

type Scope = SessionConfig['scope'];

export default function StartModal({ test, willReplace = false, onCancel, onStart }: Props) {
  const { t } = useI18n();
  const hasReading = test.passages.length > 0;
  const hasWriting = test.writingTasks.length > 0;
  const [scope, setScope] = useState<Scope>(hasReading ? 'reading' : 'writing');
  const [passageIdx, setPassageIdx] = useState(0);
  const [custom, setCustom] = useState(false);
  const [minutes, setMinutes] = useState('60');
  const [writingMinutes, setWritingMinutes] = useState('60');
  const [lMode, setLMode] = useState<'real' | 'practice'>('practice');
  const [timeErr, setTimeErr] = useState('');

  const validMinutes = (s: string) => /^\d+$/.test(s) && Number(s) >= 1 && Number(s) <= 180;
  const digitsOnly = (s: string) => s.replace(/[^\d]/g, '');

  const llmOk = (() => {
    const c = loadLlmConfig();
    const ok = (s: { baseUrl: string; apiKey: string; model: string }) => !!(s.baseUrl && s.apiKey && s.model);
    return ok(c.grader) || ok(c.text);
  })();
  const hasListening = !!test.listening?.sections?.length;
  const hasListeningMode = scope === 'listening' || scope === 'lsection' || scope === 'full' || scope === 'listeningReading';
  const showListeningMode = hasListening && hasListeningMode;
  const showGradeOpt = scope === 'writing' || scope === 'full';
  const gradeWriting = WRITING_GRADING && showGradeOpt && llmOk;
  const strictMinutes = (s: Scope) => (s === 'passage' ? 20 : s === 'listening' ? 32 : s === 'lsection' ? 10 : 60);

  const start = () => {
    if (custom) {
      const needReading = scope !== 'writing';
      const needWriting = scope === 'writing' || scope === 'full';
      if ((needReading && !validMinutes(minutes)) || (needWriting && !validMinutes(writingMinutes))) {
        setTimeErr(t('请输入有效数字：大于 0 的整数分钟数（最长 180 分钟）', 'Enter a whole number of minutes between 1 and 180.'));
        return;
      }
    }
    setTimeErr('');
    onStart({
      scope,
      passageIdx,
      minutes: custom ? Number(minutes) : strictMinutes(scope),
      writingMinutes: custom ? Number(writingMinutes) : 60,
      gradeWriting,
      listeningMode: hasListeningMode ? lMode : undefined,
    });
  };

  const opt = (value: Scope, label: string, sub: string, wide = false) => (
    <label className={'scope-opt' + (wide ? ' scope-wide' : '') + (scope === value ? ' on' : '')}>
      <input type="radio" name="scope" checked={scope === value} onChange={() => setScope(value)} />
      <span><b>{label}</b><small>{sub}</small></span>
    </label>
  );

  const scopeLabel: Record<Scope, string> = {
    passage: t('单篇 Passage {n}', 'Single Passage {n}', { n: passageIdx + 1 }),
    reading: t('阅读整卷', 'Full Reading test'),
    lsection: t('单个 Section {n}', 'Single Section {n}', { n: passageIdx + 1 }),
    listening: t('听力整套', 'Full Listening test'),
    listeningReading: t('听力 + 阅读', 'Listening + Reading'),
    writing: t('写作', 'Writing'),
    full: t('全科连练', 'Full test'),
  };
  const totalMinutes = custom
    ? (scope === 'writing' ? Number(writingMinutes || 0) : scope === 'full' ? Number(minutes || 0) + Number(writingMinutes || 0) : Number(minutes || 0))
    : scope === 'writing' ? 60 : scope === 'listeningReading' ? 32 + 60 : scope === 'full' ? (hasListening ? 32 + 60 + 60 : 60 + 60) : strictMinutes(scope);

  return (
    <AppDialog labelledBy="start-title" onClose={onCancel} className="start-modal">
      <div className="start-modal-head">
        <h2 id="start-title">{willReplace ? t('重新开始', 'Start over') : t('开始练习', 'Start practice')}</h2>
        <p className="start-sub">{test.name}</p>
      </div>

      <div className="start-modal-body">
        {willReplace && (
          <p className="form-err-box" style={{ marginTop: 0, marginBottom: 12 }}>
            {t(
              '只有一套题可以保留进度。点击“开始练习”后，当前进度和这套题已有的未交卷作答将被清除；历史成绩与学习记录会保留。',
              'Only one practice session can be kept. When you start, the current session and any unsubmitted answers for this test will be cleared. Submitted results and learning records will be kept.',
            )}
          </p>
        )}

        <h3 className="start-group">{t('练习内容', 'Practice content')}</h3>
        <div className="scope-list">
          {hasReading && opt('reading', t('阅读整卷', 'Full Reading test'), t('3 篇 40 题 · 60 分钟', '3 passages, 40 questions · 60 min'))}
          {hasReading && (
            <div className={'scope-opt' + (scope === 'passage' ? ' on' : '')} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label style={{ display: 'flex', gap: 8, flex: 1, cursor: 'pointer', minWidth: 0 }}>
                <input type="radio" name="scope" checked={scope === 'passage'} onChange={() => setScope('passage')} />
                <span><b>{t('单篇 Passage', 'Single Passage')}</b><small>{t('实考 20 分钟', '20 min')}</small></span>
              </label>
              <select
                aria-label={t('选择要练习的 Passage', 'Choose a Passage')}
                value={passageIdx}
                style={{ maxWidth: 128 }}
                onChange={e => { setPassageIdx(Number(e.target.value)); setScope('passage'); }}
              >
                {test.passages.map((p, i) => <option key={i} value={i}>{p.label} · {p.title.slice(0, 18)}</option>)}
              </select>
            </div>
          )}
          {hasListening && opt('listening', t('听力整套', 'Full Listening test'), t('4 节 40 题 · 约 32 分钟', '4 Sections, 40 questions · ~32 min'))}
          {hasListening && (
            <div className={'scope-opt' + (scope === 'lsection' ? ' on' : '')} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label style={{ display: 'flex', gap: 8, flex: 1, cursor: 'pointer', minWidth: 0 }}>
                <input type="radio" name="scope" checked={scope === 'lsection'} onChange={() => setScope('lsection')} />
                <span><b>{t('单个 Section', 'Single Section')}</b><small>{t('约 10 分钟', '~10 min')}</small></span>
              </label>
              <select
                aria-label={t('选择要练习的 Section', 'Choose a Section')}
                value={passageIdx}
                onChange={e => { setPassageIdx(Number(e.target.value)); setScope('lsection'); }}
              >
                {test.listening!.sections.map((sec, i) => <option key={i} value={i}>Section {sec.section_number ?? i + 1}</option>)}
              </select>
            </div>
          )}
          {hasWriting && opt('writing', t('写作', 'Writing'), t('Task 1 + Task 2 · 60 分钟', 'Task 1 + Task 2 · 60 min'))}
          {hasListening && hasReading && opt('listeningReading', t('听力 + 阅读', 'Listening + Reading'), t('按实考顺序：听力（{mode}模式）→ 阅读，不含写作', 'Exam order: Listening ({mode}) → Reading, without Writing', { mode: lMode === 'real' ? t('实考', 'Exam') : t('练习', 'Practice') }), !hasWriting)}
          {hasReading && hasWriting && opt('full', t('全科连练', 'Full test'), hasListening
            ? t('按实考顺序：听力（{mode}模式）→ 阅读 → 写作', 'Exam order: Listening ({mode}) → Reading → Writing', { mode: lMode === 'real' ? t('实考', 'Exam') : t('练习', 'Practice') })
            : t('按实考顺序：阅读 → 写作', 'Exam order: Reading → Writing'), true)}
        </div>

        {showListeningMode && (
          <>
            <h3 className="start-group">{t('听力作答方式', 'Listening mode')}</h3>
            <div className="gm-seg-row">
              <label className="gm-seg-pill">
                <input type="radio" name="lmode" checked={lMode === 'practice'} onChange={() => setLMode('practice')} />
                <span>{t('练习模式', 'Practice mode')} · <small style={{ opacity: 0.8 }}>{t('可暂停/倍速/不限时 ∞', 'Pause, speed, untimed ∞')}</small></span>
              </label>
              <label className="gm-seg-pill">
                <input type="radio" name="lmode" checked={lMode === 'real'} onChange={() => setLMode('real')} />
                <span>{t('实考模式', 'Exam mode')} · <small style={{ opacity: 0.8 }}>{t('连续播放无暂停', 'Continuous playback')}</small></span>
              </label>
            </div>
          </>
        )}

        <h3 className="start-group">{t('计时方式', 'Timing')}</h3>
        <div className="gm-seg-row">
          <label className="gm-seg-pill">
            <input type="radio" name="timing" checked={!custom} onChange={() => setCustom(false)} />
            <span>{t('严格实考', 'Exam timing')}</span>
          </label>
          <label className="gm-seg-pill">
            <input type="radio" name="timing" checked={custom} onChange={() => setCustom(true)} />
            <span>{t('自定义时长', 'Custom')}</span>
          </label>
          {custom && scope !== 'writing' && (
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
              {t('阅读', 'Reading')}
              <input type="text" inputMode="numeric" value={minutes}
                onChange={e => { setMinutes(digitsOnly(e.target.value)); setTimeErr(''); }}
                style={{ width: 64, padding: '6px 8px', fontFamily: 'inherit', fontSize: 13.5 }} />
            </span>
          )}
          {custom && (scope === 'writing' || scope === 'full') && (
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
              {t('写作', 'Writing')}
              <input type="text" inputMode="numeric" value={writingMinutes}
                onChange={e => { setWritingMinutes(digitsOnly(e.target.value)); setTimeErr(''); }}
                style={{ width: 64, padding: '6px 8px', fontFamily: 'inherit', fontSize: 13.5 }} />
            </span>
          )}
          {custom && <span className="start-hint">{t('分钟（1-180）', 'min (1–180)')}</span>}
        </div>
        {custom && timeErr && <div role="alert" style={{ color: 'var(--gm-error)', fontSize: 12.5, marginTop: 6 }}>{timeErr}</div>}

        {WRITING_GRADING && showGradeOpt && (
          <p className="start-note">
            {llmOk
              ? t('判改模型已配置：交卷后自动进行写作 AI 判改（四维评分，仅供参考）。', 'A grading model is configured. Writing will be graded by AI after submission (four criteria; reference only).')
              : t('判改模型未配置：点「开始」后会让你选择要不要判改，也可跳过后在成绩单上再判改。', 'No grading model is configured. You can configure it next or grade from the results page later.')}
          </p>
        )}
      </div>

      <div className="start-modal-foot">
        <div className="start-summary" aria-live="polite">
          {scopeLabel[scope]} · {custom
            ? t('{time} 分钟（自定义）', '{time} min (custom)', { time: totalMinutes || '—' })
            : t('{time} 分钟', '{time} min', { time: totalMinutes })}
          {showListeningMode
            ? ` · ${lMode === 'real' ? t('实考音频', 'Exam audio') : t('练习音频', 'Practice audio')}`
            : ''}
        </div>
        <div className="start-modal-actions">
          <button className="as-secondary" autoFocus onClick={onCancel}>{t('取消', 'Cancel')}</button>
          <button className="as-primary" onClick={start}>{t('开始练习', 'Start practice')}</button>
        </div>
      </div>
    </AppDialog>
  );
}
