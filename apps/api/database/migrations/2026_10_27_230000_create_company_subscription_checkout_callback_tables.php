<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('company_subscription_checkout_requests', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies', 'id', 'fk_subscription_checkout_company')->restrictOnDelete();
            $table->foreignUuid('company_subscription_id')->constrained('company_subscriptions', 'id', 'fk_subscription_checkout_subscription')->restrictOnDelete();
            $table->foreignUuid('platform_plan_version_id')->constrained('platform_plan_versions', 'id', 'fk_subscription_checkout_plan_version')->restrictOnDelete();
            $table->string('idempotency_key', 128);
            $table->string('provider_key', 32);
            $table->string('provider_order_reference', 128)->unique('subscription_checkout_provider_order_unique');
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->timestampTz('requested_at');
            $table->timestamps();
            $table->unique(['company_id', 'idempotency_key'], 'subscription_checkout_company_idempotency_unique');
            $table->index(['company_id', 'requested_at'], 'subscription_checkout_company_time_idx');
        });

        Schema::table('company_subscription_periods', function (Blueprint $table): void {
            $table->foreignUuid('checkout_request_id')->nullable()->unique('subscription_period_checkout_unique')
                ->constrained('company_subscription_checkout_requests', 'id', 'fk_subscription_period_checkout')->restrictOnDelete();
        });

        Schema::create('company_subscription_provider_callbacks', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('checkout_request_id')->nullable()->constrained('company_subscription_checkout_requests', 'id', 'fk_subscription_callback_checkout')->restrictOnDelete();
            $table->string('provider_key', 32);
            $table->string('provider_transaction_reference', 128);
            $table->string('provider_order_reference', 128)->nullable();
            $table->enum('event_kind', ['success', 'failure', 'refunded', 'voided', 'unmatched']);
            $table->unsignedBigInteger('amount_minor');
            $table->char('currency', 3);
            $table->boolean('event_success');
            $table->boolean('event_pending');
            $table->boolean('event_refunded');
            $table->boolean('event_voided');
            $table->char('payload_sha256', 64);
            $table->timestampTz('received_at');
            $table->timestamps();
            $table->unique(['provider_key', 'provider_transaction_reference', 'payload_sha256'], 'subscription_callback_exact_retry_unique');
            $table->index(['checkout_request_id', 'received_at'], 'subscription_callback_checkout_time_idx');
        });

        $this->createAppendOnlyTriggers(DB::connection()->getDriverName());
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS company_subscription_provider_callbacks_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS company_subscription_provider_callbacks_immutable_delete');
        Schema::dropIfExists('company_subscription_provider_callbacks');
        Schema::table('company_subscription_periods', function (Blueprint $table): void {
            $table->dropForeign('fk_subscription_period_checkout');
            $table->dropUnique('subscription_period_checkout_unique');
            $table->dropColumn('checkout_request_id');
        });
        Schema::dropIfExists('company_subscription_checkout_requests');
    }

    private function createAppendOnlyTriggers(string $driver): void
    {
        if (! in_array($driver, ['sqlite', 'mysql', 'mariadb'], true)) {
            throw new RuntimeException('Subscription provider callbacks require MySQL or SQLite trigger support.');
        }
        foreach (['company_subscription_checkout_requests', 'company_subscription_provider_callbacks'] as $table) {
            if ($driver === 'sqlite') {
                DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Subscription provider record is append only'); END");
                DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} BEGIN SELECT RAISE(ABORT, 'Subscription provider record is append only'); END");

                continue;
            }
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Subscription provider record is append only'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Subscription provider record is append only'");
        }
    }
};
