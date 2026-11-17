<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        foreach (['controlled_file_upload_receipts', 'controlled_file_replacement_receipts'] as $tableName) {
            if (! Schema::hasTable($tableName) || ! Schema::hasColumn($tableName, 'command_id')) {
                continue;
            }

            Schema::table($tableName, function (Blueprint $table): void {
                $table->string('command_id', 128)->change();
            });
        }
    }

    public function down(): void
    {
        foreach (['controlled_file_upload_receipts', 'controlled_file_replacement_receipts'] as $tableName) {
            if (! Schema::hasTable($tableName) || ! Schema::hasColumn($tableName, 'command_id')) {
                continue;
            }

            Schema::table($tableName, function (Blueprint $table): void {
                $table->uuid('command_id')->change();
            });
        }
    }
};
