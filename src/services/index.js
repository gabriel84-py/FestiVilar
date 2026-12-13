import { createRepos } from '../db/repos.js';
import { createHelloAssoClient } from './helloasso.js';
import { createSyncService } from './sync.js';
import { createAuthService } from './auth.js';
import { createMediaService } from './media.js';
import { createSiteService } from './site.js';

// Assemble tous les services. `fetch` est injectable pour les tests.
export function createServices({ config, db, logger, fetch = globalThis.fetch }) {
  const repos = createRepos(db);
  const helloasso = config.helloasso.enabled
    ? createHelloAssoClient({ ...config.helloasso, fetch })
    : null;
  const sync = createSyncService({ db, repos, helloasso, config, logger });
  const auth = createAuthService({ db, config });
  const media = createMediaService({ db, config, logger });
  const site = createSiteService({ db, config, repos });
  return { repos, helloasso, sync, auth, media, site };
}
