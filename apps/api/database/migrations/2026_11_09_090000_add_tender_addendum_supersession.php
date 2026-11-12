<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $this->dropImmutabilityTriggers();
        Schema::table('tender_addenda', function (Blueprint $table): void {
            $table->foreignUuid('supersedes_addendum_id')->nullable()->after('source_response_version')
                ->constrained('tender_addenda')->restrictOnDelete();
            $table->unique('supersedes_addendum_id', 'tender_addendum_single_successor_unique');
        });
        $this->createImmutabilityTriggers();
    }

    public function down(): void
    {
        $this->dropImmutabilityTriggers();
        Schema::table('tender_addenda', function (Blueprint $table): void {
            $table->dropForeign(['supersedes_addendum_id']);
            $table->dropUnique('tender_addendum_single_successor_unique');
            $table->dropColumn('supersedes_addendum_id');
        });
        $this->createImmutabilityTriggers();
    }

    private function dropImmutabilityTriggers(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS tender_addenda_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS tender_addenda_immutable_delete');
    }

    private function createImmutabilityTriggers(): void
    {
        if (DB::connection()->getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER tender_addenda_immutable_update BEFORE UPDATE ON tender_addenda BEGIN SELECT RAISE(ABORT, 'Tender addendum records are immutable'); END");
            DB::unprepared("CREATE TRIGGER tender_addenda_immutable_delete BEFORE DELETE ON tender_addenda BEGIN SELECT RAISE(ABORT, 'Tender addendum records are immutable'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER tender_addenda_immutable_update BEFORE UPDATE ON tender_addenda FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender addendum records are immutable'");
        DB::unprepared("CREATE TRIGGER tender_addenda_immutable_delete BEFORE DELETE ON tender_addenda FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender addendum records are immutable'");
    }
};
