// packages/config/src/vault.service.ts
export class VaultService {
  private baseUrl: string;
  private token: string;

  constructor() {
    this.baseUrl = process.env.VAULT_ADDR || 'http://localhost:8200';
    this.token = process.env.VAULT_TOKEN || 'dev-root-token';
  }

  async getSecret(path: string): Promise<Record<string, string>> {
    const url = `${this.baseUrl}/v1/kv/data/${path}`;

    const res = await fetch(url, {
      headers: {
        'X-Vault-Token': this.token,
        'Content-Type': 'application/json',
      },
    });

    if (!res.ok) {
      throw new Error(`Vault error: ${res.status} for path ${path}`);
    }

    const json = (await res.json()) as any;
    return json.data.data;
  }

  async getDbSecrets() {
    return this.getSecret('dechaosbox/prod/db');
  }

  async getJwtSecrets() {
    return this.getSecret('dechaosbox/prod/jwt');
  }

  async getRedisSecrets() {
    return this.getSecret('dechaosbox/prod/redis');
  }

  async getNatsSecrets() {
    return this.getSecret('dechaosbox/prod/nats');
  }
}
