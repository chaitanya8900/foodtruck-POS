import prisma from '../prisma';
import { activeSession } from '../services/staffSession';
import { Router, Response } from 'express';
import { z } from 'zod';
import * as authService from '../services/auth.service';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { AuthRequest } from '../types';

import { isDeployment } from '../utils/credentials';
import rateLimit from 'express-rate-limit';

const router = Router();

// Brute-force protection: 10 login attempts per 15 minutes per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many login attempts. Please try again after 15 minutes.'
  }
});

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  sessionTransport: z.enum(['bearer', 'cookie']).optional(),
  password: z.string().min(1, 'Password is required')
});

// POST /api/auth/login
router.post(
  '/login',
  loginLimiter,
  validate({ body: loginSchema }),
  async (req: AuthRequest, res: Response, next) => {
    try {
      const { email, password } = req.body;
      const ipAddress = req.ip || req.socket.remoteAddress;

      if (req.body.sessionTransport !== 'bearer' && req.get('X-Requested-With') !== 'RestaurantPOS') {
        res.status(403).json({ success: false, error: 'Missing browser request protection.' });
        return;
      }
      res.set('Cache-Control', 'no-store');
      const result = await authService.login(email, password, ipAddress);
      const { token, ...profile } = result;

      if (req.body.sessionTransport !== 'bearer') {
        res.cookie('token', token, {
          httpOnly: true,
          secure: isDeployment,
          sameSite: 'lax',
          maxAge: 7 * 24 * 60 * 60 * 1000
        });
      }

      res.status(200).json({
        success: true,
        message: 'Login successful',
        data: req.body.sessionTransport === 'bearer' ? result : profile
      });
    } catch (err) {
      next(err);
    }
  }
);

// POST /api/auth/logout
router.post('/logout', authenticate, async (req: AuthRequest, res, next) => {
  try {
    await prisma.staffSession.deleteMany({ where: { id: req.user!.sid!, user_id: req.user!.userId } });
    res.clearCookie('token');
    res.json({ success: true });
  } catch (err) { next(err); }
});

router.post('/activity', authenticate, async (req: AuthRequest, res, next) => {
  try {
    res.sendStatus(await activeSession(req.user!, true) ? 204 : 401);
  } catch (err) { next(err); }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req: AuthRequest, res: Response, next) => {
  try {
    const user = await authService.getProfile(req.user!.userId);
    res.status(200).json({
      success: true,
      data: user
    });
  } catch (err) {
    next(err);
  }
});

export default router;
