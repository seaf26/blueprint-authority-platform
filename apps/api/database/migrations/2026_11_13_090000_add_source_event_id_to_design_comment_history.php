<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('design_comment_history', function (Blueprint $table): void {
            $table->uuid('source_event_id')->nullable()->after('id');
        });
    }

    public function down(): void
    {
        Schema::table('design_comment_history', function (Blueprint $table): void {
            $table->dropColumn('source_event_id');
        });
    }
};
