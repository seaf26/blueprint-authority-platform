<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_grade_d_ncr_decisions', function (Blueprint $table): void {
            $table->foreignUuid('redo_inspection_request_id')->nullable()->after('further_instructions')
                ->constrained('site_inspection_requests', 'id', 'sgdncr_redo_ir_fk')->restrictOnDelete();
            $table->unsignedInteger('redo_inspection_business_version')->nullable()->after('redo_inspection_request_id');
        });
    }

    public function down(): void
    {
        Schema::table('site_grade_d_ncr_decisions', function (Blueprint $table): void {
            $table->dropForeign('sgdncr_redo_ir_fk');
            $table->dropColumn(['redo_inspection_request_id', 'redo_inspection_business_version']);
        });
    }
};
