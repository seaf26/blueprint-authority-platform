<?php

namespace Tests\Unit\Penalties;

use PHPUnit\Framework\TestCase;

final class PendingEventIdentityMigrationTest extends TestCase
{
    public function test_migration_does_not_import_the_global_runtime_exception(): void
    {
        $migration = file_get_contents(dirname(__DIR__, 3).'/database/migrations/2026_11_12_160000_include_ncr_version_in_pending_event_identity.php');

        self::assertIsString($migration);
        self::assertStringNotContainsString('use RuntimeException;', $migration);
        self::assertStringContainsString('throw new RuntimeException(', $migration);
    }
}
