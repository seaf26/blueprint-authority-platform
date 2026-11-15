<?php

namespace Tests\Support;

use Illuminate\Foundation\Testing\RefreshDatabaseState;

/** Keeps Laravel's process-wide migration flag aligned with the guarded MySQL test database. */
final class RefreshDatabaseMigrationCache
{
    private static ?string $databaseIdentity = null;

    public static function reconcile(string $databaseIdentity, bool $migrationsTableExists): void
    {
        if (self::$databaseIdentity !== $databaseIdentity || ! $migrationsTableExists) {
            RefreshDatabaseState::$migrated = false;
        }

        self::$databaseIdentity = $databaseIdentity;
    }
}
