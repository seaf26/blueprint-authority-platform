<?php

namespace Tests\Support;

use Illuminate\Foundation\Testing\RefreshDatabaseState;

/** Keeps Laravel's process-wide migration flag aligned with the guarded MySQL test database. */
final class RefreshDatabaseMigrationCache
{
    private static ?string $databaseIdentity = null;

    public static function reconcile(string $databaseIdentity, bool $migrationsTableExists, bool $migrationsAreCurrent = true): void
    {
        if (self::$databaseIdentity !== $databaseIdentity || ! $migrationsTableExists || ! $migrationsAreCurrent) {
            RefreshDatabaseState::$migrated = false;
        }

        self::$databaseIdentity = $databaseIdentity;
    }
}
