<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payment_ipc_claim_qs_decisions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('claim_id')->unique()->constrained('payment_ipc_claims')->restrictOnDelete();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('target_business_version');
            $table->unsignedInteger('target_concurrency_version');
            $table->decimal('certified_quantity', 30, 9);
            $table->text('reduction_reason')->nullable();
            $table->foreignUuid('qs_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->unsignedInteger('business_version')->default(1);
            $table->timestampTz('decided_at');
            $table->timestamps();
        });

        Schema::create('payment_ipc_claim_qs_commands', function (Blueprint $table): void {
            $table->string('command_id', 128)->primary();
            $table->foreignUuid('decision_id')->constrained('payment_ipc_claim_qs_decisions')->restrictOnDelete();
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->char('command_fingerprint', 64);
            $table->json('result');
            $table->timestampTz('created_at');
        });

        foreach (['payment_ipc_claim_qs_decisions', 'payment_ipc_claim_qs_commands'] as $table) {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC QS history is immutable'");
            DB::unprepared("CREATE TRIGGER {$table}_immutable_delete BEFORE DELETE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Payment IPC QS history is immutable'");
        }
    }

    public function down(): void
    {
        foreach (['payment_ipc_claim_qs_commands', 'payment_ipc_claim_qs_decisions'] as $table) {
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_update");
            DB::unprepared("DROP TRIGGER IF EXISTS {$table}_immutable_delete");
        }

        Schema::dropIfExists('payment_ipc_claim_qs_commands');
        Schema::dropIfExists('payment_ipc_claim_qs_decisions');
    }
};
