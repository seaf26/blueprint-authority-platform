<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shared_audit_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->uuid('event_id')->unique();
            $table->string('event_type', 96);
            $table->unsignedSmallInteger('schema_version');
            $table->timestampTz('occurred_at', 6);
            $table->timestampTz('recorded_at', 6);
            $table->uuid('actor_id');
            $table->uuid('actor_organisation_id');
            $table->string('actor_role_reference', 128);
            $table->string('actor_ip_address', 45);
            $table->string('scope_kind', 16);
            $table->uuid('scope_company_id');
            $table->uuid('scope_project_id')->nullable();
            $table->uuid('scope_tender_id')->nullable();
            $table->uuid('scope_contract_id')->nullable();
            $table->string('record_type', 96);
            $table->uuid('record_id');
            $table->unsignedInteger('before_version')->nullable();
            $table->unsignedInteger('after_version');
            $table->string('decision', 24);
            $table->json('payload');
            $table->timestampTz('created_at', 6);

            $table->unique(['record_type', 'record_id', 'after_version'], 'shared_audit_record_version_once');
            $table->index(['scope_company_id', 'recorded_at'], 'shared_audit_company_time');
            $table->index(['scope_project_id', 'recorded_at'], 'shared_audit_project_time');
            $table->index(['scope_contract_id', 'recorded_at'], 'shared_audit_contract_time');
        });

        DB::unprepared("CREATE TRIGGER shared_audit_events_immutable_update BEFORE UPDATE ON shared_audit_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Shared audit event history is append-only'");
        DB::unprepared("CREATE TRIGGER shared_audit_events_immutable_delete BEFORE DELETE ON shared_audit_events FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Shared audit event history is append-only'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS shared_audit_events_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS shared_audit_events_immutable_delete');
        Schema::dropIfExists('shared_audit_events');
    }
};
