import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import { createDatabase } from '../src/db.js';
import { seedDatabase } from '../src/seed.js';
import { createApp } from '../src/app.js';
import { redactSensitive } from '../src/logger.js';

// 1x1 valid PNG buffer for photo upload test
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

describe('VoltYatra API End-to-End Integration (R1–R4 & NFR)', () => {
  let db;
  let app;
  let driverToken;
  let operatorToken;
  let adminToken;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    db = createDatabase(':memory:');
    seedDatabase(db);
    app = createApp(db, {
      rateLimitOverrides: { apiMax: 200, planMax: 50, authMax: 30 },
    });

    const dLogin = await request(app).post('/api/auth/login').send({
      email: 'driver@voltyatra.demo',
      password: 'Driver@123',
    });
    driverToken = dLogin.body.token;
    expect(dLogin.status).toBe(200);
    expect(dLogin.body.user.password_hash).toBeUndefined();

    const oLogin = await request(app).post('/api/auth/login').send({
      email: 'operator@voltyatra.demo',
      password: 'Operator@123',
    });
    operatorToken = oLogin.body.token;
    expect(oLogin.status).toBe(200);

    const aLogin = await request(app).post('/api/auth/login').send({
      email: 'admin@voltyatra.demo',
      password: 'Admin@123',
    });
    adminToken = aLogin.body.token;
    expect(aLogin.status).toBe(200);
  });

  afterAll(() => {
    db.close();
  });

  it('redacts sensitive secrets from log metadata', () => {
    const clean = redactSensitive({
      password: 'secret',
      authorization: 'Bearer abc.def.ghi',
      nested: { api_key: '12345', ok: true },
    });
    expect(clean.password).toBe('[REDACTED]');
    expect(clean.authorization).toBe('[REDACTED]');
    expect(clean.nested.api_key).toBe('[REDACTED]');
    expect(clean.nested.ok).toBe(true);
  });

  it('enforces RBAC: unauthenticated -> 401, wrong role -> 403, authorized -> 200', async () => {
    const unauth = await request(app).get('/api/admin/audit-logs');
    expect(unauth.status).toBe(401);

    const driverAdmin = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${driverToken}`);
    expect(driverAdmin.status).toBe(403);

    const driverOp = await request(app)
      .patch('/api/chargers/ch-vja-1/status')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({ status: 'maintenance' });
    expect(driverOp.status).toBe(403);

    const opStatus = await request(app)
      .patch('/api/chargers/ch-vja-1/status')
      .set('Authorization', `Bearer ${operatorToken}`)
      .send({ status: 'operational', note: 'Checked ok' });
    expect(opStatus.status).toBe(200);

    const adminAudit = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminAudit.status).toBe(200);
    expect(adminAudit.body.logs.some((l) => l.action === 'access_denied')).toBe(true);
  });

  it('walks full flow: plan -> save trip -> submit photo report -> score drops -> re-plan -> spam 429', async () => {
    // 1. Plan Vijayawada -> Visakhapatnam
    const planRes = await request(app).post('/api/routes/plan').send({
      originId: 'vijayawada',
      destinationId: 'visakhapatnam',
      vehicleId: 'nexon-ev-lr',
      startSocPct: 68,
    });
    expect(planRes.status).toBe(200);
    expect(planRes.body.stops.length).toBeGreaterThanOrEqual(1);
    const stopChargerId = planRes.body.stops[0].primary.id;

    // 2. Save private trip for driver
    const saveRes = await request(app)
      .post('/api/trips')
      .set('Authorization', `Bearer ${driverToken}`)
      .send({
        originId: 'vijayawada',
        destinationId: 'visakhapatnam',
        vehicleId: 'nexon-ev-lr',
        startSocPct: 68,
      });
    expect(saveRes.status).toBe(201);
    const tripId = saveRes.body.id;

    // Operator cannot delete driver's trip -> 403
    const otherDel = await request(app)
      .delete(`/api/trips/${tripId}`)
      .set('Authorization', `Bearer ${operatorToken}`);
    expect(otherDel.status).toBe(403);

    // 3. Submit "not_working" report with photo proof
    const reportRes = await request(app)
      .post(`/api/chargers/${stopChargerId}/report`)
      .set('Authorization', `Bearer ${driverToken}`)
      .field('status', 'not_working')
      .field('comment', 'Screen blank, charger dead')
      .attach('photo', TINY_PNG, { filename: 'proof.png', contentType: 'image/png' });

    expect(reportRes.status).toBe(201);
    expect(reportRes.body.shouldReplan).toBe(true);
    expect(reportRes.body.newScorePct).toBeLessThan(reportRes.body.previousScorePct);
    expect(reportRes.body.report.photoUrl).toMatch(/^\/api\/chargers\/uploads\//);

    // 4. Duplicate rapid report by same driver hits spam limiter -> 429
    const spamRes = await request(app)
      .post(`/api/chargers/${stopChargerId}/report`)
      .set('Authorization', `Bearer ${driverToken}`)
      .field('status', 'not_working')
      .field('comment', 'Spam repeat');
    expect(spamRes.status).toBe(429);

    // 5. Re-plan excludes broken charger cleanly
    const replanRes = await request(app).post('/api/routes/plan').send({
      originId: 'vijayawada',
      destinationId: 'visakhapatnam',
      vehicleId: 'nexon-ev-lr',
      startSocPct: 68,
      excludedChargerIds: [stopChargerId],
    });
    expect(replanRes.status).toBe(200);
    expect(replanRes.body.stops.some((s) => s.primary.id === stopChargerId)).toBe(false);
  });

  it('allows admin to detect and merge duplicate chargers and logs audit entry', async () => {
    const dupBefore = await request(app)
      .get('/api/admin/duplicates')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dupBefore.status).toBe(200);
    expect(dupBefore.body.count).toBeGreaterThanOrEqual(1);

    const pair = dupBefore.body.pairs[0];
    const mergeRes = await request(app)
      .post('/api/admin/chargers/merge')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ primaryId: pair.primary.id, duplicateId: pair.duplicate.id });
    expect(mergeRes.status).toBe(200);

    const dupAfter = await request(app)
      .get('/api/admin/duplicates')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(dupAfter.body.count).toBe(dupBefore.body.count - 1);
  });

  it('validates bad inputs with HTTP 400 and enforces rate limit with HTTP 429', async () => {
    const badPlan = await request(app).post('/api/routes/plan').send({
      originId: 'vijayawada',
      destinationId: 'visakhapatnam',
      vehicleId: 'nexon-ev-lr',
      startSocPct: 250,
    });
    expect(badPlan.status).toBe(400);

    const tightApp = createApp(db, {
      rateLimitOverrides: { windowMs: 60_000, apiMax: 30, planMax: 2, authMax: 10 },
    });
    const r1 = await request(tightApp).post('/api/routes/plan').send({
      originId: 'vijayawada', destinationId: 'visakhapatnam', vehicleId: 'nexon-ev-lr', startSocPct: 70,
    });
    const r2 = await request(tightApp).post('/api/routes/plan').send({
      originId: 'vijayawada', destinationId: 'visakhapatnam', vehicleId: 'nexon-ev-lr', startSocPct: 70,
    });
    const r3 = await request(tightApp).post('/api/routes/plan').send({
      originId: 'vijayawada', destinationId: 'visakhapatnam', vehicleId: 'nexon-ev-lr', startSocPct: 70,
    });
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
  });

  it('serves validation & sensitivity endpoints', async () => {
    const val = await request(app).get('/api/validation');
    expect(val.status).toBe(200);
    expect(val.body.allPassed).toBe(true);

    const sens = await request(app).get('/api/sensitivity?vehicleId=mg-zs-ev');
    expect(sens.status).toBe(200);
    expect(sens.body.acModes.length).toBe(3);
  });
});
