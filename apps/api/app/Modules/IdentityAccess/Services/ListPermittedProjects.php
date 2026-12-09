<?php

namespace App\Modules\IdentityAccess\Services;

use App\Models\User;
use App\Modules\IdentityAccess\Models\CustomerAccount;
use App\Modules\IdentityAccess\Models\ScopedAccessGrant;
use App\Modules\IdentityAccess\Projects\ProjectReadReference;
use App\Modules\IdentityAccess\Projects\ProjectReadReferenceReader;
use App\Modules\IdentityAccess\Repositories\Contracts\ScopedAccessGrantRepository;
use Carbon\CarbonImmutable;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Str;

final readonly class ListPermittedProjects
{
    private const PAGE_SIZE_DEFAULT = 25;

    private const PAGE_SIZE_MAX = 100;

    public function __construct(
        private CurrentCustomerAuthority $authority,
        private ScopedAccessGrantRepository $grants,
        private ProjectReadReferenceReader $projects,
        private PermittedProjectAccess $projectAccess,
        private PermittedProjectListProjectionCache $projectionCache,
        private RoleReachedProjects $roleReached,
    ) {}

    /** @return array{status:int,body:array<string,mixed>} */
    public function execute(User $user, Request $request): array
    {
        $query = $request->query();
        $selectors = $this->projectAccess->selectors($query, true);
        if (isset($selectors['error'])) {
            return $this->invalidRequest($selectors['error']);
        }

        $pageSize = $query['page_size'] ?? self::PAGE_SIZE_DEFAULT;
        if ((! is_string($pageSize) && ! is_int($pageSize)) || filter_var($pageSize, FILTER_VALIDATE_INT) === false
            || (int) $pageSize < 1 || (int) $pageSize > self::PAGE_SIZE_MAX) {
            return $this->invalidRequest(['field' => 'page_size', 'code' => 'OUT_OF_RANGE']);
        }
        $pageSize = (int) $pageSize;

        $account = $this->authority->customerAccountFor($user);
        if ($account === null) {
            return ['status' => 403, 'body' => $this->error('UNSUPPORTED_PRINCIPAL', 'This principal is not supported.')];
        }

        $cursor = null;
        if (isset($query['cursor'])) {
            if (! is_string($query['cursor']) || strlen($query['cursor']) > 512) {
                return $this->invalidRequest(['field' => 'cursor', 'code' => 'MALFORMED_CURSOR']);
            }
            $cursor = $this->decodeCursor((string) $query['cursor'], (string) $user->getAuthIdentifier(), $selectors, $pageSize);
            if ($cursor === null) {
                return $this->invalidRequest(['field' => 'cursor', 'code' => 'MALFORMED_CURSOR']);
            }
        }

        $now = now();
        $currentGrants = $this->grants->activeForCustomerAccountAt($account->id, $now);
        $candidateProjectIds = $currentGrants
            ->filter(fn (ScopedAccessGrant $grant): bool => $grant->scope_kind === 'project'
                && in_array('project.read', $grant->permission_ids, true))
            ->pluck('scope_project_id')
            ->filter(fn ($id): bool => is_string($id) && $id !== '')
            ->unique()
            ->sort()
            ->values()
            ->all();
        // Owner decision 2026-12-09: projects reached only through a tender or contract role are listed too (plain list only;
        // the Design filters keep listing project-wide readers).
        $roleReached = $selectors === [] ? $this->roleReached->forAccount($account, $currentGrants) : [];
        $candidateProjectIds = collect([...$candidateProjectIds, ...array_keys($roleReached)])->unique()->sort()->values()->all();

        $currentAuthorizationFacts = $this->currentAuthorizationFacts($account, $currentGrants, $candidateProjectIds, $selectors, $roleReached);
        $projectionKey = $this->projectionKey(
            $user,
            $account->id,
            $account->company_id,
            $currentGrants,
            $currentAuthorizationFacts,
            $selectors,
            $pageSize,
            $cursor,
        );
        $cachedProjection = $this->projectionCache->get($account->id, $projectionKey);
        $currentCachedItems = $cachedProjection === null
            ? null
            : $this->currentAuthorizedCachedItems($account, $currentGrants, $cachedProjection['data'], $selectors, $roleReached);
        if ($cachedProjection !== null && $currentCachedItems !== null) {
            return ['status' => 200, 'body' => [
                'data' => $currentCachedItems,
                'page' => $cachedProjection['page'],
                'meta' => $this->meta(),
            ]];
        }

        $items = [];
        $lastId = $cursor;
        while (count($items) < $pageSize) {
            $batch = $this->projects->listAfter($candidateProjectIds, $lastId, 100);
            if ($batch === []) {
                break;
            }
            foreach ($batch as $project) {
                $lastId = $project->id;
                $reach = $this->reachFor($account, $currentGrants, $project, $selectors, $roleReached);
                if ($reach !== null) {
                    $items[] = $this->projectData($project, $reach);
                    if (count($items) >= $pageSize) {
                        break;
                    }
                }
            }
            if (count($batch) < 100) {
                break;
            }
        }

        $hasMoreCandidates = $lastId !== null && $this->projects->listAfter($candidateProjectIds, $lastId, 1) !== [];
        $nextCursor = count($items) === $pageSize && $hasMoreCandidates
            ? $this->encodeCursor($lastId, (string) $user->getAuthIdentifier(), $selectors, $pageSize)
            : null;

        $projection = [
            'data' => $items,
            'page' => ['item_count' => count($items), 'next_cursor' => $nextCursor],
        ];
        $this->projectionCache->put($account->id, $projectionKey, $projection);

        return ['status' => 200, 'body' => [...$projection, 'meta' => $this->meta()]];
    }

    /**
     * @param  Collection<int,ScopedAccessGrant>  $grants
     * @param  list<array{id:string,label:string,record_version:int}>  $items
     * @param  array{phase?:string,discipline?:string,design_discipline?:string}  $selectors
     * @param  array<string,array<string,string>>  $roleReached
     * @return list<array<string,mixed>>|null
     */
    private function currentAuthorizedCachedItems(CustomerAccount $account, Collection $grants, array $items, array $selectors, array $roleReached): ?array
    {
        $currentItems = [];
        foreach ($items as $item) {
            $project = $this->projects->find($item['id']);
            $reach = $project === null ? null : $this->reachFor($account, $grants, $project, $selectors, $roleReached);
            if ($project === null || $reach === null) {
                return null;
            }

            $currentItems[] = $this->projectData($project, $reach);
        }

        return $currentItems;
    }

    /**
     * How the account reaches the project: project-wide (it may open the project page), or only through one contract
     * or tender (it opens there). Null when it no longer reaches it.
     *
     * @param  Collection<int,ScopedAccessGrant>  $grants
     * @param  array{phase?:string,discipline?:string,design_discipline?:string}  $selectors
     * @param  array<string,array<string,string>>  $roleReached
     * @return array<string,string>|null
     */
    private function reachFor(CustomerAccount $account, Collection $grants, ProjectReadReference $project, array $selectors, array $roleReached): ?array
    {
        if ($this->projectAccess->allowsWithCurrentGrants($account, $grants, $project, $selectors)) {
            return ['kind' => 'project'];
        }

        return $roleReached[$project->id] ?? null;
    }

    /** @return array{status:int,body:array<string,mixed>} */
    public function unavailable(): array
    {
        return ['status' => 503, 'body' => $this->error('SOURCE_UNAVAILABLE', 'Required source is unavailable.')];
    }

    /**
     * @param  array<string,string>  $reach
     * @return array{id:string,label:string,record_version:int,reach:array<string,string>}
     */
    private function projectData(ProjectReadReference $project, array $reach): array
    {
        return ['id' => $project->id, 'label' => $project->label, 'record_version' => $project->recordVersion, 'reach' => $reach];
    }

    /**
     * @param  Collection<int, ScopedAccessGrant>  $grants
     * @param  list<string>  $candidateProjectIds
     * @param  array{phase?:string,discipline?:string,design_discipline?:string}  $selectors
     * @param  array<string,array<string,string>>  $roleReached
     * @return list<array{project_id:string,authorized:bool,reach:array<string,string>|null}>
     */
    private function currentAuthorizationFacts(CustomerAccount $account, Collection $grants, array $candidateProjectIds, array $selectors, array $roleReached): array
    {
        $facts = [];
        foreach ($candidateProjectIds as $projectId) {
            $project = $this->projects->find($projectId);
            $reach = $project === null ? null : $this->reachFor($account, $grants, $project, $selectors, $roleReached);
            $facts[] = [
                'project_id' => $projectId,
                'authorized' => $reach !== null,
                // An award changes who still reaches a tender's project, so it must change the cached projection too.
                'reach' => $reach,
            ];
        }

        return $facts;
    }

    /**
     * @param  Collection<int, ScopedAccessGrant>  $grants
     * @param  list<array{project_id:string,authorized:bool,reach:array<string,string>|null}>  $currentAuthorizationFacts
     * @param  array{phase?:string,discipline?:string,design_discipline?:string}  $selectors
     */
    private function projectionKey(User $user, string $customerAccountId, string $companyId, Collection $grants, array $currentAuthorizationFacts, array $selectors, int $pageSize, ?string $cursor): string
    {
        $grantFacts = array_map(
            fn (ScopedAccessGrant $grant): array => $this->grantFact($grant),
            $grants->sortBy('id')->values()->all(),
        );
        $facts = [
            'actor_id' => (string) $user->getAuthIdentifier(),
            'customer_account_id' => $customerAccountId,
            'company_id' => $companyId,
            'grants' => $grantFacts,
            'current_authorization_facts' => $currentAuthorizationFacts,
            'selectors' => $selectors,
            'page_size' => $pageSize,
            'cursor' => $cursor,
        ];

        return 'identity:permitted-projects:v2:'.hash('sha256', json_encode($facts, JSON_THROW_ON_ERROR | JSON_UNESCAPED_SLASHES));
    }

    /** @return array<string,mixed> */
    private function grantFact(ScopedAccessGrant $grant): array
    {
        return [
            'id' => $grant->id,
            'version' => (int) $grant->grant_version,
            'status' => $grant->status,
            'effective_from' => CarbonImmutable::parse((string) $grant->effective_from)->toISOString(),
            'effective_until' => CarbonImmutable::parse((string) $grant->effective_until)->toISOString(),
            'company_id' => $grant->company_id,
            'scope' => [
                'kind' => $grant->scope_kind,
                'company_id' => $grant->scope_company_id,
                'project_id' => $grant->scope_project_id,
                'tender_id' => $grant->scope_tender_id,
                'contract_id' => $grant->scope_contract_id,
            ],
            'role_id' => $grant->role_id,
            'permission_ids' => $grant->permission_ids,
            'context' => $grant->context,
            'restrictions' => $grant->restrictions,
        ];
    }

    /** @param array{phase?:string,discipline?:string,design_discipline?:string} $selectors */
    private function encodeCursor(string $lastId, string $actorId, array $selectors, int $pageSize): string
    {
        $payload = json_encode(['v' => 1, 'last' => $lastId, 'actor' => $actorId, 'selectors' => $selectors, 'page_size' => $pageSize], JSON_THROW_ON_ERROR);
        $encoded = rtrim(strtr(base64_encode($payload), '+/', '-_'), '=');
        $signature = hash_hmac('sha256', $encoded, (string) config('app.key'));

        return 'c1_'.$encoded.'.'.$signature;
    }

    /** @param array{phase?:string,discipline?:string,design_discipline?:string} $selectors */
    private function decodeCursor(string $cursor, string $actorId, array $selectors, int $pageSize): ?string
    {
        if (! preg_match('/^c1_([A-Za-z0-9_-]+)\.([a-f0-9]{64})$/', $cursor, $matches)) {
            return null;
        }
        if (! hash_equals(hash_hmac('sha256', $matches[1], (string) config('app.key')), $matches[2])) {
            return null;
        }
        $raw = base64_decode(strtr($matches[1], '-_', '+/'), true);
        if (! is_string($raw)) {
            return null;
        }
        try {
            $payload = json_decode($raw, true, 8, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return null;
        }
        if (! is_array($payload) || ($payload['v'] ?? null) !== 1 || ($payload['actor'] ?? null) !== $actorId
            || ($payload['selectors'] ?? null) !== $selectors || ($payload['page_size'] ?? null) !== $pageSize
            || ! is_string($payload['last'] ?? null) || ! Str::isUuid($payload['last'])) {
            return null;
        }

        return $payload['last'];
    }

    /**
     * @param  array{field:string,code:string}  $fieldError
     * @return array{status:int,body:array<string,mixed>}
     */
    private function invalidRequest(array $fieldError): array
    {
        return ['status' => 400, 'body' => $this->error('INVALID_REQUEST', 'Request is invalid.', [$fieldError])];
    }

    /**
     * @param  list<array{field:string,code:string}>  $fieldErrors
     * @return array<string,mixed>
     */
    private function error(string $code, string $message, array $fieldErrors = []): array
    {
        $error = ['code' => $code, 'message' => $message, 'retryable' => false];
        if ($fieldErrors !== []) {
            $error['field_errors'] = $fieldErrors;
        }

        return ['error' => $error, 'meta' => $this->meta()];
    }

    /** @return array{correlation_id:string,data_as_of:string,source_version:int} */
    private function meta(): array
    {
        return ['correlation_id' => (string) Str::uuid(), 'data_as_of' => now()->toIso8601String(), 'source_version' => 1];
    }
}
