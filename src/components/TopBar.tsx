import { useI18n } from '../lib/i18n';

interface Props {
  secondsLeft: number;
  untimed?: boolean;           // 练习模式听力：不限时
  onSettings: () => void;
  onHelp: () => void;
  onHide: () => void;
  onFinish: () => void;
  onHome: () => void;
  flagged?: boolean;
  onToggleFlag?: () => void;
  hideModeTabs?: boolean;
  mode: 'reading' | 'writing' | 'listening';
  onMode: (m: 'reading' | 'writing') => void;
  /** 演示题才显示考生编号与「演示内容」徽标；真实题包不再出现 */
  demo?: boolean;
  /** 交卷按钮文案（Full length 阶段切换时不同） */
  finishLabel?: string;
}

export default function TopBar({
  secondsLeft, untimed, onSettings, onHelp, onHide, onFinish, onHome, hideModeTabs,
  mode, onMode, flagged, onToggleFlag, demo, finishLabel,
}: Props) {
  const { t } = useI18n();
  const mm = Math.floor(Math.max(0, secondsLeft) / 60);
  const ss = Math.max(0, secondsLeft) % 60;
  const cls = secondsLeft <= 300 ? 'timer critical' : secondsLeft <= 600 ? 'timer danger' : 'timer';
  const final = !untimed && secondsLeft <= 60; // 最后一分钟顶部整条变红
  return (
    <div className={'topbar' + (final ? ' final' : '')}>
      <div className="mode-tabs">
        <button onClick={onHome} title={t('返回题库（当前作答会自动保存）', 'Back to library (answers are saved automatically)')}>‹ {t('题库', 'Library')}</button>
        {!hideModeTabs && (
          <>
            <button className={mode === 'reading' ? 'on' : ''} onClick={() => onMode('reading')}>Reading</button>
            <button className={mode === 'writing' ? 'on' : ''} onClick={() => onMode('writing')}>Writing</button>
          </>
        )}
      </div>
      {demo && <span className="demo-badge">{t('演示内容', 'Demo content')}</span>}
      {untimed ? (
        <span className="timer" title={t('练习模式 — 不限时', 'Practice mode — untimed')}>{t('不限时', 'Untimed')}</span>
      ) : (
        <span className={cls} aria-live={secondsLeft <= 60 ? 'polite' : 'off'}>{mm}:{String(ss).padStart(2, '0')} left</span>
      )}
      <div className="actions">
        {onToggleFlag && mode !== 'writing' && (
          <>
            <button
              onClick={onToggleFlag}
              className={flagged ? 'flagged' : ''}
              aria-pressed={!!flagged}
              aria-label={flagged ? t('取消当前题的标记', 'Remove flag from this question') : t('标记当前题，稍后回来检查', 'Flag this question to review later')}
              title={t('标记当前题，稍后回来检查', 'Flag this question to review later')}
            >⚑ {flagged ? t('已标记', 'Flagged') : t('标记', 'Flag')}</button>
            <span className="sep">|</span>
          </>
        )}
        <button className="tb-finish" onClick={onFinish} title={t('交卷前会先显示未答与标记摘要', 'Review unanswered and flagged questions before submitting')}>
          {finishLabel ?? t('交卷', 'Submit')}
        </button>
        <span className="sep">|</span>
        <button onClick={onSettings} title={t('语言、字号、配色与亮度', 'Language, text size, colours and brightness')}>{t('设置', 'Settings')}</button>
        <span className="sep">|</span>
        <button onClick={onHelp} title={t('快捷键与操作说明', 'Shortcuts and instructions')}>{t('帮助', 'Help')}</button>
        <span className="sep">|</span>
        <button onClick={onHide} title={t('隐藏屏幕（计时继续）', 'Hide screen (timer keeps running)')}>{t('隐藏', 'Hide')}</button>
      </div>
    </div>
  );
}
