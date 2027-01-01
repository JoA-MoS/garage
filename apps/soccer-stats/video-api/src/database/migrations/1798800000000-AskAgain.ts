import { MigrationInterface, QueryRunner } from 'typeorm';

export class AskAgain1798800000000 implements MigrationInterface {
  name = 'AskAgain1798800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "runs" ADD "replaced" jsonb`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "runs" DROP COLUMN "replaced"`);
  }
}
