<?php

namespace App\Modules\Contracts\Services;

use App\Models\User;
use App\Modules\Contracts\Models\Contract;
use App\Modules\IdentityAccess\Services\CurrentCustomerAuthority;
use Illuminate\Support\Facades\DB;

/**
 * The contracts awarded to the caller's company that the caller may read, with the project each belongs to.
 * Every row goes through the same check as reading a single contract, so this list can never show more.
 */
final readonly class ListMyContracts
{
    private const LIMIT = 50;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ReadScopedContract $read,
    ) {}

    /** @return list<array{contract_id:string,project_id:string,project_label:string,state:string,site_activation:string}> */
    public function execute(User $user): array
    {
        $actor = $this->authority->customerAccountFor($user);
        if ($actor === null) {
            return [];
        }

        $rows = Contract::query()
            ->where('awarded_company_id', $actor->company_id)
            ->orderByDesc('created_at')
            ->limit(self::LIMIT)
            ->get(['id', 'project_id']);
        if ($rows->isEmpty()) {
            return [];
        }

        $labels = DB::table('projects')->whereIn('id', $rows->pluck('project_id')->all())->pluck('label', 'id');
        $items = [];
        foreach ($rows as $row) {
            $contract = $this->read->execute($user, $row->id);
            if ($contract === null) {
                continue;
            }
            $items[] = [
                'contract_id' => $contract['contract_id'],
                'project_id' => $row->project_id,
                'project_label' => (string) ($labels[$row->project_id] ?? ''),
                'state' => $contract['state'],
                'site_activation' => $contract['site_activation'],
            ];
        }

        return $items;
    }
}
