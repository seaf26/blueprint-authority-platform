<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('site_contractor_drawings', function (Blueprint $table): void {
            $table->uuid('series_id')->nullable()->after('id');
            $table->unsignedInteger('series_revision')->nullable()->after('drawing_number');
        });
        DB::unprepared(<<<'SQL'
            UPDATE site_contractor_drawings AS drawing
            JOIN (
                SELECT id, series_id, series_revision
                FROM (
                    SELECT
                        id,
                        MIN(id) OVER (
                            PARTITION BY contract_id, discipline, drawing_number
                        ) AS series_id,
                        ROW_NUMBER() OVER (
                            PARTITION BY contract_id, discipline, drawing_number
                            ORDER BY submitted_at, id
                        ) AS series_revision
                    FROM site_contractor_drawings
                ) AS ranked_drawings
            ) AS revisions ON revisions.id = drawing.id
            SET drawing.series_id = revisions.series_id,
                drawing.series_revision = revisions.series_revision
            WHERE drawing.series_id IS NULL
            SQL);
        DB::statement('ALTER TABLE site_contractor_drawings MODIFY series_id CHAR(36) NOT NULL, MODIFY series_revision INT UNSIGNED NOT NULL');
        Schema::table('site_contractor_drawings', function (Blueprint $table): void {
            $table->unique(['contract_id', 'discipline', 'drawing_number', 'series_revision'], 'site_drawing_series_revision_unique');
        });
        DB::unprepared('CREATE TRIGGER site_contractor_drawing_series_defaults BEFORE INSERT ON site_contractor_drawings FOR EACH ROW BEGIN IF NEW.series_id IS NULL THEN SET NEW.series_id = UUID(); END IF; IF NEW.series_revision IS NULL THEN SET NEW.series_revision = 1; END IF; END');
    }

    public function down(): void
    {
        DB::unprepared('DROP TRIGGER IF EXISTS site_contractor_drawing_series_defaults');
        if (! Schema::hasIndex('site_contractor_drawings', 'site_contractor_drawings_contract_id_foreign')) {
            Schema::table('site_contractor_drawings', function (Blueprint $table): void {
                $table->index('contract_id', 'site_contractor_drawings_contract_id_foreign');
            });
        }
        Schema::table('site_contractor_drawings', function (Blueprint $table): void {
            $table->dropUnique('site_drawing_series_revision_unique');
            $table->dropColumn(['series_id', 'series_revision']);
        });
    }
};
