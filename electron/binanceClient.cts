import fs from 'fs';
import path from 'path';

export interface BinanceConfig {
  apiKey: string;
  apiSecret: string;
  useTestnet?: boolean;
}

export interface BinanceStatusResponse {
  configured: boolean;
  useTestnet: boolean;
  apiKeyPreview?: string;
}

/**
 * Manages Binance API credentials locally under Electron `userData/binance-config.json`.
 */
export class BinanceClient {
  private readonly configPath: string;

  constructor(userDataDir: string) {
    this.configPath = path.join(userDataDir, 'binance-config.json');
  }

  public getConfig(): BinanceConfig {
    if (fs.existsSync(this.configPath)) {
      try {
        const parsed = JSON.parse(
          fs.readFileSync(this.configPath, 'utf-8')
        ) as Partial<BinanceConfig>;
        return {
          apiKey: parsed.apiKey ?? '',
          apiSecret: parsed.apiSecret ?? '',
          useTestnet: Boolean(parsed.useTestnet),
        };
      } catch {
        // Fallback to empty config on parse error
      }
    }
    return { apiKey: '', apiSecret: '', useTestnet: false };
  }

  public saveConfig(next: BinanceConfig): BinanceStatusResponse {
    const apiKey = next.apiKey.trim();
    const apiSecret = next.apiSecret.trim();
    const useTestnet = Boolean(next.useTestnet);

    fs.mkdirSync(path.dirname(this.configPath), { recursive: true });
    fs.writeFileSync(
      this.configPath,
      JSON.stringify({ apiKey, apiSecret, useTestnet }, null, 2),
      'utf-8'
    );
    return this.getStatus();
  }

  public getStatus(): BinanceStatusResponse {
    const cfg = this.getConfig();
    const configured = Boolean(cfg.apiKey && cfg.apiSecret);
    const preview =
      cfg.apiKey.length >= 8
        ? `${cfg.apiKey.slice(0, 4)}...${cfg.apiKey.slice(-4)}`
        : cfg.apiKey
        ? '****'
        : undefined;

    return {
      configured,
      useTestnet: Boolean(cfg.useTestnet),
      apiKeyPreview: preview,
    };
  }
}
