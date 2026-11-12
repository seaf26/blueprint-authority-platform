<?php

namespace Tests\Unit\Tender;

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;
use Tests\TestCase;

final class BackfillTenderPrequalificationRequirementsVersionTest extends TestCase
{
    private const CONNECTION = 'tender_prequalification_backfill_test';

    private string $previousConnection;

    protected function setUp(): void
    {
        parent::setUp();

        $this->previousConnection = DB::getDefaultConnection();
        config()->set('database.connections.'.self::CONNECTION, [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
            'foreign_key_constraints' => false,
        ]);
        DB::purge(self::CONNECTION);
        DB::setDefaultConnection(self::CONNECTION);

        Schema::create('tender_prequalification_configurations', function ($table): void {
            $table->string('id')->primary();
            $table->string('tender_package_id')->unique();
        });
        Schema::create('tender_prequalification_attempts', function ($table): void {
            $table->string('id')->primary();
            $table->string('tender_package_id');
            $table->string('requirements_version_id')->nullable();
        });
        Schema::create('tender_prequalification_decisions', function ($table): void {
            $table->string('id')->primary();
            $table->string('attempt_id')->unique();
            $table->string('requirements_version_id')->nullable();
        });

        $this->createAppendOnlyTriggers();
    }

    protected function tearDown(): void
    {
        DB::disconnect(self::CONNECTION);
        DB::purge(self::CONNECTION);
        DB::setDefaultConnection($this->previousConnection);

        parent::tearDown();
    }

    public function test_it_links_legacy_attempts_and_decisions_to_their_exact_configuration_and_restores_append_only_triggers(): void
    {
        DB::table('tender_prequalification_configurations')->insert([
            'id' => 'requirements-version-1',
            'tender_package_id' => 'package-1',
        ]);
        DB::table('tender_prequalification_configurations')->insert([
            'id' => 'requirements-version-2',
            'tender_package_id' => 'package-2',
        ]);
        DB::table('tender_prequalification_attempts')->insert([
            ['id' => 'attempt-1', 'tender_package_id' => 'package-1', 'requirements_version_id' => null],
            ['id' => 'attempt-2', 'tender_package_id' => 'package-2', 'requirements_version_id' => 'existing-attempt-version'],
        ]);
        DB::table('tender_prequalification_decisions')->insert([
            ['id' => 'decision-1', 'attempt_id' => 'attempt-1', 'requirements_version_id' => null],
            ['id' => 'decision-2', 'attempt_id' => 'attempt-2', 'requirements_version_id' => 'existing-decision-version'],
        ]);

        $this->runMigration()->up();

        self::assertSame('requirements-version-1', DB::table('tender_prequalification_attempts')->where('id', 'attempt-1')->value('requirements_version_id'));
        self::assertSame('requirements-version-1', DB::table('tender_prequalification_decisions')->where('id', 'decision-1')->value('requirements_version_id'));
        self::assertSame('existing-attempt-version', DB::table('tender_prequalification_attempts')->where('id', 'attempt-2')->value('requirements_version_id'));
        self::assertSame('existing-decision-version', DB::table('tender_prequalification_decisions')->where('id', 'decision-2')->value('requirements_version_id'));

        $this->assertUpdateRejected('tender_prequalification_attempts', 'attempt-1');
        $this->assertUpdateRejected('tender_prequalification_decisions', 'decision-1');
        $this->assertDeleteRejected('tender_prequalification_attempts', 'attempt-1');
        $this->assertDeleteRejected('tender_prequalification_decisions', 'decision-1');

        $this->runMigration()->up();

        self::assertSame('requirements-version-1', DB::table('tender_prequalification_attempts')->where('id', 'attempt-1')->value('requirements_version_id'));
        self::assertSame('requirements-version-1', DB::table('tender_prequalification_decisions')->where('id', 'decision-1')->value('requirements_version_id'));
    }

    public function test_it_fails_before_dropping_triggers_or_mutating_rows_when_an_attempt_has_no_configuration(): void
    {
        DB::table('tender_prequalification_configurations')->insert([
            'id' => 'requirements-version-1',
            'tender_package_id' => 'package-1',
        ]);
        DB::table('tender_prequalification_attempts')->insert([
            ['id' => 'attempt-mappable', 'tender_package_id' => 'package-1', 'requirements_version_id' => null],
            ['id' => 'attempt-without-configuration', 'tender_package_id' => 'package-missing', 'requirements_version_id' => null],
        ]);
        DB::table('tender_prequalification_decisions')->insert([
            ['id' => 'decision-mappable', 'attempt_id' => 'attempt-mappable', 'requirements_version_id' => null],
            ['id' => 'decision-unmapped', 'attempt_id' => 'attempt-without-configuration', 'requirements_version_id' => null],
        ]);

        try {
            $this->runMigration()->up();
            self::fail('Expected the migration to reject the unmappable attempt.');
        } catch (RuntimeException $exception) {
            self::assertStringContainsString('attempt-without-configuration', $exception->getMessage());
            self::assertStringContainsString('no configuration', $exception->getMessage());
        }

        self::assertNull(DB::table('tender_prequalification_attempts')->where('id', 'attempt-mappable')->value('requirements_version_id'));
        self::assertNull(DB::table('tender_prequalification_decisions')->where('id', 'decision-mappable')->value('requirements_version_id'));
        self::assertNull(DB::table('tender_prequalification_attempts')->where('id', 'attempt-without-configuration')->value('requirements_version_id'));
        self::assertNull(DB::table('tender_prequalification_decisions')->where('id', 'decision-unmapped')->value('requirements_version_id'));

        $this->assertUpdateRejected('tender_prequalification_attempts', 'attempt-mappable');
        $this->assertUpdateRejected('tender_prequalification_decisions', 'decision-mappable');
        $this->assertDeleteRejected('tender_prequalification_attempts', 'attempt-mappable');
        $this->assertDeleteRejected('tender_prequalification_decisions', 'decision-mappable');
    }

    private function runMigration(): object
    {
        return require dirname(__DIR__, 3).'/database/migrations/2026_11_05_000000_backfill_tender_prequalification_requirements_version.php';
    }

    private function createAppendOnlyTriggers(): void
    {
        foreach (['tender_prequalification_attempts', 'tender_prequalification_decisions'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender prequalification history is append-only'); END");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender prequalification history is append-only'); END");
        }
    }

    private function assertUpdateRejected(string $table, string $id): void
    {
        try {
            DB::table($table)->where('id', $id)->update(['requirements_version_id' => 'mutation']);
            self::fail("Expected updates to {$table} to remain blocked.");
        } catch (QueryException $exception) {
            self::assertStringContainsString('append-only', $exception->getMessage());
        }
    }

    private function assertDeleteRejected(string $table, string $id): void
    {
        try {
            DB::table($table)->where('id', $id)->delete();
            self::fail("Expected deletes from {$table} to remain blocked.");
        } catch (QueryException $exception) {
            self::assertStringContainsString('append-only', $exception->getMessage());
        }
    }
}
