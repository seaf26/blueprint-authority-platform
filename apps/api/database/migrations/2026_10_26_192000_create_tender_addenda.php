<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_addenda', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->unsignedInteger('number');
            $table->unsignedInteger('business_version');
            $table->foreignUuid('source_clarification_id')->constrained('tender_clarifications')->restrictOnDelete();
            $table->foreignUuid('source_response_id')->constrained('tender_clarification_responses')->restrictOnDelete();
            $table->unsignedInteger('source_response_version');
            $table->foreignUuid('issued_by_customer_account_id');
            $table->foreignUuid('owner_company_id')->constrained('companies')->restrictOnDelete();
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('issued_at');
            $table->timestamps();
            $table->unique(['tender_package_id', 'number'], 'tender_addendum_number_unique');
            $table->unique(['source_clarification_id', 'source_response_version'], 'tender_addendum_source_response_unique');
            $table->foreign('issued_by_customer_account_id', 'tender_addendum_issuer_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('tender_addendum_file_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('addendum_id')->constrained('tender_addenda')->restrictOnDelete();
            $table->foreignUuid('file_version_id');
            $table->string('document_kind', 32);
            $table->json('source_ref');
            $table->timestampTz('created_at');
            $table->unique(['addendum_id', 'file_version_id'], 'tender_addendum_file_unique');
            $table->foreign('file_version_id', 'tender_addendum_file_version_fk')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
        });

        Schema::create('tender_addendum_acknowledgements', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('addendum_id')->constrained('tender_addenda')->restrictOnDelete();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id');
            $table->unsignedInteger('addendum_version');
            $table->unsignedInteger('package_business_version');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('acknowledged_at');
            $table->timestamps();
            $table->unique(['addendum_id', 'company_id'], 'tender_addendum_company_ack_unique');
            $table->foreign('actor_customer_account_id', 'tender_addendum_ack_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        foreach (['tender_addenda', 'tender_addendum_file_versions', 'tender_addendum_acknowledgements'] as $tableName) {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_update BEFORE UPDATE ON {$tableName} BEGIN SELECT RAISE(ABORT, 'Tender addendum records are immutable'); END");
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_delete BEFORE DELETE ON {$tableName} BEGIN SELECT RAISE(ABORT, 'Tender addendum records are immutable'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_update BEFORE UPDATE ON {$tableName} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender addendum records are immutable'");
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_delete BEFORE DELETE ON {$tableName} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender addendum records are immutable'");
            }
        }
    }

    public function down(): void
    {
        foreach (['tender_addenda', 'tender_addendum_file_versions', 'tender_addendum_acknowledgements'] as $tableName) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$tableName}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$tableName}_immutable_delete");
        }
        Schema::dropIfExists('tender_addendum_acknowledgements');
        Schema::dropIfExists('tender_addendum_file_versions');
        Schema::dropIfExists('tender_addenda');
    }
};
