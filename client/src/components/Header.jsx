import React from 'react';
import { useTranslation } from 'react-i18next';
import {
  Zap,
  Route,
  MapPin,
  FlaskConical,
  Bookmark,
  ShieldCheck,
  HelpCircle,
  LogIn,
  LogOut,
} from 'lucide-react';

export default function Header({
  activeTab,
  setActiveTab,
  user,
  onOpenAuth,
  onLogout,
  onReplayOnboarding,
  liveConnected,
}) {
  const { t, i18n } = useTranslation();
  const currentLang = i18n.language || 'en';

  const tabs = [
    { id: 'planner', label: t('nav.planner'), Icon: Route },
    { id: 'chargers', label: t('nav.chargers'), Icon: MapPin },
    { id: 'energy', label: t('nav.energyLab'), Icon: FlaskConical },
    { id: 'trips', label: t('nav.trips'), Icon: Bookmark },
    { id: 'admin', label: t('nav.admin'), Icon: ShieldCheck },
  ];

  const langs = [
    { code: 'en', label: 'EN' },
    { code: 'te', label: 'తెలుగు' },
    { code: 'hi', label: 'हिन्दी' },
  ];

  return (
    <header className="app-header">
      <div className="header-inner">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <Zap size={20} strokeWidth={2.5} />
          </div>
          <div>
            <h1 className="brand-title">{t('appName')}</h1>
            <p className="brand-sub">{t('appTagline')}</p>
          </div>
          {liveConnected && (
            <span className="pill pill-green" title={t('header.liveConnected')} aria-label={t('header.liveConnected')}>
              ● Live
            </span>
          )}
        </div>

        <div className="header-controls">
          <div className="lang-switch" role="group" aria-label={t('header.language')}>
            {langs.map((l) => (
              <button
                key={l.code}
                type="button"
                className={`lang-btn ${currentLang.startsWith(l.code) ? 'active' : ''}`}
                aria-pressed={currentLang.startsWith(l.code)}
                onClick={() => i18n.changeLanguage(l.code)}
              >
                {l.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onReplayOnboarding}
            aria-label={t('header.guide')}
          >
            <HelpCircle size={15} aria-hidden="true" />
            <span>{t('header.guide')}</span>
          </button>

          {user ? (
            <div className="toolbar" style={{ gap: 6 }}>
              <span className="pill pill-blue">{t(`roles.${user.role}`)}</span>
              <button type="button" className="btn btn-secondary btn-sm" onClick={onLogout}>
                <LogOut size={15} aria-hidden="true" />
                <span>{t('header.signOut')}</span>
              </button>
            </div>
          ) : (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenAuth}>
              <LogIn size={15} aria-hidden="true" />
              <span>{t('header.signIn')}</span>
            </button>
          )}
        </div>
      </div>

      <nav className="nav-bar" aria-label="Main navigation">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-tab ${activeTab === id ? 'active' : ''}`}
            aria-current={activeTab === id ? 'page' : undefined}
            onClick={() => setActiveTab(id)}
          >
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </header>
  );
}
