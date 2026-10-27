<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customer_accounts', function (Blueprint $table): void {
            $table->json('company_capabilities')->nullable();
        });

        Schema::table('company_subscriptions', function (Blueprint $table): void {
            $table->unique('company_id', 'company_subscription_one_per_company');
        });

        Schema::create('company_subscription_acceptances', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_subscription_id')->constrained('company_subscriptions', 'id', 'fk_acceptance_subscription')->restrictOnDelete();
            $table->foreignUuid('platform_plan_version_id')->constrained('platform_plan_versions', 'id', 'fk_acceptance_plan_version')->restrictOnDelete();
            $table->foreignUuid('accepted_by_customer_account_id')->constrained('customer_accounts', 'id', 'fk_acceptance_account')->restrictOnDelete();
            $table->timestampTz('accepted_at');
            $table->timestamps();
            $table->unique(['company_subscription_id', 'platform_plan_version_id'], 'company_subscription_plan_acceptance_unique');
        });

        $this->createAppendOnlyTriggers(DB::connection()->getDriverName());
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS company_subscription_acceptances_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS company_subscription_acceptances_immutable_delete');
        Schema::dropIfExists('company_subscription_acceptances');
        Schema::table('company_subscriptions', function (Blueprint $table): void {
            $table->dropUnique('company_subscription_one_per_company');
        });
        Schema::table('customer_accounts', function (Blueprint $table): void {
            $table->dropColumn('company_capabilities');
        });
    }

    private function createAppendOnlyTriggers(string $driver): void
    {
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Company subscription acceptance history requires MySQL or SQLite trigger support.');
        }
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER company_subscription_acceptances_immutable_update BEFORE UPDATE ON company_subscription_acceptances BEGIN SELECT RAISE(ABORT, 'Plan acceptance is append only'); END");
            DB::unprepared("CREATE TRIGGER company_subscription_acceptances_immutable_delete BEFORE DELETE ON company_subscription_acceptances BEGIN SELECT RAISE(ABORT, 'Plan acceptance is append only'); END");

            return;
        }
        DB::unprepared("CREATE TRIGGER company_subscription_acceptances_immutable_update BEFORE UPDATE ON company_subscription_acceptances FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Plan acceptance is append only'");
        DB::unprepared("CREATE TRIGGER company_subscription_acceptances_immutable_delete BEFORE DELETE ON company_subscription_acceptances FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Plan acceptance is append only'");
    }
};
