<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = ['tender_evaluation_approval_members', 'tender_evaluation_committee_members', 'tender_evaluation_criteria', 'tender_evaluation_configurations'];

    public function up(): void
    {
        Schema::create('tender_evaluation_configurations', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('package_business_version');
            $table->boolean('amendment_allowed');
            $table->foreignUuid('criteria_addendum_id')->nullable();
            $table->foreign('criteria_addendum_id', 'tender_eval_cfg_addendum_fk')->references('id')->on('tender_addenda')->restrictOnDelete();
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->uuid('configured_by_customer_account_id');
            $table->foreign('configured_by_customer_account_id', 'tender_eval_config_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('configured_by_role_reference', 128);
            $table->timestampTz('created_at');
            $table->unique(['tender_package_id', 'business_version'], 'tender_eval_cfg_version_unique');
        });
        Schema::create('tender_evaluation_criteria', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('configuration_id')->constrained('tender_evaluation_configurations')->restrictOnDelete();
            $table->string('criterion_key', 80);
            $table->string('category', 16);
            $table->string('label', 240);
            $table->decimal('weight', 6, 3);
            $table->decimal('minimum_score', 10, 3);
            $table->decimal('maximum_score', 10, 3);
            $table->boolean('evidence_required');
            $table->timestampTz('created_at');
            $table->unique(['configuration_id', 'criterion_key'], 'tender_eval_criterion_key_unique');
        });
        foreach (['tender_evaluation_committee_members', 'tender_evaluation_approval_members'] as $name) {
            Schema::create($name, function (Blueprint $table) use ($name): void {
                $table->uuid('id')->primary();
                $table->foreignUuid('configuration_id')->constrained('tender_evaluation_configurations')->restrictOnDelete();
                $table->uuid('customer_account_id');
                $table->foreign('customer_account_id', $name.'_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
                $table->string('role_reference', 128);
                $table->timestampTz('created_at');
                $table->unique(['configuration_id', 'customer_account_id'], $name.'_member_unique');
            });
        }
        foreach (self::TABLES as $name) {
            DB::unprepared("CREATE TRIGGER {$name}_immutable_update BEFORE UPDATE ON {$name} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender evaluation configuration history is immutable'");
            DB::unprepared("CREATE TRIGGER {$name}_immutable_delete BEFORE DELETE ON {$name} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender evaluation configuration history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$name}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$name}_immutable_delete");
        }
        foreach (self::TABLES as $name) {
            Schema::dropIfExists($name);
        }
    }
};
