import React, { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Trash2, ArrowRight } from 'lucide-react';
import { apiFetch } from '../utils/api.js';

export default function MyTrips({ user, onOpenAuth, onLoadTrip, onToast }) {
  const { t } = useTranslation();
  const [trips, setTrips] = useState([]);
  const [loading, setLoading] = useState(false);

  async function loadTrips() {
    if (!user) return;
    setLoading(true);
    try {
      const data = await apiFetch('/api/trips');
      setTrips(data.trips || []);
    } catch (err) {
      onToast(err.message, 'danger');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTrips();
  }, [user]);

  async function handleDelete(id) {
    try {
      await apiFetch(`/api/trips/${id}`, { method: 'DELETE' });
      onToast(t('trips.deleted'), 'success');
      setTrips((prev) => prev.filter((tr) => tr.id !== id));
    } catch (err) {
      onToast(err.message, 'danger');
    }
  }

  return (
    <section aria-labelledby="trips-heading">
      <div className="page-header">
        <h2 id="trips-heading" className="page-title">{t('trips.title')}</h2>
        <p className="page-subtitle">{t('trips.subtitle')}</p>
      </div>

      {!user ? (
        <div className="card">
          <p>{t('trips.signInPrompt')}</p>
          <button type="button" className="btn btn-primary" onClick={onOpenAuth}>
            {t('header.signIn')}
          </button>
        </div>
      ) : loading ? (
        <div className="card">{t('common.loading')}</div>
      ) : trips.length === 0 ? (
        <div className="card">{t('trips.empty')}</div>
      ) : (
        <div className="charger-grid">
          {trips.map((tr) => (
            <div key={tr.id} className="card">
              <div style={{ fontWeight: 800, fontSize: '0.98rem' }}>{tr.title}</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: 2 }}>
                {tr.total_distance_km} km · {tr.total_energy_kwh} kWh · Start {tr.start_soc_pct}% · AC {tr.ac_mode}
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: 4 }}>
                {tr.stops?.length || 0} stops · {new Date(tr.created_at + 'Z').toLocaleString()}
              </div>
              <div className="toolbar" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => onLoadTrip(tr)}
                >
                  <ArrowRight size={14} aria-hidden="true" />
                  <span>{t('trips.loadInPlanner')}</span>
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={() => handleDelete(tr.id)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>{t('trips.delete')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
