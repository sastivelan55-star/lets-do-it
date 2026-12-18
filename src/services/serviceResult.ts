// Standardized Service Result Wrapper for Life OS Async Operations
import { formatSafeErrorMessage } from '../utils/errorUtils';
import { logger } from '../utils/logger';
import { notifyErrorToast } from '../utils/errorToast';

export interface ServiceResult<T> {
  data: T | null;
  error: string | null;
}

export function okResult<T>(data: T): ServiceResult<T> {
  return { data, error: null };
}

export function errResult<T = never>(message: string): ServiceResult<T> {
  return { data: null, error: message };
}

/**
 * Executes an async service operation safely, returning structured `{ data, error }`
 * so callers never leak unhandled promise rejections, logging redacted telemetry,
 * and surfacing a clean user-facing error toast when requested.
 */
export async function executeServiceCall<T>(
  operation: string,
  fn: () => Promise<T>,
  options?: {
    fallbackMessage?: string;
    toastOnError?: boolean;
    rethrow?: false;
  }
): Promise<ServiceResult<T>> {
  try {
    const data = await fn();
    return { data, error: null };
  } catch (err: unknown) {
    const message = formatSafeErrorMessage(err, options?.fallbackMessage || `${operation} failed.`);
    logger.error(operation, err);
    if (options?.toastOnError !== false) {
      notifyErrorToast(message);
    }
    return { data: null, error: message };
  }
}
