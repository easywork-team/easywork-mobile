import { SecretStore } from './session';

/**
 * The invitation token from a deep link, kept in secure storage so it
 * survives sign-in, registration and an app restart. Writes are serialized;
 * a failed write never leaves an older token behind.
 */
export class PendingInvitation {
  private token: string | undefined;
  private queue: Promise<void> = Promise.resolve();
  private generation = 0;

  constructor(private readonly store: SecretStore) {}

  current(): string | undefined { return this.token; }

  async restore(): Promise<void> {
    const generation = this.generation;
    await this.queue;
    const token = await this.store.read();
    if (generation === this.generation) this.token = token ?? undefined;
  }

  set(token?: string): Promise<void> {
    const generation = ++this.generation;
    this.token = token;
    const operation = this.queue.then(async () => {
      if (!token) return this.store.clear();
      try {
        await this.store.write(token);
      } catch (error) {
        if (generation === this.generation) this.token = undefined;
        await this.store.clear();
        throw error;
      }
    });
    this.queue = operation.catch(() => {});
    return operation;
  }
}
