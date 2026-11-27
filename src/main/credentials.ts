import { WindowsNativeHelper } from './winHelper';

export interface CredentialStore {
  getSecret(key: string): Promise<string>;
  setSecret(key: string, value: string): Promise<boolean>;
  deleteSecret(key: string): Promise<boolean>;
}

const TARGET_PREFIX = 'Saywise:';

/**
 * Stores API credentials securely in the Windows Credential Manager
 * via Advapi32.dll (CredWriteW / CredReadW / CredDeleteW) in the Win32 helper.
 * Never writes secrets to plaintext files or logs.
 */
export class WindowsCredentialManager implements CredentialStore {
  private cache = new Map<string, string>();

  constructor(private readonly helper: WindowsNativeHelper) {}

  async getSecret(key: string): Promise<string> {
    if (this.cache.has(key)) {
      return this.cache.get(key) ?? '';
    }
    if (!this.helper.isReady()) {
      return '';
    }
    try {
      const value = await this.helper.readCredential(`${TARGET_PREFIX}${key}`);
      this.cache.set(key, value);
      return value;
    } catch {
      return '';
    }
  }

  async setSecret(key: string, value: string): Promise<boolean> {
    this.cache.set(key, value);
    if (!this.helper.isReady()) {
      return false;
    }
    try {
      if (!value) {
        await this.helper.deleteCredential(`${TARGET_PREFIX}${key}`);
        return true;
      }
      return await this.helper.writeCredential(`${TARGET_PREFIX}${key}`, value);
    } catch {
      return false;
    }
  }

  async deleteSecret(key: string): Promise<boolean> {
    this.cache.delete(key);
    if (!this.helper.isReady()) {
      return false;
    }
    try {
      return await this.helper.deleteCredential(`${TARGET_PREFIX}${key}`);
    } catch {
      return false;
    }
  }
}
