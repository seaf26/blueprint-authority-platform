<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('controlled_file_versions', function (Blueprint $table): void {
            $table->string('evidence_kind', 64)->nullable()->index();
            $table->date('expires_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('controlled_file_versions', function (Blueprint $table): void {
            $table->dropIndex(['evidence_kind']);
            $table->dropColumn(['evidence_kind', 'expires_at']);
        });
    }
};
