import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BadgeCheck, Search, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../utils/api.js';

export default function ChargersView({ user, onReportCharger, onToast, refreshKey }) {
  const { t } = useTranslation();
  const [chargers, setChargers] = useState([]);
  const [q, setQ] = useState('');
  const [stateFilter, setStateFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [details, setDetails] = useState({});
  const [opStatus, setOpStatus] = useState({});

  const canManageStatus = user && (user.role === 'charger_operator' || user.role === 'admin');

  async function loadList() {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      if (stateFilter) params.set('state', stateFilter);
      if (statusFilter) params.set('status', statusFilter);
      const data = await apiFetch(`/api/chargers?${params.toString()}`);
      setChargers(data.chargers || []);
    } catch (err) {
      onToast(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadList();
  }, [stateFilter, statusFilter, refreshKey]);

  async function toggleDetails(id) {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    try {
      const data = await apiFetch(`/api/chargers/${id}`);
      setDetails((prev) => ({ ...prev, [id]: data }));
      setOpStatus((prev) => ({ ...prev, [id]: data.charger.status }));
    } catch (err) {
      onToast(err.message, 'danger');
    }
  }

  async function handleOperatorSave(id) {
    try {
      await apiFetch(`/api/chargers/${id}/status`, {
        method: 'PATCH',
        body: { status: opStatus[id] || 'operational', note: 'Updated via operator panel' },
      });
      onToast(t('chargers.statusSaved'), 'success');
      await loadList();
      const fresh = await apiFetch(`/api/chargers/${id}`);
      setDetails((prev) => ({ ...prev, [id]: fresh }));
    } catch (err) {
      onToast(err.message, 'danger');
    }
  }

  return (
    <section aria-labelledby="chargers-heading">
      <div className="page-header">
        <h2 id="chargers-heading" className="page-title">{t('chargers.title')}</h2>
        <p className="page-subtitle">{t('chargers.subtitle')}</p>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <div className="grid-2" style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))' }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="charger-search" className="sr-only">{t('chargers.searchPlaceholder')}</label>
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                id="charger-search"
                className="input"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={t('chargers.searchPlaceholder')}
                onKeyDown={(e) => e.key === 'Enter' && loadList()}
              />
              <button type="button" className="btn btn-primary" onClick={loadList} aria-label="Search">
                <Search size={16} aria-hidden="true" />
              </button>
            </div>
          </div>

          <select
            className="select"
            aria-label="Filter by state"
            value={stateFilter}
            onChange={(e) => setStateFilter(e.target.value)}
          >
            <option value="">{t('chargers.allStates')}</option>
            <option value="AP">Andhra Pradesh (AP)</option>
            <option value="TS">Telangana (TS)</option>
          </select>

          <select
            className="select"
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="">{t('chargers.allStatus')}</option>
            <option value="operational">{t('chargers.operational')}</option>
            <option value="degraded">{t('chargers.degraded')}</option>
            <option value="out_of_service">{t('chargers.outOfService')}</option>
            <option value="maintenance">{t('chargers.maintenance')}</option>
          </select>
        </div>
      </div>

      {loading ? (
        <div className="card">{t('common.loading')}</div>
      ) : chargers.length === 0 ? (
        <div className="card">{t('chargers.noResults')}</div>
      ) : (
        <div className="charger-grid">
          {chargers.map((c) => {
            const det = details[c.id];
            const isOpen = expandedId === c.id;
            const scoreTone = c.reliabilityPct >= 75 ? 'pill-green' : c.reliabilityPct >= 55 ? 'pill-amber' : 'pill-red';

            return (
              <div key={c.id} className="card">
                <div className="toolbar" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 800, fontSize: '0.96rem', display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                      <span>{c.name}</span>
                      {c.verified && <BadgeCheck size={16} color="#047857" aria-label={t('planner.verified')} />}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      {c.city}, {c.state} · {c.corridor} · {c.operator}
                    </div>
                  </div>
                  <span className={`pill ${scoreTone}`}>{c.reliabilityPct}%</span>
                </div>

                <div className="toolbar" style={{ marginTop: 8, gap: 6 }}>
                  <span className="pill pill-slate">{c.powerKw} kW {c.connectorType}</span>
                  <span className="pill pill-slate">{c.connectors} bays</span>
                  <span className="pill pill-blue">{c.source}</span>
                  <span className="pill pill-slate">{t('chargers.reports', { count: c.reportCount })}</span>
                </div>

                <div className="toolbar" style={{ marginTop: 10 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => toggleDetails(c.id)}
                  >
                    {isOpen ? t('chargers.hideDetails') : t('chargers.viewDetails')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => onReportCharger(c, 'working')}
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    <span>{t('report.working')}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => onReportCharger(c, 'not_working')}
                  >
                    <AlertTriangle size={14} aria-hidden="true" />
                    <span>{t('report.notWorking')}</span>
                  </button>
                </div>

                {isOpen && det && (
                  <div style={{ marginTop: 12, paddingTop: 10, borderTop: '1px solid var(--border)' }}>
                    <div className="formula-box" style={{ fontSize: '0.75rem', marginBottom: 8 }}>
                      {det.bayesian.formula}
                      <br />
                      90% CI: [{det.bayesian.ciLowPct}%, {det.bayesian.ciHighPct}%] · Confidence: {det.bayesian.confidence}
                      <br />
                      Prior α₀={det.bayesian.alpha0}, β₀={det.bayesian.beta0} · Weights: +{det.bayesian.workingWeight} ok / -{det.bayesian.notWorkingWeight} down
                    </div>

                    {canManageStatus && (
                      <div className="toolbar" style={{ marginBottom: 8 }}>
                        <label htmlFor={`op-status-${c.id}`} className="sr-only">{t('chargers.operatorUpdate')}</label>
                        <select
                          id={`op-status-${c.id}`}
                          className="select"
                          style={{ maxWidth: 190, minHeight: 36 }}
                          value={opStatus[c.id] || c.status}
                          onChange={(e) => setOpStatus((prev) => ({ ...prev, [c.id]: e.target.value }))}
                        >
                          <option value="operational">{t('chargers.operational')}</option>
                          <option value="degraded">{t('chargers.degraded')}</option>
                          <option value="out_of_service">{t('chargers.outOfService')}</option>
                          <option value="maintenance">{t('chargers.maintenance')}</option>
                        </select>
                        <button type="button" className="btn btn-primary btn-sm" onClick={() => handleOperatorSave(c.id)}>
                          {t('chargers.saveStatus')}
                        </button>
                      </div>
                    )}

                    <div style={{ fontWeight: 700, fontSize: '0.82rem', marginBottom: 4 }}>{t('chargers.recentReports')}</div>
                    {det.reports.length === 0 ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{t('chargers.noReports')}</div>
                    ) : (
                      <div className="stack" style={{ gap: 6 }}>
                        {det.reports.slice(0, 4).map((r) => (
                          <div key={r.id} style={{ fontSize: '0.78rem', padding: 6, background: 'var(--surface-alt)', borderRadius: 6 }}>
                            <span className={`pill ${r.status === 'working' ? 'pill-green' : r.status === 'degraded' ? 'pill-amber' : 'pill-red'}`}>
                              {r.status}
                            </span>{' '}
                            <strong>{r.reporterName}</strong> ({r.userRole}): {r.comment || '—'}
                            {r.photoUrl && (
                              <div style={{ marginTop: 4 }}>
                                <img
                                  src={r.photoUrl}
                                  alt="Report evidence"
                                  style={{ maxHeight: 90, borderRadius: 6, border: '1px solid var(--border)' }}
                                />
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
