<?php

namespace Tests\Unit\Foundation;

use Illuminate\Foundation\Testing\RefreshDatabaseState;
use PHPUnit\Framework\TestCase;
use Tests\Support\RefreshDatabaseMigrationCache;

final class RefreshDatabaseMigrationCacheTest extends TestCase
{
    private bool $previousMigratedState;

    protected function setUp(): void
    {
        parent::setUp();
        $this->previousMigratedState = RefreshDatabaseState::$migrated;
    }

    protected function tearDown(): void
    {
        RefreshDatabaseState::$migrated = $this->previousMigratedState;
        parent::tearDown();
    }

    public function test_it_reconciles_the_migration_cache_when_the_test_database_changes(): void
    {
        $firstDatabase = 'mysql|127.0.0.1|3306|blueprint_authority_first_test_'.bin2hex(random_bytes(4));
        RefreshDatabaseMigrationCache::reconcile($firstDatabase, true);

        self::assertFalse(RefreshDatabaseState::$migrated);

        RefreshDatabaseState::$migrated = true;
        $secondDatabase = 'mysql|127.0.0.1|3306|blueprint_authority_second_test_'.bin2hex(random_bytes(4));
        RefreshDatabaseMigrationCache::reconcile($secondDatabase, true);

        self::assertFalse(RefreshDatabaseState::$migrated);

        RefreshDatabaseState::$migrated = true;
        RefreshDatabaseMigrationCache::reconcile($secondDatabase, true);

        self::assertTrue(RefreshDatabaseState::$migrated);
    }

    public function test_it_reruns_migrations_when_the_configured_database_has_no_migrations_table(): void
    {
        RefreshDatabaseState::$migrated = true;
        $database = 'mysql|127.0.0.1|3306|blueprint_authority_missing_migrations_test_'.bin2hex(random_bytes(4));
        RefreshDatabaseMigrationCache::reconcile($database, true);

        RefreshDatabaseState::$migrated = true;
        RefreshDatabaseMigrationCache::reconcile($database, false);

        self::assertFalse(RefreshDatabaseState::$migrated);
    }

    public function test_it_reruns_migrations_when_the_test_database_is_missing_a_current_migration(): void
    {
        RefreshDatabaseState::$migrated = true;
        $database = 'mysql|127.0.0.1|3306|blueprint_authority_stale_migrations_test_'.bin2hex(random_bytes(4));

        RefreshDatabaseMigrationCache::reconcile($database, true, false);

        self::assertFalse(RefreshDatabaseState::$migrated);
    }
}
