import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertTriangle,
  BatteryCharging,
  CheckCircle2,
  RotateCcw,
  Save,
  Shield,
  Volume2,
  Square,
} from 'lucide-react';

function ElevationChart({ profile, label }) {
  if (!profile || profile.length < 2) return null;
  const maxKm = Math.max(1, profile[profile.length - 1].km);
  const elevs = profile.map((p) => p.elevationM);
  const minE = Math.min(...elevs);
  const maxE = Math.max(minE + 20, Math.max(...elevs));
  const W = 600;
  const H = 110;
  const pad = 16;

  const pts = profile.map((p) => {
    const x = pad + (p.km / maxKm) * (W - pad * 2);
    const y = H - pad - ((p.elevationM - minE) / (maxE - minE)) * (H - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const area = `${pad},${H - pad} ${pts.join(' ')} ${W - pad},${H - pad}`;

  return (
    <div className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <h3 className="card-title" style={{ margin: 0, fontSize: '0.92rem' }}>{label}</h3>
        <span className="pill pill-slate">{minE}m – {maxE}m</span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="elev-svg" role="img" aria-label={label}>
        <polygon points={area} fill="#ccfbf1" opacity="0.7" />
        <polyline points={pts.join(' ')} fill="none" stroke="#0f766e" strokeWidth="2.5" />
        <text x={pad} y={H - 2} fontSize="11" fill="#475569">0 km</text>
        <text x={W - pad} y={H - 2} textAnchor="end" fontSize="11" fill="#475569">{Math.round(maxKm)} km</text>
      </svg>
    </div>
  );
}

export default function SegmentTimeline({
  plan,
  replanNotice,
  voiceBanner,
  isSpeaking,
  onSpeakSummary,
  onStopSpeech,
  onSaveTrip,
  onReportCharger,
  onRestoreExcluded,
  canSave,
}) {
  const { t } = useTranslation();
  if (!plan) return null;

  const { summary } = plan;
  const arrivalTone = summary.finalArrivalSocPct >= 20 ? 'good' : summary.finalArrivalSocPct >= 10 ? 'warn' : 'bad';

  return (
    <div className="stack">
      {replanNotice && (
        <div className="banner banner-danger" role="alert" aria-live="assertive">
          <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div style={{ flex: 1 }}>
            <strong>{t('planner.replannedTitle')}</strong>
            <div>{t('planner.replannedDesc', { charger: replanNotice.chargerName })}</div>
          </div>
        </div>
      )}

      {voiceBanner && (
        <div className="banner banner-info" role="status" aria-live="polite">
          <Volume2 size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <div>
            <strong>{t('planner.voiceNote', { locale: voiceBanner.locale })}:</strong> {voiceBanner.text}
          </div>
        </div>
      )}

      {plan.warnings?.map((w, i) => (
        <div key={i} className="banner banner-warn" role="status">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} aria-hidden="true" />
          <span>{w}</span>
        </div>
      ))}

      {/* Summary KPI Card */}
      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 10 }}>
          <div>
            <h2 className="card-title" style={{ margin: 0 }}>
              {plan.origin.name} → {plan.destination.name}
            </h2>
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              {plan.vehicle.name} · {t('planner.summary.computeTime', { ms: plan.computeMs })}
            </span>
          </div>

          <div className="toolbar">
            {isSpeaking ? (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onStopSpeech}>
                <Square size={14} aria-hidden="true" />
                <span>{t('planner.stopSpeech')}</span>
              </button>
            ) : (
              <button type="button" className="btn btn-secondary btn-sm" onClick={onSpeakSummary}>
                <Volume2 size={15} aria-hidden="true" />
                <span>{t('planner.speakSummary')}</span>
              </button>
            )}

            <button type="button" className="btn btn-primary btn-sm" onClick={onSaveTrip}>
              <Save size={15} aria-hidden="true" />
              <span>{canSave ? t('planner.saveTrip') : t('planner.signInToSave')}</span>
            </button>

            {plan.excludedChargerIds?.length > 0 && (
              <button type="button" className="btn btn-warn btn-sm" onClick={onRestoreExcluded}>
                <RotateCcw size={14} aria-hidden="true" />
                <span>{t('planner.restoreExcluded')}</span>
              </button>
            )}
          </div>
        </div>

        <div className="kpi-grid">
          <div className="kpi-box">
            <div className="kpi-label">{t('planner.summary.distance')}</div>
            <div className="kpi-value">{summary.totalDistanceKm} km</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">{t('planner.summary.energy')}</div>
            <div className="kpi-value">{summary.totalEnergyKwh} kWh</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">{t('planner.summary.stops')}</div>
            <div className="kpi-value">
              {summary.stopsCount} ({summary.backupsCoveredCount}/{summary.stopsCount} {t('planner.backupStop').split(' ').slice(-1)[0]})
            </div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">{t('planner.summary.arrivalSoc')}</div>
            <div className={`kpi-value ${arrivalTone}`}>{summary.finalArrivalSocPct}%</div>
          </div>
        </div>
      </div>

      <ElevationChart profile={plan.elevationProfile} label={t('planner.elevationTitle')} />

      {/* Charging Stops + Reachable Backups */}
      <div className="card">
        <h3 className="card-title">
          <BatteryCharging size={18} color="#0f766e" aria-hidden="true" />
          <span>{t('planner.stopsTitle')}</span>
        </h3>

        {plan.stops.length === 0 ? (
          <div className="banner banner-success">
            <CheckCircle2 size={18} aria-hidden="true" />
            <span>{t('planner.noStopsNeeded')}</span>
          </div>
        ) : (
          <div className="stack">
            {plan.stops.map((stop) => {
              const p = stop.primary;
              const b = stop.backup;
              return (
                <div key={p.id} className="stop-card">
                  <div className="stop-split">
                    <div className="stop-pane">
                      <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                        <span className="pill pill-blue">{t('planner.primaryStop', { num: stop.stopNumber })}</span>
                        <span className={`pill ${p.reliabilityPct >= 75 ? 'pill-green' : p.reliabilityPct >= 55 ? 'pill-amber' : 'pill-red'}`}>
                          {t('planner.reliability')}: {p.reliabilityPct}%
                        </span>
                      </div>
                      <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{p.name}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>
                        {p.operator} · {p.powerKw} kW {p.connectorType} · {t('planner.detour', { km: p.detourKm })}
                      </div>
                      <div style={{ fontSize: '0.84rem', marginTop: 6 }}>
                        {t('planner.arrive')}: <strong>{p.arrivalSocPct}%</strong> → {t('planner.depart')}: <strong>{p.departureSocPct}%</strong> · {t('planner.chargeTime', { min: p.chargeTimeMin })}
                      </div>
                      <div className="toolbar" style={{ marginTop: 8 }}>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => onReportCharger(p, 'not_working')}
                        >
                          <AlertTriangle size={14} aria-hidden="true" />
                          <span>{t('planner.reportBroken')}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => onReportCharger(p, 'working')}
                        >
                          {t('planner.reportStatus')}
                        </button>
                      </div>
                    </div>

                    <div className="stop-pane backup">
                      <div className="toolbar" style={{ justifyContent: 'space-between', marginBottom: 4 }}>
                        <span className="pill pill-amber">
                          <Shield size={12} aria-hidden="true" />
                          {t('planner.backupStop')}
                        </span>
                        {b && (
                          <span className="pill pill-green">{t('planner.reliability')}: {b.reliabilityPct}%</span>
                        )}
                      </div>
                      {b ? (
                        <>
                          <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>{b.name}</div>
                          <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 2 }}>
                            {b.operator} · {b.powerKw} kW {b.connectorType} · {b.distanceFromPrimaryKm} km away
                          </div>
                          <div style={{ fontSize: '0.84rem', marginTop: 6 }}>
                            {t('planner.arrive')}: <strong>{b.arrivalSocPct}%</strong> (reachable ✓)
                          </div>
                        </>
                      ) : (
                        <div style={{ fontSize: '0.84rem', color: '#92400e' }}>{t('planner.noBackup')}</div>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Segment-by-Segment Table */}
      <div className="card">
        <h3 className="card-title">{t('planner.segmentsTitle')}</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('planner.segCols.segment')}</th>
                <th>{t('planner.segCols.dist')}</th>
                <th>{t('planner.segCols.energy')}</th>
                <th>{t('planner.segCols.whKm')}</th>
                <th>{t('planner.segCols.elev')}</th>
                <th>{t('planner.segCols.dep')}</th>
                <th>{t('planner.segCols.arr')}</th>
                <th>{t('planner.segCols.breakdown')}</th>
              </tr>
            </thead>
            <tbody>
              {plan.segments.map((seg) => (
                <tr key={seg.index}>
                  <td>
                    <strong>{seg.index}.</strong> {seg.fromName} → {seg.toName}
                  </td>
                  <td>{seg.distanceKm}</td>
                  <td>{seg.totalKwh}</td>
                  <td>{seg.whPerKm}</td>
                  <td>{seg.elevationDeltaM >= 0 ? `+${seg.elevationDeltaM}` : seg.elevationDeltaM}</td>
                  <td>{seg.departureSocPct}%</td>
                  <td>
                    <span className={`pill ${seg.arrivalSocPct >= 20 ? 'pill-green' : seg.arrivalSocPct >= 10 ? 'pill-amber' : 'pill-red'}`}>
                      {seg.arrivalSocPct}%
                    </span>
                  </td>
                  <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                    {seg.aeroKwh} / {seg.rollingKwh} / {seg.acKwh} / -{seg.regenKwh}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
