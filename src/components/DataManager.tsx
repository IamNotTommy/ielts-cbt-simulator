/** 数据管理：创建全量备份 / 预检并恢复。API Key 与模型配置永远不进备份。 */
import { useEffect, useRef, useState } from 'react';
import type { BackupPreview, PlanModule, RestoreMode, RestorePlan, RestoreSummary } from '../lib/backup';
import {
  downloadBlob, exportBackupDetailed, inspectBackup, planRestore, restoreBackup,
} from '../lib/backup';
import { useI18n } from '../lib/i18n';

interface Props {
  onClose: () => void;
  onRestored: () => void;
  embedded?: boolean;
}

const fmtSize = (n: number) => (n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

const MODULES: { key: PlanModule; label: string }[] = [
  { key: 'tests', label: '题库' },
  { key: 'history', label: '练习记录' },
  { key: 'writing', label: '写作答卷' },
  { key: 'intensive', label: '精读' },
  { key: 'listen', label: '精听' },
  { key: 'sessions', label: '未完成练习' },
  { key: 'reviewItems', label: '错题复盘' },
  { key: 'vocabularyProgress', label: '词汇复习进度' },
  { key: 'wordbook', label: '词汇册' },
  { key: 'lwords', label: '生词本' },
  { key: 'media', label: '媒体' },
  { key: 'ui', label: '界面设置' },
];

export default function DataManager({ onClose, onRestored, embedded }: Props) {
  const { t } = useI18n();
  const [includeCore, setIncludeCore] = useState(true);
  const [includeSessions, setIncludeSessions] = useState(true);
  const [includeMedia, setIncludeMedia] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [exportResult, setExportResult] = useState<{ name: string; size: number; counts: string } | null>(null);
  const [exportErr, setExportErr] = useState('');

  const [preview, setPreview] = useState<BackupPreview | null>(null);
  const [mode, setMode] = useState<RestoreMode>('merge-keep');
  const [plan, setPlan] = useState<RestorePlan | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [summary, setSummary] = useState<RestoreSummary | null>(null);
  const [restoreErr, setRestoreErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const moduleLabel = (key: PlanModule): string => ({
    tests: t('题库', 'Test library'), history: t('练习记录', 'Practice history'),
    writing: t('写作答卷', 'Writing attempts'), intensive: t('精读', 'Intensive reading'),
    listen: t('精听', 'Intensive listening'), sessions: t('未完成练习', 'Unfinished practice'),
    reviewItems: t('错题复盘', 'Mistake review'), vocabularyProgress: t('词汇复习进度', 'Vocabulary progress'),
    wordbook: t('词汇册', 'Wordbook'), lwords: t('生词本', 'Listening vocabulary'),
    media: t('媒体', 'Media'), ui: t('界面设置', 'Interface settings'),
  })[key];

  const doExport = async (media: boolean) => {
    const r = await exportBackupDetailed({ includeMedia: media, onProgress: setProgress });
    downloadBlob(r.blob, r.fileName);
    return r;
  };

  const createBackup = async () => {
    setBusy(true);
    setExportErr('');
    setExportResult(null);
    setProgress(t('准备备份…', 'Preparing backup…'));
    try {
      const r = await doExport(includeMedia);
      setExportResult({
        name: r.fileName,
        size: r.blob.size,
        counts: t('题库 {tests} 套 · 练习记录 {records} 场 · 写作答卷 {writing} 份 · 精读 {intensive} 篇 · 精听 {listen} 篇 · 媒体 {media} 个', '{tests} tests · {records} attempts · {writing} writing attempts · {intensive} reading records · {listen} listening records · {media} media files', {
          tests: r.manifest.files.tests, records: r.manifest.files.records, writing: r.manifest.files.writingAttempts,
          intensive: r.manifest.files.intensive, listen: r.manifest.files.listen, media: r.manifest.files.media,
        }),
      });
      setProgress('');
    } catch (e) {
      setExportErr(`创建备份失败：${(e as Error).message}`);
      setProgress('');
    } finally {
      setBusy(false);
    }
  };

  const pickFile = async (file: File) => {
    setRestoreErr('');
    setSummary(null);
    setProgress(t('检查备份文件…', 'Checking backup file…'));
    try {
      const prev = await inspectBackup(file);
      if (prev.errors.length) {
        setPreview(null);
        setPlan(null);
        setRestoreErr(`备份文件有问题，未写入任何数据：\n${prev.errors.slice(0, 8).join('\n')}${prev.errors.length > 8 ? `\n…共 ${prev.errors.length} 条` : ''}`);
        setProgress('');
        return;
      }
      setPreview(prev);
      setProgress('');
    } catch (e) {
      setRestoreErr(`无法读取备份：${(e as Error).message}`);
      setProgress('');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  useEffect(() => {
    if (!preview) { setPlan(null); return; }
    let alive = true;
    void planRestore(preview, mode).then(p => {
      if (alive) setPlan(p);
    }).catch(() => { if (alive) setPlan(null); });
    return () => { alive = false; };
  }, [preview, mode]);

  const restore = async () => {
    if (!preview) return;
    setRestoreErr('');
    setRestoreBusy(true);
    setSummary(null);
    try {
      if (mode === 'replace') {
        setProgress(t('完整替换前，先创建一份包含媒体的当前备份…', 'Creating a current backup with media before replacement…'));
        try {
          await doExport(true);
        } catch (e) {
          setRestoreErr(`完整替换已中止：无法创建可回滚的当前备份（${(e as Error).message}）。`);
          return;
        }
        const warn = preview.manifest.includesMedia
          ? ''
          : t('\n\n⚠ 这个备份包不含媒体：替换后当前音频、题图与跟读录音会被移除，且无法从本包恢复。', '\n\n⚠ This backup has no media. Current audio, images and recordings will be removed and cannot be recovered from this package.');
        if (!confirm(t('完整替换当前数据？\n\n将清空：题库、练习记录、写作答卷、精读、精听、词汇、错题复盘与未完成练习，然后写入备份内容。\n模型配置（API Key）不受影响。{warn}\n\n已自动生成一份当前数据备份（含媒体）并开始下载，可用于回滚。', 'Replace all current data?\n\nThis clears tests, practice history, writing, reading, listening, vocabulary, mistake review and unfinished practice, then restores the backup.\nModel settings (API keys) are unaffected.{warn}\n\nA current backup with media has been created and downloaded for rollback.', { warn }))) {
          return;
        }
      }
      setProgress(t('恢复中…', 'Restoring…'));
      const res = await restoreBackup(preview, {
        mode,
        includeMedia: preview.manifest.includesMedia,
        ...(plan ? { plan } : {}),
        onProgress: setProgress,
      });
      setSummary(res);
      onRestored();
      setProgress('');
      if (!res.warnings.length && res.failed === 0) {
        setPreview(null);
        setPlan(null);
      }
    } catch (e) {
      setRestoreErr(`恢复失败：${(e as Error).message}`);
      setProgress('');
    } finally {
      setRestoreBusy(false);
    }
  };

  return (
    <div className={embedded ? 'dm-wrap gm-embedded' : 'dm-wrap'}>
      {embedded ? (
        <div className="gm-subhead">
          <div>
            <h2>{t('数据管理', 'Data manager')}</h2>
            <p>{t('全量备份与恢复 · API Key 不会包含在备份中', 'Full backup and restore · API keys are never included')}</p>
          </div>
        </div>
      ) : (
        <header className="iv-top">
          <button className="iv-back" onClick={onClose}>← {t('返回', 'Back')}</button>
          <div className="iv-title">
            <b>{t('数据管理', 'Data manager')}</b>
            <span>{t('全量备份与恢复 · API Key 不会包含在备份中', 'Full backup and restore · API keys are never included')}</span>
          </div>
        </header>
      )}

      {summary ? (
        <div className="dm-summary">
          <h3>{t('恢复完成', 'Restore complete')}</h3>
          <div className="dm-counts">
            <div><b>{summary.added}</b><span>{t('新增', 'Added')}</span></div>
            <div><b>{summary.kept}</b><span>{t('保留当前', 'Kept current')}</span></div>
            <div><b>{summary.replaced}</b><span>{t('使用备份', 'Used backup')}</span></div>
            <div className={summary.failed ? 'bad' : ''}><b>{summary.failed}</b><span>{t('失败', 'Failed')}</span></div>
          </div>
          <table className="dm-table">
            <thead><tr><th>{t('模块', 'Module')}</th><th>{t('新增', 'Added')}</th><th>{t('保留', 'Kept')}</th><th>{t('替换', 'Replaced')}</th></tr></thead>
            <tbody>
              {MODULES.filter(m => summary.modules[m.key]).map(m => (
                <tr key={m.key}>
                  <td>{moduleLabel(m.key)}</td>
                  <td>{summary.modules[m.key].add}</td>
                  <td>{summary.modules[m.key].keep}</td>
                  <td>{summary.modules[m.key].replace}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {summary.warnings.length > 0 && (
            <ul className="dm-warnings">
              {summary.warnings.map((w, i) => <li key={i}>{w}</li>)}
            </ul>
          )}
          <p className="dm-note">
            {summary.flushed
              ? t('已同步到本地文件夹。刷新页面后所有面板都会使用恢复后的数据。', 'Synced to the local folder. Reload to use the restored data in every panel.')
              : t('本地数据已恢复，但同步到本地文件夹尚未完成：请稍后刷新重试，不要此时用旧文件夹数据覆盖。', 'Local data was restored, but folder sync is incomplete. Retry after a refresh; do not overwrite it with older folder data.')}
          </p>
          <div className="dm-ops">
            <button className="as-primary" onClick={() => window.location.reload()}>{t('刷新页面', 'Reload page')}</button>
            <button className="as-secondary" onClick={() => { setSummary(null); onClose(); }}>{t('关闭', 'Close')}</button>
          </div>
        </div>
      ) : (
        <>
          <section className="dm-card">
            <h3>{t('创建备份', 'Create backup')}</h3>
            <label className="dm-check">
              <input type="checkbox" checked={includeCore} onChange={e => setIncludeCore(e.target.checked)} disabled />
              {t('题库、成绩、写作和学习记录', 'Tests, scores, writing and learning records')}
            </label>
            <label className="dm-check">
              <input type="checkbox" checked={includeSessions} onChange={e => setIncludeSessions(e.target.checked)} disabled />
              {t('未完成练习与界面设置', 'Unfinished practice and interface settings')}
            </label>
            <label className="dm-check">
              <input type="checkbox" checked={includeMedia} onChange={e => setIncludeMedia(e.target.checked)} disabled={busy} />
              {t('包含音频、题图和录音（文件可能较大）', 'Include audio, images and recordings (may be large)')}
            </label>
            <div className="dm-ops">
              <button className="as-primary" disabled={busy} onClick={() => void createBackup()}>
                {busy ? t('正在创建…', 'Creating…') : t('创建备份', 'Create backup')}
              </button>
              {progress && <span className="dm-progress" aria-live="polite">{progress}</span>}
            </div>
            {exportResult && (
              <div className="dm-result" role="status">
                <b>{exportResult.name}</b>
                <span>{fmtSize(exportResult.size)}</span>
                <p>{exportResult.counts}</p>
              </div>
            )}
            {exportErr && <div className="form-err-box">{exportErr}</div>}
            <p className="dm-note">{t('导出的是用户数据，不含题包导入导出；模型配置与 API Key 永远不会写入备份。', 'This exports user data, not test-pack import/export files. Model settings and API keys are never included.')}</p>
          </section>

          <section className="dm-card">
            <h3>{t('恢复备份', 'Restore backup')}</h3>
            <input
              ref={fileRef}
              type="file"
              accept=".zip,application/zip"
              disabled={restoreBusy}
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) void pickFile(f);
              }}
            />
            <p className="dm-note">{t('选择备份后先做预检，不会立即写入；预检通过后才显示恢复选项。', 'The backup is checked first without writing data. Restore options appear only after validation.')}</p>
            {restoreErr && <div className="form-err-box dm-pre">{restoreErr}</div>}

            {preview && (
              <div className="dm-preview">
                <h4>{t('备份预检通过', 'Backup validation passed')}</h4>
                <p>
                  {t('备份时间：{time}', 'Backup created: {time}', { time: new Date(preview.manifest.createdAt).toLocaleString() })}
                  {preview.manifest.includesMedia ? t(' · 含媒体', ' · With media') : t(' · 不含媒体', ' · No media')}
                </p>
                <p>
                  {t('题库 {tests} 套 · 历史 {records} 场 · 写作 {writing} 份 · 精读 {intensive} 篇 · 精听 {listen} 篇 · 媒体 {media} 个', '{tests} tests · {records} attempts · {writing} writing attempts · {intensive} reading records · {listen} listening records · {media} media files', {
                    tests: preview.tests.length, records: preview.records.length, writing: preview.writing.length,
                    intensive: preview.intensive.length, listen: preview.listen.length, media: preview.manifest.media?.length ?? 0,
                  })}
                </p>
                {plan && (
                  <p className="dm-plan">
                    {t('预计：新增 {added} 项 · 保留当前 {kept} 项 · 使用备份 {replaced} 项', 'Expected: {added} added · {kept} kept current · {replaced} from backup', {
                      added: MODULES.reduce((n, m) => n + (plan.counts[m.key]?.add ?? 0), 0),
                      kept: MODULES.reduce((n, m) => n + (plan.counts[m.key]?.keep ?? 0), 0),
                      replaced: MODULES.reduce((n, m) => n + (plan.counts[m.key]?.replace ?? 0), 0),
                    })}
                  </p>
                )}

                <div className="dm-modes">
                  <label>
                    <input type="radio" name="dm-mode" checked={mode === 'merge-keep'} onChange={() => setMode('merge-keep')} />
                    {t('合并恢复：保留当前冲突', 'Merge: keep current items on conflict')}
                  </label>
                  <label>
                    <input type="radio" name="dm-mode" checked={mode === 'merge-replace'} onChange={() => setMode('merge-replace')} />
                    {t('合并恢复：冲突使用备份', 'Merge: use backup items on conflict')}
                  </label>
                  <label className="dm-danger">
                    <input type="radio" name="dm-mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                    {t('完整替换当前数据', 'Replace all current data')}
                  </label>
                </div>

                {mode === 'replace' && (
                  <p className="dm-warn">
                    {t('完整替换会先自动创建一份含媒体的当前备份；如果备份包不含媒体，恢复后当前媒体会被移除。', 'A full backup with media is created first. If the selected backup has no media, current media will be removed after restoration.')}
                  </p>
                )}

                <div className="dm-ops">
                  <button className="as-primary" disabled={restoreBusy} onClick={() => void restore()}>
                    {restoreBusy ? t('恢复中…', 'Restoring…') : t('继续恢复', 'Continue restore')}
                  </button>
                  <button className="as-secondary" disabled={restoreBusy} onClick={() => { setPreview(null); setPlan(null); }}>
                    {t('取消', 'Cancel')}
                  </button>
                  {progress && <span className="dm-progress" aria-live="polite">{progress}</span>}
                </div>
              </div>
            )}
          </section>
        </>
      )}

      <p className="affil-note">
        {t('数据默认保存在本机浏览器；启动器可用时题库、练习记录、写作答卷与学习数据会额外镜像到本地文件夹。', 'Data is stored in this browser. When the launcher is available, tests, practice history, writing and learning data are also mirrored to a local folder.')}
      </p>
    </div>
  );
}
