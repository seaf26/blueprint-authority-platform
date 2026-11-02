<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_bid_revisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('registration_id')->constrained('tender_registrations')->restrictOnDelete();
            $table->foreignUuid('base_bid_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('package_business_version');
            $table->foreignUuid('technical_file_version_id')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->foreignUuid('financial_envelope_id')->references('id')->on('tender_bid_draft_financial_envelopes')->restrictOnDelete();
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->string('role_reference', 128);
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('server_received_at');
            $table->timestamps();
            $table->unique(['base_bid_id', 'business_version'], 'tender_bid_revision_version_unique');
            $table->index(['tender_package_id', 'company_id', 'server_received_at'], 'tender_bid_revision_scope_idx');
        });

        Schema::create('tender_bid_revision_heads', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('base_bid_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->unsignedInteger('current_business_version');
            $table->foreignUuid('current_revision_id')->nullable()->constrained('tender_bid_revisions')->restrictOnDelete();
            $table->unsignedInteger('record_version')->default(1);
            $table->timestamps();
            $table->unique(['tender_package_id', 'company_id'], 'tender_bid_revision_head_unique');
        });

        Schema::create('tender_bid_deadline_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->timestampTz('deadline_at');
            $table->string('reason', 1000);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->string('role_reference', 128);
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->unique(['tender_package_id', 'business_version'], 'tender_bid_deadline_version_unique');
        });

        foreach (['tender_bid_revisions', 'tender_bid_deadline_versions'] as $table) {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender bid version history is immutable'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender bid version history is immutable'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender bid version history is immutable'");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender bid version history is immutable'");
            }
        }
    }

    public function down(): void
    {
        foreach (['tender_bid_revisions', 'tender_bid_deadline_versions'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('tender_bid_revision_heads');
        Schema::dropIfExists('tender_bid_deadline_versions');
        Schema::dropIfExists('tender_bid_revisions');
    }
};
