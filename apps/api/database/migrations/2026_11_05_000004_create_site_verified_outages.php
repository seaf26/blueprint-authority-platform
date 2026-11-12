<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_verified_outages', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->timestampTz('started_at');
            $table->timestampTz('ended_at');
            $table->json('evidence_ref');
            $table->foreignUuid('verified_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->timestampTz('verified_at');
            $table->unsignedInteger('business_version');
            $table->timestamps();

            $table->index(['project_id', 'contract_id', 'started_at', 'ended_at'], 'site_verified_outage_clock_lookup');
        });
        Schema::create('site_verified_outage_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('outage_id')->constrained('site_verified_outages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        DB::unprepared("CREATE TRIGGER site_verified_outages_immutable_update BEFORE UPDATE ON site_verified_outages FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Verified Site outages are immutable'");
        DB::unprepared("CREATE TRIGGER site_verified_outages_immutable_delete BEFORE DELETE ON site_verified_outages FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Verified Site outages are immutable'");
        DB::unprepared("CREATE TRIGGER site_verified_outage_commands_immutable_update BEFORE UPDATE ON site_verified_outage_commands FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Verified Site outage commands are immutable'");
        DB::unprepared("CREATE TRIGGER site_verified_outage_commands_immutable_delete BEFORE DELETE ON site_verified_outage_commands FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Verified Site outage commands are immutable'");
    }

    public function down(): void
    {
        Schema::dropIfExists('site_verified_outage_commands');
        Schema::dropIfExists('site_verified_outages');
    }
};
