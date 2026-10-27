<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('design_drawing_revisions', function (Blueprint $table): void {
            // Nullable for legacy rows; new evidence-bound revisions always snapshot both values.
            $table->uuid('evidence_uploader_actor_id')->nullable()->after('uploader_company_id');
            $table->timestampTz('evidence_uploaded_at')->nullable()->after('evidence_uploader_actor_id');
        });
    }

    public function down(): void
    {
        Schema::table('design_drawing_revisions', function (Blueprint $table): void {
            $table->dropColumn(['evidence_uploader_actor_id', 'evidence_uploaded_at']);
        });
    }
};
