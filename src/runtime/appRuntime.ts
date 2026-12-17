import { secureStore } from '../auth/secureStore';
import { AppRuntime, createRuntime } from './runtime';

// EASYWORK_API_URL is injected at bundle time (babel.config.js, from the
// environment or `.env`); it must never contain secrets. Any server that
// implements the EasyWork OpenAPI contract (api/openapi.json) works: the
// hosted AWS Lambda API, a self-hosted container, or your own implementation.
// It is the URL in front of `/api/v1`, with or without a path prefix.
// Development builds default to the backend's dev port; on an Android device
// run `adb reverse tcp:3000 tcp:3000`. Release builds require https.
const configuredUrl = __EASYWORK_API_URL__;
const candidate = configuredUrl || (__DEV__ ? 'http://127.0.0.1:3000' : '');
export const apiBaseUrl = __DEV__ || /^https:\/\/[^/?#@\s]+(\/[^?#@\s]*)?$/i.test(candidate) ? candidate : '';
/**
 * A serverless backend whose database scales to zero needs about 15 s to wake
 * on the first request after a quiet period; API Gateway itself gives up at
 * 30 s. Wait that long before reporting a timeout.
 */
const API_TIMEOUT_MS = 30000;

/** The process-wide runtime, or `null` when this build has no API configured. */
export const appRuntime: AppRuntime | null = apiBaseUrl
  ? createRuntime(apiBaseUrl, { refresh: secureStore('refresh', apiBaseUrl), invitation: secureStore('invitation', apiBaseUrl) }, { timeoutMs: API_TIMEOUT_MS })
  : null;
