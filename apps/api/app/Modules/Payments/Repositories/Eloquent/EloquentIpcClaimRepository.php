<?php

namespace App\Modules\Payments\Repositories\Eloquent;

use App\Modules\Payments\Repositories\Contracts\IpcClaimRepository;
use Illuminate\Support\Facades\DB;

final readonly class EloquentIpcClaimRepository implements IpcClaimRepository
{
    public function commandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function claimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claims')->where('id', $claimId)->lockForUpdate()->first();
    }

    public function qsCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_qs_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function qsDecisionForClaimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claim_qs_decisions')->where('claim_id', $claimId)->lockForUpdate()->first();
    }

    public function reCommandForUpdate(string $commandId): ?object
    {
        return DB::table('payment_ipc_claim_re_commands')->where('command_id', $commandId)->lockForUpdate()->first();
    }

    public function reCertificationForClaimForUpdate(string $claimId): ?object
    {
        return DB::table('payment_ipc_claim_re_certifications')->where('claim_id', $claimId)->lockForUpdate()->first();
    }

    public function pendingQsClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $excludedSubmitterAccountId): array
    {
        $claims = DB::table('payment_ipc_claims as claim')
            ->leftJoin('payment_ipc_claim_qs_decisions as decision', 'decision.claim_id', '=', 'claim.id')
            ->join('payment_ipc_claim_lines as line', 'line.claim_id', '=', 'claim.id')
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.state', 'submitted')
            ->where('claim.submitted_by_customer_account_id', '!=', $excludedSubmitterAccountId)
            ->whereNull('decision.id')
            ->groupBy('claim.id', 'claim.business_version', 'claim.submitted_at')
            ->orderBy('claim.submitted_at')
            ->orderBy('claim.id')
            ->get([
                'claim.id as claim_id',
                'claim.business_version',
                'claim.submitted_at',
                DB::raw('CAST(SUM(line.claimed_quantity) AS CHAR) as submitted_quantity'),
            ]);

        if ($claims->isEmpty()) {
            return [];
        }

        $lineRows = DB::table('payment_ipc_claim_lines')
            ->whereIn('claim_id', $claims->pluck('claim_id')->all())
            ->orderBy('claim_id')
            ->orderBy('id')
            ->get(['claim_id', 'contract_work_item_id as work_item_id', 'unit', 'claimed_quantity as submitted_quantity', 'condition_snapshot']);

        /** @var array<string,list<object{work_item_id:string,unit:string,submitted_quantity:string,conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>}>> $linesByClaim */
        $linesByClaim = [];
        foreach ($lineRows as $line) {
            $linesByClaim[(string) $line->claim_id][] = (object) [
                'work_item_id' => $line->work_item_id,
                'unit' => $line->unit,
                'submitted_quantity' => (string) $line->submitted_quantity,
                'conditions' => $this->conditionsForSnapshot($line->condition_snapshot),
            ];
        }

        $items = [];
        foreach ($claims as $claim) {
            $claim->lines = $linesByClaim[(string) $claim->claim_id] ?? [];
            $claim->submitted_quantity = (string) $claim->submitted_quantity;
            $items[] = $claim;
        }

        return $items;
    }

    public function pendingReClaimsForContract(string $contractId, string $projectId, int $contractBusinessVersion, string $actorAccountId): array
    {
        $claims = DB::table('payment_ipc_claims as claim')
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.claim_id', '=', 'claim.id')
            ->join('payment_ipc_claim_lines as line', 'line.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_re_certifications as re', 're.claim_id', '=', 'claim.id')
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.state', 'submitted')
            ->where('claim.submitted_by_customer_account_id', '!=', $actorAccountId)
            ->where('qs.qs_customer_account_id', '!=', $actorAccountId)
            ->where('claim.state', 'submitted')
            ->whereNull('re.id')
            ->groupBy('claim.id', 'claim.business_version', 'claim.submitted_at', 'qs.certified_quantity', 'qs.decided_at')
            ->orderBy('claim.submitted_at')
            ->orderBy('claim.id')
            ->get([
                'claim.id as claim_id',
                'claim.business_version',
                'claim.submitted_at',
                DB::raw('CAST(SUM(line.claimed_quantity) AS CHAR) as submitted_quantity'),
                'qs.certified_quantity',
                'qs.decided_at as certified_at',
            ]);

        if ($claims->isEmpty()) {
            return [];
        }

        $lineRows = DB::table('payment_ipc_claim_lines as line')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'line.claim_id')
            ->join('payment_ipc_claim_qs_decisions as qs', 'qs.claim_id', '=', 'claim.id')
            ->leftJoin('payment_ipc_claim_re_certifications as re', 're.claim_id', '=', 'claim.id')
            ->where('claim.contract_id', $contractId)
            ->where('claim.project_id', $projectId)
            ->where('claim.contract_business_version', $contractBusinessVersion)
            ->where('claim.submitted_by_customer_account_id', '!=', $actorAccountId)
            ->where('qs.qs_customer_account_id', '!=', $actorAccountId)
            ->where('claim.state', 'submitted')
            ->whereNull('re.id')
            ->orderBy('line.claim_id')
            ->orderBy('line.id')
            ->get(['line.claim_id', 'line.contract_work_item_id as work_item_id', 'line.unit', 'line.claimed_quantity as submitted_quantity', 'line.condition_snapshot']);

        /** @var array<string,list<object{work_item_id:string,unit:string,submitted_quantity:string,conditions:list<array{description:string,responsibleCompanyId:string,status:'open'}>}>> $linesByClaim */
        $linesByClaim = [];
        foreach ($lineRows as $line) {
            $linesByClaim[(string) $line->claim_id][] = (object) [
                'work_item_id' => $line->work_item_id,
                'unit' => $line->unit,
                'submitted_quantity' => (string) $line->submitted_quantity,
                'conditions' => $this->conditionsForSnapshot($line->condition_snapshot),
            ];
        }

        $items = [];
        foreach ($claims as $claim) {
            $claim->lines = $linesByClaim[(string) $claim->claim_id] ?? [];
            $claim->submitted_quantity = (string) $claim->submitted_quantity;
            $claim->certified_quantity = (string) $claim->certified_quantity;
            $items[] = $claim;
        }

        return $items;
    }

    public function submittedQuantityForClaim(string $claimId): string
    {
        $row = DB::table('payment_ipc_claim_lines')
            ->where('claim_id', $claimId)
            ->selectRaw('COALESCE(SUM(claimed_quantity), 0) AS total')
            ->first();

        return (string) ($row->total ?? '0');
    }

    public function quantityIsNonNegativeAndAtMost(string $requested, string $limit): bool
    {
        $row = DB::selectOne('SELECT CAST(? AS DECIMAL(30,9)) >= 0 AND CAST(? AS DECIMAL(30,9)) <= CAST(? AS DECIMAL(30,9)) AS permitted', [$requested, $requested, $limit]);

        return (bool) ($row->permitted ?? false);
    }

    public function quantityIsLessThan(string $left, string $right): bool
    {
        $row = DB::selectOne('SELECT CAST(? AS DECIMAL(30,9)) < CAST(? AS DECIMAL(30,9)) AS smaller', [$left, $right]);

        return (bool) ($row->smaller ?? false);
    }

    public function submittedQuantityForSource(string $acceptedQuantityId, int $businessVersion): string
    {
        $row = DB::table('payment_ipc_claim_lines as line')
            ->join('payment_ipc_claims as claim', 'claim.id', '=', 'line.claim_id')
            ->where('line.site_accepted_quantity_id', $acceptedQuantityId)
            ->where('line.site_quantity_business_version', $businessVersion)
            ->where('claim.state', 'submitted')
            ->selectRaw('COALESCE(SUM(line.claimed_quantity), 0) AS total')
            ->first();

        return (string) ($row->total ?? '0');
    }

    public function remainingQuantityForSource(string $acceptedQuantity, string $alreadySubmitted): string
    {
        $row = DB::selectOne('SELECT CAST(CAST(? AS DECIMAL(30,9)) - CAST(? AS DECIMAL(30,9)) AS CHAR) AS remaining', [$acceptedQuantity, $alreadySubmitted]);

        return (string) ($row->remaining ?? '0');
    }

    public function quantityFits(string $acceptedQuantity, string $alreadySubmitted, string $requested): bool
    {
        $row = DB::selectOne('SELECT CAST(? AS DECIMAL(30,9)) > 0 AND CAST(? AS DECIMAL(30,9)) + CAST(? AS DECIMAL(30,9)) <= CAST(? AS DECIMAL(30,9)) AS fits', [$requested, $alreadySubmitted, $requested, $acceptedQuantity]);

        return (bool) ($row->fits ?? false);
    }

    public function createClaim(array $claim): void
    {
        DB::table('payment_ipc_claims')->insert($claim);
    }

    public function createLine(array $line): void
    {
        DB::table('payment_ipc_claim_lines')->insert($line);
    }

    public function createCommand(array $command): void
    {
        DB::table('payment_ipc_claim_commands')->insert($command);
    }

    public function createQsDecision(array $decision): void
    {
        DB::table('payment_ipc_claim_qs_decisions')->insert($decision);
    }

    public function createQsCommand(array $command): void
    {
        DB::table('payment_ipc_claim_qs_commands')->insert($command);
    }

    public function createReCertification(array $certification): void
    {
        DB::table('payment_ipc_claim_re_certifications')->insert($certification);
    }

    public function createReCommand(array $command): void
    {
        DB::table('payment_ipc_claim_re_commands')->insert($command);
    }

    public function appendAudit(array $audit): void
    {
        DB::table('payment_ipc_audits')->insert($audit);
    }

    public function appendOutboxMessage(array $message): void
    {
        DB::table('outbox_messages')->insert($message);
    }

    /** @return list<array{description:string,responsibleCompanyId:string,status:'open'}> */
    private function conditionsForSnapshot(mixed $snapshot): array
    {
        if ($snapshot === null) {
            return [];
        }

        $condition = is_string($snapshot)
            ? json_decode($snapshot, true, 512, JSON_THROW_ON_ERROR)
            : $snapshot;

        if (! is_array($condition)
            || ! is_string($condition['description'] ?? null)
            || trim($condition['description']) === ''
            || ! is_string($condition['responsibleCompanyId'] ?? null)
            || ! preg_match('/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i', $condition['responsibleCompanyId'])
            || ($condition['status'] ?? null) !== 'open') {
            throw new \UnexpectedValueException('An IPC claim condition snapshot is invalid.');
        }

        return [[
            'description' => $condition['description'],
            'responsibleCompanyId' => $condition['responsibleCompanyId'],
            'status' => 'open',
        ]];
    }
}
