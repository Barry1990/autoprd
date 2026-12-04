import Fastify from 'fastify';
import cors from '@fastify/cors';
import './db/index.js';
import { aiConfigRoutes } from './routes/ai-configs.js';
import { projectRoutes } from './routes/projects.js';
import { chatRoutes } from './routes/chat.js';
import { exportRoutes } from './routes/export.js';

const app = Fastify({ logger: true });

await app.register(cors, {
  origin: true,
});

app.get('/api/health', async () => ({ status: 'ok', time: Date.now() }));

await app.register(aiConfigRoutes);
await app.register(projectRoutes);
await app.register(chatRoutes);
await app.register(exportRoutes);

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '0.0.0.0';

try {
  await app.listen({ port, host });
  console.log(`AutoPRD Server listening on http://localhost:${port}`);
} catch (err) {
  app.log.error(err);
  process.exit(1);
}
