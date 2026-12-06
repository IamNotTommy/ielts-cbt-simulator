import { useState } from 'react';
import { useI18n } from '../lib/i18n';

interface Props {
  md: string | null;
  loading: boolean;
  onDownload: () => void;
}

/** 写作判改报告（Markdown）：展开查看原文 / 下载 .md；没有 markdown 渲染库，用等宽 <pre> 展示 */
export default function WritingReportBox({ md, loading, onDownload }: Props) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  return (
    <div className="ai-grade-box ai-report-box">
      <div className="ai-report-head">
        <b>{t('写作判改报告（Markdown）', 'Writing grading report (Markdown)')}</b>
        <span className="ai-report-actions">
          <button className="preset-btn" disabled={!md} onClick={() => setOpen(o => !o)}>
            {open ? t('收起', 'Collapse') : t('展开查看', 'View report')}
          </button>
          <button className="preset-btn" disabled={!md} onClick={onDownload}>{t('下载 .md', 'Download .md')}</button>
        </span>
      </div>
      {loading && <p className="ai-report-loading">{t('报告生成中…', 'Generating report…')}</p>}
      {open && md && <pre className="ai-report-md">{md}</pre>}
    </div>
  );
}
