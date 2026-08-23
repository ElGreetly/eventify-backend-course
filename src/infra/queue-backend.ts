import { Queue, Worker, type Job } from 'bullmq';

export type JobPayload = Record<string, string | number | boolean | null | undefined>;

type QueueHandler<TPayload> = (payload: TPayload) => Promise<void>;

type RedisLike = {
  on(event: string, handler: () => void): void;
};

const RedisFactory = (
  (await import('ioredis')) as unknown as { default: new (connectionString: string) => RedisLike }
).default;

const redisConnection = process.env.REDIS_URL === undefined || process.env.REDIS_URL === '' ? null : new RedisFactory(process.env.REDIS_URL);

const memoryQueues = new Map<string, Array<Record<string, unknown>>>();
const memoryHandlers = new Map<string, QueueHandler<Record<string, unknown>>>();

export class QueueBackend {
  static async enqueue<TPayload extends JobPayload>(queueName: string, payload: TPayload): Promise<void> {
    if (redisConnection === null) {
      const queue = memoryQueues.get(queueName) ?? [];
      queue.push(payload as Record<string, unknown>);
      memoryQueues.set(queueName, queue);

      const handler = memoryHandlers.get(queueName);
      if (handler !== undefined && queue.length > 0) {
        const next = queue.shift();
        if (next !== undefined) {
          await handler(next as Record<string, unknown> as never);
        }
      }
      return;
    }

    const queue = new Queue(queueName, { connection: redisConnection as never });
    await queue.add(queueName, payload as Record<string, unknown>);
  }

  static async process<TPayload extends JobPayload>(queueName: string, handler: QueueHandler<TPayload>): Promise<void> {
    if (redisConnection === null) {
      memoryHandlers.set(queueName, handler as QueueHandler<Record<string, unknown>>);
      return;
    }

    const worker = new Worker<TPayload>(queueName, async (job: Job<TPayload>) => {
      await handler(job.data);
    }, { connection: redisConnection as never });

    await worker.waitUntilReady();
  }
}

export const queueBackend = {
  enqueue: QueueBackend.enqueue,
  process: QueueBackend.process,
};
