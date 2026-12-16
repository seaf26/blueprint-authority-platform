<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Owner decision 16 Dec 2026: a designer may ask to delete a drawing that has no approved revision and was never
 * sent in a transmittal; the consultant project director approves or rejects. Drawings are never erased (every
 * related table restricts deletes), so an approved delete hides the drawing and keeps it in the history.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('design_drawings', function (Blueprint $table): void {
            $table->uuid('removal_requested_by_customer_account_id')->nullable()->after('cad_reference');
            $table->string('removal_reason', 500)->nullable()->after('removal_requested_by_customer_account_id');
            $table->timestampTz('removal_requested_at')->nullable()->after('removal_reason');
            $table->uuid('removed_by_customer_account_id')->nullable()->after('removal_requested_at');
            $table->timestampTz('removed_at')->nullable()->after('removed_by_customer_account_id');
            $table->index(['project_id', 'removed_at'], 'design_drawings_removed_lookup');
        });
    }

    public function down(): void
    {
        Schema::table('design_drawings', function (Blueprint $table): void {
            $table->dropIndex('design_drawings_removed_lookup');
            $table->dropColumn([
                'removal_requested_by_customer_account_id',
                'removal_reason',
                'removal_requested_at',
                'removed_by_customer_account_id',
                'removed_at',
            ]);
        });
    }
};
