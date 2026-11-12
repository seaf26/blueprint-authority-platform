<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_contractor_drawing_disputes', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('review_id')->unique()->constrained('site_contractor_drawing_reviews', 'id', 'scdd_review_fk')->restrictOnDelete();
            $table->foreignUuid('drawing_id')->constrained('site_contractor_drawings', 'id', 'scdd_drawing_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'scdd_project_fk')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts', 'id', 'scdd_contract_fk')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->unsignedInteger('review_business_version');
            $table->foreignUuid('submitted_by_customer_account_id')->constrained('customer_accounts', 'id', 'scdd_submitter_fk')->restrictOnDelete();
            $table->uuid('submitted_by_company_id');
            $table->text('reason');
            $table->json('evidence_refs');
            $table->string('status', 32);
            $table->timestampTz('submitted_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();

            $table->index(['project_id', 'contract_id', 'drawing_id'], 'scdd_scope_drawing_lookup');
        });

        Schema::create('site_contractor_drawing_dispute_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('dispute_id')->constrained('site_contractor_drawing_disputes', 'id', 'scddc_dispute_fk')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'scddc_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'scddc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        foreach (['site_contractor_drawing_disputes', 'site_contractor_drawing_dispute_commands'] as $table) {
            if (DB::connection()->getDriverName() === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Site Contractor drawing disputes are immutable'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Site Contractor drawing disputes are immutable'); END");
            } else {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Contractor drawing disputes are immutable'");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Contractor drawing disputes are immutable'");
            }
        }
    }

    public function down(): void
    {
        foreach (['site_contractor_drawing_dispute_commands', 'site_contractor_drawing_disputes'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
        }
        Schema::dropIfExists('site_contractor_drawing_dispute_commands');
        Schema::dropIfExists('site_contractor_drawing_disputes');
    }
};
