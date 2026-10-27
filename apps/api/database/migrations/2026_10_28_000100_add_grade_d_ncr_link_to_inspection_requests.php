<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            $table->foreignUuid('grade_d_ncr_id')->nullable()->after('predecessor_inspection_request_id')
                ->constrained('site_ncrs', 'id', 'sir_grade_d_ncr_fk')->restrictOnDelete();
            $table->index(['grade_d_ncr_id', 'state'], 'sir_grade_d_ncr_state_idx');
        });

        DB::unprepared("CREATE TRIGGER site_inspection_grade_d_ncr_link_immutable_update BEFORE UPDATE ON site_inspection_requests FOR EACH ROW BEGIN IF NOT (NEW.grade_d_ncr_id <=> OLD.grade_d_ncr_id) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site Grade D NCR link is immutable'; END IF; END");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_inspection_grade_d_ncr_link_immutable_update');
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            $table->dropForeign('sir_grade_d_ncr_fk');
            $table->dropIndex('sir_grade_d_ncr_state_idx');
            $table->dropColumn('grade_d_ncr_id');
        });
    }
};
