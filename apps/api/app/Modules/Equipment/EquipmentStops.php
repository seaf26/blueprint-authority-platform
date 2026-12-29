<?php

namespace App\Modules\Equipment;

use Carbon\CarbonInterface;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use stdClass;

/**
 * The one place that opens and closes a breakdown (spec 376), used by the site's report, by "mark as fixed" and by the
 * machine's own form, so a machine is "stopped" exactly while it has an open breakdown. Call inside a transaction that
 * holds the machine's lock; the caller writes the machine's own status.
 */
final readonly class EquipmentStops
{
    public function openOf(string $machineId): ?stdClass
    {
        return DB::table('equipment_breakdowns')->where('open_machine_id', $machineId)->lockForUpdate()->first();
    }

    /** @return string the new breakdown's id */
    public function open(stdClass $machine, string $accountId, string $stepKind, ?string $stepId = null, ?string $note = null, ?CarbonInterface $savedAt = null): string
    {
        $id = (string) Str::uuid();
        $now = now();
        DB::table('equipment_breakdowns')->insert([
            'id' => $id, 'company_id' => $machine->company_id, 'machine_id' => $machine->id, 'open_machine_id' => $machine->id,
            'contract_id' => $machine->contract_id, 'rented' => $machine->ownership === 'rented', 'rented_from' => $machine->rented_from,
            'state' => 'open', 'stopped_at' => $now, 'reported_by_account_id' => $accountId, 'reported_at' => $now,
            'record_version' => 1, 'created_at' => $now, 'updated_at' => $now,
        ]);
        $this->step($id, (string) $machine->company_id, $stepKind, $accountId, $note, null, $stepId, $savedAt);

        return $id;
    }

    /** @param 'fixed'|'off-list' $state */
    public function close(stdClass $breakdown, string $state, string $accountId, ?string $note = null, ?CarbonInterface $at = null): void
    {
        DB::table('equipment_breakdowns')->where('id', $breakdown->id)->update([
            'state' => $state, 'open_machine_id' => null, 'closed_at' => $at ?? now(), 'closed_by_account_id' => $accountId,
            'record_version' => (int) $breakdown->record_version + 1, 'updated_at' => now(),
        ]);
        $this->step((string) $breakdown->id, (string) $breakdown->company_id, $state, $accountId, $note);
    }

    public function step(string $breakdownId, string $companyId, string $kind, string $accountId, ?string $note = null, ?string $detail = null, ?string $id = null, ?CarbonInterface $savedAt = null): string
    {
        $id ??= (string) Str::uuid();
        DB::table('equipment_breakdown_steps')->insert([
            'id' => $id, 'breakdown_id' => $breakdownId, 'company_id' => $companyId, 'kind' => $kind, 'note' => $note, 'detail' => $detail,
            'position' => 1 + (int) DB::table('equipment_breakdown_steps')->where('breakdown_id', $breakdownId)->max('position'),
            'by_account_id' => $accountId, 'at' => now(), 'saved_on_phone_at' => $savedAt?->utc(),
        ]);

        return $id;
    }
}
