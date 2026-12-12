// Client minimal de l'API HelloAsso v5 (lecture seule).
// Auth : OAuth2 client_credentials, token gardé en mémoire et renouvelé.

export class HelloAssoError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'HelloAssoError';
    this.status = status;
  }
}

const TIMEOUT_MS = 15_000;
const MAX_PAGES = 500; // garde-fou contre une pagination qui ne s'arrête pas
const PAGE_SIZE = 100;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createHelloAssoClient({ apiUrl, clientId, clientSecret, fetch = globalThis.fetch, retryDelayMs = 500 }) {
  let token = null; // { access, refresh, expiresAt }
  let pendingToken = null;

  async function requestToken(params) {
    const res = await fetch(`${apiUrl}/oauth2/token`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams(params).toString(),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new HelloAssoError(`OAuth HelloAsso refusé (HTTP ${res.status})`, res.status);
    const json = await res.json();
    if (!json.access_token) throw new HelloAssoError('OAuth HelloAsso : access_token absent', res.status);
    token = {
      access: json.access_token,
      refresh: json.refresh_token,
      // marge de 60 s pour ne jamais envoyer un token sur le point d'expirer
      expiresAt: Date.now() + (Number(json.expires_in) || 1800) * 1000 - 60_000,
    };
  }

  async function getToken() {
    if (token && Date.now() < token.expiresAt) return token.access;
    // Un seul renouvellement à la fois, même si plusieurs appels arrivent en parallèle
    pendingToken ??= (async () => {
      try {
        if (token?.refresh) {
          try {
            await requestToken({ grant_type: 'refresh_token', client_id: clientId, refresh_token: token.refresh });
            return;
          } catch {
            token = null; // refresh expiré : on repart de zéro
          }
        }
        await requestToken({ grant_type: 'client_credentials', client_id: clientId, client_secret: clientSecret });
      } finally {
        pendingToken = null;
      }
    })();
    await pendingToken;
    return token.access;
  }

  async function get(pathname, query = {}, attempt = 0) {
    const url = new URL(`/v5${pathname}`, apiUrl);
    for (const [k, v] of Object.entries(query)) {
      if (v !== undefined && v !== null) url.searchParams.set(k, String(v));
    }
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${await getToken()}`, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (res.status === 401 && attempt === 0) {
      token = null; // token révoqué côté HelloAsso : on en redemande un
      return get(pathname, query, attempt + 1);
    }
    if ((res.status === 429 || res.status >= 500) && attempt < 3) {
      await sleep(retryDelayMs * 2 ** attempt);
      return get(pathname, query, attempt + 1);
    }
    if (!res.ok) throw new HelloAssoError(`HelloAsso GET ${url.pathname} : HTTP ${res.status}`, res.status);
    return res.json();
  }

  const seg = encodeURIComponent;

  return {
    // Détail d'une commande. Le token n'a accès qu'aux commandes de NOTRE
    // organisation : si ça répond, la commande est bien chez nous.
    getOrder: (orderId) => get(`/orders/${seg(orderId)}`),

    // Toutes les commandes d'un formulaire, avec leurs items (billets)
    async *listFormOrders(orgSlug, formType, formSlug) {
      let continuationToken;
      for (let page = 0; page < MAX_PAGES; page++) {
        const res = await get(`/organizations/${seg(orgSlug)}/forms/${seg(formType)}/${seg(formSlug)}/orders`, {
          pageSize: PAGE_SIZE,
          withDetails: true,
          continuationToken,
        });
        const data = Array.isArray(res?.data) ? res.data : [];
        yield* data;
        const next = res?.pagination?.continuationToken;
        if (data.length < PAGE_SIZE || !next || next === continuationToken) return;
        continuationToken = next;
      }
      throw new HelloAssoError(`Pagination HelloAsso : plus de ${MAX_PAGES} pages`, 0);
    },
  };
}
