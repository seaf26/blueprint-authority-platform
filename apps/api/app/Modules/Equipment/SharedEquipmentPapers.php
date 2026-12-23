<?php

namespace App\Modules\Equipment;

use App\Models\User;
use App\Modules\Contracts\Repositories\Contracts\SiteContractSourceReader;
use App\Modules\IdentityAccess\Appointments\AppointmentRequirement;
use App\Modules\IdentityAccess\DTOs\ScopedAccessRequest;
use App\Modules\IdentityAccess\Policies\ScopedAccessPolicy;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;
use stdClass;

/**
 * What the Resident Engineer of a contract sees of the contractor's machines (spec 367, owner decision 2026-12-23): only
 * the papers the contractor shared, with the machine's name and code. Never the rent, the rental company or the rest of
 * the list. Everyone else, the owner company included, gets "not found".
 */
final readonly class SharedEquipmentPapers
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private SiteContractSourceReader $contracts,
        private ScopedAccessPolicy $access,
        private EquipmentRegister $register,
    ) {}

    /** @return array{status:string,result?:array<string,mixed>} */
    public function overview(User $user, string $contractId): array
    {
        if (! $this->isResidentEngineer($user, $contractId)) {
            return ['status' => 'inaccessible'];
        }
        $today = EquipmentValues::today();
        $machines = [];
        foreach ($this->shared($contractId)->orderBy('machines.name')->orderBy('machines.code')->orderBy('papers.valid_until')
            ->get(['papers.id', 'papers.machine_id', 'papers.paper_type', 'papers.title', 'papers.holder_name', 'papers.valid_until',
                'papers.media_type', 'machines.name', 'machines.code']) as $row) {
            $machines[(string) $row->machine_id] ??= ['name' => (string) $row->name, 'code' => (string) $row->code, 'papers' => []];
            $machines[(string) $row->machine_id]['papers'][] = [
                'id' => (string) $row->id, 'type' => (string) $row->paper_type, 'title' => $row->title, 'holderName' => $row->holder_name,
                'validUntil' => substr((string) $row->valid_until, 0, 10),
                'daysLeft' => EquipmentValues::daysLeft((string) $row->valid_until, $today), 'mediaType' => (string) $row->media_type,
            ];
        }

        return ['status' => 'ready', 'result' => ['today' => $today, 'machines' => array_values($machines)]];
    }

    /** @return array{status:string,stream?:resource,mediaType?:string,filename?:string} */
    public function open(User $user, string $contractId, string $paperId): array
    {
        $paper = $this->isResidentEngineer($user, $contractId)
            ? $this->shared($contractId)->where('papers.id', $paperId)->first(['papers.*'])
            : null;
        if (! $paper instanceof stdClass) {
            return ['status' => 'inaccessible'];
        }
        // The contractor's own file name may name the rental company, so it is not passed on.
        $paper->filename = 'machine-paper';

        return $this->register->open($paper);
    }

    private function shared(string $contractId): Builder
    {
        return DB::table('equipment_papers as papers')->join('equipment_machines as machines', 'machines.id', '=', 'papers.machine_id')
            ->where('papers.shared_contract_id', $contractId)->where('machines.contract_id', $contractId)->where('machines.on_list', true)
            ->where('papers.state', '!=', 'removed')->whereIn('papers.paper_type', EquipmentValues::SHAREABLE_TYPES);
    }

    private function isResidentEngineer(User $user, string $contractId): bool
    {
        $account = $this->authority->customerAccountFor($user);
        $contract = $this->contracts->contractForSite($contractId);
        if ($account === null || $contract === null || $contract->state !== 'Active'
            || in_array($account->company_id, [$contract->ownerCompanyId, $contract->awardedCompanyId], true)) {
            return false;
        }

        return $this->contracts->activeExecutionAppointmentId($account->company_id, $contract->projectId, $contract->id, now()) !== null
            && $this->access->allows(new ScopedAccessRequest(
                $account->id, 'contract.read', ScopedGrantScope::contract($contract->projectId, $contract->id),
                AppointmentRequirement::Execution, now(), ['execution-resident-engineer'], phase: 'Execution',
            ));
    }
}
