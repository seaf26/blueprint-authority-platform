<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_addendum_recipients', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('addendum_id')->constrained('tender_addenda')->restrictOnDelete();
            $table->foreignUuid('tender_package_id')->constrained('tender_packages')->restrictOnDelete();
            $table->foreignUuid('project_id')->constrained('projects')->restrictOnDelete();
            $table->foreignUuid('company_id')->constrained('companies')->restrictOnDelete();
            $table->timestampTz('created_at');
            $table->unique(['addendum_id', 'company_id'], 'tender_addendum_recipient_unique');
            $table->index(['tender_package_id', 'company_id'], 'tender_addendum_recipient_scope_idx');
        });

        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER tender_addendum_recipients_immutable_update BEFORE UPDATE ON tender_addendum_recipients BEGIN SELECT RAISE(ABORT, 'Tender addendum recipients are immutable'); END");
            DB::unprepared("CREATE TRIGGER tender_addendum_recipients_immutable_delete BEFORE DELETE ON tender_addendum_recipients BEGIN SELECT RAISE(ABORT, 'Tender addendum recipients are immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER tender_addendum_recipients_immutable_update BEFORE UPDATE ON tender_addendum_recipients FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender addendum recipients are immutable'");
        DB::unprepared("CREATE TRIGGER tender_addendum_recipients_immutable_delete BEFORE DELETE ON tender_addendum_recipients FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender addendum recipients are immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS tender_addendum_recipients_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_addendum_recipients_immutable_delete');
        Schema::dropIfExists('tender_addendum_recipients');
    }
};
