import { useState } from 'react';
import type { LlmConfig, LlmSlot } from '../lib/llm';
import { PRESET_KIMI } from '../lib/llm';
import { useI18n } from '../lib/i18n';
import AppDialog from './AppDialog';

interface Props {
  mode: 'pre' | 'post';
  cfg: LlmConfig;
  onSave: (slot: LlmSlot) => void;
  onSubmit: (chosen: boolean) => void;
  onSkip?: () => void;
  busy?: boolean;
  error?: string;
}

export default function GradingSetupModal({ mode, cfg, onSave, onSubmit, onSkip, busy, error }: Props) {
  const { t } = useI18n();
  const saved = cfg.grader;
  const complete = !!(saved.baseUrl && saved.apiKey && saved.model);
  const [choice, setChoice] = useState<'yes' | 'no'>(complete ? 'yes' : 'no');
  const [baseUrl, setBaseUrl] = useState(saved.baseUrl || PRESET_KIMI.baseUrl);
  const [apiKey, setApiKey] = useState(saved.apiKey);
  const [model, setModel] = useState(saved.model || PRESET_KIMI.model);
  const [errs, setErrs] = useState<{ baseUrl?: string; apiKey?: string; model?: string; top?: string }>({});

  const validate = () => {
    const e: typeof errs = {};
    const u = baseUrl.trim();
    if (!u) e.baseUrl = t('请填写 Base URL（如 https://api.moonshot.cn/v1）', 'Enter a Base URL (for example https://api.moonshot.cn/v1)');
    else if (!/^https?:\/\//i.test(u)) e.baseUrl = t('Base URL 必须以 http:// 或 https:// 开头', 'Base URL must start with http:// or https://');
    else if (/\s/.test(u)) e.baseUrl = t('Base URL 不能包含空格', 'Base URL cannot contain spaces');
    else if (!/^https?:\/\/[^\s/]+\.[^\s/]+/i.test(u) && !/^https?:\/\/localhost(:\d+)?/i.test(u)) {
      e.baseUrl = t('Base URL 看起来不完整，示例：https://api.moonshot.cn/v1', 'Base URL looks incomplete. Example: https://api.moonshot.cn/v1');
    }

    const k = apiKey.trim();
    if (!k) e.apiKey = t('请填写 API Key', 'Enter an API Key');
    else if (/\s/.test(k)) e.apiKey = t('API Key 不能包含空格', 'API Key cannot contain spaces');
    else if (/[一-龥]/.test(k)) e.apiKey = t('API Key 不应包含中文，请检查是否粘贴错行', 'API Key should not contain Chinese characters; check the pasted text');
    else if (k.length < 8) e.apiKey = t('API Key 太短，请检查是否完整', 'API Key is too short; check that it is complete');

    const m = model.trim();
    if (!m) e.model = t('请填写模型名（如 kimi-k2-0905-preview / deepseek-chat）', 'Enter a model name (for example kimi-k2-0905-preview or deepseek-chat)');
    else if (/\s/.test(m)) e.model = t('模型名不能包含空格', 'Model name cannot contain spaces');
    else if (/[一-龥]/.test(m)) e.model = t('模型名不应包含中文', 'Model name should not contain Chinese characters');

    setErrs(e);
    return Object.keys(e).length === 0;
  };

  const submit = () => {
    if (choice === 'no') { onSubmit(false); return; }
    if (!validate()) return;
    const slot: LlmSlot = { baseUrl: baseUrl.trim().replace(/\/+$/, ''), apiKey: apiKey.trim(), model: model.trim() };
    onSave(slot);
    onSubmit(true);
  };

  const preset = () => { setApiKey(''); setBaseUrl(PRESET_KIMI.baseUrl); setModel(PRESET_KIMI.model); setErrs({}); };
  const fieldErr = (k: 'baseUrl' | 'apiKey' | 'model') => errs[k] ? <div className="field-err">{errs[k]}</div> : null;

  return (
    <AppDialog labelledBy="grading-setup-title" onClose={() => onSkip?.()}>
      <h2 id="grading-setup-title">{mode === 'pre' ? t('写作 AI 判改设置', 'Writing AI grading setup') : t('现场判改', 'Grade now')}</h2>
      <p className="modal-note" style={{ margin: '0 0 14px' }}>
        {mode === 'pre'
          ? t('这套题包含写作。可以先决定交卷后要不要 AI 判改；判改需要判改模型的 Base URL / API Key / 模型名（Key 只存本机浏览器）。', 'This test includes Writing. Choose whether to use AI grading after submission. It requires a Base URL, API Key and model name. The key stays in this browser.')
          : t('这套题考试已结束。填写判改模型后即可立刻批改刚才的作文；不填也可以直接看成绩。', 'This test is complete. Enter a grading model to grade your essays now, or skip to view your results.')}
      </p>

      <div className="row" style={{ marginTop: 6, flexWrap: 'wrap' }}>
        <label>{t('判改', 'AI grading')}</label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0, whiteSpace: 'nowrap', flex: '0 0 auto' }}>
          <input type="radio" name="gradeChoice" checked={choice === 'yes'} onChange={() => { setChoice('yes'); setErrs({}); }} />
          {t('要判改', 'Grade my writing')}
          <small className="form-hint">{t('交卷后按四维给分', 'Four criteria after submission')}</small>
        </label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', minWidth: 0, whiteSpace: 'nowrap', flex: '0 0 auto' }}>
          <input type="radio" name="gradeChoice" checked={choice === 'no'} onChange={() => { setChoice('no'); setErrs({}); }} />
          {t('不判改', 'Do not grade')}
          <small className="form-hint">
            {mode === 'pre' ? t('只存作文，成绩显示 Not graded', 'Save essays only; show Not graded') : t('直接看成绩，写作显示 Not graded', 'View results with Writing as Not graded')}
          </small>
        </label>
      </div>

      {choice === 'yes' && (
        <div style={{ marginTop: 6 }}>
          <div className="row">
            <label htmlFor="grader-base-url">Base URL</label>
            <input
              id="grader-base-url"
              type="text"
              placeholder="https://api.moonshot.cn/v1"
              value={baseUrl}
              onChange={e => { setBaseUrl(e.target.value); setErrs(er => ({ ...er, baseUrl: undefined, top: undefined })); }}
              style={{ flex: 1, borderColor: errs.baseUrl ? '#c92a2a' : undefined }}
              disabled={busy}
            />
            <button type="button" className="preset-btn" onClick={preset} disabled={busy}>{t('Kimi 预设', 'Kimi preset')}</button>
          </div>
          {fieldErr('baseUrl')}

          <div className="row">
            <label htmlFor="grader-api-key">API Key</label>
            <input
              id="grader-api-key"
              type="password"
              placeholder="sk-…"
              value={apiKey}
              onChange={e => { setApiKey(e.target.value); setErrs(er => ({ ...er, apiKey: undefined, top: undefined })); }}
              style={{ flex: 1, borderColor: errs.apiKey ? '#c92a2a' : undefined }}
              disabled={busy}
            />
          </div>
          {fieldErr('apiKey')}

          <div className="row">
            <label htmlFor="grader-model">{t('模型名', 'Model name')}</label>
            <input
              id="grader-model"
              type="text"
              placeholder={PRESET_KIMI.model}
              value={model}
              onChange={e => { setModel(e.target.value); setErrs(er => ({ ...er, model: undefined, top: undefined })); }}
              style={{ flex: 1, borderColor: errs.model ? '#c92a2a' : undefined }}
              disabled={busy}
            />
          </div>
          {fieldErr('model')}

          <p className="form-hint" style={{ margin: '4px 0 0' }}>
            {t('判改端点需兼容 OpenAI 的 /chat/completions；这里填的配置与首页「判改模型配置」是同一份。', 'The endpoint must support OpenAI-compatible /chat/completions. This uses the same configuration as the grading model on the home page.')}
          </p>
        </div>
      )}

      {(errs.top || error) && <div className="form-err-box">{error ?? errs.top}</div>}

      <div className="row" style={{ justifyContent: 'flex-end', gap: 10, marginTop: 18, marginBottom: 0 }}>
        {mode === 'post' && (
          <button className="btn-dark" style={{ padding: '10px 22px' }} onClick={() => onSkip?.()} disabled={busy}>
            {t('先不看判改', 'Skip grading')}
          </button>
        )}
        <button className="btn-ok" onClick={submit} disabled={busy}>
          {busy ? t('判改中…', 'Grading…') : mode === 'pre'
            ? (choice === 'yes' ? t('保存并开始', 'Save and start') : t('不判改，开始', 'Start without grading'))
            : (choice === 'yes' ? t('开始判改', 'Start grading') : t('查看成绩', 'View results'))}
        </button>
      </div>
      <p className="affil-note">{t('AI 评分仅供参考，非官方成绩', 'AI grading is for reference only and is not an official score')}</p>
    </AppDialog>
  );
}
