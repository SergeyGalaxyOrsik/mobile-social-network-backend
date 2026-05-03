import * as fs from 'node:fs';
import * as path from 'node:path';
import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as admin from 'firebase-admin';
import { PushTokenRepository } from './push-token.repository';

const FCM_BATCH_SIZE = 500;

const INVALID_TOKEN_CODES = new Set([
  'messaging/invalid-registration-token',
  'messaging/registration-token-not-registered',
  'messaging/invalid-argument',
]);

@Injectable()
export class FcmClientService implements OnModuleInit {
  private readonly logger = new Logger(FcmClientService.name);
  private messaging: admin.messaging.Messaging | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly pushTokens: PushTokenRepository,
  ) {}

  /**
   * `FIREBASE_SERVICE_ACCOUNT_JSON` may be a path to a JSON file, or inline JSON (string starting with `{`).
   */
  private static parseFirebaseServiceAccount(
    raw: string,
  ): admin.ServiceAccount {
    const trimmed = raw.trim();
    if (trimmed.startsWith('{')) {
      return JSON.parse(trimmed) as admin.ServiceAccount;
    }
    const filePath = path.isAbsolute(trimmed)
      ? trimmed
      : path.resolve(process.cwd(), trimmed);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Service account file not found: ${filePath}`);
    }
    const fileContent = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(fileContent) as admin.ServiceAccount;
  }

  public onModuleInit(): void {
    const disabled =
      this.config.get<string>('PUSH_NOTIFICATIONS_ENABLED', 'true') === 'false';
    if (disabled) {
      this.logger.log(
        'Push notifications disabled (PUSH_NOTIFICATIONS_ENABLED=false)',
      );
      return;
    }
    const json = this.config.get<string>('FIREBASE_SERVICE_ACCOUNT_JSON');
    if (json !== undefined && json.trim() !== '') {
      try {
        const parsed = FcmClientService.parseFirebaseServiceAccount(json);
        if (admin.apps.length === 0) {
          admin.initializeApp({ credential: admin.credential.cert(parsed) });
        }
        this.messaging = admin.messaging();
        const source = json.trim().startsWith('{')
          ? 'inline JSON'
          : 'JSON file';
        this.logger.log(
          `Firebase Admin initialized from FIREBASE_SERVICE_ACCOUNT_JSON (${source})`,
        );
      } catch (err) {
        this.logger.warn(
          'Firebase Admin: could not load FIREBASE_SERVICE_ACCOUNT_JSON (path or inline); push disabled',
          err,
        );
      }
      return;
    }
    try {
      if (admin.apps.length === 0) {
        admin.initializeApp();
      }
      this.messaging = admin.messaging();
      this.logger.log(
        'Firebase Admin initialized with application default credentials',
      );
    } catch (err) {
      this.logger.warn(
        'Firebase Admin not initialized; push sends will be skipped',
        err,
      );
    }
  }

  public isReady(): boolean {
    return this.messaging !== null;
  }

  public async sendToTokens(params: {
    readonly tokens: readonly string[];
    readonly title: string;
    readonly body: string;
    readonly data: Readonly<Record<string, string>>;
  }): Promise<void> {
    if (!this.messaging || params.tokens.length === 0) {
      return;
    }
    const unique = [...new Set(params.tokens)];
    const invalid: string[] = [];
    for (let i = 0; i < unique.length; i += FCM_BATCH_SIZE) {
      const chunk = unique.slice(i, i + FCM_BATCH_SIZE);
      const response = await this.messaging.sendEachForMulticast({
        tokens: [...chunk],
        notification: { title: params.title, body: params.body },
        data: { ...params.data },
        android: { priority: 'high' },
        apns: {
          payload: {
            aps: {
              sound: 'default',
            },
          },
        },
      });
      chunk.forEach((token, index) => {
        const r = response.responses[index];
        if (!r?.success && r?.error) {
          const code =
            typeof r.error === 'object' && r.error !== null && 'code' in r.error
              ? String((r.error as { code: string }).code)
              : '';
          if (INVALID_TOKEN_CODES.has(code)) {
            invalid.push(token);
          } else {
            this.logger.warn(
              `FCM send error for token: ${code} ${r.error.message}`,
            );
          }
        }
      });
    }
    if (invalid.length > 0) {
      await this.pushTokens.deleteTokens(invalid);
    }
  }
}
