<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_sealed_bids', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('registration_id')->constrained('tender_registrations')->restrictOnDelete();
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('business_version')->default(1);
            $table->unsignedInteger('record_version')->default(1);
            $table->timestampTz('server_received_at');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestamps();
            $table->unique(['tender_package_id', 'company_id'], 'tender_sealed_bid_once_per_company');
            $table->index(['tender_package_id', 'server_received_at'], 'tender_sealed_bid_received_idx');
        });

        Schema::create('tender_sealed_bid_evidence', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('sealed_bid_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->foreignUuid('file_version_id')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->string('envelope', 16);
            $table->json('evidence_ref');
            $table->timestampTz('created_at');
            $table->unique(['sealed_bid_id', 'envelope'], 'tender_sealed_bid_envelope_unique');
            $table->unique(['sealed_bid_id', 'file_version_id'], 'tender_sealed_bid_file_unique');
        });

        foreach (['tender_sealed_bids', 'tender_sealed_bid_evidence'] as $tableName) {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_update BEFORE UPDATE ON {$tableName} BEGIN SELECT RAISE(ABORT, 'Tender sealed bid history is immutable'); END");
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_delete BEFORE DELETE ON {$tableName} BEGIN SELECT RAISE(ABORT, 'Tender sealed bid history is immutable'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_update BEFORE UPDATE ON {$tableName} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender sealed bid history is immutable'");
                DB::unprepared("CREATE TRIGGER {$tableName}_immutable_delete BEFORE DELETE ON {$tableName} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender sealed bid history is immutable'");
            }
        }
    }

    public function down(): void
    {
        foreach (['tender_sealed_bids', 'tender_sealed_bid_evidence'] as $tableName) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$tableName}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$tableName}_immutable_delete");
        }
        Schema::dropIfExists('tender_sealed_bid_evidence');
        Schema::dropIfExists('tender_sealed_bids');
    }
};
