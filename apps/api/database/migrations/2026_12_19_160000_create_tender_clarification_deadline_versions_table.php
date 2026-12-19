<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

// Owner request 19 Dec 2026: the question deadline can be moved. The published configuration stays unchanged; each
// extension is appended here, like the bid deadline history.
// No database triggers: the live database account may not create them (MySQL binary logging), so the history is
// append-only in the code (ExtendTenderQuestionDeadline only inserts).
return new class extends Migration
{
    public function up(): void
    {
        // The first release attempt on 19 Dec 2026 created this table, then failed before it was recorded; it is empty.
        Schema::dropIfExists('tender_clarification_deadline_versions');
        Schema::create('tender_clarification_deadline_versions', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages', indexName: 'tcdv_package_foreign')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects', indexName: 'tcdv_project_foreign')->restrictOnDelete();
            $table->timestampTz('deadline_at');
            $table->string('reason', 1000);
            $table->foreignUuid('actor_customer_account_id')->constrained('customer_accounts', indexName: 'tcdv_actor_foreign')->restrictOnDelete();
            $table->string('role_reference', 128);
            $table->string('command_id', 128)->unique('tcdv_command_unique');
            $table->char('command_fingerprint', 64);
            $table->timestampTz('created_at');
            $table->index(['tender_package_id', 'deadline_at'], 'tcdv_package_deadline_index');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tender_clarification_deadline_versions');
    }
};
