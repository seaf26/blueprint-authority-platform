<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('design_revision_reservations', function (Blueprint $table): void {
            $table->foreignUuid('supersedes_revision_id')->nullable()->after('revision_code_normalized')
                ->constrained('design_drawing_revisions')->restrictOnDelete();
            $table->unique('supersedes_revision_id', 'design_revision_reservation_supersession_unique');
        });

        Schema::table('design_drawing_revisions', function (Blueprint $table): void {
            $table->foreignUuid('supersedes_revision_id')->nullable()->after('revision_code_normalized')
                ->constrained('design_drawing_revisions')->restrictOnDelete();
            $table->unique('supersedes_revision_id', 'design_drawing_revision_supersession_unique');
        });
    }

    public function down(): void
    {
        Schema::table('design_drawing_revisions', function (Blueprint $table): void {
            $table->dropUnique('design_drawing_revision_supersession_unique');
            $table->dropForeign(['supersedes_revision_id']);
            $table->dropColumn('supersedes_revision_id');
        });
        Schema::table('design_revision_reservations', function (Blueprint $table): void {
            $table->dropUnique('design_revision_reservation_supersession_unique');
            $table->dropForeign(['supersedes_revision_id']);
            $table->dropColumn('supersedes_revision_id');
        });
    }
};
