import AppDialog from './AppDialog';
import { useI18n } from '../lib/i18n';

interface Props {
  fontSize: 'std' | 'lg' | 'xl';
  scheme: 'bow' | 'wob' | 'yob';
  brightness: number;
  onFontSize: (value: 'std' | 'lg' | 'xl') => void;
  onScheme: (value: 'bow' | 'wob' | 'yob') => void;
  onBrightness: (value: number) => void;
  onClose: () => void;
}

export default function SettingsModal({
  fontSize, scheme, brightness, onFontSize, onScheme, onBrightness, onClose,
}: Props) {
  const { language, setLanguage, t } = useI18n();

  return (
    <AppDialog labelledBy="settings-title" onClose={onClose} className="settings-modal gm-settings-modal">
      <h2 id="settings-title">{t('外观与偏好设置', 'Appearance & settings')}</h2>

      <div className="gm-set-section">
        <span className="gm-set-label">{t('配色主题', 'Colour theme')}</span>
        <div className="gm-theme-grid" role="radiogroup" aria-label={t('配色主题', 'Colour theme')}>
          {([
            { key: 'bow' as const, name: t('浅色默认', 'Light'), bg: '#f8fafd', card: '#ffffff', fg: '#1f1f1f', accent: '#0b57d0' },
            { key: 'wob' as const, name: t('深色柔和', 'Dark'), bg: '#131314', card: '#1e1f20', fg: '#e3e3e3', accent: '#a8c7fa' },
            { key: 'yob' as const, name: t('黑底高对比', 'High contrast'), bg: '#131314', card: '#1e1f20', fg: '#ffd43b', accent: '#ffd43b' },
          ]).map(item => (
            <button
              key={item.key}
              type="button"
              role="radio"
              aria-checked={scheme === item.key}
              className={'gm-theme-card' + (scheme === item.key ? ' on' : '')}
              onClick={() => onScheme(item.key)}
            >
              <span className="gm-theme-swatch" style={{ background: item.bg }}>
                <span className="gm-theme-mini" style={{ background: item.card, color: item.fg }}>
                  <b>Aa</b>
                  <i style={{ background: item.accent }} />
                </span>
              </span>
              <span className="gm-theme-name">{item.name}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="gm-set-section">
        <span className="gm-set-label">{t('题目文字大小', 'Exam text size')}</span>
        <div className="gm-seg-group" role="radiogroup" aria-label={t('文字大小', 'Text size')}>
          {([
            ['std', t('标准', 'Regular')],
            ['lg', t('大号', 'Large')],
            ['xl', t('特大', 'Extra large')],
          ] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={fontSize === k}
              className={fontSize === k ? 'on' : ''}
              onClick={() => onFontSize(k)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="gm-set-section">
        <span className="gm-set-label">{t('界面语言', 'Interface language')}</span>
        <div className="gm-seg-group" role="radiogroup" aria-label={t('界面语言', 'Interface language')}>
          <button type="button" role="radio" aria-checked={language === 'zh'} className={language === 'zh' ? 'on' : ''} onClick={() => setLanguage('zh')}>
            简体中文
          </button>
          <button type="button" role="radio" aria-checked={language === 'en'} className={language === 'en' ? 'on' : ''} onClick={() => setLanguage('en')}>
            English
          </button>
        </div>
      </div>

      <div className="gm-set-section">
        <div className="gm-set-head">
          <label htmlFor="ui-brightness" className="gm-set-label">{t('屏幕亮度', 'Screen brightness')}</label>
          <span className="gm-set-val">{brightness}%</span>
        </div>
        <input
          id="ui-brightness"
          className="gm-range"
          type="range"
          min={50}
          max={100}
          value={brightness}
          onChange={e => onBrightness(Number(e.target.value))}
        />
      </div>

      <div className="row" style={{ justifyContent: 'flex-end', marginTop: 18, marginBottom: 0 }}>
        <button className="as-primary" autoFocus onClick={onClose}>{t('完成', 'Done')}</button>
      </div>
    </AppDialog>
  );
}
