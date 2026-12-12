export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Format d'erreur unique : { error: { code, message } }
// En prod, aucune stack ni message interne ne fuite vers le client.
export function errorHandler(config) {
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    // Erreurs de parsing JSON / body trop gros levées par express.json()
    if (err.type === 'entity.parse.failed') {
      err = new HttpError(400, 'INVALID_JSON', 'Corps JSON invalide');
    } else if (err.type === 'entity.too.large') {
      err = new HttpError(413, 'PAYLOAD_TOO_LARGE', 'Corps de requête trop volumineux');
    }

    const isHttp = err instanceof HttpError;
    const status = isHttp ? err.status : 500;

    if (status >= 500) req.log?.error({ err }, 'Erreur serveur');

    const body = {
      error: {
        code: isHttp ? err.code : 'INTERNAL_ERROR',
        message: isHttp ? err.message : 'Erreur interne',
      },
    };
    if (isHttp && err.details) body.error.details = err.details;
    if (!config.isProd && !isHttp) body.error.debug = err.message;

    res.status(status).json(body);
  };
}
