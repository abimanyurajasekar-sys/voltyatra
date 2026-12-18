import { z } from 'zod';

export const loginSchema = z.object({
  email: z.string().trim().email().max(120),
  password: z.string().min(6).max(120),
});

export const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(120),
  preferredLang: z.enum(['en', 'te', 'hi']).optional().default('en'),
});

export const planRouteSchema = z.object({
  originId: z.string().trim().min(2).max(40),
  destinationId: z.string().trim().min(2).max(40),
  vehicleId: z.string().trim().min(2).max(40),
  startSocPct: z.coerce.number().min(10).max(100),
  passengers: z.coerce.number().int().min(1).max(7).optional().default(2),
  cargoKg: z.coerce.number().min(0).max(400).optional().default(20),
  acMode: z.enum(['off', 'normal', 'heavy']).optional().default('normal'),
  driveMode: z.enum(['eco', 'normal', 'sport']).optional().default('normal'),
  reserveSocPct: z.coerce.number().min(5).max(35).optional().default(15),
  excludedChargerIds: z.array(z.string().trim().max(80)).max(30).optional().default([]),
});

export const saveTripSchema = planRouteSchema.extend({
  title: z.string().trim().min(2).max(100).optional(),
});

export const submitReportSchema = z.object({
  status: z.enum(['working', 'degraded', 'not_working']),
  comment: z.string().trim().max(400).optional().default(''),
});

export const operatorStatusSchema = z.object({
  status: z.enum(['operational', 'degraded', 'out_of_service', 'maintenance']),
  note: z.string().trim().max(300).optional().default(''),
});

export const verifyChargerSchema = z.object({
  verified: z.boolean(),
});

export const mergeChargersSchema = z.object({
  primaryId: z.string().trim().min(2).max(80),
  duplicateId: z.string().trim().min(2).max(80),
});

export function validateBody(schema) {
  return (req, res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: 'Invalid request data',
        details: parsed.error.issues.map((i) => ({
          field: i.path.join('.'),
          message: i.message,
        })),
      });
    }
    req.validated = parsed.data;
    return next();
  };
}
