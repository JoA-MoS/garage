import { MigrationInterface, QueryRunner } from 'typeorm';

export class SettingsVersion1798550000000 implements MigrationInterface {
  name = 'SettingsVersion1798550000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "game_settings" ADD "version" integer NOT NULL DEFAULT '1'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "game_settings" DROP COLUMN "version"`,
    );
  }
}
