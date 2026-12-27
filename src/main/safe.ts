import { safeStorage } from 'electron';
import type { Safe } from './jira';

/** Encrypted by the system: DPAPI on Windows, the Keychain on a Mac, the desktop's keyring on Linux. Without a keyring Linux has only a fixed key, which protects nothing. */
const real = () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text');
export const safe: Safe = {
  lock: (text) => (real() ? safeStorage.encryptString(text).toString('base64') : null),
  open: (locked) => (real() ? safeStorage.decryptString(Buffer.from(locked, 'base64')) : null),
};
