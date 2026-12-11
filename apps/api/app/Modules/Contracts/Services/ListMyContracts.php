<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\Models\Contract;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

/**
 * The contracts the caller may read (awarded to or owned by their company, or held through a contract role), with the
 * project each belongs to.
 * Every row goes through the same check as reading a single contract, so this list can never show more.
 */
final readonly class ListMyContracts
{
    private const LIMIT = 50;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ReadScopedContract $read,
    ) {}

    /** @return list<array{contract_id:string,project_id:string,project_label:string,project_timezone:?string,state:string,site_activation:string}> */
    public function execute(User $user): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return [];
        }

        // Owner request 11 Dec 2026 (UX plan step 2): owner and consultant staff with a role on a contract (finance,
        // resident engineer, ...) get their contract tasks on Home too. Candidates are the contracts awarded to or owned
        // by the caller's company, plus those the caller holds a contract-scoped role on; each still passes the single
        // contract read check below, so nothing becomes visible that was not already.
        $granted = DB::table('scoped_access_grants')
            ->where('customer_account_id', $actor->id)
            ->whereNotNull('scope_contract_id')
            ->pluck('scope_contract_id')
            ->all();
        $rows = Contract::query()
            ->where(function ($query) use ($actor, $granted): void {
                $query->where('awarded_company_id', $actor->company_id)
                    ->orWhere('owner_company_id', $actor->company_id);
                if ($granted !== []) {
                    $query->orWhereIn('id', $granted);
                }
            })
            ->orderByDesc('created_at')
            ->limit(self::LIMIT)
            ->get(['id', 'project_id']);
        if ($rows->isEmpty()) {
            return [];
        }

        $projects = DB::table('projects')->whereIn('id', $rows->pluck('project_id')->all())->get(['id', 'label', 'timezone'])->keyBy('id');
        $items = [];
        foreach ($rows as $row) {
            $contract = $this->read->execute($user, $row->id);
            if ($contract === null) {
                continue;
            }
            $items[] = [
                'contract_id' => $contract['contract_id'],
                'project_id' => $row->project_id,
                'project_label' => (string) ($projects[$row->project_id]->label ?? ''),
                // Site staff who reach a project only through a contract cannot read its settings; their pages show
                // times in the project's own time zone from here (owner report 11 Dec 2026).
                'project_timezone' => $projects[$row->project_id]->timezone ?? null,
                'state' => $contract['state'],
                'site_activation' => $contract['site_activation'],
            ];
        }

        return $items;
    }
}
