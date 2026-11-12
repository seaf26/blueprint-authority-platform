<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Illuminate\Support\Carbon;
use Illuminate\Support\Str;

final readonly class ReadCurrentScopedAccessGrants
{
    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessGrantRepository $grants,
    ) {}

    /** @return array{status:'ready',grants:list<array<string,mixed>>,meta:array{correlation_id:string,data_as_of:string,source_version:int}}|array{status:'unsupported'} */
    public function execute(User $user): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'unsupported'];
        }

        $now = Carbon::now();
        $grants = $this->grants->activeForCustomerAccountAt($account->id, $now)
            ->map(static fn ($grant): array => [
                'grantId' => (string) $grant->id,
                'roleId' => (string) $grant->role_id,
                'permissionIds' => array_values($grant->permission_ids ?? []),
                'scope' => [
                    'kind' => (string) $grant->scope_kind,
                    'companyId' => $grant->scope_company_id,
                    'projectId' => $grant->scope_project_id,
                    'tenderId' => $grant->scope_tender_id,
                    'contractId' => $grant->scope_contract_id,
                ],
                'context' => (object) ($grant->context ?? []),
                'restrictions' => (object) ($grant->restrictions ?? []),
                'effectiveFrom' => $grant->effective_from?->utc()->toIso8601String(),
                'effectiveUntil' => $grant->effective_until?->utc()->toIso8601String(),
                'recordVersion' => (int) $grant->record_version,
            ])
            ->values()
            ->all();

        return [
            'status' => 'ready',
            'grants' => $grants,
            'meta' => [
                'correlation_id' => (string) Str::uuid(),
                'data_as_of' => $now->utc()->toIso8601String(),
                'source_version' => (int) $account->record_version,
            ],
        ];
    }
}
