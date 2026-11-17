<?php

namespace Tests;

use Illuminate\Foundation\Testing\TestCase as BaseTestCase;
use Illuminate\Foundation\Testing\RefreshDatabaseState;
use LogicException;
use Tests\Support\RefreshDatabaseMigrationCache;

abstract class TestCase extends BaseTestCase
{
    public function createApplication()
    {
        $app = parent::createApplication();

        if ($app->environment('testing')) {
            // RefreshDatabase and DatabaseMigrations run destructive migration commands after this returns.
            $connection = (string) config('database.default');
            $driver = (string) config("database.connections.{$connection}.driver");
            $database = config("database.connections.{$connection}.database");
            $host = config("database.connections.{$connection}.host");
            $url = config("database.connections.{$connection}.url");
            if ($driver !== 'mysql'
                || ! in_array($host, ['127.0.0.1', 'localhost', '::1'], true)
                || ! is_string($database)
                || ! str_ends_with($database, '_test')
                || (is_string($url) && trim($url) !== '')) {
                throw new LogicException('API tests require a local MySQL database whose name ends in _test and no DB_URL override.');
            }

            $databaseIdentity = implode('|', [
                $driver,
                $host,
                (string) config("database.connections.{$connection}.port"),
                (string) $database,
            ]);
            $migrationsTableExists = $app['db']->connection($connection)->getSchemaBuilder()->hasTable('migrations');
            $migrationsAreCurrent = false;
            if ($migrationsTableExists) {
                $migrator = $app['migrator'];
                $expected = array_keys($migrator->getMigrationFiles($migrator->paths()));
                $ran = $app['db']->connection($connection)->table('migrations')->pluck('migration')->all();
                $migrationsAreCurrent = array_diff($expected, $ran) === [];
            }

            RefreshDatabaseMigrationCache::reconcile($databaseIdentity, $migrationsTableExists, $migrationsAreCurrent);
        }

        return $app;
    }
}
