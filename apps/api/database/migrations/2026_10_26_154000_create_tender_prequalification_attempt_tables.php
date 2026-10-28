<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_prequalification_attempts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('tender_package_id');
            $table->foreign('tender_package_id', 'tpqa_package_fk')->references('id')->on('tender_packages')->restrictOnDelete();
            $table->uuid('registration_id');
            $table->foreign('registration_id', 'tpqa_registration_fk')->references('id')->on('tender_registrations')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'tpqa_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->unsignedTinyInteger('attempt_number');
            $table->string('status', 16);
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('registration_business_version');
            $table->uuid('submitted_by_customer_account_id');
            $table->foreign('submitted_by_customer_account_id', 'tpqa_submitted_by_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->json('evidence_pins');
            $table->timestampTz('submitted_at');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestamps();
            $table->unique(['registration_id', 'attempt_number'], 'tender_prequal_attempt_number_unique');
            $table->index(['tender_package_id', 'status', 'submitted_at'], 'tender_prequal_attempt_status_idx');
        });

        Schema::create('tender_prequalification_attempt_evidence', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('attempt_id');
            $table->foreign('attempt_id', 'tpqae_attempt_fk')->references('id')->on('tender_prequalification_attempts')->restrictOnDelete();
            $table->uuid('file_version_id');
            $table->string('evidence_kind', 64);
            $table->json('evidence_ref');
            $table->timestampTz('created_at');
            $table->unique(['attempt_id', 'file_version_id'], 'tender_prequal_attempt_file_unique');
            $table->unique(['attempt_id', 'evidence_kind'], 'tender_prequal_attempt_kind_unique');
        });

        Schema::create('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('attempt_id')->unique();
            $table->foreign('attempt_id', 'tpqd_attempt_fk')->references('id')->on('tender_prequalification_attempts')->restrictOnDelete();
            $table->uuid('criteria_id');
            $table->unsignedInteger('criteria_version');
            $table->string('decision', 8);
            $table->unsignedInteger('score');
            $table->text('reason')->nullable();
            $table->uuid('evaluator_customer_account_id');
            $table->foreign('evaluator_customer_account_id', 'tpqd_evaluator_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->timestampTz('evaluated_at');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestamps();
        });

        Schema::create('tender_prequalification_late_attempts', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('tender_package_id');
            $table->foreign('tender_package_id', 'tpqal_package_fk')->references('id')->on('tender_packages')->restrictOnDelete();
            $table->uuid('registration_id');
            $table->foreign('registration_id', 'tpqal_registration_fk')->references('id')->on('tender_registrations')->restrictOnDelete();
            $table->uuid('company_id');
            $table->foreign('company_id', 'tpqal_company_fk')->references('id')->on('companies')->restrictOnDelete();
            $table->uuid('attempted_by_customer_account_id');
            $table->foreign('attempted_by_customer_account_id', 'tpqal_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->json('requested_file_version_ids');
            $table->timestampTz('attempted_at');
            $table->text('reason');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestamps();
        });

        Schema::create('tender_prequalification_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->uuid('tender_package_id');
            $table->foreign('tender_package_id', 'tpqcmd_package_fk')->references('id')->on('tender_packages')->restrictOnDelete();
            $table->uuid('registration_id');
            $table->foreign('registration_id', 'tpqcmd_registration_fk')->references('id')->on('tender_registrations')->restrictOnDelete();
            $table->uuid('project_id');
            $table->foreign('project_id', 'tpqcmd_project_fk')->references('id')->on('projects')->restrictOnDelete();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'tpqcmd_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('command_type', 32);
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        $this->createAppendOnlyTriggers(DB::connection()->getDriverName());
    }

    public function down(): void
    {
        foreach (['tender_prequalification_attempts', 'tender_prequalification_attempt_evidence', 'tender_prequalification_decisions', 'tender_prequalification_late_attempts', 'tender_prequalification_commands'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('tender_prequalification_commands');
        Schema::dropIfExists('tender_prequalification_late_attempts');
        Schema::dropIfExists('tender_prequalification_decisions');
        Schema::dropIfExists('tender_prequalification_attempt_evidence');
        Schema::dropIfExists('tender_prequalification_attempts');
    }

    private function createAppendOnlyTriggers(string $driver): void
    {
        if (! in_array($driver, ['mysql', 'mariadb', 'sqlite'], true)) {
            throw new RuntimeException('Tender prequalification immutability requires MySQL or SQLite.');
        }

        foreach (['tender_prequalification_attempts', 'tender_prequalification_attempt_evidence', 'tender_prequalification_decisions', 'tender_prequalification_late_attempts', 'tender_prequalification_commands'] as $table) {
            if ($driver === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender prequalification history is append-only'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender prequalification history is append-only'); END");

                continue;
            }
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender prequalification history is append-only'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender prequalification history is append-only'");
        }
    }
};
