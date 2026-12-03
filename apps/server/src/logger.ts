import pino, { type Logger } from 'pino';
import type { Config } from './config';

export function createLogger(
  config: Pick<Config, 'logLevel'>,
  ring?: NodeJS.WritableStream,
): Logger {
  const pretty = process.env.NODE_ENV !== 'production' && process.stdout.isTTY;
  if (ring)
    return pino(
      { level: config.logLevel },
      pino.multistream([{ stream: process.stdout }, { stream: ring }]),
    );
  return pino({
    level: config.logLevel,
    ...(pretty ? { transport: { target: 'pino-pretty', options: { colorize: true } } } : {}),
  });
}
