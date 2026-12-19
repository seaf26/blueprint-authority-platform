<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

// Owner request 19 Dec 2026: the question deadline can be moved. The published configuration stays unchanged; each
// extension is appended here, like the bid deadline history.
return new class extends Migration
{
    public function up(): void
    {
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

        $sqlite = DB::connection()->getDriverName() === 'sqlite';
        foreach (['update', 'delete'] as $action) {
            $body = $sqlite
                ? "BEGIN SELECT RAISE(ABORT, 'Tender question deadline history is immutable'); END"
                : "FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender question deadline history is immutable'";
            DB::unprepared("CREATE TRIGGER tcdv_immutable_{$action} BEFORE ".strtoupper($action)." ON tender_clarification_deadline_versions {$body}");
        }
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS tcdv_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tcdv_immutable_delete');
        Schema::dropIfExists('tender_clarification_deadline_versions');
    }
};
