<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('contract_work_items', function (Blueprint $table): void {
            $table->decimal('contracted_quantity', 30, 9)->nullable()->after('unit');
        });

        DB::unprepared("CREATE TRIGGER contract_work_item_signed_quantity_validate_insert BEFORE INSERT ON contract_work_items FOR EACH ROW BEGIN IF NEW.contracted_quantity IS NOT NULL AND NEW.contracted_quantity <= 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Signed Contract work-item quantity must be positive'; END IF; END");
        DB::unprepared("CREATE TRIGGER contract_work_item_signed_quantity_immutable_update BEFORE UPDATE ON contract_work_items FOR EACH ROW BEGIN IF NOT (NEW.contracted_quantity <=> OLD.contracted_quantity) THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Signed Contract work-item quantity is immutable'; END IF; END");
        DB::unprepared("CREATE TRIGGER contract_work_item_signed_quantity_immutable_delete BEFORE DELETE ON contract_work_items FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Signed Contract work items are immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS contract_work_item_signed_quantity_immutable_delete');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_work_item_signed_quantity_immutable_update');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_work_item_signed_quantity_validate_insert');
        Schema::table('contract_work_items', function (Blueprint $table): void {
            $table->dropColumn('contracted_quantity');
        });
    }
};
