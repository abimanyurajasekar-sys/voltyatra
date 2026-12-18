import bcrypt from 'bcryptjs';
import { pathToFileURL } from 'node:url';
import { config } from './config.js';
import { createDatabase, withTransaction, writeAuditLog } from './db.js';
import { PUBLISHED_EV_SPECS } from './physics.js';
import { recalculateChargerReliability } from './bayesian.js';

export const DEMO_USERS = [
  {
    name: 'Ravi Kumar (EV Driver)',
    email: 'driver@voltyatra.demo',
    password: 'Driver@123',
    role: 'driver',
    preferred_lang: 'en',
  },
  {
    name: 'Suresh Reddy (CPO Operator)',
    email: 'operator@voltyatra.demo',
    password: 'Operator@123',
    role: 'charger_operator',
    preferred_lang: 'te',
  },
  {
    name: 'Ananya Sharma (Admin)',
    email: 'admin@voltyatra.demo',
    password: 'Admin@123',
    role: 'admin',
    preferred_lang: 'en',
  },
];

/**
 * Rich, realistic AP & Telangana EV fast-charger dataset along NH-16, NH-65, NH-44, NH-40, NH-163.
 * Includes three deliberate duplicate pairs (marked clearly by proximity) so the Admin
 * "Verify & Merge Duplicates" workflow can be demonstrated immediately out of the box.
 */
export const AP_TS_CHARGERS = [
  // ---- NH-16 Vijayawada -> Visakhapatnam corridor (primary + reachable backup every stop!) ----
  {
    id: 'ch-vja-1', name: 'Tata Power EZ — Benz Circle', operator: 'Tata Power EZ Charge', city: 'Vijayawada', state: 'AP',
    corridor: 'NH-16', address: 'Benz Circle Plaza, MG Road, Vijayawada', lat: 16.4988, lng: 80.6562, elevation_m: 18,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 16, prior_beta: 2,
  },
  {
    id: 'ch-vja-1-dup', name: 'Tata EZ Charge Benz Circle Hub', operator: 'Tata Power EZ Charge', city: 'Vijayawada', state: 'AP',
    corridor: 'NH-16', address: 'Near Benz Circle Flyover, Vijayawada', lat: 16.4995, lng: 80.6571, elevation_m: 18,
    power_kw: 50, connectors: 1, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 0,
    prior_alpha: 6, prior_beta: 2,
  },
  {
    id: 'ch-vja-2', name: 'Jio-bp Pulse — Autonagar Bypass', operator: 'Jio-bp pulse', city: 'Vijayawada', state: 'AP',
    corridor: 'NH-16', address: 'NH-16 Enikepadu Bypass, Vijayawada', lat: 16.5194, lng: 80.7031, elevation_m: 20,
    power_kw: 60, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 14, prior_beta: 2,
  },
  {
    id: 'ch-elu-1', name: 'Statiq Fast Hub — Eluru Highway Plaza', operator: 'Statiq', city: 'Eluru', state: 'AP',
    corridor: 'NH-16', address: 'NH-16 Bypass Food Court, Eluru', lat: 16.7165, lng: 81.1024, elevation_m: 22,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 13, prior_beta: 2,
  },
  {
    id: 'ch-elu-2', name: 'Zeon Charging — Eluru Hotel Grand', operator: 'Zeon Charging', city: 'Eluru', state: 'AP',
    corridor: 'NH-16', address: 'Powerpet NH-16 Service Rd, Eluru', lat: 16.7012, lng: 81.0885, elevation_m: 21,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 1,
    prior_alpha: 11, prior_beta: 2,
  },
  {
    id: 'ch-tpg-1', name: 'Tata Power — Tadepalligudem Bypass', operator: 'Tata Power EZ Charge', city: 'Tadepalligudem', state: 'AP',
    corridor: 'NH-16', address: 'NH-16 Pentapadu Junction, Tadepalligudem', lat: 16.8211, lng: 81.5312, elevation_m: 28,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 15, prior_beta: 2,
  },
  {
    id: 'ch-tpg-2', name: 'Ather/ChargeZone — TPG Midpoint', operator: 'ChargeZone', city: 'Tadepalligudem', state: 'AP',
    corridor: 'NH-16', address: 'Near Prathipadu Toll, Tadepalligudem', lat: 16.8355, lng: 81.552, elevation_m: 27,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 0,
    prior_alpha: 9, prior_beta: 2,
  },
  {
    id: 'ch-rjy-1', name: 'Zeon Fast — Rajahmundry Morampudi', operator: 'Zeon Charging', city: 'Rajahmundry', state: 'AP',
    corridor: 'NH-16', address: 'Morampudi Flyover NH-16, Rajahmundry', lat: 17.0082, lng: 81.8124, elevation_m: 26,
    power_kw: 60, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 17, prior_beta: 2,
  },
  {
    id: 'ch-rjy-1-dup', name: 'Zeon Morampudi Fast Charger', operator: 'Zeon Charging', city: 'Rajahmundry', state: 'AP',
    corridor: 'NH-16', address: 'Morampudi Junction, NH-16, Rajahmundry', lat: 17.0089, lng: 81.8132, elevation_m: 26,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 0,
    prior_alpha: 5, prior_beta: 1,
  },
  {
    id: 'ch-rjy-2', name: 'Jio-bp Pulse — Rajahmundry Diwancheruvu', operator: 'Jio-bp pulse', city: 'Rajahmundry', state: 'AP',
    corridor: 'NH-16', address: 'Diwancheruvu Bypass, NH-16, Rajahmundry', lat: 17.0398, lng: 81.8492, elevation_m: 31,
    power_kw: 120, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 14, prior_beta: 2,
  },
  {
    id: 'ch-rjy-3', name: 'Tata Power — Rajahmundry Godavari Plaza', operator: 'Tata Power EZ Charge', city: 'Rajahmundry', state: 'AP',
    corridor: 'NH-16', address: 'Danavaipeta Main Rd, Rajahmundry', lat: 16.9921, lng: 81.7903, elevation_m: 23,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'degraded', verified: 1,
    prior_alpha: 8, prior_beta: 4,
  },
  {
    id: 'ch-anv-1', name: 'ChargeZone — Annavaram Highway Inn', operator: 'ChargeZone', city: 'Annavaram', state: 'AP',
    corridor: 'NH-16', address: 'NH-16 Foot Hills, Annavaram', lat: 17.2852, lng: 82.4088, elevation_m: 48,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
  {
    id: 'ch-anv-2', name: 'Statiq — Kathipudi Junction', operator: 'Statiq', city: 'Annavaram', state: 'AP',
    corridor: 'NH-16', address: 'Kathipudi NH-16 Crossroads, Kakinada Dist', lat: 17.2435, lng: 82.3412, elevation_m: 35,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 1,
    prior_alpha: 10, prior_beta: 2,
  },
  {
    id: 'ch-tun-1', name: 'Tata Power EZ — Tuni Bypass', operator: 'Tata Power EZ Charge', city: 'Tuni', state: 'AP',
    corridor: 'NH-16', address: 'NH-16 Near Payakaraopeta Toll, Tuni', lat: 17.3612, lng: 82.5531, elevation_m: 52,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 15, prior_beta: 2,
  },
  {
    id: 'ch-tun-2', name: 'Jio-bp Pulse — Tuni Midway', operator: 'Jio-bp pulse', city: 'Tuni', state: 'AP',
    corridor: 'NH-16', address: 'Opposite HP Plaza, NH-16, Tuni', lat: 17.3752, lng: 82.5781, elevation_m: 50,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
  {
    id: 'ch-akp-1', name: 'Zeon Charging — Anakapalle Bypass', operator: 'Zeon Charging', city: 'Anakapalle', state: 'AP',
    corridor: 'NH-16', address: 'Sabbavaram-Anakapalle NH-16, Anakapalle', lat: 17.6945, lng: 83.0092, elevation_m: 28,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 14, prior_beta: 2,
  },
  {
    id: 'ch-akp-2', name: 'Statiq — Anakapalle Food Street', operator: 'Statiq', city: 'Anakapalle', state: 'AP',
    corridor: 'NH-16', address: 'Thummapala NH-16, Anakapalle', lat: 17.6821, lng: 82.9901, elevation_m: 27,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 0,
    prior_alpha: 9, prior_beta: 2,
  },
  {
    id: 'ch-vtz-1', name: 'Tata Power — Vizag Rushikonda Hub', operator: 'Tata Power EZ Charge', city: 'Visakhapatnam', state: 'AP',
    corridor: 'NH-16', address: 'Beach Road, Rushikonda, Visakhapatnam', lat: 17.7024, lng: 83.2981, elevation_m: 15,
    power_kw: 60, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 18, prior_beta: 2,
  },
  {
    id: 'ch-vtz-2', name: 'Jio-bp Pulse — Gajuwaka Auto Hub', operator: 'Jio-bp pulse', city: 'Visakhapatnam', state: 'AP',
    corridor: 'NH-16', address: 'Gajuwaka NH-16, Visakhapatnam', lat: 17.6901, lng: 83.2089, elevation_m: 16,
    power_kw: 120, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 15, prior_beta: 2,
  },

  // ---- NH-16 South: Vijayawada -> Guntur -> Ongole -> Nellore -> Tirupati ----
  {
    id: 'ch-gnt-1', name: 'Tata Power — Guntur Inner Ring Rd', operator: 'Tata Power EZ Charge', city: 'Guntur', state: 'AP',
    corridor: 'NH-16', address: 'Autonagar NH-16 Bypass, Guntur', lat: 16.3112, lng: 80.4491, elevation_m: 32,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 14, prior_beta: 2,
  },
  {
    id: 'ch-gnt-2', name: 'Zeon Charging — Guntur Mangalagiri', operator: 'Zeon Charging', city: 'Guntur', state: 'AP',
    corridor: 'NH-16', address: 'Mangalagiri NH-16 Service Rd, Guntur', lat: 16.4307, lng: 80.5621, elevation_m: 26,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 13, prior_beta: 2,
  },
  {
    id: 'ch-ong-1', name: 'Jio-bp Pulse — Ongole Bypass', operator: 'Jio-bp pulse', city: 'Ongole', state: 'AP',
    corridor: 'NH-16', address: 'NH-16 Near Maddipadu, Ongole', lat: 15.5122, lng: 80.0581, elevation_m: 20,
    power_kw: 120, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 15, prior_beta: 2,
  },
  {
    id: 'ch-ong-2', name: 'ChargeZone — Ongole Hotel Mourya', operator: 'ChargeZone', city: 'Ongole', state: 'AP',
    corridor: 'NH-16', address: 'Kurnool Road Junction, Ongole', lat: 15.4981, lng: 80.0412, elevation_m: 21,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 1,
    prior_alpha: 11, prior_beta: 2,
  },
  {
    id: 'ch-nlr-1', name: 'Tata Power — Nellore Vedayapalem', operator: 'Tata Power EZ Charge', city: 'Nellore', state: 'AP',
    corridor: 'NH-16', address: 'NH-16 Bypass, Vedayapalem, Nellore', lat: 14.4488, lng: 79.9942, elevation_m: 19,
    power_kw: 60, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 16, prior_beta: 2,
  },
  {
    id: 'ch-nlr-2', name: 'Zeon Charging — Nellore Toll Plaza', operator: 'Zeon Charging', city: 'Nellore', state: 'AP',
    corridor: 'NH-16', address: 'Venkatachalam NH-16, Nellore', lat: 14.3712, lng: 79.9512, elevation_m: 22,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
  {
    id: 'ch-tpt-1', name: 'Zeon Charging — Tirupati Renigunta', operator: 'Zeon Charging', city: 'Tirupati', state: 'AP',
    corridor: 'NH-71', address: 'Renigunta Road NH-71, Tirupati', lat: 13.6345, lng: 79.4421, elevation_m: 158,
    power_kw: 120, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 17, prior_beta: 2,
  },
  {
    id: 'ch-tpt-2', name: 'Tata Power — Tirupati Alipiri Gate', operator: 'Tata Power EZ Charge', city: 'Tirupati', state: 'AP',
    corridor: 'NH-71', address: 'Alipiri Bypass Rd, Tirupati', lat: 13.6522, lng: 79.4105, elevation_m: 170,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 14, prior_beta: 2,
  },

  // ---- NH-65 Hyderabad <-> Suryapet <-> Kodad <-> Vijayawada ----
  {
    id: 'ch-hyd-1', name: 'Tata Power — Hyderabad Gachibowli Hub', operator: 'Tata Power EZ Charge', city: 'Hyderabad', state: 'TS',
    corridor: 'NH-65', address: 'Financial District Rd, Gachibowli, Hyderabad', lat: 17.4201, lng: 78.3489, elevation_m: 540,
    power_kw: 120, connectors: 6, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 20, prior_beta: 2,
  },
  {
    id: 'ch-hyd-2', name: 'Jio-bp Pulse — LB Nagar NH-65', operator: 'Jio-bp pulse', city: 'Hyderabad', state: 'TS',
    corridor: 'NH-65', address: 'Hayathnagar NH-65, Hyderabad', lat: 17.3452, lng: 78.5798, elevation_m: 495,
    power_kw: 120, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 16, prior_beta: 2,
  },
  {
    id: 'ch-hyd-2-dup', name: 'Jio-bp Hayathnagar EV Plaza', operator: 'Jio-bp pulse', city: 'Hyderabad', state: 'TS',
    corridor: 'NH-65', address: 'NH-65 Exit Hayathnagar, Hyderabad', lat: 17.3459, lng: 78.5806, elevation_m: 495,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 0,
    prior_alpha: 6, prior_beta: 2,
  },
  {
    id: 'ch-nkp-1', name: 'Zeon Charging — Narketpally 7 Hills', operator: 'Zeon Charging', city: 'Narketpally', state: 'TS',
    corridor: 'NH-65', address: 'NH-65 Chityala-Narketpally, Nalgonda', lat: 17.2022, lng: 79.2051, elevation_m: 245,
    power_kw: 60, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 14, prior_beta: 2,
  },
  {
    id: 'ch-nkp-2', name: 'Statiq — Narketpally Food Plaza', operator: 'Statiq', city: 'Narketpally', state: 'TS',
    corridor: 'NH-65', address: 'Opposite Toll Gate, NH-65, Narketpally', lat: 17.1885, lng: 79.1842, elevation_m: 242,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 1,
    prior_alpha: 11, prior_beta: 2,
  },
  {
    id: 'ch-syp-1', name: 'Tata Power — Suryapet 7 Highway Plaza', operator: 'Tata Power EZ Charge', city: 'Suryapet', state: 'TS',
    corridor: 'NH-65', address: 'NH-65 Suryapet Bypass, Telangana', lat: 17.1455, lng: 79.6311, elevation_m: 178,
    power_kw: 120, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 17, prior_beta: 2,
  },
  {
    id: 'ch-syp-2', name: 'ChargeZone — Suryapet Vivera', operator: 'ChargeZone', city: 'Suryapet', state: 'TS',
    corridor: 'NH-65', address: 'NH-65 Khammam Cross Rd, Suryapet', lat: 17.1368, lng: 79.6152, elevation_m: 175,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
  {
    id: 'ch-kdd-1', name: 'Jio-bp Pulse — Kodad NH-65', operator: 'Jio-bp pulse', city: 'Kodad', state: 'TS',
    corridor: 'NH-65', address: 'NH-65 Near Kodad Flyover, Telangana', lat: 17.0012, lng: 79.9685, elevation_m: 116,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 13, prior_beta: 2,
  },
  {
    id: 'ch-kdd-2', name: 'Zeon Charging — Kodad Border Stop', operator: 'Zeon Charging', city: 'Kodad', state: 'TS',
    corridor: 'NH-65', address: 'Jaggayyapeta-Kodad NH-65, AP/TS Border', lat: 16.9212, lng: 80.0882, elevation_m: 88,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 1,
    prior_alpha: 11, prior_beta: 2,
  },

  // ---- Khammam / Warangal / Rayalaseema ----
  {
    id: 'ch-kmm-1', name: 'Tata Power — Khammam Bypass', operator: 'Tata Power EZ Charge', city: 'Khammam', state: 'TS',
    corridor: 'NH-30', address: 'Wyra Road Junction, Khammam', lat: 17.2485, lng: 80.1582, elevation_m: 112,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
  {
    id: 'ch-wgl-1', name: 'Statiq — Warangal Kazipet Hub', operator: 'Statiq', city: 'Warangal', state: 'TS',
    corridor: 'NH-163', address: 'Kazipet Main Rd, Warangal', lat: 17.9721, lng: 79.5892, elevation_m: 266,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 13, prior_beta: 2,
  },
  {
    id: 'ch-wgl-2', name: 'Tata Power — Warangal Hanamkonda', operator: 'Tata Power EZ Charge', city: 'Warangal', state: 'TS',
    corridor: 'NH-163', address: 'Subedari, Hanamkonda, Warangal', lat: 17.9985, lng: 79.5561, elevation_m: 269,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 1,
    prior_alpha: 10, prior_beta: 2,
  },
  {
    id: 'ch-knl-1', name: 'Zeon Charging — Kurnool NH-44', operator: 'Zeon Charging', city: 'Kurnool', state: 'AP',
    corridor: 'NH-44', address: 'NH-44 Bellary Cross, Kurnool', lat: 15.8305, lng: 78.0412, elevation_m: 274,
    power_kw: 60, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 15, prior_beta: 2,
  },
  {
    id: 'ch-knl-2', name: 'Jio-bp Pulse — Kurnool Orvakal', operator: 'Jio-bp pulse', city: 'Kurnool', state: 'AP',
    corridor: 'NH-40', address: 'Orvakal NH-40, Kurnool', lat: 15.7212, lng: 78.1885, elevation_m: 260,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
  {
    id: 'ch-atp-1', name: 'Tata Power — Anantapur NH-44', operator: 'Tata Power EZ Charge', city: 'Anantapur', state: 'AP',
    corridor: 'NH-44', address: 'NH-44 Bypass, Anantapur', lat: 14.6852, lng: 77.6062, elevation_m: 335,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 14, prior_beta: 2,
  },
  {
    id: 'ch-kdp-1', name: 'ChargeZone — Kadapa Ring Road', operator: 'ChargeZone', city: 'Kadapa', state: 'AP',
    corridor: 'NH-40', address: 'NH-40 Ring Rd, Kadapa', lat: 14.4702, lng: 78.8295, elevation_m: 138,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
  {
    id: 'ch-kdp-2', name: 'Statiq — Kadapa Proddatur Rd', operator: 'Statiq', city: 'Kadapa', state: 'AP',
    corridor: 'NH-40', address: 'Yerraguntla Junction, Kadapa', lat: 14.4821, lng: 78.8012, elevation_m: 140,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'degraded', verified: 0,
    prior_alpha: 7, prior_beta: 4,
  },
  // ---- NH-44 Hyderabad -> Kurnool & NH-40 Kurnool -> Kadapa -> Tirupati midway hubs ----
  {
    id: 'ch-jdc-1', name: 'Tata Power — Jadcherla NH-44 Plaza', operator: 'Tata Power EZ Charge', city: 'Jadcherla', state: 'TS',
    corridor: 'NH-44', address: 'NH-44 Highway Food Court, Jadcherla', lat: 16.7642, lng: 78.1325, elevation_m: 448,
    power_kw: 60, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 15, prior_beta: 2,
  },
  {
    id: 'ch-jdc-2', name: 'Zeon Charging — Mahabubnagar Bypass', operator: 'Zeon Charging', city: 'Jadcherla', state: 'TS',
    corridor: 'NH-44', address: 'Polepally NH-44, Mahabubnagar', lat: 16.7112, lng: 78.1108, elevation_m: 432,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
  {
    id: 'ch-ktk-1', name: 'Jio-bp Pulse — Kothakota NH-44', operator: 'Jio-bp pulse', city: 'Kothakota', state: 'TS',
    corridor: 'NH-44', address: 'NH-44 Near Wanaparthy Exit, Kothakota', lat: 16.3735, lng: 77.9682, elevation_m: 342,
    power_kw: 120, connectors: 4, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 14, prior_beta: 2,
  },
  {
    id: 'ch-ndl-1', name: 'Zeon Charging — Nandyal NH-40', operator: 'Zeon Charging', city: 'Nandyal', state: 'AP',
    corridor: 'NH-40', address: 'NH-40 Bypass, Nandyal', lat: 15.4777, lng: 78.4836, elevation_m: 205,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 13, prior_beta: 2,
  },
  {
    id: 'ch-ndl-2', name: 'Tata Power — Nandyal Midway Stop', operator: 'Tata Power EZ Charge', city: 'Nandyal', state: 'AP',
    corridor: 'NH-40', address: 'Allagadda Rd, NH-40, Nandyal', lat: 15.3912, lng: 78.5122, elevation_m: 210,
    power_kw: 50, connectors: 2, connector_type: 'CCS2', source: 'cpo_seed', status: 'operational', verified: 1,
    prior_alpha: 11, prior_beta: 2,
  },
  {
    id: 'ch-rjp-1', name: 'ChargeZone — Rajampet Highway Stop', operator: 'ChargeZone', city: 'Rajampet', state: 'AP',
    corridor: 'NH-40', address: 'NH-40 Near Boyanapalli, Rajampet', lat: 14.1852, lng: 79.1605, elevation_m: 142,
    power_kw: 60, connectors: 2, connector_type: 'CCS2', source: 'openchargemap', status: 'operational', verified: 1,
    prior_alpha: 12, prior_beta: 2,
  },
];

export function seedDatabase(db) {
  return withTransaction(db, () => {
    const insertUser = db.prepare(`
      INSERT OR IGNORE INTO users (name, email, password_hash, role, preferred_lang)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const u of DEMO_USERS) {
      const hash = bcrypt.hashSync(u.password, 10);
      insertUser.run(u.name, u.email.toLowerCase(), hash, u.role, u.preferred_lang);
    }

    const operatorRow = db.prepare("SELECT id FROM users WHERE role = 'charger_operator' LIMIT 1").get();
    const driverRow = db.prepare("SELECT id FROM users WHERE role = 'driver' LIMIT 1").get();

    const insertVehicle = db.prepare(`
      INSERT OR REPLACE INTO vehicles (
        id, name, brand, segment, battery_kwh, usable_kwh, curb_mass_kg,
        drag_coeff, frontal_area_m2, rolling_coeff, drivetrain_eff, regen_eff,
        aux_kw, ac_kw_nominal, ac_kw_heavy, max_dc_kw, connector_type,
        certified_range_km, real_world_wh_km
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const v of PUBLISHED_EV_SPECS) {
      insertVehicle.run(
        v.id, v.name, v.brand, v.segment, v.battery_kwh, v.usable_kwh, v.curb_mass_kg,
        v.drag_coeff, v.frontal_area_m2, v.rolling_coeff, v.drivetrain_eff, v.regen_eff,
        v.aux_kw, v.ac_kw_nominal, v.ac_kw_heavy, v.max_dc_kw, v.connector_type,
        v.certified_range_km, v.real_world_wh_km
      );
    }

    const insertCharger = db.prepare(`
      INSERT OR IGNORE INTO chargers (
        id, name, operator, city, state, corridor, address, lat, lng, elevation_m,
        power_kw, connectors, connector_type, source, status, verified,
        assigned_operator_id, prior_alpha, prior_beta
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const c of AP_TS_CHARGERS) {
      insertCharger.run(
        c.id, c.name, c.operator, c.city, c.state, c.corridor, c.address, c.lat, c.lng, c.elevation_m,
        c.power_kw, c.connectors, c.connector_type, c.source, c.status, c.verified,
        operatorRow?.id ?? null, c.prior_alpha, c.prior_beta
      );
    }

    // Seed initial historical crowd reports only when table is empty
    const reportCount = db.prepare('SELECT COUNT(*) AS cnt FROM charger_reports').get().cnt;
    if (reportCount === 0 && driverRow && operatorRow) {
      const insertReport = db.prepare(`
        INSERT INTO charger_reports (charger_id, user_id, user_role, status, comment, created_at)
        VALUES (?, ?, ?, ?, ?, datetime('now', ?))
      `);
      const sampleReports = [
        ['ch-vja-1', driverRow.id, 'driver', 'working', 'Fast CCS2 delivered 54 kW steady.', '-1 day'],
        ['ch-elu-1', driverRow.id, 'driver', 'working', 'Clean bay, instant app start.', '-2 days'],
        ['ch-tpg-1', driverRow.id, 'driver', 'working', 'Both guns active, shaded parking.', '-1 day'],
        ['ch-rjy-1', driverRow.id, 'driver', 'working', 'Charged Nexon EV from 22% to 80% in 46 mins.', '-1 day'],
        ['ch-rjy-2', operatorRow.id, 'charger_operator', 'working', 'Routine inspection passed — 120 kW healthy.', '-2 days'],
        ['ch-rjy-3', driverRow.id, 'driver', 'degraded', 'Only one gun working, capped near 24 kW.', '-1 day'],
        ['ch-anv-1', driverRow.id, 'driver', 'working', 'Good pit stop before Annavaram ghat section.', '-3 days'],
        ['ch-tun-1', driverRow.id, 'driver', 'working', 'Zero queue, smooth handshake.', '-2 days'],
        ['ch-akp-1', driverRow.id, 'driver', 'working', 'Reached 56 kW quickly.', '-1 day'],
        ['ch-syp-1', driverRow.id, 'driver', 'working', 'All 4 guns online on NH-65.', '-1 day'],
        ['ch-kdp-2', driverRow.id, 'driver', 'not_working', 'Screen unresponsive after rain.', '-2 days'],
        ['ch-nlr-1', driverRow.id, 'driver', 'working', 'Reliable highway hub.', '-2 days'],
      ];
      for (const row of sampleReports) {
        insertReport.run(...row);
      }
    }

    // Recalculate Bayesian score for every active charger
    const allChargers = db.prepare('SELECT id FROM chargers WHERE merged_into_id IS NULL').all();
    for (const c of allChargers) {
      recalculateChargerReliability(db, c.id);
    }

    const auditCount = db.prepare('SELECT COUNT(*) AS cnt FROM audit_logs').get().cnt;
    if (auditCount === 0) {
      writeAuditLog(db, {
        userEmail: 'system@voltyatra.demo',
        userRole: 'admin',
        action: 'database_seeded',
        targetType: 'system',
        targetId: 'voltyatra-v2',
        details: { chargers: AP_TS_CHARGERS.length, vehicles: PUBLISHED_EV_SPECS.length },
      });
    }
  });
}

// Allow running directly via `node server/src/seed.js`
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = createDatabase(config.dbPath);
  seedDatabase(db);
  console.log(`Seeded VoltYatra database at ${config.dbPath}`);
  db.close();
}
