<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tender_qualification_criteria_standards', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->unsignedInteger('version');
            $table->json('standard_document');
            $table->boolean('active')->default(false);
            $table->timestampTz('created_at');
            $table->unique(['id', 'version'], 'tender_qualification_criteria_identity_version_unique');
            $table->unique(['version'], 'tender_qualification_criteria_global_version_unique');
        });

        Schema::table('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->json('evidence_refs')->nullable()->after('score');
        });

        $driver = DB::connection()->getDriverName();
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER tender_qualification_criteria_standards_immutable_update BEFORE UPDATE ON tender_qualification_criteria_standards BEGIN SELECT RAISE(ABORT, 'Tender qualification standards are immutable'); END");
            DB::unprepared("CREATE TRIGGER tender_qualification_criteria_standards_immutable_delete BEFORE DELETE ON tender_qualification_criteria_standards BEGIN SELECT RAISE(ABORT, 'Tender qualification standards are immutable'); END");
        } elseif ($driver === 'mysql') {
            DB::unprepared("CREATE TRIGGER tender_qualification_criteria_standards_immutable_update BEFORE UPDATE ON tender_qualification_criteria_standards FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender qualification standards are immutable'");
            DB::unprepared("CREATE TRIGGER tender_qualification_criteria_standards_immutable_delete BEFORE DELETE ON tender_qualification_criteria_standards FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender qualification standards are immutable'");
        }
    }

    public function down(): void
    {
        foreach (['update', 'delete'] as $operation) {
            DB::unprepared('DROP TRIGGER IF EXISTS tender_qualification_criteria_standards_immutable_'.$operation);
        }

        Schema::table('tender_prequalification_decisions', function (Blueprint $table): void {
            $table->dropColumn('evidence_refs');
        });
        Schema::dropIfExists('tender_qualification_criteria_standards');
    }
};
