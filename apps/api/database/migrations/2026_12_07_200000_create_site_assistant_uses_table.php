<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Spec 301: one append-only row per Site Assistant call, so spend per company is visible and capped.
        // No prompt text, photo or answer is stored here.
        Schema::create('site_assistant_uses', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->foreignUuid('customer_account_id')->constrained('customer_accounts')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->uuid('contract_id');
            $table->string('purpose', 32);
            $table->string('outcome', 16);
            $table->string('model', 64);
            $table->unsignedInteger('input_tokens');
            $table->unsignedInteger('output_tokens');
            $table->unsignedInteger('cache_read_tokens');
            $table->timestampTz('occurred_at');
            $table->index(['company_id', 'occurred_at'], 'site_assistant_uses_company_time');
        });

        if (DB::getDriverName() === 'mysql') {
            DB::unprepared("CREATE TRIGGER site_assistant_uses_immutable_update BEFORE UPDATE ON site_assistant_uses FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Assistant usage is immutable'");
            DB::unprepared("CREATE TRIGGER site_assistant_uses_immutable_delete BEFORE DELETE ON site_assistant_uses FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Assistant usage is immutable'");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'mysql') {
            DB::unprepared('DROP TRIGGER IF EXISTS site_assistant_uses_immutable_update');
            DB::unprepared('DROP TRIGGER IF EXISTS site_assistant_uses_immutable_delete');
        }
        Schema::dropIfExists('site_assistant_uses');
    }
};
