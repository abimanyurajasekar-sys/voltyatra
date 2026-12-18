import React from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowLeftRight, Navigation } from 'lucide-react';
import RouteMap from './RouteMap.jsx';
import SegmentTimeline from './SegmentTimeline.jsx';

const PRESETS = [
  { label: 'Vijayawada → Visakhapatnam', originId: 'vijayawada', destinationId: 'visakhapatnam', startSocPct: 68 },
  { label: 'Vijayawada → Tirupati (405 km)', originId: 'vijayawada', destinationId: 'tirupati', startSocPct: 75 },
  { label: 'Hyderabad → Vijayawada', originId: 'hyderabad', destinationId: 'vijayawada', startSocPct: 72 },
  { label: 'Hyderabad → Tirupati', originId: 'hyderabad', destinationId: 'tirupati', startSocPct: 80 },
];

export default function RoutePlanner({
  cities,
  vehicles,
  form,
  setForm,
  plan,
  loading,
  error,
  replanNotice,
  voiceBanner,
  isSpeaking,
  user,
  onPlan,
  onSpeakSummary,
  onStopSpeech,
  onSaveTrip,
  onReportCharger,
  onRestoreExcluded,
}) {
  const { t } = useTranslation();

  function update(key, value) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  function applyPreset(preset) {
    const next = {
      ...form,
      originId: preset.originId,
      destinationId: preset.destinationId,
      startSocPct: preset.startSocPct,
      excludedChargerIds: [],
    };
    setForm(next);
    onPlan(next);
  }

  function swapCities() {
    setForm((prev) => ({
      ...prev,
      originId: prev.destinationId,
      destinationId: prev.originId,
      excludedChargerIds: [],
    }));
  }

  function handleSubmit(e) {
    e.preventDefault();
    onPlan(form);
  }

  return (
    <section aria-labelledby="planner-heading">
      <div className="page-header">
        <h2 id="planner-heading" className="page-title">{t('planner.title')}</h2>
        <p className="page-subtitle">{t('planner.subtitle')}</p>
      </div>

      <div className="planner-layout">
        {/* Input Form Card */}
        <form className="card" onSubmit={handleSubmit}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: 6 }}>
            {t('planner.quickPresets')}
          </div>
          <div className="chip-row">
            {PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="chip"
                onClick={() => applyPreset(p)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="city-row">
            <div className="field">
              <label htmlFor="origin-select">{t('planner.origin')}</label>
              <select
                id="origin-select"
                className="select"
                value={form.originId}
                onChange={(e) => update('originId', e.target.value)}
              >
                {cities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.state})
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              className="btn btn-secondary"
              style={{ marginBottom: 10, padding: '0 10px' }}
              onClick={swapCities}
              aria-label={t('planner.swapCities')}
              title={t('planner.swapCities')}
            >
              <ArrowLeftRight size={16} aria-hidden="true" />
            </button>
          </div>

          <div className="field">
            <label htmlFor="dest-select">{t('planner.destination')}</label>
            <select
              id="dest-select"
              className="select"
              value={form.destinationId}
              onChange={(e) => update('destinationId', e.target.value)}
            >
              {cities.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.state})
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="vehicle-select">{t('planner.vehicle')}</label>
            <select
              id="vehicle-select"
              className="select"
              value={form.vehicleId}
              onChange={(e) => update('vehicleId', e.target.value)}
            >
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} — {v.battery_kwh} kWh
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="soc-range">{t('planner.startSoc')}</label>
            <div className="range-row">
              <input
                id="soc-range"
                type="range"
                min="15"
                max="100"
                value={form.startSocPct}
                onChange={(e) => update('startSocPct', Number(e.target.value))}
              />
              <span className="range-badge">{form.startSocPct}%</span>
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="passengers-input">{t('planner.passengers')}</label>
              <select
                id="passengers-input"
                className="select"
                value={form.passengers}
                onChange={(e) => update('passengers', Number(e.target.value))}
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <option key={n} value={n}>{n}</option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="cargo-input">{t('planner.cargo')}</label>
              <input
                id="cargo-input"
                type="number"
                className="input"
                min="0"
                max="350"
                step="5"
                value={form.cargoKg}
                onChange={(e) => update('cargoKg', Number(e.target.value))}
              />
            </div>
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="ac-select">{t('planner.acMode')}</label>
              <select
                id="ac-select"
                className="select"
                value={form.acMode}
                onChange={(e) => update('acMode', e.target.value)}
              >
                <option value="off">{t('planner.acOff')}</option>
                <option value="normal">{t('planner.acNormal')}</option>
                <option value="heavy">{t('planner.acHeavy')}</option>
              </select>
            </div>

            <div className="field">
              <label htmlFor="drive-select">{t('planner.driveMode')}</label>
              <select
                id="drive-select"
                className="select"
                value={form.driveMode}
                onChange={(e) => update('driveMode', e.target.value)}
              >
                <option value="eco">{t('planner.driveEco')}</option>
                <option value="normal">{t('planner.driveNormal')}</option>
                <option value="sport">{t('planner.driveSport')}</option>
              </select>
            </div>
          </div>

          <div className="field">
            <label htmlFor="reserve-range">{t('planner.reserveSoc')}</label>
            <div className="range-row">
              <input
                id="reserve-range"
                type="range"
                min="8"
                max="30"
                value={form.reserveSocPct}
                onChange={(e) => update('reserveSocPct', Number(e.target.value))}
              />
              <span className="range-badge">{form.reserveSocPct}%</span>
            </div>
          </div>

          {error && (
            <div className="banner banner-danger" role="alert" style={{ marginBottom: 10 }}>
              <span>{error}</span>
            </div>
          )}

          <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
            <Navigation size={16} aria-hidden="true" />
            <span>{loading ? t('planner.planning') : t('planner.planButton')}</span>
          </button>
        </form>

        {/* Right: Map + Timeline */}
        <div className="stack">
          <RouteMap plan={plan} onReportCharger={onReportCharger} />
          <SegmentTimeline
            plan={plan}
            replanNotice={replanNotice}
            voiceBanner={voiceBanner}
            isSpeaking={isSpeaking}
            onSpeakSummary={onSpeakSummary}
            onStopSpeech={onStopSpeech}
            onSaveTrip={onSaveTrip}
            onReportCharger={onReportCharger}
            onRestoreExcluded={onRestoreExcluded}
            canSave={Boolean(user)}
          />
        </div>
      </div>
    </section>
  );
}
