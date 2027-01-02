import { MigrationInterface, QueryRunner } from 'typeorm';

export class StepPictures1798900000000 implements MigrationInterface {
  name = 'StepPictures1798900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "step_runs" ADD "pictures" text array NOT NULL DEFAULT '{}'`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "step_runs" DROP COLUMN "pictures"`);
  }
}
