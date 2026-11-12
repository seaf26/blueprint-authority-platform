<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use RuntimeException;

return new class extends Migration
{
    private const TABLE = 'penalty_ncr_deadline_pending_events';

    private const INDEX = 'penalty_ncr_pending_event_key_uq';

    /** @var list<string> */
    private const IDENTITY_COLUMNS = [
        'ncr_record_id', 'ncr_business_version', 'deadline_record_id', 'deadline_business_version',
        'contract_record_id', 'contract_business_version', 'rule_record_id', 'rule_business_version',
    ];

    public function up(): void
    {
        Schema::table(self::TABLE, function (Blueprint $table): void {
            $table->dropUnique(self::INDEX);
            $table->unique(self::IDENTITY_COLUMNS, self::INDEX);
        });
    }

    public function down(): void
    {
        $legacyColumns = [
            'ncr_record_id', 'deadline_record_id', 'deadline_business_version',
            'contract_record_id', 'contract_business_version', 'rule_record_id', 'rule_business_version',
        ];
        if (DB::table(self::TABLE)->select($legacyColumns)->groupBy($legacyColumns)->havingRaw('COUNT(*) > 1')->exists()) {
            throw new RuntimeException('Cannot restore the previous Pending event identity without collapsing distinct NCR versions.');
        }

        Schema::table(self::TABLE, function (Blueprint $table) use ($legacyColumns): void {
            $table->dropUnique(self::INDEX);
            $table->unique($legacyColumns, self::INDEX);
        });
    }
};
