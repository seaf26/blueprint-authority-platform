<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_grade_dispute_actions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('grade_dispute_id')->constrained('site_grade_disputes', 'id', 'sgda_dispute_fk')->restrictOnDelete();
            $table->string('action_type', 24);
            $table->string('decision_level', 12)->nullable();
            $table->string('outcome', 16)->nullable();
            $table->boolean('is_final')->default(false);
            $table->uuid('prior_action_id')->nullable();
            $table->uuid('dependent_inspection_request_id')->nullable();
            $table->unsignedInteger('dependent_inspection_business_version')->nullable();
            $table->string('source_record_type', 40);
            $table->uuid('source_record_id');
            $table->unsignedInteger('source_business_version');
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'sgda_actor_fk')->restrictOnDelete();
            $table->uuid('actor_company_id');
            $table->text('reason');
            $table->json('evidence_refs');
            $table->timestampTz('recorded_at');
            $table->unsignedInteger('timeline_sequence');
            $table->unsignedInteger('business_version');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestamps();

            $table->foreign('prior_action_id', 'sgda_prior_action_fk')->references('id')->on('site_grade_dispute_actions')->restrictOnDelete();
            $table->index(['grade_dispute_id', 'action_type', 'decision_level'], 'sgda_dispute_timeline_idx');
            $table->unique(['grade_dispute_id', 'timeline_sequence'], 'sgda_dispute_sequence_uq');
            $table->index(['dependent_inspection_request_id', 'action_type'], 'sgda_dependent_release_idx');
        });

        DB::unprepared("CREATE TRIGGER site_grade_dispute_actions_immutable_update BEFORE UPDATE ON site_grade_dispute_actions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site grade dispute actions are immutable'");
        DB::unprepared("CREATE TRIGGER site_grade_dispute_actions_immutable_delete BEFORE DELETE ON site_grade_dispute_actions FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site grade dispute actions are immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_grade_dispute_actions_immutable_delete');
        DB::unprepared('DROP TRIGGER IF EXISTS site_grade_dispute_actions_immutable_update');
        Schema::dropIfExists('site_grade_dispute_actions');
    }
};
