<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_bid_drafts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('registration_id')->constrained('tender_registrations')->restrictOnDelete();
            $table->foreignUuid('created_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('package_business_version');
            $table->string('status', 16)->default('open');
            $table->timestampTz('submitted_at')->nullable();
            $table->timestamps();
            $table->unique(['tender_package_id', 'company_id'], 'tender_bid_draft_once_per_company');
        });

        Schema::create('tender_bid_draft_evidence', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('draft_id')->constrained('tender_bid_drafts')->restrictOnDelete();
            $table->foreignUuid('file_version_id')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->string('envelope', 16);
            $table->string('command_id', 128)->unique();
            $table->json('evidence_ref');
            $table->timestampTz('created_at');
            $table->unique(['draft_id', 'envelope'], 'tender_bid_draft_envelope_unique');
            $table->unique(['draft_id', 'file_version_id'], 'tender_bid_draft_file_unique');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER tender_bid_draft_evidence_immutable_update BEFORE UPDATE ON tender_bid_draft_evidence BEGIN SELECT RAISE(ABORT, 'Tender bid draft evidence is immutable'); END");
            DB::unprepared("CREATE TRIGGER tender_bid_draft_evidence_immutable_delete BEFORE DELETE ON tender_bid_draft_evidence BEGIN SELECT RAISE(ABORT, 'Tender bid draft evidence is immutable'); END");
        } else {
            DB::unprepared("CREATE TRIGGER tender_bid_draft_evidence_immutable_update BEFORE UPDATE ON tender_bid_draft_evidence FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender bid draft evidence is immutable'");
            DB::unprepared("CREATE TRIGGER tender_bid_draft_evidence_immutable_delete BEFORE DELETE ON tender_bid_draft_evidence FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender bid draft evidence is immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS tender_bid_draft_evidence_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_bid_draft_evidence_immutable_delete');
        Schema::dropIfExists('tender_bid_draft_evidence');
        Schema::dropIfExists('tender_bid_drafts');
    }
};
