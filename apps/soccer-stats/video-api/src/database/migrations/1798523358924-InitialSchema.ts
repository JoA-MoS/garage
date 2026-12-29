import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1798523358924 implements MigrationInterface {
  name = 'InitialSchema1798523358924';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // For uuid_generate_v4(), which a fresh database lacks
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    await queryRunner.query(
      `CREATE TYPE "public"."video_state" AS ENUM('UPLOADING', 'READY')`,
    );
    await queryRunner.query(
      `CREATE TABLE "videos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "gameId" uuid NOT NULL, "teamId" uuid NOT NULL, "ownerId" uuid NOT NULL, "files" jsonb NOT NULL, "state" "public"."video_state" NOT NULL, CONSTRAINT "PK_e4c86c0cf95aff16e9fb8220f6b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2656b8a017f07cdbfef6893131" ON "videos" ("gameId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "game_settings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "videoId" uuid NOT NULL, "document" jsonb NOT NULL, "schemaVersion" integer NOT NULL, CONSTRAINT "UQ_c544f067dec7d7fc3cb394fdad9" UNIQUE ("videoId"), CONSTRAINT "PK_5f5f014c6f2d5062bbb738d6ffb" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."run_state" AS ENUM('QUEUED', 'RUNNING', 'NEEDS_INPUT', 'DONE', 'FAILED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "runs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "videoId" uuid NOT NULL, "state" "public"."run_state" NOT NULL DEFAULT 'QUEUED', "settings" jsonb NOT NULL, "manifest" jsonb, "force" text array NOT NULL DEFAULT '{}', "workerId" uuid, "startedAt" TIMESTAMP WITH TIME ZONE, "finishedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_46d6a1e257c38ba58f1a3c30836" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_runs_videoId" ON "runs" ("videoId") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_runs_unfinished_videoId" ON "runs" ("videoId") WHERE "state" IN ('QUEUED', 'RUNNING', 'NEEDS_INPUT')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."step_state" AS ENUM('WAITING', 'READY', 'RUNNING', 'NEEDS_INPUT', 'DONE', 'REUSED', 'FAILED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TABLE "step_runs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "runId" uuid NOT NULL, "stepId" text NOT NULL, "position" integer NOT NULL, "state" "public"."step_state" NOT NULL DEFAULT 'WAITING', "lease" uuid, "leaseExpiresAt" TIMESTAMP WITH TIME ZONE, "tries" integer NOT NULL DEFAULT '0', "progressDone" double precision, "progressTotal" double precision, "progressNote" text, "cacheKey" text, "outputs" jsonb, "measurements" jsonb, "warnings" text array NOT NULL DEFAULT '{}', "error" text, "startedAt" TIMESTAMP WITH TIME ZONE, "finishedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "UQ_7e6b2511e1d51310e8198664275" UNIQUE ("runId", "stepId"), CONSTRAINT "PK_5786a3a2b02a77b446ce02c4c09" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "questions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "stepRunId" uuid NOT NULL, "kind" text NOT NULL, "message" text NOT NULL, "pictures" text array NOT NULL DEFAULT '{}', "details" jsonb NOT NULL, "proposed" jsonb, "settingsPath" text NOT NULL, "answer" jsonb, "answeredBy" uuid, "answeredAt" TIMESTAMP WITH TIME ZONE, "appliedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_08a6d4b0f49ff300bf3a0ca60ac" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5bdc3868231222ec511d7395a0" ON "questions" ("stepRunId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "workers" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "name" text NOT NULL, "manifest" jsonb NOT NULL, "resources" jsonb NOT NULL, "lastSeenAt" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "UQ_337fc312d59870cf6c6b9020191" UNIQUE ("name"), CONSTRAINT "PK_e950c9aba3bd84a4f193058d838" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `ALTER TABLE "game_settings" ADD CONSTRAINT "FK_c544f067dec7d7fc3cb394fdad9" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" ADD CONSTRAINT "FK_8ca61aebb0dd92f40b77a78e421" FOREIGN KEY ("videoId") REFERENCES "videos"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "step_runs" ADD CONSTRAINT "FK_9bd5571e9c99032877b0426c037" FOREIGN KEY ("runId") REFERENCES "runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "questions" ADD CONSTRAINT "FK_5bdc3868231222ec511d7395a09" FOREIGN KEY ("stepRunId") REFERENCES "step_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "questions" DROP CONSTRAINT "FK_5bdc3868231222ec511d7395a09"`,
    );
    await queryRunner.query(
      `ALTER TABLE "step_runs" DROP CONSTRAINT "FK_9bd5571e9c99032877b0426c037"`,
    );
    await queryRunner.query(
      `ALTER TABLE "runs" DROP CONSTRAINT "FK_8ca61aebb0dd92f40b77a78e421"`,
    );
    await queryRunner.query(
      `ALTER TABLE "game_settings" DROP CONSTRAINT "FK_c544f067dec7d7fc3cb394fdad9"`,
    );
    await queryRunner.query(`DROP TABLE "workers"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5bdc3868231222ec511d7395a0"`,
    );
    await queryRunner.query(`DROP TABLE "questions"`);
    await queryRunner.query(`DROP TABLE "step_runs"`);
    await queryRunner.query(`DROP TYPE "public"."step_state"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_runs_unfinished_videoId"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_runs_videoId"`);
    await queryRunner.query(`DROP TABLE "runs"`);
    await queryRunner.query(`DROP TYPE "public"."run_state"`);
    await queryRunner.query(`DROP TABLE "game_settings"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2656b8a017f07cdbfef6893131"`,
    );
    await queryRunner.query(`DROP TABLE "videos"`);
    await queryRunner.query(`DROP TYPE "public"."video_state"`);
  }
}
