// Options de connexion MySQL communes aux scripts (migrate, seed, backup).
//
// MySQL 8 authentifie par défaut en caching_sha2_password. mysql2 récupère lui-même
// la clé publique RSA du serveur quand la connexion n'est pas chiffrée : aucune
// option supplémentaire n'est nécessaire (`allowPublicKeyRetrieval` appartient au
// paquet `mysql`, pas à mysql2, et déclenchait un avertissement de configuration).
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
    // Base managée : TLS, sans vérification de chaîne (certificats internes).
    ...(dbSslEnabled() ? { ssl: { rejectUnauthorized: false } } : {}),
    ...overrides,
  };
}
