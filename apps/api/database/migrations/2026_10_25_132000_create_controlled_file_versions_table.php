<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['mysql', 'mariadb', 'sqlite'], true)) {
            throw new RuntimeException('Controlled FileVersion immutability requires MySQL or SQLite.');
        }

        Schema::create('controlled_file_versions', function (Blueprint $table): void {
            // `id` retains the contract's distinct opaque metadata identifier.
            $table->string('id', 128)->primary();
            $table->uuid('file_version_id')->unique();
            $table->uuid('file_id')->index();
            $table->string('filename');
            $table->string('media_type');
            $table->uuid('uploader_actor_id');
            $table->uuid('uploader_company_id');
            $table->timestampTz('server_recorded_at');
            $table->string('object_version_id', 128);
            $table->char('checksum_sha256', 64);
            $table->uuid('project_id')->index();
            $table->uuid('scope_company_id')->nullable();
            $table->uuid('scope_contract_id')->nullable();
            $table->uuid('scope_tender_id')->nullable();
            $table->string('owning_record_type', 64);
            $table->uuid('owning_record_id');
            $table->unsignedInteger('owning_business_version');
            $table->string('lifecycle', 16);
            $table->uuid('replaces_file_version_id')->nullable();
            $table->json('source_design_evidence_ref')->nullable();
            $table->json('correction')->nullable();
            $table->timestampTz('created_at');

            $table->index(['project_id', 'file_id'], 'controlled_file_project_file_lookup');
            $table->index(['owning_record_type', 'owning_record_id', 'owning_business_version'], 'controlled_file_owner_version_lookup');
            $table->index('replaces_file_version_id');
        });

        $this->createImmutabilityTriggers($driver);
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS controlled_file_versions_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS controlled_file_versions_immutable_delete');
        Schema::dropIfExists('controlled_file_versions');
    }

    private function createImmutabilityTriggers(string $driver): void
    {
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER controlled_file_versions_immutable_update BEFORE UPDATE ON controlled_file_versions BEGIN SELECT RAISE(ABORT, 'FileVersion metadata is immutable'); END");
            DB::unprepared("CREATE TRIGGER controlled_file_versions_immutable_delete BEFORE DELETE ON controlled_file_versions BEGIN SELECT RAISE(ABORT, 'FileVersion metadata is immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER controlled_file_versions_immutable_update BEFORE UPDATE ON controlled_file_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FileVersion metadata is immutable'");
        DB::unprepared("CREATE TRIGGER controlled_file_versions_immutable_delete BEFORE DELETE ON controlled_file_versions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'FileVersion metadata is immutable'");
    }
};
