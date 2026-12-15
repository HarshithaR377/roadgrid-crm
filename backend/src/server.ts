import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import apiRouter from './routes';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { startSlaMonitor } from './jobs/slaMonitor';
import { startOcppServer } from './ocppServer';

dotenv.config();

const app = express();

// Behind a reverse proxy (Nginx, a load balancer), set TRUST_PROXY so rate limits see the real client IP.
if (process.env.TRUST_PROXY) {
  const v = process.env.TRUST_PROXY;
  app.set('trust proxy', v === 'true' ? true : /^\d+$/.test(v) ? Number(v) : v);
}
app.use(helmet());
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') ?? 'http://localhost:5173', credentials: true }));
app.use(express.json());

app.get('/health', (_req, res) => res.json({ status: 'ok' }));

app.use('/api', apiRouter);

app.use(notFoundHandler);
app.use(errorHandler);

const PORT = Number(process.env.PORT) || 4000;
const httpServer = app.listen(PORT, () => {
  console.log(`ROADGRID CRM backend listening on http://localhost:${PORT}`);
  startSlaMonitor();
});
// The CRM's own OCPP server is off by default: the chargers are connected to the company CMS, which the
// Charger Management page reads from. Set OCPP_SERVER_ENABLED=true only to let chargers connect to the CRM directly.
if (process.env.OCPP_SERVER_ENABLED === 'true') startOcppServer(httpServer);
