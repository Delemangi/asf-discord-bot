import { createLogger, format, transports } from 'winston';

export const logger = createLogger({
  transports: [
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Winston types transports as interfaces, but they extend TransportStream at runtime.
    new transports.Console({
      format: format.combine(
        format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        format.errors({ stack: true }),
        format.colorize({
          colors: {
            debug: 'gray',
            error: 'red',
            http: 'blue',
            info: 'green',
            silly: 'magenta',
            verbose: 'cyan',
            warn: 'yellow',
          },
        }),
        format.printf(
          ({ level, message, timestamp }) =>
            `${timestamp} - ${level}: ${message}`,
        ),
      ),
      handleExceptions: true,
      level: 'info',
    }),
    // eslint-disable-next-line @typescript-eslint/no-unsafe-class-instance-assignment -- Winston types transports as interfaces, but they extend TransportStream at runtime.
    new transports.File({
      filename: 'logs/bot.log',
      format: format.combine(
        format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
        format.errors({ stack: true }),
        format.printf(
          ({ level, message, timestamp }) =>
            `${timestamp} - ${level}: ${message}`,
        ),
      ),
      handleExceptions: true,
      level: 'debug',
      maxFiles: 5,
      maxsize: 5 * 1_024 * 1_024,
      tailable: true,
    }),
  ],
});
