import { PostgreSqlContainer } from '@testcontainers/postgresql';

export const startPostgres = () =>
  new PostgreSqlContainer('postgres:16-alpine').start();
