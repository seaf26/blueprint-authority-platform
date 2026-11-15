<?php

namespace Tests\Unit\Design;

use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

final class DesignRevisionEvidenceIdentityMigrationTest extends TestCase
{
    private const CONNECTION = 'design_revision_identity_migration_test';

    private string $previousConnection;

    protected function setUp(): void
    {
        parent::setUp();

        $this->previousConnection = DB::getDefaultConnection();
        config()->set('database.connections.'.self::CONNECTION, [
            'driver' => 'sqlite',
            'database' => ':memory:',
            'prefix' => '',
        ]);
        DB::purge(self::CONNECTION);
        DB::setDefaultConnection(self::CONNECTION);

        Schema::create('design_drawing_revisions', function ($table): void {
            $table->string('id')->primary();
            $table->string('project_id');
            $table->string('drawing_id');
            $table->string('discipline');
            $table->string('revision_code');
            $table->string('revision_code_normalized');
            $table->string('file_version_id');
            $table->text('evidence_ref');
            $table->string('recorded_by_customer_account_id');
            $table->string('uploader_company_id');
            $table->string('evidence_uploader_actor_id')->nullable();
            $table->string('evidence_uploaded_at')->nullable();
            $table->string('command_id');
            $table->string('command_fingerprint');
            $table->string('recorded_at');
            $table->string('status');
            $table->unsignedInteger('record_version');
            $table->unsignedInteger('business_revision');
            $table->string('created_at');
            $table->string('updated_at');
        });
    }

    protected function tearDown(): void
    {
        DB::disconnect(self::CONNECTION);
        DB::purge(self::CONNECTION);
        DB::setDefaultConnection($this->previousConnection);

        parent::tearDown();
    }

    public function test_it_repairs_a_partially_installed_trigger_pair_and_preserves_lifecycle_updates(): void
    {
        $migration = $this->migration();
        $migration->up();
        DB::unprepared('DROP TRIGGER design_drawing_revisions_immutable_delete');

        $migration->up();

        self::assertTrue($this->triggerExists('design_drawing_revisions_identity_immutable_update'));
        self::assertTrue($this->triggerExists('design_drawing_revisions_immutable_delete'));

        DB::table('design_drawing_revisions')->insert($this->revision());
        DB::table('design_drawing_revisions')->where('id', 'revision-1')->update([
            'status' => 'submitted',
            'record_version' => 2,
            'business_revision' => 2,
            'updated_at' => '2026-11-15 12:00:00',
        ]);
        self::assertSame('submitted', DB::table('design_drawing_revisions')->where('id', 'revision-1')->value('status'));

        $this->assertMutationRejected(['file_version_id' => 'file-version-replaced']);
        $this->assertMutationRejected(['evidence_ref' => '{"recordType":"rewritten"}']);
        $this->assertMutationRejected(['created_at' => '2000-01-01 00:00:00']);
        $this->assertDeleteRejected();

        $migration->down();
        self::assertFalse($this->triggerExists('design_drawing_revisions_identity_immutable_update'));
        self::assertFalse($this->triggerExists('design_drawing_revisions_immutable_delete'));
    }

    public function test_it_propagates_unrelated_trigger_creation_errors(): void
    {
        Schema::drop('design_drawing_revisions');

        try {
            $this->migration()->up();
            self::fail('Expected trigger creation to fail when its source table is absent.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('design_drawing_revisions', strtolower($exception->getMessage()));
            self::assertStringNotContainsString('trigger already exists', strtolower($exception->getMessage()));
        }
    }

    private function migration(): object
    {
        return require dirname(__DIR__, 3).'/database/migrations/2026_11_15_090000_protect_design_revision_evidence_identity.php';
    }

    /** @return array<string,mixed> */
    private function revision(): array
    {
        return [
            'id' => 'revision-1',
            'project_id' => 'project-1',
            'drawing_id' => 'drawing-1',
            'discipline' => 'Architectural',
            'revision_code' => 'A',
            'revision_code_normalized' => 'A',
            'file_version_id' => 'file-version-1',
            'evidence_ref' => '{"recordType":"design-drawing-revision"}',
            'recorded_by_customer_account_id' => 'account-1',
            'uploader_company_id' => 'company-1',
            'evidence_uploader_actor_id' => 'account-1',
            'evidence_uploaded_at' => '2026-11-15 11:00:00',
            'command_id' => 'command-1',
            'command_fingerprint' => str_repeat('a', 64),
            'recorded_at' => '2026-11-15 11:00:00',
            'status' => 'draft',
            'record_version' => 1,
            'business_revision' => 1,
            'created_at' => '2026-11-15 11:00:00',
            'updated_at' => '2026-11-15 11:00:00',
        ];
    }

    private function triggerExists(string $name): bool
    {
        return DB::table('sqlite_master')
            ->where('type', 'trigger')
            ->where('name', $name)
            ->exists();
    }

    /** @param array<string,mixed> $changes */
    private function assertMutationRejected(array $changes): void
    {
        try {
            DB::table('design_drawing_revisions')->where('id', 'revision-1')->update($changes);
            self::fail('Expected revision evidence identity updates to remain blocked.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
    }

    private function assertDeleteRejected(): void
    {
        try {
            DB::table('design_drawing_revisions')->where('id', 'revision-1')->delete();
            self::fail('Expected revision deletion to remain blocked.');
        } catch (QueryException $exception) {
            self::assertStringContainsString('immutable', strtolower($exception->getMessage()));
        }
    }
}
