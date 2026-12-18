import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';

export default function OnboardingModal({ open, onClose }) {
  const { t } = useTranslation();
  const [step, setStep] = useState(0);
  const steps = t('onboarding.steps', { returnObjects: true }) || [];

  useEffect(() => {
    if (open) setStep(0);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open || !Array.isArray(steps) || steps.length === 0) return null;
  const current = steps[step];
  const isLast = step === steps.length - 1;

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
      <div className="modal-card">
        <div className="modal-head">
          <span className="pill pill-blue">
            {t('onboarding.stepLabel', { current: step + 1, total: steps.length })}
          </span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose} aria-label={t('onboarding.skip')}>
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <h2 id="onboarding-title" style={{ margin: '0 0 8px', fontSize: '1.2rem' }}>
          {current.title}
        </h2>
        <p style={{ margin: '0 0 12px', color: 'var(--text-muted)', fontSize: '0.94rem' }}>
          {current.body}
        </p>

        <div className="step-dots" aria-hidden="true">
          {steps.map((_, idx) => (
            <span key={idx} className={`step-dot ${idx === step ? 'active' : ''}`} />
          ))}
        </div>

        <div className="toolbar" style={{ justifyContent: 'space-between', marginTop: 14 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
            {t('onboarding.skip')}
          </button>
          <div className="toolbar">
            {step > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setStep((s) => s - 1)}>
                {t('onboarding.back')}
              </button>
            )}
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => (isLast ? onClose() : setStep((s) => s + 1))}
            >
              {isLast ? t('onboarding.finish') : t('onboarding.next')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
