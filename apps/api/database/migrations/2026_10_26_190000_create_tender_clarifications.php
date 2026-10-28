<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_clarifications', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('requester_company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('requester_customer_account_id');
            $table->foreignUuid('source_file_version_id')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->text('question_text');
            $table->string('status', 32)->default('submitted');
            $table->unsignedInteger('business_version')->default(1);
            $table->unsignedInteger('record_version')->default(1);
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('asked_at');
            $table->timestamps();
            $table->index(['tender_package_id', 'status', 'asked_at'], 'tender_clarification_queue_idx');
            $table->foreign('requester_customer_account_id', 'tcl_requester_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('tender_clarification_responses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('clarification_id')->constrained('tender_clarifications')->restrictOnDelete();
            $table->unsignedInteger('response_version');
            $table->foreignUuid('author_customer_account_id');
            $table->string('author_role_reference', 128);
            $table->string('disposition', 32);
            $table->text('answer_text');
            $table->text('reason')->nullable();
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('answered_at');
            $table->timestamps();
            $table->unique(['clarification_id', 'response_version'], 'tender_clarification_response_version_unique');
            $table->foreign('author_customer_account_id', 'tcl_response_author_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER tender_clarification_responses_immutable_update BEFORE UPDATE ON tender_clarification_responses BEGIN SELECT RAISE(ABORT, 'Tender clarification responses are immutable'); END");
            DB::unprepared("CREATE TRIGGER tender_clarification_responses_immutable_delete BEFORE DELETE ON tender_clarification_responses BEGIN SELECT RAISE(ABORT, 'Tender clarification responses are immutable'); END");
        } else {
            DB::unprepared("CREATE TRIGGER tender_clarification_responses_immutable_update BEFORE UPDATE ON tender_clarification_responses FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender clarification responses are immutable'");
            DB::unprepared("CREATE TRIGGER tender_clarification_responses_immutable_delete BEFORE DELETE ON tender_clarification_responses FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender clarification responses are immutable'");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS tender_clarification_responses_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_clarification_responses_immutable_delete');
        Schema::dropIfExists('tender_clarification_responses');
        Schema::dropIfExists('tender_clarifications');
    }
};
