import logger from './logger.js';

interface RetryOptions {
  retries?: number;
  delay?: number;
  backoffFactor?: number;
  retryOn?: (err: any) => boolean;
}

/**
 * Retry an asynchronous function with exponential backoff.
 */
export async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    retries = 3,
    delay = 1000,
    backoffFactor = 2,
    retryOn = () => true,
  } = options;

  let currentDelay = delay;
  let attempt = 0;

  while (true) {
    try {
      return await fn();
    } catch (err: any) {
      attempt++;
      if (attempt >= retries || !retryOn(err)) {
        throw err;
      }

      logger.warn(
        `Operation failed (attempt ${attempt}/${retries}). Retrying in ${currentDelay}ms... Error: ${err.message || err}`
      );
      await new Promise((resolve) => setTimeout(resolve, currentDelay));
      currentDelay *= backoffFactor;
    }
  }
}
