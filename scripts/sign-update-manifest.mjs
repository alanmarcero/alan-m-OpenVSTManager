import { createPrivateKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { UPDATE_PUBLIC_KEY_PEM } from '../core/update-signing-key.mjs';

const privateKeyPem = process.env.APP_UPDATE_SIGNING_KEY;
if (!privateKeyPem) throw new Error('APP_UPDATE_SIGNING_KEY is required to publish an update.');

const privateKey = createPrivateKey(privateKeyPem);
if (privateKey.asymmetricKeyType !== 'ed25519') {
  throw new Error('APP_UPDATE_SIGNING_KEY must be an Ed25519 private key.');
}

const manifestPath = process.argv[2];
const manifest = readFileSync(manifestPath);
const signature = sign(null, manifest, privateKey);
if (!verify(null, manifest, UPDATE_PUBLIC_KEY_PEM, signature)) {
  throw new Error('APP_UPDATE_SIGNING_KEY does not match the updater public key.');
}

writeFileSync(`${manifestPath}.sig`, signature);
