import React, { useEffect, useRef } from 'react';
import L from 'leaflet';
import { useTranslation } from 'react-i18next';

function makeMarkerIcon(bg, label, size = 28) {
  return L.divIcon({
    className: 'vy-marker',
    html: `<div style="width:${size}px;height:${size}px;border-radius:50%;background:${bg};color:#fff;border:2.5px solid #fff;box-shadow:0 2px 6px rgba(15,23,42,.35);display:grid;place-items:center;font-weight:800;font-size:12px;">${label}</div>`,
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
  });
}

export default function RouteMap({ plan, onReportCharger }) {
  const { t } = useTranslation();
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: [16.9, 81.3],
      zoom: 7,
      scrollWheelZoom: true,
    });
    const esriStreets = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; Source: Esri, TomTom, Garmin, OpenStreetMap contributors',
        maxZoom: 18,
      }
    );
    const esriTopo = L.tileLayer(
      'https://server.arcgisonline.com/ArcGIS/rest/services/World_Topo_Map/MapServer/tile/{z}/{y}/{x}',
      {
        attribution: 'Tiles &copy; Esri &mdash; Esri, USGS, NOAA',
        maxZoom: 18,
      }
    );
    const osmStandard = L.tileLayer(
      'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 18,
        referrerPolicy: 'strict-origin-when-cross-origin',
      }
    );
    esriStreets.addTo(map);
    L.control
      .layers(
        {
          'Esri Streets': esriStreets,
          'Esri Topo': esriTopo,
          'OpenStreetMap': osmStandard,
        },
        null,
        { position: 'topright', collapsed: true }
      )
      .addTo(map);
    mapRef.current = map;
    layerGroupRef.current = L.layerGroup().addTo(map);

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;
    group.clearLayers();
    if (!plan) return;

    const coords = (plan.polyline || []).map((p) => [p.lat, p.lng]);
    if (coords.length > 1) {
      L.polyline(coords, {
        color: '#0f766e',
        weight: 5,
        opacity: 0.9,
      }).addTo(group);
    }

    // Origin & Destination markers
    L.marker([plan.origin.lat, plan.origin.lng], {
      icon: makeMarkerIcon('#0f172a', 'S', 30),
    })
      .bindPopup(`<strong>${escapeHtml(plan.origin.name)}</strong><br/>Start: ${plan.params.startSocPct}%`)
      .addTo(group);

    L.marker([plan.destination.lat, plan.destination.lng], {
      icon: makeMarkerIcon('#047857', 'D', 30),
    })
      .bindPopup(`<strong>${escapeHtml(plan.destination.name)}</strong><br/>Arrival: ${plan.summary.finalArrivalSocPct}%`)
      .addTo(group);

    // Subtle corridor reference chargers
    for (const c of plan.corridorChargers || []) {
      const isPrimary = plan.stops.some((s) => s.primary.id === c.id);
      const isBackup = plan.stops.some((s) => s.backup?.id === c.id);
      const isExcluded = (plan.excludedChargerIds || []).includes(c.id) || c.status === 'out_of_service';
      if (isPrimary || isBackup || isExcluded) continue;

      L.circleMarker([c.lat, c.lng], {
        radius: 5,
        color: '#64748b',
        fillColor: '#cbd5e1',
        fillOpacity: 0.75,
        weight: 1.5,
      })
        .bindPopup(
          `<strong>${escapeHtml(c.name)}</strong><br/>${c.powerKw} kW · ${t('planner.reliability')}: ${c.reliabilityPct}%`
        )
        .addTo(group);
    }

    // Excluded / reported broken chargers
    for (const ex of plan.unavailableChargers || []) {
      const marker = L.marker([ex.lat, ex.lng], {
        icon: makeMarkerIcon('#b91c1c', '✕', 26),
      }).addTo(group);
      marker.bindPopup(
        `<strong>${escapeHtml(ex.name)}</strong><br/><span style="color:#b91c1c;font-weight:700">${escapeHtml(t('planner.mapLegendExcluded'))}</span><br/>${t('planner.reliability')}: ${ex.reliabilityPct}%`
      );
    }

    // Primary stops & dashed links to reachable backups
    for (const stop of plan.stops || []) {
      const p = stop.primary;
      const primaryMarker = L.marker([p.lat, p.lng], {
        icon: makeMarkerIcon('#0f766e', String(stop.stopNumber), 32),
      }).addTo(group);

      const popupEl = document.createElement('div');
      popupEl.style.minWidth = '190px';
      popupEl.innerHTML = `
        <div style="font-weight:800;margin-bottom:4px;">${escapeHtml(t('planner.primaryStop', { num: stop.stopNumber }))}</div>
        <div style="font-weight:600;">${escapeHtml(p.name)}</div>
        <div style="font-size:12px;color:#475569;margin:4px 0;">
          ${p.powerKw} kW · ${t('planner.reliability')}: <strong>${p.reliabilityPct}%</strong><br/>
          ${t('planner.arrive')}: <strong>${p.arrivalSocPct}%</strong> → ${t('planner.depart')}: <strong>${p.departureSocPct}%</strong>
        </div>
      `;
      if (onReportCharger) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = t('planner.reportBroken');
        btn.style.cssText =
          'margin-top:6px;width:100%;padding:6px 8px;border:0;border-radius:6px;background:#b91c1c;color:#fff;font-weight:700;cursor:pointer;font-size:12px;';
        btn.addEventListener('click', () => {
          map.closePopup();
          onReportCharger(p, 'not_working');
        });
        popupEl.appendChild(btn);
      }
      primaryMarker.bindPopup(popupEl);

      if (stop.backup) {
        const b = stop.backup;
        L.polyline(
          [
            [p.lat, p.lng],
            [b.lat, b.lng],
          ],
          { color: '#d97706', weight: 2.5, dashArray: '6 6', opacity: 0.9 }
        ).addTo(group);

        L.marker([b.lat, b.lng], {
          icon: makeMarkerIcon('#d97706', 'B', 26),
        })
          .bindPopup(
            `<strong>${escapeHtml(t('planner.backupStop'))} (${stop.stopNumber})</strong><br/>${escapeHtml(b.name)}<br/>${b.powerKw} kW · ${t('planner.reliability')}: <strong>${b.reliabilityPct}%</strong><br/>${t('planner.arrive')}: <strong>${b.arrivalSocPct}%</strong>`
          )
          .addTo(group);
      }
    }

    if (coords.length > 1) {
      map.fitBounds(L.latLngBounds(coords), { padding: [28, 28] });
    }
  }, [plan, onReportCharger, t]);

  return (
    <div className="card">
      <h2 className="card-title">{t('planner.mapTitle')}</h2>
      <div
        ref={containerRef}
        className="map-container"
        role="region"
        aria-label={t('planner.mapTitle')}
      />
      <div className="map-legend">
        <span>
          <span className="legend-dot" style={{ background: '#0f766e' }} />
          {t('planner.mapLegendPrimary')}
        </span>
        <span>
          <span className="legend-dot" style={{ background: '#d97706' }} />
          {t('planner.mapLegendBackup')}
        </span>
        <span>
          <span className="legend-dot" style={{ background: '#b91c1c' }} />
          {t('planner.mapLegendExcluded')}
        </span>
      </div>
    </div>
  );
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}
