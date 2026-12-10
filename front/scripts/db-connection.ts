// Options de connexion MySQL communes aux scripts (migrate, seed, backup).
//
// MySQL 8 authentifie par défaut en caching_sha2_password : sur une connexion
// sans TLS, le client doit récupérer la clé publique RSA du serveur, sinon la
// connexion échoue avec :
//   « Server requested authentication using caching_sha2_password, which needs
//     the server's RSA public key […] »
// C'est exactement ce qui faisait échouer `npm run migrate` au démarrage Render.
import type { ConnectionOptions } from 'mysql2';

/** TLS activé si DB_SSL=true (recommandé pour une base managée). */
export function dbSslEnabled(): boolean {
  return process.env.DB_SSL === 'true';
}

export function dbConnectionOptions(overrides: ConnectionOptions = {}): ConnectionOptions {
  return {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD ?? '',
    ...(dbSslEnabled()
      ? // Base managée : TLS, sans vérification de chaîne (certificats internes).
        { ssl: { rejectUnauthorized: false } }
      : // Pas de TLS : autoriser la récupération de la clé publique RSA (MySQL 8).
        { allowPublicKeyRetrieval: true }),
    ...overrides,
  };
}
