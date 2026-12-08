// Entry point.
import { AppController } from './controller/app-controller.js';
import { log } from './services/diagnostics.js';

const app = new AppController();
app.init().catch(err => {
  log.error('app', 'init failed', { message: err && err.message });
  app.toast(String(err && err.message ? err.message : err), 8000);
});
