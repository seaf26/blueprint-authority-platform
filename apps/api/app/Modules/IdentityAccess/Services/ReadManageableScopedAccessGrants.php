<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Authorisation\ScopedGrantMutationAuthorizer;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use App\Modules\IdentityAccess\Scopes\ScopedGrantScope;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

final readonly class ReadManageableScopedAccessGrants
{
    private const PAGE_SIZE = 50;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessGrantRepository $grants,
        private ScopedGrantMutationAuthorizer $authorizer,
        private OnboardingAdministration $administration,
    ) {}

    /** @return array{status:'ready',items:list<array<string,mixed>>,nextCursor:?string,meta:array{correlation_id:string,data_as_of:string,source_version:int}}|array{status:'unsupported'} */
    public function execute(User $user, ?string $afterId): array
    {
        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 'unsupported'];
        }

        return DB::transaction(function () use ($user, $account, $afterId): array {
            $currentAccount = $this->authority->customerAccountFor($user);
            if ($currentAccount === null
                || $currentAccount->id !== $account->id
                || $currentAccount->company_id !== $account->company_id) {
                return ['status' => 'unsupported'];
            }

            $account = $currentAccount;
            $items = [];
            $cursor = $afterId;
            $nextCursor = null;
            $scanned = 0;
            $asOf = now()->utc();
            // A company administrator manages their own company's grants; others only through delegations.
            $companyAdministrator = $this->administration->companyAdministrator($user) !== null;

            while (count($items) < self::PAGE_SIZE && $scanned < 100) {
                $candidates = $companyAdministrator
                    ? $this->grants->activeForCompanyAfter($account->company_id, $cursor, 101)
                    : $this->grants->candidateForActiveDelegatedTupleAfter($account->id, $cursor, $asOf, 101);
                if ($candidates->isEmpty()) {
                    break;
                }

                foreach ($candidates as $grant) {
                    $cursor = (string) $grant->id;
                    $scanned++;
                    // Roles a whole-company role gives on each record are listed once, as that whole-company role.
                    if ($grant->getAttribute('derived_from_grant_id') !== null) {
                        continue;
                    }
                    if ($this->authorizer->authorizeManageExistingGrant($account->id, $grant) !== null) {
                        try {
                            $scope = ScopedGrantScope::fromStored(
                                $grant->scope_kind,
                                $grant->scope_company_id,
                                $grant->scope_project_id,
                                $grant->scope_tender_id,
                                $grant->scope_contract_id,
                            );
                        } catch (\DomainException) {
                            continue;
                        }

                        $items[] = [
                            'id' => (string) $grant->id,
                            'target_account_id' => (string) $grant->customer_account_id,
                            'company_id' => (string) $grant->company_id,
                            'role_id' => (string) $grant->role_id,
                            'permission_ids' => $grant->permission_ids ?? [],
                            'restrictions' => (object) ($grant->restrictions ?? []),
                            'scope' => match ($scope->kind) {
                                'company' => ['kind' => 'company', 'company_id' => $scope->companyId],
                                'project' => ['kind' => 'project', 'project_id' => $scope->projectId],
                                'tender' => ['kind' => 'tender', 'project_id' => $scope->projectId, 'tender_id' => $scope->tenderId],
                                'contract' => ['kind' => 'contract', 'project_id' => $scope->projectId, 'contract_id' => $scope->contractId],
                                default => throw new \LogicException('Unsupported stored scoped grant kind.'),
                            },
                            'effective_from' => $grant->effective_from->utc()->toIso8601String(),
                            'effective_until' => $grant->effective_until->utc()->toIso8601String(),
                            'status' => (string) $grant->status,
                            'record_version' => (int) $grant->record_version,
                        ];
                    }

                    if (count($items) >= self::PAGE_SIZE || $scanned >= 100) {
                        $nextCursor = $cursor;
                        break;
                    }
                }

                if ($nextCursor !== null || $candidates->count() < 101) {
                    break;
                }
            }

            if ($nextCursor === null && $scanned >= 100) {
                $nextCursor = $cursor;
            }

            return [
                'status' => 'ready',
                'items' => $items,
                'nextCursor' => $nextCursor,
                'meta' => [
                    'correlation_id' => (string) Str::uuid(),
                    'data_as_of' => $asOf->toIso8601String(),
                    'source_version' => max(1, (int) $account->record_version),
                ],
            ];
        });
    }
}
