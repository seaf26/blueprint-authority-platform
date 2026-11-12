<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /** @var array<string, string> */
    private const UPDATE_TRIGGERS = [
        'tender_prequalification_attempts_immutable_update' => 'tender_prequalification_attempts',
        'tender_prequalification_decisions_immutable_update' => 'tender_prequalification_decisions',
    ];

    public function up(): void
    {
        $driver = DB::connection()->getDriverName();
        if (! in_array($driver, ['mysql', 'mariadb', 'sqlite'], true)) {
            throw new RuntimeException('Tender prequalification requirements version backfill requires MySQL, MariaDB, or SQLite.');
        }

        $unmappedAttempt = DB::table('tender_prequalification_attempts as attempt')
            ->leftJoin('tender_prequalification_configurations as configuration', 'configuration.tender_package_id', '=', 'attempt.tender_package_id')
            ->whereNull('attempt.requirements_version_id')
            ->whereNull('configuration.id')
            ->orderBy('attempt.id')
            ->first(['attempt.id as attempt_id', 'attempt.tender_package_id']);

        if ($unmappedAttempt !== null) {
            throw new RuntimeException(sprintf(
                'Cannot backfill tender prequalification requirements versions: attempt %s for package %s has no configuration.',
                $unmappedAttempt->attempt_id,
                $unmappedAttempt->tender_package_id,
            ));
        }

        $droppedTriggers = [];

        try {
            foreach (self::UPDATE_TRIGGERS as $trigger => $table) {
                DB::unprepared('DROP TRIGGER IF EXISTS '.$trigger);
                $droppedTriggers[$table] = true;
            }

            $legacyAttempts = DB::table('tender_prequalification_attempts')
                ->whereNull('requirements_version_id')
                ->orderBy('id')
                ->get(['id', 'tender_package_id']);

            foreach ($legacyAttempts as $attempt) {
                $requirementsVersionId = DB::table('tender_prequalification_configurations')
                    ->where('tender_package_id', $attempt->tender_package_id)
                    ->value('id');

                if ($requirementsVersionId === null) {
                    throw new RuntimeException(sprintf(
                        'Cannot backfill tender prequalification requirements versions: attempt %s for package %s has no configuration.',
                        $attempt->id,
                        $attempt->tender_package_id,
                    ));
                }

                DB::table('tender_prequalification_attempts')
                    ->where('id', $attempt->id)
                    ->whereNull('requirements_version_id')
                    ->update(['requirements_version_id' => $requirementsVersionId]);
            }

            $legacyDecisions = DB::table('tender_prequalification_decisions')
                ->whereNull('requirements_version_id')
                ->orderBy('id')
                ->get(['id', 'attempt_id']);

            foreach ($legacyDecisions as $decision) {
                $requirementsVersionId = DB::table('tender_prequalification_attempts')
                    ->where('id', $decision->attempt_id)
                    ->value('requirements_version_id');

                if ($requirementsVersionId === null) {
                    continue;
                }

                DB::table('tender_prequalification_decisions')
                    ->where('id', $decision->id)
                    ->whereNull('requirements_version_id')
                    ->update(['requirements_version_id' => $requirementsVersionId]);
            }
        } finally {
            foreach (self::UPDATE_TRIGGERS as $trigger => $table) {
                if (isset($droppedTriggers[$table])) {
                    $this->createUpdateTrigger($table, $driver);
                }
            }
        }
    }

    public function down(): void {}

    private function createUpdateTrigger(string $table, string $driver): void
    {
        if ($driver === 'sqlite') {
            DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} BEGIN SELECT RAISE(ABORT, 'Tender prequalification history is append-only'); END");

            return;
        }

        DB::unprepared("CREATE TRIGGER {$table}_immutable_update BEFORE UPDATE ON {$table} FOR EACH ROW SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'Tender prequalification history is append-only'");
    }
};
