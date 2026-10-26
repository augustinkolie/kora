// Nouvelle paire de clés Ed25519 pour signer les jetons de licence.
// La clé privée va dans backend/api/.env (LICENSE_PRIVATE_KEY), jamais dans le dépôt ;
// la clé publique est embarquée dans l'application (shared/src/brand.ts).
import { generateLicenseKeyPair } from '@app/shared';

const { publicKey, privateKey } = await generateLicenseKeyPair();
process.stdout.write(`Clé publique (application) :\n${publicKey}\n\n`);
process.stdout.write(`Clé privée (serveur, LICENSE_PRIVATE_KEY) :\n${privateKey}\n`);
