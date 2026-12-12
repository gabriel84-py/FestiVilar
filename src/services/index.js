import { createRepos } from '../db/repos.js';
import { createHelloAssoClient } from './helloasso.js';
import { createSyncService } from './sync.js';
import { createAuthService } from './auth.js';

// Assemble tous les services. `fetch` est injectable pour les tests.
export function createServices({ config, db, logger, fetch = globalThis.fetch }) {
  const repos = createRepos(db);
  const helloasso = config.helloasso.enabled
    ? createHelloAssoClient({ ...config.helloasso, fetch })
    : null;
  const sync = createSyncService({ db, repos, helloasso, config, logger });
  const auth = createAuthService({ db, config });
  return { repos, helloasso, sync, auth };
}
