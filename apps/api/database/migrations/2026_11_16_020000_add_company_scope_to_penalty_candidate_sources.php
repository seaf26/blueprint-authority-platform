<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /** @var array<string,array{index:string,update_trigger:string,trigger_message:string}> */
    private const TABLES = [
        'penalty_shop_drawing_candidate_sources' => ['index' => 'penalty_drawing_candidate_company_idx', 'update_trigger' => 'penalty_drawing_candidate_immutable_update', 'trigger_message' => 'Penalty shop-drawing source history is append-only'],
        'penalty_ncr_deadline_candidate_sources' => ['index' => 'penalty_ncr_deadline_company_idx', 'update_trigger' => 'penalty_ncr_deadline_immutable_update', 'trigger_message' => 'Penalty NCR deadline source history is append-only'],
    ];

    public function up(): void
    {
        foreach (self::TABLES as $tableName => $settings) {
            if (! Schema::hasTable($tableName)) {
                continue;
            }

            if (! Schema::hasColumn($tableName, 'company_id')) {
                Schema::table($tableName, function (Blueprint $table) use ($settings): void {
                    $table->uuid('company_id')->nullable()->after('project_id');
                    $table->index('company_id', $settings['index']);
                });
            } elseif (! Schema::hasIndex($tableName, $settings['index'])) {
                Schema::table($tableName, function (Blueprint $table) use ($settings): void {
                    $table->index('company_id', $settings['index']);
                });
            }

            DB::unprepared('DROP TRIGGER IF EXISTS '.$settings['update_trigger']);
            try {
                foreach (DB::table($tableName)->whereNull('company_id')->get(['source_event_id']) as $source) {
                    $companyId = DB::table('outbox_messages')
                        ->where('event_id', $source->source_event_id)
                        ->value('scope_company_id');

                    if (! is_string($companyId) || $companyId === '') {
                        throw new RuntimeException("Cannot restore company scope for {$tableName} source {$source->source_event_id}.");
                    }

                    DB::table($tableName)
                        ->where('source_event_id', $source->source_event_id)
                        ->update(['company_id' => $companyId]);
                }

                if (DB::table($tableName)->whereNull('company_id')->exists()) {
                    throw new RuntimeException("Cannot leave an unscoped row in {$tableName}.");
                }

                Schema::table($tableName, function (Blueprint $table): void {
                    $table->uuid('company_id')->nullable(false)->change();
                });
            } finally {
                $message = str_replace("'", "\\'", $settings['trigger_message']);
                if (DB::connection()->getDriverName() === 'sqlite') {
                    DB::unprepared("CREATE TRIGGER {$settings['update_trigger']} BEFORE UPDATE ON {$tableName} BEGIN SELECT RAISE(ABORT, '{$message}'); END");
                } else {
                    DB::unprepared("CREATE TRIGGER {$settings['update_trigger']} BEFORE UPDATE ON {$tableName} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = '{$message}'");
                }
            }
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $tableName => $settings) {
            if (! Schema::hasTable($tableName) || ! Schema::hasColumn($tableName, 'company_id')) {
                continue;
            }

            Schema::table($tableName, function (Blueprint $table) use ($settings, $tableName): void {
                if (Schema::hasIndex($tableName, $settings['index'])) {
                    $table->dropIndex($settings['index']);
                }
                $table->dropColumn('company_id');
            });
        }
    }
};
