import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { errorHandler } from '../../src/middlewares/error-handler.js';
import { createRateLimiter } from '../../src/middlewares/rate-limit.js';

describe('Rate limiting (unit)', () => {
  it('Vượt quá giới hạn -> 429 với mã lỗi 1429', async () => {
    const app = express();
    app.post('/login', createRateLimiter({ windowMs: 60_000, limit: 3 }), (_req, res) => {
      res.json({ code: 1000 });
    });
    app.use(errorHandler);

    for (let i = 0; i < 3; i += 1) {
      await request(app).post('/login').expect(200);
    }
    const blocked = await request(app).post('/login').expect(429);
    expect(blocked.body).toEqual({ code: 1429, message: 'Too many requests, please try again later' });
    expect(blocked.headers['ratelimit-policy']).toBeDefined();
  });
});
