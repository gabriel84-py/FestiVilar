// Purge RGPD et nettoyage périodique.

// Anonymise les données perso d'un événement passé. Les compteurs (billets,
// tarifs, montants) sont conservés. La synchro de l'event est ensuite coupée
// pour que HelloAsso ne réinjecte pas les noms.
export function purgeEventPersonalData(db, eventId) {
  return db.transaction(() => {
    const orders = db
      .prepare(`UPDATE orders SET payer_first_name = NULL, payer_last_name = NULL, payer_email = NULL
                WHERE event_id = ?`)
      .run(eventId).changes;
    const tickets = db
      .prepare(`UPDATE tickets SET first_name = NULL, last_name = NULL, ticket_url = NULL
                WHERE order_id IN (SELECT id FROM orders WHERE event_id = ?)`)
      .run(eventId).changes;
    db.prepare('UPDATE events SET purged_at = ? WHERE id = ?').run(new Date().toISOString(), eventId);
    return { orders, tickets };
  })();
}

// Le journal des webhooks contient des payloads bruts avec noms et emails :
// on ne le garde que quelques jours.
export function purgeWebhookLog(db, retentionDays) {
  const cutoff = new Date(Date.now() - retentionDays * 86400_000).toISOString();
  return db.prepare('DELETE FROM webhook_log WHERE received_at < ?').run(cutoff).changes;
}

export function startScheduler({ db, config, sync, auth, logger }) {
  const timers = [];

  const housekeeping = () => {
    try {
      const sessions = auth.purgeExpired();
      const logs = purgeWebhookLog(db, config.webhookLogRetentionDays);
      if (sessions || logs) logger.info({ sessions, logs }, 'Nettoyage : sessions expirées / vieux webhooks supprimés');
    } catch (err) {
      logger.error({ err }, 'Nettoyage en échec');
    }
  };
  housekeeping();
  timers.push(setInterval(housekeeping, 3600_000));

  if (sync && config.syncIntervalMinutes > 0) {
    const run = () => sync.syncAll().catch((err) => logger.error({ err }, 'Synchro planifiée en échec'));
    timers.push(setTimeout(run, 5_000)); // première synchro peu après le démarrage
    timers.push(setInterval(run, config.syncIntervalMinutes * 60_000));
  }

  for (const t of timers) t.unref();
  return () => timers.forEach((t) => clearInterval(t));
}
