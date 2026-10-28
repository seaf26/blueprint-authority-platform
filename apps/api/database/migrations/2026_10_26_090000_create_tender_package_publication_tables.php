<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_packages', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('package_number', 64);
            $table->string('scope_kind', 16);
            $table->json('section_refs');
            $table->string('state', 16);
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->uuid('published_by_customer_account_id');
            $table->string('publisher_role_reference', 64);
            // The public Idempotency-Key is an opaque 3–128-character string,
            // not a UUID. Keep the stored receipt identity type aligned with
            // the HTTP contract so MySQL accepts valid retry keys.
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('issued_at');
            $table->timestamps();
            $table->unique(['project_id', 'package_number'], 'tender_package_number_per_project');
            $table->index(['project_id', 'state']);
        });

        Schema::create('tender_package_file_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->uuid('file_version_id');
            $table->string('kind', 24);
            $table->json('source_ref')->nullable();
            $table->timestampTz('created_at');
            $table->unique(['tender_package_id', 'file_version_id'], 'tender_package_file_version_unique');
            $table->index(['tender_package_id', 'kind']);
        });

        Schema::create('tender_package_design_freezes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->string('discipline', 32);
            $table->uuid('design_package_id');
            $table->unsignedInteger('design_business_version');
            $table->json('included_revisions');
            $table->timestampTz('created_at');
            $table->unique(['tender_package_id', 'discipline'], 'tender_package_discipline_freeze_unique');
        });

        Schema::create('tender_package_penalty_texts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->text('proposed_text');
            $table->timestampTz('created_at');
            $table->unique('tender_package_id');
        });

        Schema::create('tender_package_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        Schema::create('tender_package_audits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('action', 64);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->json('metadata');
            $table->timestampTz('occurred_at');
            $table->timestampTz('created_at');
            $table->index(['project_id', 'occurred_at']);
        });

        $this->createImmutabilityTriggers(DB::connection()->getDriverName());
    }

    public function down(): void
    {
        foreach (['tender_packages', 'tender_package_file_versions', 'tender_package_design_freezes', 'tender_package_penalty_texts'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('tender_package_audits');
        Schema::dropIfExists('tender_package_commands');
        Schema::dropIfExists('tender_package_penalty_texts');
        Schema::dropIfExists('tender_package_design_freezes');
        Schema::dropIfExists('tender_package_file_versions');
        Schema::dropIfExists('tender_packages');
    }

    private function createImmutabilityTriggers(string $driver): void
    {
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Tender package immutability requires MySQL or SQLite.');
        }
        foreach (['tender_packages', 'tender_package_file_versions', 'tender_package_design_freezes', 'tender_package_penalty_texts'] as $table) {
            if ($driver === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender package issue is immutable'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender package issue is immutable'); END");

                continue;
            }
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender package issue is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender package issue is immutable'");
        }
    }
};
