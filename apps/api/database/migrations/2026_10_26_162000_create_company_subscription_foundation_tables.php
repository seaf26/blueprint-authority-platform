<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('platform_plans', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('code', 64)->unique();
            $table->timestamps();
        });

        Schema::create('platform_plan_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('platform_plan_id')->constrained('platform_plans', 'id', 'fk_plan_version_plan')->restrictOnDelete();
            $table->unsignedInteger('version');
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->unsignedSmallInteger('interval_count');
            $table->string('interval_unit', 16);
            $table->json('entitlements');
            $table->timestamps();
            $table->unique(['platform_plan_id', 'version'], 'platform_plan_version_unique');
        });

        Schema::create('company_subscriptions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies', 'id', 'fk_company_sub_company')->restrictOnDelete();
            $table->foreignUuid('current_plan_version_id')->constrained('platform_plan_versions', 'id', 'fk_company_sub_plan_version')->restrictOnDelete();
            $table->enum('state', ['draft', 'pending', 'active', 'expired', 'cancelled']);
            $table->unsignedInteger('business_version');
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['company_id', 'state'], 'company_subscription_state_idx');
        });

        Schema::create('company_subscription_periods', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_subscription_id')->constrained('company_subscriptions', 'id', 'fk_period_subscription')->restrictOnDelete();
            $table->foreignUuid('platform_plan_version_id')->constrained('platform_plan_versions', 'id', 'fk_period_plan_version')->restrictOnDelete();
            $table->timestampTz('starts_at');
            $table->timestampTz('ends_at');
            $table->enum('state', ['pending', 'verified', 'expired', 'cancelled']);
            $table->unsignedInteger('record_version');
            $table->timestamps();
            $table->index(['company_subscription_id', 'starts_at', 'ends_at'], 'subscription_period_window_idx');
        });

        Schema::create('platform_subscription_ledger_entries', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies', 'id', 'fk_platform_sub_company')->restrictOnDelete();
            $table->foreignUuid('company_subscription_id')->constrained('company_subscriptions', 'id', 'fk_platform_sub_subscription')->restrictOnDelete();
            $table->foreignUuid('subscription_period_id')->nullable()->constrained('company_subscription_periods', 'id', 'fk_platform_sub_period')->restrictOnDelete();
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->enum('state', ['pending', 'verified', 'failed', 'refunded']);
            $table->string('idempotency_key', 128)->unique();
            $table->string('provider_key', 32)->nullable();
            $table->string('provider_reference', 128)->nullable();
            $table->timestampTz('occurred_at');
            $table->timestamps();
            $table->unique(['provider_key', 'provider_reference'], 'platform_subscription_provider_event_unique');
            $table->index(['company_id', 'occurred_at'], 'platform_subscription_company_time_idx');
        });

        $this->createAppendOnlyTriggers(DB::connection()->getDriverName());
    }

    public function down(): void
    {
        foreach (['platform_plan_versions', 'company_subscription_periods', 'platform_subscription_ledger_entries'] as $table) {
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS '.$table.'_immutable_delete');
        }
        Schema::dropIfExists('platform_subscription_ledger_entries');
        Schema::dropIfExists('company_subscription_periods');
        Schema::dropIfExists('company_subscriptions');
        Schema::dropIfExists('platform_plan_versions');
        Schema::dropIfExists('platform_plans');
    }

    private function createAppendOnlyTriggers(string $driver): void
    {
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Subscription plan versions, periods, and ledger entries require MySQL or SQLite trigger support.');
        }
        foreach (['platform_plan_versions', 'company_subscription_periods', 'platform_subscription_ledger_entries'] as $table) {
            if ($driver === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Subscription record is append only'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Subscription record is append only'); END");

                continue;
            }
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Subscription record is append only'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Subscription record is append only'");
        }
    }
};
