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
            $table->unsignedInteger('inspection_number')->nullable()->after('id');
            $table->unique(['contract_id', 'inspection_number'], 'site_ir_contract_number_unique');
        });

        DB::statement('ALTER TABLE site_inspection_requests ADD CONSTRAINT site_ir_number_positive CHECK (inspection_number IS NULL OR inspection_number > 0)');
        DB::unprepared("CREATE TRIGGER site_inspection_number_immutable_update BEFORE UPDATE ON site_inspection_requests FOR EACH ROW BEGIN IF NOT (NEW.inspection_number <=> OLD.inspection_number) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Site inspection number is immutable'; END IF; END");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_inspection_number_immutable_update');
        DB::statement('ALTER TABLE site_inspection_requests DROP CHECK site_ir_number_positive');
        Schema::table('site_inspection_requests', function (Blueprint $table): void {
            // Preserve a supporting index for the existing contract_id foreign key.
            $table->index('contract_id', 'site_ir_contract_id_idx');
            $table->dropUnique('site_ir_contract_number_unique');
            $table->dropColumn('inspection_number');
        });
    }
};
