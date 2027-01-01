import { MigrationInterface, QueryRunner } from 'typeorm';

export class Venues1799000000000 implements MigrationInterface {
  name = 'Venues1799000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "venues" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT clock_timestamp(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "teamId" uuid NOT NULL, "name" text NOT NULL, "lengthM" double precision NOT NULL, "widthM" double precision NOT NULL, "boxes" jsonb, "snapLines" text array NOT NULL, CONSTRAINT "PK_venues" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_venues_teamId_name" ON "venues" ("teamId", lower("name"))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "venues"`);
  }
}
