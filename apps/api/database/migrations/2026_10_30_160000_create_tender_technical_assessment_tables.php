<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_technical_assessments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('sealed_bid_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->foreignUuid('configuration_id')->constrained('tender_evaluation_configurations')->restrictOnDelete();
            $table->uuid('assessor_customer_account_id');
            $table->foreign('assessor_customer_account_id', 'tta_assessor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('bid_business_version');
            $table->unsignedInteger('configuration_business_version');
            $table->unsignedInteger('assessment_version');
            $table->decimal('weighted_score_percentage', 7, 3);
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->unique(['sealed_bid_id', 'assessor_customer_account_id', 'configuration_id', 'assessment_version'], 'tender_technical_assessment_version_unique');
            $table->index(['tender_package_id', 'sealed_bid_id', 'configuration_id'], 'tender_technical_assessment_scope_idx');
        });
        Schema::create('tender_technical_assessment_scores', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('assessment_id')->constrained('tender_technical_assessments')->restrictOnDelete();
            $table->string('criterion_key', 80);
            $table->decimal('score', 10, 3);
            $table->uuid('evidence_file_version_id')->nullable();
            $table->foreign('evidence_file_version_id', 'ttas_evidence_file_fk')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->text('rationale')->nullable();
            $table->timestampTz('created_at');
            $table->unique(['assessment_id', 'criterion_key'], 'tender_technical_score_criterion_unique');
        });
        foreach (['tender_technical_assessments', 'tender_technical_assessment_scores'] as $table) {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender technical assessment history is immutable'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender technical assessment history is immutable'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender technical assessment history is immutable'");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender technical assessment history is immutable'");
            }
        }
    }

    public function down(): void
    {
        foreach (['tender_technical_assessments', 'tender_technical_assessment_scores'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }
        Schema::dropIfExists('tender_technical_assessment_scores');
        Schema::dropIfExists('tender_technical_assessments');
    }
};
