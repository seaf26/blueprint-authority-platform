<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Owner decision 19 Dec 2026: a role given for the whole company covers every project, tender and contract of that
 * company. Each covered record gets its own grant that points back here, so removing the whole-company role removes them.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('scoped_access_grants', function (Blueprint $table): void {
            $table->char('derived_from_grant_id', 36)->nullable()->after('issuance_kind');
            $table->index('derived_from_grant_id', 'scoped_access_grants_derived_from_idx');
        });
    }

    public function down(): void
    {
        Schema::table('scoped_access_grants', function (Blueprint $table): void {
            $table->dropIndex('scoped_access_grants_derived_from_idx');
            $table->dropColumn('derived_from_grant_id');
        });
    }
};
