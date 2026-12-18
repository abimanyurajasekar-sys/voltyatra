import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../utils/api.js';

function BarGroup({ title, items, unit = 'kWh', amber = false }) {
  const maxVal = Math.max(1, ...items.map((i) => i.totalKwh));
  return (
    <div className="card">
      <h3 className="card-title" style={{ fontSize: '0.94rem' }}>{title}</h3>
      <div className="bar-list">
        {items.map((item) => (
          <div key={item.label} className="bar-item">
            <span style={{ fontWeight: 600 }}>{item.label}</span>
            <div className="bar-track" aria-hidden="true">
              <div
                className={`bar-fill ${amber ? 'amber' : ''}`}
                style={{ width: `${Math.min(100, (item.totalKwh / maxVal) * 100)}%` }}
              />
            </div>
            <span style={{ textAlign: 'right', fontWeight: 700 }}>
              {item.totalKwh.toFixed(1)} {unit}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function EnergyLab({ vehicles }) {
  const { t } = useTranslation();
  const [validation, setValidation] = useState(null);
  const [selectedVehicle, setSelectedVehicle] = useState(vehicles[0]?.id || 'nexon-ev-lr');
  const [sensitivity, setSensitivity] = useState(null);

  useEffect(() => {
    apiFetch('/api/validation').then(setValidation).catch(() => {});
  }, []);

  useEffect(() => {
    if (!selectedVehicle) return;
    apiFetch(`/api/sensitivity?vehicleId=${selectedVehicle}&distanceKm=100`)
      .then(setSensitivity)
      .catch(() => {});
  }, [selectedVehicle]);

  return (
    <section aria-labelledby="energy-heading" className="stack">
      <div className="page-header" style={{ marginBottom: 0 }}>
        <h2 id="energy-heading" className="page-title">{t('energyLab.title')}</h2>
        <p className="page-subtitle">{t('energyLab.subtitle')}</p>
      </div>

      {validation && (
        <>
          <div className="kpi-grid">
            <div className="kpi-box">
              <div className="kpi-label">{t('energyLab.cols.status')}</div>
              <div className="kpi-value good" style={{ fontSize: '0.96rem' }}>
                <CheckCircle2 size={15} style={{ verticalAlign: 'middle', marginRight: 4 }} aria-hidden="true" />
                {t('energyLab.summaryPassed', { count: validation.count })}
              </div>
            </div>
            <div className="kpi-box">
              <div className="kpi-label">{t('energyLab.meanError')}</div>
              <div className="kpi-value good">{validation.meanAbsErrorPct}%</div>
            </div>
            <div className="kpi-box">
              <div className="kpi-label">{t('energyLab.maxError')}</div>
              <div className="kpi-value">{validation.maxAbsErrorPct}%</div>
            </div>
            <div className="kpi-box">
              <div className="kpi-label">{t('energyLab.threshold')}</div>
              <div className="kpi-value">≤ {validation.thresholdPct}%</div>
            </div>
          </div>

          <div className="card">
            <h3 className="card-title">{t('energyLab.validationTableTitle')}</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>{t('energyLab.cols.vehicle')}</th>
                    <th>{t('energyLab.cols.dist')}</th>
                    <th>{t('energyLab.cols.measured')}</th>
                    <th>{t('energyLab.cols.predicted')}</th>
                    <th>{t('energyLab.cols.whKm')}</th>
                    <th>{t('energyLab.cols.error')}</th>
                    <th>{t('energyLab.cols.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {validation.rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>{r.vehicleName}</strong>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                          {r.routeLabel} · {r.source}
                        </div>
                      </td>
                      <td>{r.distanceKm}</td>
                      <td>{r.measuredKwh}</td>
                      <td>{r.predictedKwh}</td>
                      <td>{r.predictedWhKm}</td>
                      <td>{r.errorPct >= 0 ? `+${r.errorPct}%` : `${r.errorPct}%`}</td>
                      <td>
                        <span className={`pill ${r.within10Pct ? 'pill-green' : 'pill-red'}`}>
                          {r.within10Pct ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <div className="card">
        <div className="toolbar" style={{ justifyContent: 'space-between' }}>
          <h3 className="card-title" style={{ margin: 0 }}>{t('energyLab.sensitivityTitle')}</h3>
          <div className="field" style={{ marginBottom: 0, minWidth: 220 }}>
            <label htmlFor="sens-vehicle" className="sr-only">{t('energyLab.vehicleSelect')}</label>
            <select
              id="sens-vehicle"
              className="select"
              value={selectedVehicle}
              onChange={(e) => setSelectedVehicle(e.target.value)}
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.name}</option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {sensitivity && (
        <div className="grid-2">
          <BarGroup title={t('energyLab.acImpact')} items={sensitivity.acModes} amber />
          <BarGroup title={t('energyLab.passengerImpact')} items={sensitivity.passengerCounts} />
          <BarGroup title={t('energyLab.speedImpact')} items={sensitivity.speeds} amber />
          <BarGroup title={t('energyLab.terrainImpact')} items={sensitivity.gradients} />
        </div>
      )}

      <div className="card">
        <h3 className="card-title">{t('energyLab.bayesianTitle')}</h3>
        <div className="formula-box" style={{ marginBottom: 8 }}>
          F_total = 0.5·ρ·Cd·A·v² + Crr·m·g·cos(θ) + m·g·sin(θ) + m·a_eff
          <br />
          Prior: Beta(α₀, β₀) → Posterior: p̂ = (α₀ + Σ wᵢ·okᵢ) / (α₀ + β₀ + Σ wᵢ·(okᵢ + 1.4·downᵢ))
          <br />
          Decay: wᵢ = roleWeight · exp(-ln(2) · ageDays / 14)
        </div>
        <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
          {t('energyLab.bayesianExplain')}
        </p>
      </div>
    </section>
  );
}
