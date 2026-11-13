<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const TABLES = ['tender_alternative_decisions', 'tender_alternative_assessments', 'tender_alternative_events', 'tender_alternative_evidence', 'tender_alternatives'];

    public function up(): void
    {
        Schema::table('tender_packages', function (Blueprint $table): void {
            $table->boolean('alternatives_allowed')->default(false);
        });
        Schema::table('tender_evaluation_configurations', function (Blueprint $table): void {
            $table->unsignedInteger('alternative_minimum_assessments')->nullable();
            $table->uuid('alternative_decision_authority_account_id')->nullable();
            $table->foreign('alternative_decision_authority_account_id', 'tender_alt_authority_account_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
        });

        Schema::create('tender_alternatives', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('sealed_bid_id')->constrained('tender_sealed_bids')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('created_by_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('bid_business_version');
            $table->string('title', 240);
            $table->text('rationale');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->index(['tender_package_id', 'sealed_bid_id', 'company_id'], 'tender_alt_scope_idx');
        });
        Schema::create('tender_alternative_evidence', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('alternative_id')->constrained('tender_alternatives')->restrictOnDelete();
            $table->uuid('file_version_id');
            $table->foreign('file_version_id', 'tender_alt_evidence_file_fk')->references('file_version_id')->on('controlled_file_versions')->restrictOnDelete();
            $table->uuid('uploaded_by_customer_account_id');
            $table->foreign('uploaded_by_customer_account_id', 'tender_alt_evidence_uploader_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('bid_business_version');
            $table->string('command_id', 128)->unique();
            $table->timestampTz('created_at');
            $table->unique(['alternative_id', 'file_version_id'], 'tender_alt_evidence_file_unique');
        });
        Schema::create('tender_alternative_events', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('alternative_id')->constrained('tender_alternatives')->restrictOnDelete();
            $table->unsignedInteger('alternative_version');
            $table->string('event_type', 32);
            $table->string('status', 32);
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('bid_business_version');
            $table->uuid('configuration_id')->nullable();
            $table->foreign('configuration_id', 'tender_alt_event_configuration_fk')->references('id')->on('tender_evaluation_configurations')->restrictOnDelete();
            $table->unsignedInteger('configuration_business_version')->nullable();
            $table->uuid('actor_customer_account_id');
            $table->foreign('actor_customer_account_id', 'tender_alt_event_actor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('actor_role_reference', 128);
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->unique(['alternative_id', 'alternative_version'], 'tender_alt_event_version_unique');
            $table->index(['alternative_id', 'created_at'], 'tender_alt_event_history_idx');
        });
        Schema::create('tender_alternative_assessments', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('alternative_id')->constrained('tender_alternatives')->restrictOnDelete();
            $table->foreignUuid('configuration_id')->constrained('tender_evaluation_configurations')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->uuid('assessor_customer_account_id');
            $table->foreign('assessor_customer_account_id', 'tender_alt_assessor_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('assessor_role_reference', 128);
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('bid_business_version');
            $table->unsignedInteger('configuration_business_version');
            $table->unsignedInteger('assessment_version');
            $table->unsignedInteger('alternative_version');
            $table->string('decision', 24);
            $table->text('reason');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->unique(['alternative_id', 'configuration_id', 'assessor_customer_account_id'], 'tender_alt_assessment_once_member');
        });
        Schema::create('tender_alternative_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('alternative_id')->constrained('tender_alternatives')->restrictOnDelete();
            $table->foreignUuid('configuration_id')->constrained('tender_evaluation_configurations')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->uuid('decided_by_customer_account_id');
            $table->foreign('decided_by_customer_account_id', 'tender_alt_decider_fk')->references('id')->on('customer_accounts')->restrictOnDelete();
            $table->string('decider_role_reference', 128);
            $table->unsignedInteger('package_business_version');
            $table->unsignedInteger('bid_business_version');
            $table->unsignedInteger('configuration_business_version');
            $table->unsignedInteger('alternative_version');
            $table->string('decision', 24);
            $table->text('reason');
            $table->string('command_id', 128)->unique();
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->unique('alternative_id', 'tender_alt_decision_once');
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            foreach (self::TABLES as $name) {
                DB::unprepared("CREATE TRIGGER {$name}_immutable_update BEFORE UPDATE ON {$name} BEGIN SELECT RAISE(ABORT, 'Tender alternative history is immutable'); END");
                DB::unprepared("CREATE TRIGGER {$name}_immutable_delete BEFORE DELETE ON {$name} BEGIN SELECT RAISE(ABORT, 'Tender alternative history is immutable'); END");
            }
        } elseif (in_array($driver, ['mysql', 'mariadb'], true)) {
            foreach (self::TABLES as $name) {
                DB::unprepared("CREATE TRIGGER {$name}_immutable_update BEFORE UPDATE ON {$name} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender alternative history is immutable'");
                DB::unprepared("CREATE TRIGGER {$name}_immutable_delete BEFORE DELETE ON {$name} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender alternative history is immutable'");
            }
        } elseif ($driver === 'pgsql') {
            DB::unprepared("CREATE OR REPLACE FUNCTION tender_alternative_reject_history_change() RETURNS trigger LANGUAGE plpgsql AS \$\$ BEGIN RAISE EXCEPTION 'Tender alternative history is immutable'; RETURN OLD; END; \$\$");
            foreach (self::TABLES as $name) {
                DB::unprepared("CREATE TRIGGER {$name}_immutable_update BEFORE UPDATE OR DELETE ON {$name} FOR EACH ROW EXECUTE FUNCTION tender_alternative_reject_history_change()");
            }
        } else {
            throw new RuntimeException('Tender alternative immutability requires MySQL, MariaDB, PostgreSQL, or SQLite.');
        }
    }

    public function down(): void
    {
        if (DB::connection()->getDriverName() === 'pgsql') {
            foreach (self::TABLES as $name) {
                DB::unprepared("DROP TRIGGER IF EXISTS {$name}_immutable_update ON {$name}");
            }
            DB::unprepared('DROP FUNCTION IF EXISTS tender_alternative_reject_history_change()');
        } else {
            foreach (self::TABLES as $name) {
                DB::unprepared('DROP TRIGGER IF EXISTS '.$name.'_immutable_update');
                DB::unprepared('DROP TRIGGER IF EXISTS '.$name.'_immutable_delete');
            }
        }
        foreach (self::TABLES as $name) {
            Schema::dropIfExists($name);
        }
        Schema::table('tender_evaluation_configurations', function (Blueprint $table): void {
            $table->dropForeign('tender_alt_authority_account_fk');
            $table->dropColumn(['alternative_minimum_assessments', 'alternative_decision_authority_account_id']);
        });
        Schema::table('tender_packages', function (Blueprint $table): void {
            $table->dropColumn('alternatives_allowed');
        });
    }
};
