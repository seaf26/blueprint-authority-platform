<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('site_quality_alert_rule_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sqarv_project_fk')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->json('critical_severity_labels')->nullable();
            $table->unsignedInteger('alert_above_count')->nullable();
            $table->foreignUuid('configured_by_customer_account_id')->constrained('customer_accounts', 'id', 'sqarv_actor_fk')->restrictOnDelete();
            $table->timestampTz('configured_at');
            $table->unique(['project_id', 'business_version'], 'sqarv_project_version_uq');
        });
        Schema::create('site_quality_alert_rule_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('project_id')->constrained('projects', 'id', 'sqarc_project_fk')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', 'id', 'sqarc_actor_fk')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });
        foreach (['site_quality_alert_rule_versions', 'site_quality_alert_rule_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site quality alert rule history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site quality alert rule history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['site_quality_alert_rule_versions', 'site_quality_alert_rule_commands'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('site_quality_alert_rule_commands');
        Schema::dropIfExists('site_quality_alert_rule_versions');
    }
};
