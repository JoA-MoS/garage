/**
 * Environment configuration module
 * Consolidates all environment variable reading in one place.
 *
 * Local development: Nx loads `.env` files automatically (see project.json).
 * Production: Variables are injected via AWS Secrets Manager / ECS task definition.
 */

/**
 * Get environment variable value
 * This function is used instead of direct constants to allow for better testing.
 * Uses explicit undefined check to differentiate between unset and empty string values.
 */
function getEnv(key: string, defaultValue?: string): string | undefined {
  const value = process.env[key];
  return value !== undefined ? value : defaultValue;
}

/**
 * Get required environment variable - throws if missing in production.
 * In development, falls back to the default value from .env files loaded by Nx.
 */
function getRequiredEnv(key: string): string {
  const value = process.env[key];
  if (value === undefined) {
    const nodeEnv = process.env['NODE_ENV'];
    if (nodeEnv === 'production') {
      throw new Error(
        `Missing required environment variable: ${key}. ` +
          `Ensure AWS Secrets Manager is properly configured.`,
      );
    }
    // In development, this will be caught at runtime when the value is used
    // Nx should have loaded defaults from .env files
    console.warn(
      `[Environment] Missing ${key} - ensure environment variables are loaded`,
    );
    return '';
  }
  return value;
}

/**
 * Parse port number from environment variable with fallback
 */
function parsePort(value: string, fallback: number): number {
  const parsed = parseInt(value, 10);
  return isNaN(parsed) ? fallback : parsed;
}

/**
 * Node environment (development, production, test)
 */
export const getNodeEnv = (): string => getEnv('NODE_ENV', 'development')!;

/**
 * Check if running in production
 */
export const isProduction = (): boolean => getNodeEnv() === 'production';

/**
 * Server configuration
 */
export const getPort = (): number => parsePort(getEnv('PORT') ?? '', 3333);

/**
 * API base path prefix (used by both REST controllers and GraphQL)
 * Can be overridden via API_PREFIX environment variable
 */
export const API_PREFIX = getEnv('API_PREFIX', 'api')!;

/**
 * Frontend URLs for CORS configuration (optional)
 * Comma-separated list of allowed origins
 * If not set, CORS allows all origins (safe when behind CloudFront/proxy)
 */
export const getFrontendUrl = (): string | undefined => getEnv('FRONTEND_URL');

/**
 * Database configuration
 * Required variables - must be set via .env (local) or Secrets Manager (prod)
 */
export const getDbHost = (): string => getRequiredEnv('DB_HOST');
export const getDbPort = (): number =>
  parsePort(getRequiredEnv('DB_PORT'), 5432);
export const getDbUsername = (): string => getRequiredEnv('DB_USERNAME');
export const getDbPassword = (): string => getRequiredEnv('DB_PASSWORD');
export const getDbName = (): string => getRequiredEnv('DB_NAME');
/**
 * PostgreSQL connection URL (set by App Runner via Secrets Manager).
 * When set, TypeORM uses this instead of individual DB_* variables.
 * Local development continues to use DB_HOST, DB_PORT, etc. from .env
 */
export const getDatabaseUrl = (): string | undefined => getEnv('DATABASE_URL');
/**
 * Database synchronize setting.
 * IMPORTANT: Should be false when using TypeORM migrations.
 * Only set to true for rapid prototyping without migrations.
 */
export const getDbSynchronize = (): boolean =>
  getEnv('DB_SYNCHRONIZE') === 'true';
export const getDbLogging = (): boolean =>
  getEnv('DB_LOGGING') === 'true' || !isProduction();
/**
 * Database connection pool configuration.
 * Defaults are conservative for development, override in production.
 */
export function getDbPoolMax(): number {
  const envValue = getEnv('DB_POOL_MAX', '10')!;
  const value = parseInt(envValue, 10);
  if (isNaN(value)) {
    console.warn(
      `[Environment] DB_POOL_MAX has invalid value "${envValue}". ` +
        `Expected an integer. Defaulting to 10.`,
    );
    return 10;
  }
  return value;
}

/**
 * Defaults to 0: idle pooled connections must be allowed to close, because
 * Aurora Serverless v2 can only auto-pause with zero open connections.
 */
export function getDbPoolMin(): number {
  const envValue = getEnv('DB_POOL_MIN', '0')!;
  const value = parseInt(envValue, 10);
  if (isNaN(value)) {
    console.warn(
      `[Environment] DB_POOL_MIN has invalid value "${envValue}". ` +
        `Expected an integer. Defaulting to 0.`,
    );
    return 0;
  }
  return value;
}

export function getDbPoolIdleTimeout(): number {
  const envValue = getEnv('DB_POOL_IDLE_TIMEOUT', '30000')!;
  const value = parseInt(envValue, 10);
  if (isNaN(value)) {
    console.warn(
      `[Environment] DB_POOL_IDLE_TIMEOUT has invalid value "${envValue}". ` +
        `Expected an integer in milliseconds. Defaulting to 30000.`,
    );
    return 30000;
  }
  return value;
}

export function getDbPoolConnectionTimeout(): number {
  const envValue = getEnv('DB_POOL_CONNECTION_TIMEOUT', '5000')!;
  const value = parseInt(envValue, 10);
  if (isNaN(value)) {
    console.warn(
      `[Environment] DB_POOL_CONNECTION_TIMEOUT has invalid value "${envValue}". ` +
        `Expected an integer in milliseconds. Defaulting to 5000.`,
    );
    return 5000;
  }
  return value;
}

/**
 * Validates pool configuration and warns if min > max.
 * Returns validated { min, max } with min clamped to max if needed.
 */
export function getValidatedPoolConfig(): { min: number; max: number } {
  const max = getDbPoolMax();
  let min = getDbPoolMin();

  if (min > max) {
    console.warn(
      `[Environment] DB_POOL_MIN (${min}) is greater than DB_POOL_MAX (${max}). ` +
        `Setting DB_POOL_MIN to ${max} to match DB_POOL_MAX.`,
    );
    min = max;
  }

  return { min, max };
}

/**
 * Database SSL setting.
 * Enables SSL for PostgreSQL connections (recommended for RDS).
 * Defaults to true in production, false in development (local Docker).
 * Set DB_SSL=true when connecting to RDS from local machine.
 *
 * Accepts common boolean formats: true/false, 1/0, yes/no (case-insensitive).
 * Note: Uses { rejectUnauthorized: false } in typeorm.config.ts to avoid
 * certificate verification issues with RDS.
 */
export const getDbSsl = (): boolean => {
  const sslEnv = getEnv('DB_SSL');
  if (sslEnv !== undefined) {
    const normalized = sslEnv.toLowerCase().trim();

    // Explicit true values
    if (normalized === 'true' || normalized === '1' || normalized === 'yes') {
      return true;
    }

    // Explicit false values
    if (
      normalized === 'false' ||
      normalized === '0' ||
      normalized === 'no' ||
      normalized === ''
    ) {
      return false;
    }

    // Unexpected value - warn and use environment-based default
    console.warn(
      `[Environment] DB_SSL has unexpected value "${sslEnv}". ` +
        `Expected "true" or "false". Defaulting to ${isProduction() ? 'true' : 'false'} based on environment.`,
    );
    return isProduction();
  }
  return isProduction();
};

/**
 * GraphQL configuration
 */
export const getGraphqlIntrospection = (): boolean =>
  getEnv('GRAPHQL_INTROSPECTION') === 'true' || !isProduction();

/**
 * Whether to answer `_service` and `_entities`, which only a gateway needs.
 * Defaults to false in production, until a gateway is deployed there. Read
 * "Federation Subgraph" in CLAUDE.md before you turn it on.
 */
export const getFederationEnabled = (): boolean => {
  const override = getEnv('FEDERATION_ENABLED');
  if (override !== undefined) {
    return override === 'true';
  }
  return !isProduction();
};

/**
 * Clerk authentication configuration
 */
export const getClerkSecretKey = (): string | undefined =>
  getEnv('CLERK_SECRET_KEY');
export const getClerkPublishableKey = (): string | undefined =>
  getEnv('CLERK_PUBLISHABLE_KEY');

/**
 * Lets tests stand in their own sign-in service. Whoever runs that service can
 * sign in as anyone, so production refuses to start with it set.
 */
export function getClerkApiUrl(): string | undefined {
  const apiUrl = getEnv('CLERK_API_URL');
  if (apiUrl && isProduction()) {
    throw new Error('CLERK_API_URL is for tests; unset it in production');
  }
  return apiUrl || undefined;
}

// ============================================================
// Observability Configuration
// ============================================================

/**
 * Observability log levels:
 * - 'none': No observability logging (safe for production rollout)
 * - 'basic': Log warnings only (slow queries, large batches, high memory)
 * - 'verbose': Log all metrics including normal request/query metrics
 */
export type ObservabilityLogLevel = 'none' | 'basic' | 'verbose';

/**
 * Get the observability log level.
 * Defaults to 'none' for safe production rollout.
 */
export const getObservabilityLogLevel = (): ObservabilityLogLevel => {
  const level = getEnv('OBSERVABILITY_LOG_LEVEL', 'none');
  if (level === 'basic' || level === 'verbose') {
    return level;
  }
  return 'none';
};

/**
 * Override for DataLoader-specific logging.
 * When OBSERVABILITY_LOG_LEVEL is 'basic' or 'verbose', this allows
 * disabling DataLoader logging independently.
 * Defaults to true when observability is enabled.
 */
export const getDataLoaderLogging = (): boolean => {
  const override = getEnv('DATALOADER_LOGGING');
  if (override !== undefined) {
    return override === 'true';
  }
  // Default to enabled when observability is on
  return getObservabilityLogLevel() !== 'none';
};

/**
 * Override for query complexity logging.
 * Defaults to true when observability is enabled.
 */
export const getQueryComplexityLogging = (): boolean => {
  const override = getEnv('QUERY_COMPLEXITY_LOGGING');
  if (override !== undefined) {
    return override === 'true';
  }
  return getObservabilityLogLevel() !== 'none';
};

/**
 * Override for memory logging.
 * Defaults to true when observability is enabled.
 */
export const getMemoryLogging = (): boolean => {
  const override = getEnv('MEMORY_LOGGING');
  if (override !== undefined) {
    return override === 'true';
  }
  return getObservabilityLogLevel() !== 'none';
};

/**
 * Threshold for slow query warnings (in milliseconds).
 * Queries exceeding this duration will be logged as warnings.
 * Default: 1000ms (1 second)
 */
export const getSlowQueryThresholdMs = (): number => {
  const value = getEnv('SLOW_QUERY_THRESHOLD_MS');
  if (value) {
    const parsed = parseInt(value, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 1000;
};

/**
 * Threshold for query complexity warnings.
 * Queries exceeding this complexity score will be logged as warnings.
 *
 * Uses graphql-query-complexity with simpleEstimator (1 per field by default).
 * Fields can define custom complexity via TypeGraphQL @Complexity decorator.
 *
 * Typical queries: 30-80 complexity
 * Complex queries (full game with events): 100-150 complexity
 *
 * Default: 150
 */
export const getQueryComplexityLimit = (): number => {
  const value = getEnv('QUERY_COMPLEXITY_LIMIT');
  if (value) {
    const parsed = parseInt(value, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 150;
};

/**
 * Threshold for DataLoader batch size warnings.
 * Batches exceeding this size will be logged as warnings.
 * Default: 100
 */
export const getDataLoaderBatchSizeWarningThreshold = (): number => {
  const value = getEnv('DATALOADER_BATCH_SIZE_WARNING');
  if (value) {
    const parsed = parseInt(value, 10);
    if (!isNaN(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 100;
};

/**
 * Whether to use JSON format for logs.
 * JSON logs are easier to parse in CloudWatch and other log aggregation tools.
 * Defaults to true in production, false in development (for readability).
 * Set LOG_FORMAT=json to enable, LOG_FORMAT=text to disable.
 */
export const useJsonLogging = (): boolean => {
  const format = getEnv('LOG_FORMAT');
  if (format !== undefined) {
    return format.toLowerCase() === 'json';
  }
  return isProduction();
};
