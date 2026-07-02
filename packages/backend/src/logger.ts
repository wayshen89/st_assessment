import { pino } from 'pino';
import { config } from './config.js';

const defaultLevel = config.NODE_ENV === 'test' ? 'silent' : 'info';

export const logger = pino({
  level: config.LOG_LEVEL ?? defaultLevel,
});
