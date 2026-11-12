<?php

namespace Tests\Unit\Design;

use PHPUnit\Framework\TestCase;

final class DesignTransmittalReviewSlaMigrationTest extends TestCase
{
    public function test_foreign_key_names_fit_mysql_identifier_limits(): void
    {
        $migration = file_get_contents(dirname(__DIR__, 3).'/database/migrations/2026_11_11_130100_add_design_transmittal_review_sla.php');

        self::assertIsString($migration);
        self::assertStringContainsString("'dpt_sla_config_actor_fk'", $migration);
        self::assertStringContainsString("'dpt_sla_cmd_project_fk'", $migration);
        self::assertLessThanOrEqual(64, strlen('dpt_sla_config_actor_fk'));
        self::assertLessThanOrEqual(64, strlen('dpt_sla_cmd_project_fk'));
    }
}
