import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';   // top-level import
import * as fs from 'fs';           // top-level import
import * as https from 'https';

export interface LlmCallResult {
  text: string;
  provider: string;
  model: string;
  latencyMs: number;
  promptTokens?: number;
  completionTokens?: number;
}

/**
 * Provider-agnostic LLM client for the dechaosbox RCA engine.
 * Region-aware (Russia-reachable) provider chain:
 *   Cloudflare Workers AI (Llama-3.3-70B)  → primary
 *   GigaChat (Sber)                        → secondary
 *   OpenRouter (gpt-oss-120b:free)         → fallback
 *   Ollama (local qwen2.5:3b)              → final fallback
 * RECORD_MODE/REPLAY_MODE preserved for reproducibility (issue #4).
 */
@Injectable()
export class LlmClient {
  private readonly logger = new Logger(LlmClient.name);

  // ── Cloudflare Workers AI (primary) ──
  private readonly cfAccount = process.env.CF_ACCOUNT_ID ?? '';
  private readonly cfToken = process.env.CF_API_TOKEN ?? '';
  private readonly cfModel = process.env.CF_MODEL ?? '@cf/meta/llama-3.3-70b-instruct-fp8-fast';

  // ── GigaChat (secondary) ──
  private readonly gigaAuth = process.env.GIGACHAT_AUTH_KEY ?? '';
  private readonly gigaScope = process.env.GIGACHAT_SCOPE ?? 'GIGACHAT_API_PERS';
  private readonly gigaModel = process.env.GIGACHAT_MODEL ?? 'GigaChat';
  private gigaToken = '';            // cached OAuth token
  private gigaTokenExp = 0;          // epoch ms expiry

  // ── OpenRouter (fallback) ──
  private readonly orKey = process.env.OPENROUTER_API_KEY ?? '';
  private readonly orModel = process.env.OPENROUTER_MODEL ?? 'openai/gpt-oss-120b:free';

  // ── Mistral (free Experiment plan) ──
  private readonly mistralKey = process.env.MISTRAL_API_KEY ?? '';
  private readonly mistralModel = process.env.MISTRAL_MODEL ?? 'mistral-small-latest';

  // ── Ollama (local final fallback) ──
  private readonly ollamaUrl = process.env.OLLAMA_URL ?? '';
  private readonly ollamaModel = process.env.OLLAMA_MODEL ?? 'qwen2.5:3b';

  // ── primary provider selector (default cloudflare) ──
  private readonly primary = (process.env.LLM_PROVIDER ?? 'cloudflare').toLowerCase();

  // ── record/replay for reproducibility ──
  private readonly recordMode = process.env.RECORD_MODE === 'true';
  private readonly replayMode = process.env.REPLAY_MODE === 'true';
  private readonly logPath = process.env.LLM_LOG_PATH ?? '/data/llm_samples.jsonl';

  private cacheKey(system: string, user: string, temperature: number): string {
    return crypto.createHash('sha256')
      .update(`${temperature}::${system}::${user}`).digest('hex');
  }

  /** Single chat completion. Tries primary, then the others in order. */
  async complete(system: string, user: string, temperature: number, maxTokens = 1200): Promise<LlmCallResult> {
    const key = this.cacheKey(system, user, temperature);

    if (this.replayMode) {
      const logged = this.readFromLog(key);
      if (logged) { this.logger.debug(`Replay hit ${key.slice(0, 8)}`); return logged; }
      this.logger.warn(`Replay miss ${key.slice(0, 8)} — live call`);
    }

    // Build an ordered provider chain: primary first, then the rest as failover.
    const order = this.providerOrder();
    let lastErr: Error | null = null;
    let result: LlmCallResult | null = null;
    for (const p of order) {
      try {
        result = await this.callProvider(p, system, user, temperature, maxTokens);
        break;
      } catch (e) {
        lastErr = e as Error;
        this.logger.warn(`Provider ${p} failed: ${(e as Error).message}; trying next`);
      }
    }
    if (!result) throw new Error(`All LLM providers failed. Last: ${lastErr?.message}`);

    if (this.recordMode) this.writeToLog(key, result);
    return result;
  }

  private providerOrder(): string[] {
    const all = ['cloudflare', 'gigachat', 'openrouter', 'ollama', 'mistral'];
    const avail = all.filter(p => this.isConfigured(p));
    // put the chosen primary first
    return [this.primary, ...avail.filter(p => p !== this.primary)]
      .filter((p, i, a) => this.isConfigured(p) && a.indexOf(p) === i);
  }

  private isConfigured(p: string): boolean {
    switch (p) {
      case 'cloudflare': return !!(this.cfAccount && this.cfToken);
      case 'gigachat':   return !!this.gigaAuth;
      case 'openrouter': return !!this.orKey;
      case 'mistral':    return !!this.mistralKey;
      case 'ollama':     return !!this.ollamaUrl;
      default: return false;
    }
  }

  private callProvider(p: string, system: string, user: string, temperature: number, maxTokens: number): Promise<LlmCallResult> {
    switch (p) {
      case 'cloudflare': return this.cloudflare(system, user, temperature, maxTokens);
      case 'gigachat':   return this.gigachat(system, user, temperature, maxTokens);
      case 'openrouter': return this.openrouter(system, user, temperature, maxTokens);
      case 'mistral':    return this.mistral(system, user, temperature, maxTokens);
      case 'ollama':     return this.ollama(system, user, temperature, maxTokens);
      default: throw new Error(`Unknown provider ${p}`);
    }
  }

  // ── Cloudflare Workers AI ──
  private async cloudflare(system: string, user: string, temperature: number, maxTokens: number): Promise<LlmCallResult> {
    const start = Date.now();
    const url = `https://api.cloudflare.com/client/v4/accounts/${this.cfAccount}/ai/run/${this.cfModel}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.cfToken}` },
      body: JSON.stringify({
        temperature, max_tokens: maxTokens,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!res.ok) throw new Error(`Cloudflare HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json: any = await res.json();
    // Cloudflare returns OpenAI-compatible shape for this model:
    //   result.choices[0].message.content  (string)
    // older/other models use result.response (string). Handle both.
    let text =
      json?.result?.choices?.[0]?.message?.content ??
      json?.result?.response ??
      '';
    if (typeof text !== 'string') text = JSON.stringify(text);  // safety: never non-string
    if (!text) throw new Error('Cloudflare returned empty response');
    const usage = json?.result?.usage ?? {};
    return {
      text, provider: 'cloudflare', model: this.cfModel, latencyMs: Date.now() - start,
      promptTokens: usage.prompt_tokens, completionTokens: usage.completion_tokens,
    };
  }

  // ── GigaChat (two-step OAuth, English forced, CERT_NONE for Russian Min-Digital cert) ──
  private async gigaEnsureToken(): Promise<string> {
    if (this.gigaToken && Date.now() < this.gigaTokenExp - 60_000) return this.gigaToken;
    const agent = new https.Agent({ rejectUnauthorized: false }); // Russian root cert
    const body = `scope=${this.gigaScope}`;
    const res = await fetch('https://ngw.devices.sberbank.ru:9443/api/v2/oauth', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
        RqUID: crypto.randomUUID(),
        Authorization: `Basic ${this.gigaAuth}`,
      },
      body,
      // @ts-ignore — Node fetch accepts a dispatcher/agent via this cast in undici
      agent,
    } as any);
    if (!res.ok) throw new Error(`GigaChat OAuth HTTP ${res.status}`);
    const json: any = await res.json();
    this.gigaToken = json.access_token;
    this.gigaTokenExp = json.expires_at ? Number(json.expires_at) : Date.now() + 25 * 60_000;
    return this.gigaToken;
  }

  private async gigachat(system: string, user: string, temperature: number, maxTokens: number): Promise<LlmCallResult> {
    const start = Date.now();
    const token = await this.gigaEnsureToken();
    const agent = new https.Agent({ rejectUnauthorized: false });
    const res = await fetch('https://gigachat.devices.sberbank.ru/api/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        model: this.gigaModel,
        temperature: Math.max(0.01, temperature),
        max_tokens: maxTokens,
        messages: [
          { role: 'system', content: 'ALWAYS respond in English only. Output strictly valid JSON, no markdown, no Russian. ' + system },
          { role: 'user', content: user },
        ],
      }),
      // @ts-ignore
      agent,
    } as any);
    if (!res.ok) throw new Error(`GigaChat HTTP ${res.status}`);
    const json: any = await res.json();
    return {
      text: json.choices?.[0]?.message?.content ?? '',
      provider: 'gigachat', model: this.gigaModel, latencyMs: Date.now() - start,
      promptTokens: json.usage?.prompt_tokens, completionTokens: json.usage?.completion_tokens,
    };
  }

  // ── OpenRouter ──
  private async openrouter(system: string, user: string, temperature: number, maxTokens: number): Promise<LlmCallResult> {
    const start = Date.now();
    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.orKey}` },
      body: JSON.stringify({
        model: this.orModel, temperature, max_tokens: maxTokens,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json: any = await res.json();
    return {
      text: json.choices?.[0]?.message?.content ?? '',
      provider: 'openrouter', model: this.orModel, latencyMs: Date.now() - start,
      promptTokens: json.usage?.prompt_tokens, completionTokens: json.usage?.completion_tokens,
    };
  }

  private async mistral(system: string, user: string, temperature: number, maxTokens: number): Promise<LlmCallResult> {
    const start = Date.now();
    const res = await fetch('https://api.mistral.ai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.mistralKey}` },
      body: JSON.stringify({
        model: this.mistralModel, temperature, max_tokens: maxTokens,
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!res.ok) throw new Error(`Mistral HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
    const json: any = await res.json();
    let text = json.choices?.[0]?.message?.content ?? '';
    // strip ```json ... ``` fences so grounding can parse numericClaims
    text = text.replace(/^\s*```(?:json)?\s*/i, '').replace(/\s*```\s*$/i, '').trim();
    return {
      text, provider: 'mistral', model: this.mistralModel, latencyMs: Date.now() - start,
      promptTokens: json.usage?.prompt_tokens, completionTokens: json.usage?.completion_tokens,
    };
  }

  // ── Ollama (local) ──
  private async ollama(system: string, user: string, temperature: number, maxTokens: number): Promise<LlmCallResult> {
    const start = Date.now();
    const res = await fetch(`${this.ollamaUrl}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.ollamaModel, stream: false, format: 'json',
        options: { temperature, num_predict: maxTokens },
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const json: any = await res.json();
    return { text: json.message?.content ?? '', provider: 'ollama', model: this.ollamaModel, latencyMs: Date.now() - start };
  }

  private writeToLog(key: string, r: LlmCallResult): void {
    try { fs.appendFileSync(this.logPath, JSON.stringify({ key, result: r }) + '\n'); }
    catch (e) { this.logger.warn(`LLM log write failed: ${(e as Error).message}`); }
  }

  private readFromLog(key: string): LlmCallResult | null {
    try {
      if (!fs.existsSync(this.logPath)) return null;
      const lines = fs.readFileSync(this.logPath, 'utf-8').split('\n').filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        const obj = JSON.parse(lines[i]);
        if (obj.key === key) return obj.result as LlmCallResult;
      }
      return null;
    } catch (e) { this.logger.warn(`LLM log read failed: ${(e as Error).message}`); return null; }
  }
}
