import React, { Component, useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiFetch, getToken, setToken } from './utils/api.js';
import { speakText, stopSpeaking } from './utils/tts.js';
import Header from './components/Header.jsx';
import RoutePlanner from './components/RoutePlanner.jsx';
import ChargersView from './components/ChargersView.jsx';
import EnergyLab from './components/EnergyLab.jsx';
import MyTrips from './components/MyTrips.jsx';
import AdminPanel from './components/AdminPanel.jsx';
import AuthModal from './components/AuthModal.jsx';
import ReportModal from './components/ReportModal.jsx';
import OnboardingModal from './components/OnboardingModal.jsx';

const ONBOARDING_KEY = 'voltyatra_onboarding_done';

class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="main-content">
          <div className="banner banner-danger" role="alert">
            <span>Unexpected UI error occurred. Please reload the page.</span>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function VoltYatraShell() {
  const { t, i18n } = useTranslation();
  const [activeTab, setActiveTab] = useState('planner');
  const [user, setUser] = useState(null);
  const [cities, setCities] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [form, setForm] = useState({
    originId: 'vijayawada',
    destinationId: 'visakhapatnam',
    vehicleId: 'nexon-ev-lr',
    startSocPct: 68,
    passengers: 2,
    cargoKg: 20,
    acMode: 'normal',
    driveMode: 'normal',
    reserveSocPct: 15,
    excludedChargerIds: [],
  });
  const [plan, setPlan] = useState(null);
  const [planLoading, setPlanLoading] = useState(false);
  const [planError, setPlanError] = useState('');
  const [replanNotice, setReplanNotice] = useState(null);
  const [voiceBanner, setVoiceBanner] = useState(null);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [liveConnected, setLiveConnected] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [authOpen, setAuthOpen] = useState(false);
  const [reportTarget, setReportTarget] = useState(null);
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    try {
      return localStorage.getItem(ONBOARDING_KEY) !== 'true';
    } catch {
      return false;
    }
  });
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, tone = 'info') => {
    setToast({ message, tone });
    setTimeout(() => {
      setToast((curr) => (curr?.message === message ? null : curr));
    }, 4500);
  }, []);

  const runPlan = useCallback(
    async (inputForm) => {
      if (inputForm.originId === inputForm.destinationId) {
        setPlanError(t('planner.sameCityError'));
        return null;
      }
      setPlanError('');
      setPlanLoading(true);
      try {
        const result = await apiFetch('/api/routes/plan', { method: 'POST', body: inputForm });
        setPlan(result);
        return result;
      } catch (err) {
        setPlanError(err.message || t('planner.planError'));
        return null;
      } finally {
        setPlanLoading(false);
      }
    },
    [t]
  );

  // Initial load: session, cities, vehicles, and default Vijayawada -> Visakhapatnam demo plan
  useEffect(() => {
    if (getToken()) {
      apiFetch('/api/auth/me')
        .then((d) => setUser(d.user))
        .catch(() => setToken(''));
    }

    Promise.all([apiFetch('/api/cities'), apiFetch('/api/vehicles')])
      .then(([cData, vData]) => {
        setCities(cData.cities || []);
        setVehicles(vData.vehicles || []);
        runPlan(form);
      })
      .catch((err) => showToast(err.message, 'danger'));
  }, []);

  // Live SSE updates: auto-refresh scores & notify when another user reports a charger broken
  useEffect(() => {
    let es;
    try {
      es = new EventSource('/api/events');
      es.addEventListener('connected', () => setLiveConnected(true));
      es.addEventListener('charger_report', () => setRefreshKey((k) => k + 1));
      es.addEventListener('charger_status', () => setRefreshKey((k) => k + 1));
      es.addEventListener('charger_verified', () => setRefreshKey((k) => k + 1));
      es.addEventListener('charger_merged', () => setRefreshKey((k) => k + 1));
      es.onerror = () => setLiveConnected(false);
    } catch {
      setLiveConnected(false);
    }
    return () => {
      es?.close();
    };
  }, []);

  function announceVoice(text) {
    const lang = (i18n.language || 'en').slice(0, 2);
    const res = speakText(text, lang);
    setVoiceBanner({ text, locale: res.locale });
    setIsSpeaking(Boolean(res.spoken));
    if (res.spoken) {
      setTimeout(() => setIsSpeaking(false), 7000);
    }
  }

  function handleSpeakSummary() {
    if (!plan) return;
    const text = t('planner.ttsSummary', {
      origin: plan.origin.name,
      dest: plan.destination.name,
      dist: plan.summary.totalDistanceKm,
      stops: plan.summary.stopsCount,
      backups: plan.summary.backupsCoveredCount,
      soc: plan.summary.finalArrivalSocPct,
      energy: plan.summary.totalEnergyKwh,
    });
    announceVoice(text);
  }

  function handleStopSpeech() {
    stopSpeaking();
    setIsSpeaking(false);
  }

  async function handleSaveTrip() {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    try {
      await apiFetch('/api/trips', { method: 'POST', body: form });
      showToast(t('planner.tripSaved'), 'success');
    } catch (err) {
      showToast(err.message, 'danger');
    }
  }

  async function handleReportSubmitted(res, charger) {
    const scoreMsg = t('report.scoreUpdated', {
      prev: res.previousScorePct,
      next: res.newScorePct,
    });
    setRefreshKey((k) => k + 1);

    if (res.shouldReplan) {
      const excluded = Array.from(new Set([...(form.excludedChargerIds || []), charger.id]));
      const nextForm = { ...form, excludedChargerIds: excluded };
      setForm(nextForm);
      const newPlan = await runPlan(nextForm);
      setReplanNotice({ chargerId: charger.id, chargerName: charger.name });
      showToast(`${scoreMsg} — ${t('report.replanTriggered')}`, 'warn');
      if (newPlan) {
        const msg = t('planner.ttsReplan', {
          charger: charger.name,
          origin: newPlan.origin.name,
          dest: newPlan.destination.name,
          soc: newPlan.summary.finalArrivalSocPct,
        });
        announceVoice(msg);
      }
    } else {
      showToast(scoreMsg, 'success');
      runPlan(form);
    }
  }

  function handleRestoreExcluded() {
    const nextForm = { ...form, excludedChargerIds: [] };
    setForm(nextForm);
    setReplanNotice(null);
    runPlan(nextForm);
  }

  function handleLoadTrip(trip) {
    const nextForm = {
      originId: trip.origin_id,
      destinationId: trip.destination_id,
      vehicleId: trip.vehicle_id,
      startSocPct: trip.start_soc_pct,
      passengers: trip.passengers,
      cargoKg: trip.cargo_kg,
      acMode: trip.ac_mode,
      driveMode: trip.drive_mode,
      reserveSocPct: 15,
      excludedChargerIds: [],
    };
    setForm(nextForm);
    setReplanNotice(null);
    setActiveTab('planner');
    runPlan(nextForm);
  }

  function closeOnboarding() {
    setOnboardingOpen(false);
    try {
      localStorage.setItem(ONBOARDING_KEY, 'true');
    } catch {
      // ignore
    }
  }

  function handleLogout() {
    setToken('');
    setUser(null);
    showToast(t('header.signOut'), 'info');
  }

  return (
    <>
      <a href="#main-content" className="skip-link">{t('skipToMain')}</a>

      <Header
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onLogout={handleLogout}
        onReplayOnboarding={() => setOnboardingOpen(true)}
        liveConnected={liveConnected}
      />

      <main id="main-content" className="main-content">
        {activeTab === 'planner' && (
          <RoutePlanner
            cities={cities}
            vehicles={vehicles}
            form={form}
            setForm={setForm}
            plan={plan}
            loading={planLoading}
            error={planError}
            replanNotice={replanNotice}
            voiceBanner={voiceBanner}
            isSpeaking={isSpeaking}
            user={user}
            onPlan={(f) => {
              setReplanNotice(null);
              runPlan(f);
            }}
            onSpeakSummary={handleSpeakSummary}
            onStopSpeech={handleStopSpeech}
            onSaveTrip={handleSaveTrip}
            onReportCharger={(charger, status) => setReportTarget({ charger, status })}
            onRestoreExcluded={handleRestoreExcluded}
          />
        )}

        {activeTab === 'chargers' && (
          <ChargersView
            user={user}
            refreshKey={refreshKey}
            onReportCharger={(charger, status) => setReportTarget({ charger, status })}
            onToast={showToast}
          />
        )}

        {activeTab === 'energy' && <EnergyLab vehicles={vehicles} />}

        {activeTab === 'trips' && (
          <MyTrips
            user={user}
            onOpenAuth={() => setAuthOpen(true)}
            onLoadTrip={handleLoadTrip}
            onToast={showToast}
          />
        )}

        {activeTab === 'admin' && (
          <AdminPanel
            user={user}
            onOpenAuth={() => setAuthOpen(true)}
            onToast={showToast}
            onDataChanged={() => {
              setRefreshKey((k) => k + 1);
              runPlan(form);
            }}
          />
        )}
      </main>

      <footer className="app-footer">{t('common.footer')}</footer>

      {authOpen && (
        <AuthModal
          onClose={() => setAuthOpen(false)}
          onAuthenticated={(u) => {
            setUser(u);
            showToast(`${u.name} (${t(`roles.${u.role}`)})`, 'success');
          }}
        />
      )}

      {reportTarget && (
        <ReportModal
          charger={reportTarget.charger}
          initialStatus={reportTarget.status}
          user={user}
          onClose={() => setReportTarget(null)}
          onNeedAuth={() => {
            setReportTarget(null);
            setAuthOpen(true);
          }}
          onSubmitted={handleReportSubmitted}
        />
      )}

      <OnboardingModal open={onboardingOpen} onClose={closeOnboarding} />

      {toast && (
        <div
          className={`banner toast ${
            toast.tone === 'danger'
              ? 'banner-danger'
              : toast.tone === 'warn'
              ? 'banner-warn'
              : toast.tone === 'success'
              ? 'banner-success'
              : 'banner-info'
          }`}
          role="status"
          aria-live="polite"
        >
          <span>{toast.message}</span>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <VoltYatraShell />
    </ErrorBoundary>
  );
}
