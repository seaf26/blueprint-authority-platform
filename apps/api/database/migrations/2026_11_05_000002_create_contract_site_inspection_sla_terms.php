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
            $table->enum('inspection_class', ['standard', 'complex'])->nullable();
        });

        Schema::create('contract_site_inspection_sla_terms', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('contract_id')->constrained('contracts')->restrictOnDelete();
            $table->unsignedInteger('contract_business_version');
            $table->unsignedInteger('terms_version');
            $table->decimal('standard_hours', 8, 3);
            $table->decimal('complex_hours', 8, 3);
            $table->timestampTz('created_at');

            $table->unique(['contract_id', 'contract_business_version', 'terms_version'], 'cssit_version_uq');
        });

        DB::unprepared("CREATE TRIGGER contract_site_inspection_sla_terms_positive_insert BEFORE INSERT ON contract_site_inspection_sla_terms FOR EACH ROW BEGIN IF NEW.standard_hours <= 0 OR NEW.complex_hours <= 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract Site inspection SLA hours must be positive'; END IF; END");
        DB::unprepared("CREATE TRIGGER contract_site_inspection_sla_terms_positive_update BEFORE UPDATE ON contract_site_inspection_sla_terms FOR EACH ROW BEGIN IF NEW.standard_hours <= 0 OR NEW.complex_hours <= 0 THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract Site inspection SLA hours must be positive'; END IF; END");
        DB::unprepared("CREATE TRIGGER contract_site_inspection_sla_terms_no_update BEFORE UPDATE ON contract_site_inspection_sla_terms FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract Site inspection SLA terms are immutable'");
        DB::unprepared("CREATE TRIGGER contract_site_inspection_sla_terms_no_delete BEFORE DELETE ON contract_site_inspection_sla_terms FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Contract Site inspection SLA terms are immutable'");
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS contract_site_inspection_sla_terms_no_delete');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_site_inspection_sla_terms_no_update');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_site_inspection_sla_terms_positive_update');
        DB::unprepared('DROP TRIGGER IF EXISTS contract_site_inspection_sla_terms_positive_insert');
        Schema::dropIfExists('contract_site_inspection_sla_terms');
        Schema::table('contract_work_items', function (Blueprint $table): void {
            $table->dropColumn('inspection_class');
        });
    }
};
