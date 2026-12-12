// Outils en ligne de commande.
//   node src/cli.js migrate
//   node src/cli.js seed
//   node src/cli.js sync [slug]
//   node src/cli.js purge <slug>
//   node src/cli.js hash-password
import readline from 'node:readline';
import argon2 from 'argon2';
import pino from 'pino';
import { loadConfig } from './config.js';
import { openDb } from './db/index.js';
import { migrate } from './db/migrate.js';
import { seed } from './db/seed.js';
import { createServices } from './services/index.js';
import { purgeEventPersonalData } from './services/maintenance.js';

const [command, arg] = process.argv.slice(2);
const print = (m) => console.log(m);

// Saisie masquée (le mot de passe n'apparaît ni à l'écran ni dans l'historique du shell)
function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write('\n');
      resolve(answer);
    });
  });
}

async function hashPassword() {
  const pw = await askHidden('Mot de passe admin : ');
  if (pw.length < 12) throw new Error('12 caractères minimum');
  const again = await askHidden('Confirmation : ');
  if (pw !== again) throw new Error('Les mots de passe ne correspondent pas');
  const hash = await argon2.hash(pw, { type: argon2.argon2id });
  print('\nÀ copier dans le .env (guillemets simples obligatoires à cause des $) :\n');
  print(`ADMIN_PASSWORD_HASH='${hash}'`);
}

async function main() {
  if (command === 'hash-password') return hashPassword();

  const config = loadConfig();
  const db = openDb(config.databasePath);
  const logger = pino({ level: 'warn' });
  try {
    migrate(db, { logger: { info: print } });

    switch (command) {
      case 'migrate':
        print('Base à jour.');
        break;

      case 'seed':
        seed(db, { logger: { info: print } });
        break;

      case 'sync': {
        if (!config.helloasso.enabled) throw new Error('HelloAsso non configuré dans le .env');
        const { sync, repos } = createServices({ config, db, logger });
        if (arg) {
          const event = repos.events.bySlug(arg);
          if (!event) throw new Error(`Événement inconnu : ${arg}`);
          print(JSON.stringify(await sync.syncEvent(event)));
        } else {
          print(JSON.stringify(await sync.syncAll(), null, 2));
        }
        break;
      }

      case 'purge': {
        if (!arg) throw new Error('Usage : npm run purge -- <slug>');
        const { repos } = createServices({ config, db, logger });
        const event = repos.events.bySlug(arg);
        if (!event) throw new Error(`Événement inconnu : ${arg}`);
        const confirm = await new Promise((resolve) => {
          const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
          rl.question(`Anonymiser définitivement les données perso de « ${arg} » ? Retape le slug : `, (a) => {
            rl.close();
            resolve(a.trim());
          });
        });
        if (confirm !== arg) throw new Error('Annulé.');
        print(JSON.stringify(purgeEventPersonalData(db, event.id)));
        break;
      }

      default:
        throw new Error('Commandes : migrate | seed | sync [slug] | purge <slug> | hash-password');
    }
  } finally {
    db.close();
  }
}

main().catch((err) => {
  console.error(`Erreur : ${err.message}`);
  process.exitCode = 1;
});
