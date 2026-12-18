import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X, UploadCloud } from 'lucide-react';
import { apiFetch } from '../utils/api.js';

export default function ReportModal({
  charger,
  initialStatus = 'not_working',
  user,
  onClose,
  onNeedAuth,
  onSubmitted,
}) {
  const { t } = useTranslation();
  const [status, setStatus] = useState(initialStatus);
  const [comment, setComment] = useState('');
  const [photo, setPhoto] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!charger) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!user) {
      onNeedAuth();
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('status', status);
      formData.append('comment', comment);
      if (photo) formData.append('photo', photo);

      const res = await apiFetch(`/api/chargers/${charger.id}/report`, {
        method: 'POST',
        body: formData,
        isFormData: true,
      });
      onSubmitted(res, charger);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="report-modal-title">
      <div className="modal-card">
        <div className="modal-head">
          <h2 id="report-modal-title">{t('report.title')}</h2>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label={t('common.close')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <div style={{ marginBottom: 12, padding: 10, borderRadius: 8, background: 'var(--surface-alt)' }}>
          <div style={{ fontWeight: 700 }}>{charger.name}</div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
            {charger.city} · {charger.powerKw} kW · {t('planner.reliability')}: {charger.reliabilityPct}%
          </div>
        </div>

        {!user && (
          <div className="banner banner-warn" style={{ marginBottom: 12 }}>
            <span>{t('report.signInRequired')}</span>
          </div>
        )}

        {error && (
          <div className="banner banner-danger" role="alert" style={{ marginBottom: 12 }}>
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit}>
          <div className="field">
            <label htmlFor="report-status-select">{t('report.status')}</label>
            <select
              id="report-status-select"
              className="select"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="working">{t('report.working')}</option>
              <option value="degraded">{t('report.degraded')}</option>
              <option value="not_working">{t('report.notWorking')}</option>
            </select>
          </div>

          <div className="field">
            <label htmlFor="report-comment">{t('report.comment')}</label>
            <textarea
              id="report-comment"
              className="textarea"
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={t('report.commentPlaceholder')}
              maxLength={400}
            />
          </div>

          <div className="field">
            <label htmlFor="report-photo">
              <UploadCloud size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />
              {t('report.photo')}
            </label>
            <input
              id="report-photo"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => setPhoto(e.target.files?.[0] || null)}
            />
          </div>

          <p style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 0 }}>
            {t('report.spamNote')}
          </p>

          <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={onClose}>
              {t('report.cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? t('report.submitting') : t('report.submit')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
